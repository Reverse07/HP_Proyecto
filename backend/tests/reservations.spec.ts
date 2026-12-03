import { beforeAll,afterAll,describe,it,expect,vi } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { pool,query } from '../src/db/pool.js';
import { getLimaDateString } from '../src/lib/date.js';
import { mailTransport } from '../src/services/email.js';
import { publicError } from '../src/middleware/errors.js';
let token='',admin='',staff='';
function day(offset=1){const d=new Date(`${getLimaDateString(new Date())}T12:00:00-05:00`);d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);}
function payload(extra:any={}){return {fecha:day(),hora:'12:30',asistentes:2,id_mesa:1,items:[{id_platillo:1,cantidad:1,termino_coccion:'Al punto'}],alergias:[{nombre:'Frutos secos'}],restricciones:[{nombre:'Sin lactosa'}],...extra};}
const post=(body:any)=>request(app).post('/api/reservas').set('Authorization',`Bearer ${token}`).send(body);
const auth=(value=token)=>({Authorization:`Bearer ${value}`});
beforeAll(async()=>{
  for(const [email,password,role] of [['ana.torres@correo.com','Cliente123!','client'],['admin@terrabrasa.pe','Admin123!','admin'],['cocina@terrabrasa.pe','Cocina123!','staff']]) {
    const r=await request(app).post('/api/auth/login').send({correo:email,contrasena:password});expect(r.status).toBe(200);if(role==='client')token=r.body.token;else if(role==='admin')admin=r.body.token;else staff=r.body.token;
  }
});

