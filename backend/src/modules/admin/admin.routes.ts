import { Router } from 'express';
import { z } from 'zod';
import { pool, query } from '../../db/pool.js';
import { requireAuth,requireRole,requireUserFromDb } from '../../middleware/auth.js';
import { confirmByEmail,expireReservations } from '../../services/reservations.js';
import { getLimaDateString } from '../../lib/date.js';
import { isValidDate } from '../../lib/date.js';
const router=Router();
router.use(requireAuth,requireUserFromDb,requireRole('administrador'));
const dish=z.object({nombre:z.string().trim().min(2).max(100),descripcion:z.string().max(200).default(''),precio:z.number().positive().max(999999),id_categoria:z.number().int().positive(),ingredientes:z.string().max(250).default(''),permite_coccion:z.boolean(),disponibilidad:z.boolean(),estado:z.enum(['Activo','Inactivo']).default('Activo')});
function validate<T>(schema:z.ZodType<T>,body:unknown):T { const parsed=schema.safeParse(body); if(!parsed.success){const labels:Record<string,string>={nombre:'nombre',descripcion:'descripción',precio:'precio',id_categoria:'categoría',ingredientes:'ingredientes',permite_coccion:'cocción',disponibilidad:'disponibilidad',capacidad:'capacidad',ubicacion:'ubicación',estado:'estado',platillos:'platillos'};throw Object.assign(new Error('Revisa los campos: '+[...new Set(parsed.error.issues.map(i=>labels[String(i.path[0])]||'datos obligatorios'))].join(', ')),{status:422,fields:parsed.error.flatten().fieldErrors});} return parsed.data; }
router.param('id',(req,_res,next,value)=>{if(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)<1||Number(value)>2147483647)return next(Object.assign(new Error('El identificador del registro no es válido.'),{status:422}));next();});
async function validateCategory(id:number){if(!(await query('SELECT 1 FROM terra_brasa.categoria WHERE id_categoria=$1',[id])).rowCount)throw Object.assign(new Error('La categoría seleccionada ya no existe. Actualiza el catálogo y vuelve a elegirla.'),{status:422,fields:{id_categoria:['Selecciona una categoría existente.']}});}
router.get('/mesas',async(_req,res)=>res.json({mesas:(await query('SELECT * FROM terra_brasa.mesa ORDER BY id_mesa')).rows}));
router.patch('/mesas/:id',async(req,res)=>{
  const d=validate(z.object({estado:z.enum(['Disponible','No disponible']),capacidad:z.number().int().min(1).max(30),ubicacion:z.string().min(1).max(50)}).partial().refine(d=>Object.keys(d).length>0),req.body);
  const r=await query('UPDATE terra_brasa.mesa SET estado=COALESCE($1,estado),capacidad=COALESCE($2,capacidad),ubicacion=COALESCE($3,ubicacion) WHERE id_mesa=$4 RETURNING *',[d.estado,d.capacidad,d.ubicacion,req.params.id]);
  return res.status(r.rowCount?200:404).json(r.rowCount?{mesa:r.rows[0]}:{error:{message:'Mesa no encontrada'}});
});
router.get('/platillos',async(_req,res)=>res.json({platillos:(await query('SELECT * FROM terra_brasa.platillo ORDER BY id_platillo')).rows,categorias:(await query('SELECT * FROM terra_brasa.categoria ORDER BY id_categoria')).rows}));
router.post('/platillos',async(req,res)=>{
  const d=validate(dish,req.body);
  await validateCategory(d.id_categoria);
  const r=await query('INSERT INTO terra_brasa.platillo(nombre,descripcion,precio,id_categoria,ingredientes,permite_coccion,disponibilidad,estado) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[d.nombre,d.descripcion,d.precio,d.id_categoria,d.ingredientes,d.permite_coccion,d.disponibilidad,d.estado]);
  return res.status(201).json({platillo:r.rows[0]});
});
router.put('/platillos/:id',async(req,res)=>{
  const d=validate(dish,req.body);
  await validateCategory(d.id_categoria);
  const r=await query('UPDATE terra_brasa.platillo SET nombre=$1,descripcion=$2,precio=$3,id_categoria=$4,ingredientes=$5,permite_coccion=$6,disponibilidad=$7,estado=$8 WHERE id_platillo=$9 RETURNING *',[d.nombre,d.descripcion,d.precio,d.id_categoria,d.ingredientes,d.permite_coccion,d.disponibilidad,d.estado,req.params.id]);
  return res.status(r.rowCount?200:404).json(r.rowCount?{platillo:r.rows[0]}:{error:{message:'Platillo no encontrado. Actualiza el catálogo.'}});
});
router.patch('/platillos/:id/disponibilidad',async(req,res)=>{
  const d=validate(z.object({disponibilidad:z.boolean()}),req.body);
  const r=await query('UPDATE terra_brasa.platillo SET disponibilidad=$1 WHERE id_platillo=$2 RETURNING *',[d.disponibilidad,req.params.id]);
  return res.status(r.rowCount?200:404).json(r.rowCount?{platillo:r.rows[0]}:{error:{message:'Platillo no encontrado. Actualiza el catálogo.'}});
});
router.delete('/platillos/:id',async(req,res)=>{
  const r=await query("UPDATE terra_brasa.platillo SET estado='Inactivo',disponibilidad=false WHERE id_platillo=$1 RETURNING id_platillo",[req.params.id]);
  return res.status(r.rowCount?200:404).json(r.rowCount?{ok:true}:{error:{message:'Platillo no encontrado. Actualiza el catálogo.'}});
});
router.put('/menu/:fecha',async(req,res)=>{
  const d=validate(z.object({platillos:z.array(z.number().int().positive()).max(100)}),req.body);
  if(!isValidDate(String(req.params.fecha))) return res.status(422).json({error:{message:'Fecha inválida'}});
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[req.params.fecha]);
    const selected=[...new Set(d.platillos)];
    const valid=await client.query("SELECT id_platillo FROM terra_brasa.platillo WHERE id_platillo=ANY($1::int[]) AND estado='Activo' FOR SHARE",[selected]);
    if(valid.rowCount!==selected.length)throw Object.assign(new Error('La carta incluye platillos retirados o inexistentes. Actualiza el catálogo antes de publicar.'),{status:422});
    let id=(await client.query('SELECT id_menu FROM terra_brasa.menu_diario WHERE fecha=$1 AND id_restaurante=1 FOR UPDATE',[req.params.fecha])).rows[0]?.id_menu;
    if(!id) id=(await client.query("INSERT INTO terra_brasa.menu_diario(id_restaurante,fecha,nombre,descripcion) VALUES(1,$1,'Carta del día','Carta del restaurante') RETURNING id_menu",[req.params.fecha])).rows[0].id_menu;
    await client.query('DELETE FROM terra_brasa.menu_platillo WHERE id_menu=$1',[id]);
    for(const p of new Set(d.platillos)) await client.query('INSERT INTO terra_brasa.menu_platillo(id_menu,id_platillo) VALUES($1,$2)',[id,p]);
    await client.query('COMMIT'); return res.json({ok:true});
  } catch(e) {await client.query('ROLLBACK');throw e;} finally {client.release();}
});
router.get('/reservas',async(req,res)=>{
  if(req.query.fecha!==undefined&&!isValidDate(String(req.query.fecha)))return res.status(422).json({error:{message:'Fecha inválida'}});
  const r=await query(`SELECT r.*,m.numero_mesa,c.nombres,c.correo,p.total,(SELECT estado FROM terra_brasa.confirmacion_email e WHERE e.id_reserva=r.id_reserva ORDER BY id_confirmacion DESC LIMIT 1) AS estado_correo FROM terra_brasa.reserva r JOIN terra_brasa.mesa m USING(id_mesa) JOIN terra_brasa.cliente c USING(id_cliente) JOIN terra_brasa.pedido p USING(id_reserva) WHERE ($1::date IS NULL OR fecha_reserva=$1::date) AND ($2::text IS NULL OR estado_reserva=$2) ORDER BY fecha_reserva,hora_reserva`,[req.query.fecha||null,req.query.estado||null]);
  return res.json({reservas:r.rows});
});
router.post('/reservas/:codigo/reenviar-correo',async(req,res)=>{
  const r=(await query('SELECT estado_reserva FROM terra_brasa.reserva WHERE codigo_reserva=$1',[req.params.codigo])).rows[0];
  if(!r||!['Pagada','Confirmada'].includes(r.estado_reserva)) return res.status(409).json({error:{message:'La reserva debe tener un pago aprobado'}});
  return res.json({estado:await confirmByEmail(String(req.params.codigo))});
});
router.get('/dashboard',async(req,res)=>{
  const fecha=req.query.fecha===undefined?getLimaDateString(new Date()):String(req.query.fecha);
  if(!isValidDate(fecha))return res.status(422).json({error:{message:'Fecha inválida'}});
  await expireReservations();
  const client=await pool.connect();
  try {
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const counts=(await client.query(`SELECT
      (SELECT COUNT(*)::int FROM terra_brasa.reserva WHERE fecha_reserva=$1 AND estado_reserva<>'Cancelada') AS reservas_fecha,
      (SELECT COALESCE(SUM(numero_asistentes),0)::int FROM terra_brasa.reserva WHERE fecha_reserva=$1 AND estado_reserva<>'Cancelada') AS comensales_fecha,
      (SELECT COALESCE(SUM(monto),0) FROM terra_brasa.pago WHERE estado='Aprobado' AND fecha_pago::date=$1) AS ingresos_fecha,
      (SELECT COUNT(*)::int FROM terra_brasa.reserva WHERE fecha_reserva=$1 AND estado_reserva='Pendiente de pago') AS pendientes_fecha`,[fecha])).rows[0];
    const mesas=(await client.query(`SELECT m.*, CASE WHEN m.estado='No disponible' THEN 'no disponible'
      WHEN EXISTS(SELECT 1 FROM terra_brasa.reserva r WHERE r.id_mesa=m.id_mesa AND fecha_reserva=CURRENT_DATE AND estado_reserva<>'Cancelada' AND LOCALTIME>=hora_reserva AND LOCALTIME<hora_reserva+INTERVAL '2 hours') THEN 'ocupada' ELSE 'libre' END AS situacion
      FROM terra_brasa.mesa m ORDER BY numero_mesa`)).rows;
    const pedidos=(await client.query(`SELECT p.estado,COUNT(*)::int AS cantidad FROM terra_brasa.pedido p JOIN terra_brasa.reserva r USING(id_reserva) WHERE r.fecha_reserva=$1 AND r.estado_reserva IN ('Pagada','Confirmada') GROUP BY p.estado`,[fecha])).rows;
    const actividad=(await client.query(`SELECT d::date AS fecha,COUNT(r.id_reserva)::int AS cantidad FROM generate_series($1::date-6,$1::date,INTERVAL '1 day') d LEFT JOIN terra_brasa.reserva r ON r.fecha_reserva=d::date AND r.estado_reserva<>'Cancelada' GROUP BY d ORDER BY d`,[fecha])).rows;
    const proximas=(await client.query(`SELECT r.codigo_reserva,r.fecha_reserva,r.hora_reserva,r.numero_asistentes,c.nombres,m.numero_mesa FROM terra_brasa.reserva r JOIN terra_brasa.cliente c USING(id_cliente) JOIN terra_brasa.mesa m USING(id_mesa) WHERE (r.fecha_reserva+r.hora_reserva)>=LOCALTIMESTAMP AND r.estado_reserva<>'Cancelada' ORDER BY fecha_reserva,hora_reserva LIMIT 5`)).rows;
    await client.query('COMMIT');
    return res.json({fecha,actualizado_en:new Date().toISOString(),...counts,mesas_ocupadas:mesas.filter(m=>m.situacion==='ocupada').length,mesas_libres:mesas.filter(m=>m.situacion==='libre').length,mesas_no_disponibles:mesas.filter(m=>m.situacion==='no disponible').length,mesas,pedidos,actividad,proximas});
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
});
export default router;