describe('Recuperación de servicios y validación integral',()=>{
  it('comprueba la base de datos en salud y explica una caída sin exponer detalles internos',async()=>{
    expect((await request(app).get('/api/health')).body.base_datos).toBe('Conectada');
    const log=vi.spyOn(console,'error').mockImplementation(()=>{});
    const spy=vi.spyOn(pool,'query').mockRejectedValueOnce(Object.assign(new Error('detalle privado de conexión'),{code:'ECONNREFUSED'}));
    try {
      const response=await request(app).get('/api/health');
      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe('BASE_NO_DISPONIBLE');
      expect(response.body.error.message).toContain('Docker Desktop');
      expect(response.body.error.reference).toBeTruthy();
      expect(JSON.stringify(response.body)).not.toContain('detalle privado');
    }finally{spy.mockRestore();log.mockRestore();}
    expect((await request(app).get('/api/health')).status).toBe(200);
  });
  it('clasifica fallos de conexión, configuración y datos sin convertirlos en errores genéricos',()=>{
    expect(publicError({errors:[{code:'ECONNREFUSED'}]}).status).toBe(503);
    for(const code of ['57P01','53300','28P01','3D000','42P01'])expect(publicError({code}).status).toBe(503);
    for(const code of ['23503','23514','22001','22P02'])expect(publicError({code}).status).toBe(422);
    expect(publicError({code:'23505',constraint:'cliente_correo_key'}).message).toContain('correo');
    expect(publicError(new Error('SQL con datos privados')).message).not.toContain('SQL');
  });
  it('rechaza categorías y registros inexistentes con mensajes útiles',async()=>{
    const body={nombre:'Plato de prueba',precio:35,id_categoria:2147483647,permite_coccion:false,disponibilidad:true};
    const invalid=await request(app).post('/api/admin/platillos').set(auth(admin)).send(body);
    expect(invalid.status).toBe(422);expect(invalid.body.error.message).toContain('categoría');
    expect(invalid.body.error.fields.id_categoria).toBeDefined();
    for(const [method,path] of [['patch','/api/admin/mesas/no-valido'],['delete','/api/admin/platillos/999999999999'],['patch','/api/pedidos/abc/estado']] as const){
      expect((await request(app)[method](path).set(auth(admin)).send({estado:'En preparación'})).status).toBe(422);
    }
    const missing=await request(app).put('/api/admin/platillos/2147483647').set(auth(admin)).send({...body,id_categoria:1});
    expect(missing.status).toBe(404);expect(missing.body.error.message).toContain('Platillo no encontrado');
  });
  it('valida los filtros de cocina y asistentes antes de consultar PostgreSQL',async()=>{
    for(const path of ['/api/pedidos?fecha=2026-02-31','/api/pedidos?estado=desconocido'])expect((await request(app).get(path).set(auth(staff))).status).toBe(422);
    for(const asistentes of ['abc','2.5','0','31'])expect((await request(app).get(`/api/disponibilidad/horarios?fecha=${day()}&asistentes=${asistentes}`)).status).toBe(422);
  });
  it('publicar una carta inválida conserva la carta que ya estaba guardada',async()=>{
    const fecha=day(3);
    expect((await request(app).put('/api/admin/menu/'+fecha).set(auth(admin)).send({platillos:[2,3]})).status).toBe(200);
    const invalid=await request(app).put('/api/admin/menu/'+fecha).set(auth(admin)).send({platillos:[2,2147483647]});
    expect(invalid.status).toBe(422);expect(invalid.body.error.message).toContain('inexistentes');
    const menu=await request(app).get('/api/menu?fecha='+fecha);
    expect(menu.body.platillos.map((p:any)=>p.id).sort()).toEqual([2,3]);
  });
  it('recorre crear y editar plato, publicar carta, reservar, pagar y completar cocina con PostgreSQL real',async()=>{
    const body={nombre:'Plato de verificación integral',descripcion:'Preparación de prueba',precio:56,id_categoria:1,permite_coccion:false,disponibilidad:true};
    const created=await request(app).post('/api/admin/platillos').set(auth(admin)).send(body);
    expect(created.status).toBe(201);const id=created.body.platillo.id_platillo;
    expect((await request(app).put('/api/admin/platillos/'+id).set(auth(admin)).send({...body,precio:60})).status).toBe(200);
    const fecha=day(5);
    expect((await request(app).put('/api/admin/menu/'+fecha).set(auth(admin)).send({platillos:[id]})).status).toBe(200);
    const menu=await request(app).get('/api/menu?fecha='+fecha);expect(menu.body.platillos[0].precio).toBe(60);
    const reservation=await post(payload({fecha,id_mesa:2,items:[{id_platillo:id,cantidad:2}]}));
    expect(reservation.status).toBe(201);expect(reservation.body.reserva.total).toBe(120);
    const code=reservation.body.reserva.codigo,payment='/api/reservas/'+code+'/pago';
    for(const vencimiento of ['12','12/xx','13/39']){
      const invalid=await request(app).post(payment).set(auth()).send({metodo:'Tarjeta',datos:{numero:'4242424242424242',titular:'Ana Torres',vencimiento,cvv:'123'}});
      expect(invalid.status).toBe(422);
    }
    expect((await request(app).post(payment).set(auth()).send({metodo:'Yape',datos:{celular:'987654321',codigo:'123456'}})).status).toBe(200);
    const list=await request(app).get('/api/pedidos?fecha='+fecha).set(auth(staff));
    const order=list.body.pedidos.find((p:any)=>p.codigo_reserva===code);expect(order).toBeDefined();
    for(const estado of ['En preparación','Entregado','Completado'])expect((await request(app).patch('/api/pedidos/'+order.id_pedido+'/estado').set(auth(staff)).send({estado})).status).toBe(200);
    const detail=await request(app).get('/api/reservas/'+code).set(auth());
    expect(detail.body.reserva.estado_pedido).toBe('Completado');expect(detail.body.reserva.estado_reserva).toBe('Confirmada');
    expect(Number((await query('SELECT total FROM terra_brasa.pedido WHERE id_pedido=$1',[order.id_pedido])).rows[0].total)).toBe(120);
    const dashboard=await request(app).get('/api/admin/dashboard?fecha='+fecha).set(auth(admin));
    expect(dashboard.body.reservas_fecha).toBe(1);expect(dashboard.body.comensales_fecha).toBe(2);
    expect((await request(app).post('/api/reservas/'+code+'/cancelar').set(auth())).status).toBe(409);
    expect((await request(app).delete('/api/admin/platillos/'+id).set(auth(admin))).status).toBe(200);
    expect((await request(app).put('/api/admin/menu/'+fecha).set(auth(admin)).send({platillos:[id]})).status).toBe(422);
  });
  it('cancelar una reserva pendiente libera la mesa para otra reserva',async()=>{
    const body=payload({fecha:day(6),id_mesa:2,items:[{id_platillo:2,cantidad:1}]});
    const created=await post(body);expect(created.status).toBe(201);
    expect((await request(app).post('/api/reservas/'+created.body.reserva.codigo+'/cancelar').set(auth())).status).toBe(200);
    expect((await post(body)).status).toBe(201);
  });
});
afterAll(async()=>{vi.restoreAllMocks();await pool.end();});
describe('Reservas con PostgreSQL real',()=>{
  it('CP01 crea reserva, pedido y preferencias en transacción',async()=>{
    const r=await post(payload());expect(r.status).toBe(201);expect(r.body.reserva.codigo).toMatch(/^TB-\d{4}$/);
    const detail=await request(app).get(`/api/reservas/${r.body.reserva.codigo}`).set(auth());expect(detail.body.reserva.estado_reserva).toBe('Pendiente de pago');expect(detail.body.reserva.alergias[0].nombre).toBe('Frutos secos');
  });
  it('CP02 rechaza hoy y ayer; permite mañana, sin exigir 24 horas',async()=>{
    for(const fecha of [day(0),day(-1)]){const r=await post(payload({fecha}));expect(r.status).toBe(422);expect(r.body.error.message).toBe('La reserva requiere al menos 1 día de anticipación');}
    expect((await post(payload({id_mesa:2}))).status).toBe(201);
  });
  it('CP03 mesa ocupada no puede reservarse',async()=>{
    const r=await request(app).get(`/api/disponibilidad/mesas?fecha=${day()}&hora=12:30&asistentes=2`);expect(r.body.mesas.find((m:any)=>m.id===1).estado).toBe('ocupada');expect((await post(payload())).status).toBe(409);
  });
  it('CP04 capacidad mínima y mesas aptas para seis',async()=>{
    const r=await request(app).get(`/api/disponibilidad/mesas?fecha=${day()}&hora=14:30&asistentes=6`);expect(r.body.mesas.filter((m:any)=>m.apta).map((m:any)=>m.numero)).toEqual([5,6,8]);expect((await post(payload({id_mesa:3,asistentes:6}))).status).toBe(422);
  });
  it('CP05 campos obligatorios con errores por campo',async()=>{
    for(const key of ['fecha','hora','asistentes']){const body:any=payload();delete body[key];const r=await post(body);expect(r.status).toBe(422);expect(r.body.error.fields[key]).toBeTruthy();}
  });
  it('CP06 exige sesión y permite registro/login sin filtrar hash',async()=>{
    expect((await request(app).post('/api/reservas').send(payload())).status).toBe(401);
    const r=await request(app).post('/api/auth/register').send({nombres:'Luis',apellidos:'Pérez',correo:'luis@correo.pe',contrasena:'Cliente123!',telefono:'987654321'});expect(r.status).toBe(201);expect(r.body.user.contrasena).toBeUndefined();
    expect((await request(app).post('/api/auth/login').send({correo:'luis@correo.pe',contrasena:'Cliente123!'})).status).toBe(200);
  });
  it('CP07 concurrencia real deja una sola reserva y ningún pedido huérfano',async()=>{
    const responses=await Promise.all([post(payload({id_mesa:3,hora:'18:30'})),post(payload({id_mesa:3,hora:'18:30'}))]);expect(responses.map(r=>r.status).sort()).toEqual([201,409]);expect(responses.find(r=>r.status===409)!.body.error.message).toBe('La mesa ya no está disponible');
    const count=await query("SELECT COUNT(*)::int AS n FROM terra_brasa.reserva WHERE id_mesa=3 AND hora_reserva='18:30' AND fecha_reserva=$1",[day()]);expect(count.rows[0].n).toBe(1);
  });
  it('CP08 permite solo mesa sin pago y libera el horario al cancelar',async()=>{
    const fecha=day(7);
    const body=payload({fecha,id_mesa:1,items:[]});
    const created=await post(body);
    expect(created.status).toBe(201);
    expect(created.body.reserva).toMatchObject({estado:'Confirmada',total:0});
    expect(created.body.correo.estado).toBe('Enviado');
    const {id,codigo}=created.body.reserva;
    const url='/api/reservas/'+codigo;
    const detail=await request(app).get(url).set(auth());
    expect(detail.body.reserva).toMatchObject({items:[],id_pedido:null,metodo_pago:null});
    expect(detail.body.reserva.alergias[0].nombre).toBe('Frutos secos');
    const record=await query('SELECT (SELECT COUNT(*)::int FROM terra_brasa.pago WHERE id_reserva=$1) AS pagos, (SELECT COUNT(*)::int FROM terra_brasa.pedido WHERE id_reserva=$1) AS pedidos',[id]);
    expect(record.rows[0]).toEqual({pagos:0,pedidos:0});
    const mine=await request(app).get('/api/reservas/mias').set(auth());
    expect(mine.body.reservas).toContainEqual(expect.objectContaining({codigo_reserva:codigo,puede_cancelar:true}));
    const agenda=await request(app).get('/api/admin/reservas?fecha='+fecha).set(auth(admin));
    expect(agenda.body.reservas).toContainEqual(expect.objectContaining({codigo_reserva:codigo,id_pedido:null}));
    expect((await request(app).post(url+'/pago').set(auth()).send({metodo:'Yape',datos:{celular:'987654321',codigo:'123456'}})).status).toBe(409);
    expect((await post(body)).status).toBe(409);
    expect((await request(app).post(url+'/cancelar').set(auth())).status).toBe(200);
    expect((await post({...body,items:undefined})).status).toBe(201);
  });
  it('CP08 valida disponibilidad, cocción individual y cantidad acumulada',async()=>{
    const body=payload({fecha:day(8)});
    expect((await post(payload({items:[{id_platillo:12,cantidad:1}]}))).status).toBe(422);
    expect((await post(payload({items:[{id_platillo:3,cantidad:1,termino_coccion:'Jugoso'}]}))).status).toBe(422);
    const porciones=[{id_platillo:1,cantidad:1,termino_coccion:'Jugoso',observaciones:'Salsa aparte'},
      {id_platillo:1,cantidad:1,termino_coccion:'Bien cocido',observaciones:'Sin cebolla'}];
    expect((await post({...body,items:Array.from({length:21},()=>porciones[0])})).status).toBe(422);
    expect((await post({...body,items:[{...porciones[0],observaciones:'x'.repeat(201)}]})).status).toBe(422);
    const created=await post({...body,items:porciones});
    expect(created.status).toBe(201);
    expect(created.body.reserva.total).toBe(96);
    const code=created.body.reserva.codigo;
    const detail=await request(app).get('/api/reservas/'+code).set(auth());
    expect(detail.body.reserva.items).toMatchObject(porciones);
    expect((await request(app).post('/api/reservas/'+code+'/pago').set(auth()).send({metodo:'Yape',datos:{celular:'987654321',codigo:'123456'}})).status).toBe(200);
    const kitchen=await request(app).get('/api/pedidos?fecha='+body.fecha).set(auth(staff));
    expect(kitchen.body.pedidos.find((pedido:any)=>pedido.codigo_reserva===code).platillos).toMatchObject([
      {cantidad:1,termino_coccion:'Jugoso',observaciones:'Salsa aparte'},
      {cantidad:1,termino_coccion:'Bien cocido',observaciones:'Sin cebolla'}
    ]);
  });
  it('bloquea rangos que se cruzan y permite turnos consecutivos',async()=>{
    const fecha=day(9);
    const insert=(hora:string,codigo:string)=>query(`INSERT INTO terra_brasa.reserva
      (id_cliente,id_mesa,id_restaurante,fecha_reserva,hora_reserva,numero_asistentes,codigo_reserva,estado_reserva)
      VALUES (1,1,1,$1,$2,2,$3,'Confirmada')`,[fecha,hora,codigo]);
    const before=await request(app).get(`/api/disponibilidad/horarios?fecha=${fecha}&asistentes=2`);
    await insert('13:00','TB-CRUCE');
    await expect(insert('14:00','TB-BLOQUEADA')).rejects.toMatchObject({code:'23P01'});
    const after=await request(app).get(`/api/disponibilidad/horarios?fecha=${fecha}&asistentes=2`);
    for(const hora of ['12:30','14:30']) {
      const map=await request(app).get(`/api/disponibilidad/mesas?fecha=${fecha}&hora=${hora}&asistentes=2`);
      expect(map.body.mesas.find((m:any)=>m.id===1)).toMatchObject({estado:'ocupada',apta:false});
      expect(after.body.slots.find((s:any)=>s.hora===hora).mesas_libres).toBe(before.body.slots.find((s:any)=>s.hora===hora).mesas_libres-1);
      expect((await post(payload({fecha,hora,items:[]}))).status).toBe(409);
    }
    await query("UPDATE terra_brasa.reserva SET estado_reserva='Cancelada' WHERE codigo_reserva='TB-CRUCE'");
    for(const hora of ['12:30','14:30']) expect((await post(payload({fecha,hora}))).status).toBe(201);
  });
  it('CP09 detalle incluye mesa, pedido y preferencias',async()=>{
    const r=await request(app).get('/api/reservas/TB-0142').set(auth());expect(r.status).toBe(200);expect(r.body.reserva.numero_mesa).toBe(7);expect(r.body.reserva.items).toHaveLength(2);expect(Number(r.body.reserva.total)).toBe(94);expect(Number.isFinite(Date.parse(r.body.reserva.creado_iso))).toBe(true);
  });
  it('EX-PRECIO ignora precios del cliente',async()=>{
    const r=await post(payload({id_mesa:4,hora:'14:30',items:[{id_platillo:1,cantidad:2,precio:0.01}]}));expect(r.status).toBe(201);expect(r.body.reserva.total).toBe(96);
  });
  it('EX-EXPIRACION libera la mesa después de 30 minutos',async()=>{
    const r=await post(payload({id_mesa:5,hora:'14:30'}));await query("UPDATE terra_brasa.reserva SET creado_en=LOCALTIMESTAMP-INTERVAL '31 minutes' WHERE codigo_reserva=$1",[r.body.reserva.codigo]);
    const a=await request(app).get(`/api/disponibilidad/mesas?fecha=${day()}&hora=14:30&asistentes=2`);expect(a.body.mesas.find((m:any)=>m.id===5).apta).toBe(true);
    expect((await post(payload({id_mesa:5,hora:'14:30'}))).status).toBe(201);
    expect((await request(app).post(`/api/reservas/${r.body.reserva.codigo}/pago`).set(auth()).send({metodo:'Yape',datos:{celular:'987654321',codigo:'123456'}})).status).toBe(409);
  });
  it('EX-PAGO rechazos, aprobación real SMTP y pago duplicado',async()=>{
    const r=await post(payload({id_mesa:6,hora:'20:30'}));expect(r.status).toBe(201);const url=`/api/reservas/${r.body.reserva.codigo}/pago`;
    for(const body of [{metodo:'Yape',datos:{celular:'987654321',codigo:'000000'}},{metodo:'Tarjeta',datos:{numero:'4000000000000002',titular:'Ana Torres',vencimiento:'12/39',cvv:'123'}}])expect((await request(app).post(url).set(auth()).send(body)).status).toBe(402);
    const responses=await Promise.all([request(app).post(url).set(auth()).send({metodo:'Tarjeta',datos:{numero:'4242424242424242',titular:'Ana Torres',vencimiento:'12/39',cvv:'123'}}),request(app).post(url).set(auth()).send({metodo:'Yape',datos:{celular:'987654321',codigo:'123456'}})]);expect(responses.map(r=>r.status).sort()).toEqual([200,409]);expect(responses.find(r=>r.status===200)!.body.correo.estado).toBe('Enviado');
  });
  it('EX-CORREO falla SMTP sin perder pago y permite reenvío admin',async()=>{
    const spy=vi.spyOn(mailTransport,'sendMail').mockImplementationOnce((()=>Promise.reject(new Error('SMTP no disponible'))) as any);
    const r=await post(payload({id_mesa:8,hora:'20:30'}));const url=`/api/reservas/${r.body.reserva.codigo}`;
    const pay=await request(app).post(`${url}/pago`).set(auth()).send({metodo:'Yape',datos:{celular:'987654321',codigo:'123456'}});expect(pay.body.reserva.estado).toBe('Pagada');expect(pay.body.correo.estado).toBe('Error');spy.mockRestore();
    const retry=await request(app).post(`/api/admin/reservas/${r.body.reserva.codigo}/reenviar-correo`).set(auth(admin));expect(retry.body.estado).toBe('Enviado');
    expect((await request(app).get(url).set(auth())).body.reserva.estado_reserva).toBe('Confirmada');
  });
  it('EX-ROLES limita administración y transiciones del personal',async()=>{
    expect((await request(app).get('/api/admin/mesas').set(auth())).status).toBe(403);expect((await request(app).get('/api/admin/platillos').set(auth(staff))).status).toBe(403);
    const list=await request(app).get('/api/pedidos').set(auth(staff));expect(list.status).toBe(200);expect(list.body.pedidos[0].alergias).toBeDefined();
    const r=await request(app).patch('/api/pedidos/1/estado').set(auth(staff)).send({estado:'Registrado'});expect(r.status).toBe(422);
  });
  it('EX-ADMIN cambios de mesa, carta y disponibilidad se reflejan al cliente',async()=>{
    expect((await request(app).patch('/api/admin/mesas/8').set(auth(admin)).send({estado:'No disponible'})).status).toBe(200);
    const a=await request(app).get(`/api/disponibilidad/mesas?fecha=${day()}&hora=14:30&asistentes=2`);expect(a.body.mesas.find((m:any)=>m.id===8).estado).toBe('ocupada');
    expect((await request(app).patch('/api/admin/platillos/1/disponibilidad').set(auth(admin)).send({disponibilidad:false})).status).toBe(200);
    expect((await post(payload({id_mesa:6,hora:'14:30'}))).status).toBe(422);
    expect((await request(app).put(`/api/admin/menu/${day(2)}`).set(auth(admin)).send({platillos:[2,3]})).status).toBe(200);
    expect((await request(app).get(`/api/menu?fecha=${day(2)}`)).body.platillos).toHaveLength(2);
    expect((await request(app).get('/api/admin/dashboard').set(auth(admin))).status).toBe(200);
  });
});


describe('Persistencia de administración y cocina',()=>{
  it('el resumen coincide con PostgreSQL para cada fecha y separa las mesas deshabilitadas',async()=>{
    for(const fecha of [day(),day(10)]) {
      const response=await request(app).get('/api/admin/dashboard?fecha='+fecha).set(auth(admin));
      expect(response.status).toBe(200);
      const data=response.body;
      const expected=(await query(`SELECT COUNT(*)::int AS reservas,COALESCE(SUM(numero_asistentes),0)::int AS personas,COUNT(*) FILTER(WHERE estado_reserva='Pendiente de pago')::int AS pendientes FROM terra_brasa.reserva WHERE fecha_reserva=$1 AND estado_reserva<>'Cancelada'`,[fecha])).rows[0];
      expect(data.fecha).toBe(fecha);
      expect(data.reservas_fecha).toBe(expected.reservas);
      expect(data.comensales_fecha).toBe(expected.personas);
      expect(data.pendientes_fecha).toBe(expected.pendientes);
      const pagos=(await query("SELECT COALESCE(SUM(monto),0) AS total FROM terra_brasa.pago WHERE fecha_pago::date=$1 AND estado='Aprobado'",[fecha])).rows[0];
      expect(Number(data.ingresos_fecha)).toBe(Number(pagos.total));
      expect(data.actividad).toHaveLength(7);
      expect(data.actividad[6]).toEqual({fecha,cantidad:expected.reservas});
      expect(data.mesas_ocupadas+data.mesas_libres+data.mesas_no_disponibles).toBe(data.mesas.length);
      expect(data.mesas_no_disponibles).toBe(data.mesas.filter((m:any)=>m.estado==='No disponible').length);
      const pedidos=(await query("SELECT p.estado,COUNT(*)::int AS cantidad FROM terra_brasa.pedido p JOIN terra_brasa.reserva r USING(id_reserva) WHERE r.fecha_reserva=$1 AND r.estado_reserva IN ('Pagada','Confirmada') GROUP BY p.estado ORDER BY p.estado",[fecha])).rows;
      expect([...data.pedidos].sort((a:any,b:any)=>a.estado.localeCompare(b.estado))).toEqual([...pedidos].sort((a,b)=>a.estado.localeCompare(b.estado)));
    }
    expect((await request(app).get('/api/admin/dashboard?fecha=2026-02-31').set(auth(admin))).status).toBe(422);
    expect((await request(app).get('/api/admin/reservas?fecha=fecha-invalida').set(auth(admin))).status).toBe(422);
    expect((await request(app).get('/api/admin/dashboard').set(auth(staff))).status).toBe(403);
  });
  it('las actualizaciones del panel no consumen los límites de ingreso y pago',async()=>{
    for(let i=0;i<35;i++) {
      expect((await request(app).get('/api/pedidos').set(auth(staff))).status).toBe(200);
      expect((await request(app).get('/api/reservas/TB-0142').set(auth())).status).toBe(200);
    }
    expect((await request(app).get('/api/admin/mesas').set(auth(admin))).status).toBe(200);
  });
  it('guarda la mesa en PostgreSQL y devuelve sus valores al volver a consultar',async()=>{
    const original=(await query('SELECT * FROM terra_brasa.mesa WHERE id_mesa=2')).rows[0];
    try {
      const changed={capacidad:5,ubicacion:'Terraza',estado:'No disponible'};
      expect((await request(app).patch('/api/admin/mesas/2').set(auth(admin)).send(changed)).status).toBe(200);
      expect((await query('SELECT capacidad,ubicacion,estado FROM terra_brasa.mesa WHERE id_mesa=2')).rows[0]).toEqual(changed);
      const list=await request(app).get('/api/admin/mesas').set(auth(admin));
      expect(list.body.mesas.find((m:any)=>m.id_mesa===2)).toMatchObject(changed);
    } finally {
      await query('UPDATE terra_brasa.mesa SET capacidad=$1,ubicacion=$2,estado=$3 WHERE id_mesa=2',[original.capacidad,original.ubicacion,original.estado]);
    }
  });
  it('cocina encuentra reservas futuras y conserva el estado después de otra consulta',async()=>{
    const list=await request(app).get('/api/pedidos').set(auth(staff));
    const pedido=list.body.pedidos.find((p:any)=>p.estado==='Registrado'&&p.fecha_reserva===day());
    expect(pedido).toBeDefined();
    const update=await request(app).patch('/api/pedidos/'+pedido.id_pedido+'/estado').set(auth(staff)).send({estado:'En preparación'});
    expect(update.status).toBe(200);
    expect((await query('SELECT estado FROM terra_brasa.pedido WHERE id_pedido=$1',[pedido.id_pedido])).rows[0].estado).toBe('En preparación');
    const reload=await request(app).get('/api/pedidos').set(auth(staff));
    expect(reload.body.pedidos.find((p:any)=>p.id_pedido===pedido.id_pedido).estado).toBe('En preparación');
    const detail=await request(app).get('/api/reservas/'+pedido.codigo_reserva).set(auth(admin));
    expect(detail.body.reserva.estado_pedido).toBe('En preparación');
    expect((await request(app).patch('/api/pedidos/'+pedido.id_pedido+'/estado').set(auth()).send({estado:'Entregado'})).status).toBe(403);
  });
});
