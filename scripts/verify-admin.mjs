import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config({path:fileURLToPath(new URL('../.env',import.meta.url)),quiet:true});
const base=process.env.VITE_API_URL||`http://localhost:${process.env.PORT||4000}/api`;
const db=new pg.Client({host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||5433),database:process.env.DB_NAME||'terra_brasa',user:process.env.DB_USER||'terra',password:process.env.DB_PASSWORD||'terra123',options:'-c timezone=America/Lima'});
const login=await fetch(`${base}/auth/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({correo:'admin@terrabrasa.pe',contrasena:'Admin123!'})});
assert.equal(login.status,200,'La cuenta demo de administrador debe poder ingresar');
const {token}=await login.json();
async function api(path){const r=await fetch(base+path,{headers:{Authorization:`Bearer ${token}`}});assert.equal(r.status,200,`Respuesta de ${path}`);return r.json();}
await db.connect();
try {
  const dates=(await db.query("SELECT (CURRENT_DATE+offset_days)::text AS fecha FROM unnest(ARRAY[-1,0,1]) offset_days")).rows;
  const checks=[];
  for(const {fecha} of dates){
    const data=await api('/admin/dashboard?fecha='+fecha);
    const expected=(await db.query("SELECT COUNT(*)::int AS reservas,COALESCE(SUM(numero_asistentes),0)::int AS personas,COUNT(*) FILTER(WHERE estado_reserva='Pendiente de pago')::int AS pendientes FROM terra_brasa.reserva WHERE fecha_reserva=$1 AND estado_reserva<>'Cancelada'",[fecha])).rows[0];
    const income=(await db.query("SELECT COALESCE(SUM(monto),0) AS total FROM terra_brasa.pago WHERE estado='Aprobado' AND fecha_pago::date=$1",[fecha])).rows[0];
    assert.equal(data.reservas_fecha,expected.reservas);assert.equal(data.comensales_fecha,expected.personas);assert.equal(data.pendientes_fecha,expected.pendientes);assert.equal(Number(data.ingresos_fecha),Number(income.total));
    const reservations=await api('/admin/reservas?fecha='+fecha);
    const codes=(await db.query('SELECT codigo_reserva FROM terra_brasa.reserva WHERE fecha_reserva=$1 ORDER BY codigo_reserva',[fecha])).rows.map(r=>r.codigo_reserva);
    assert.deepEqual(reservations.reservas.map(r=>r.codigo_reserva).sort(),codes);
    const series=(await db.query("SELECT fecha_reserva::text AS fecha,COUNT(*)::int AS cantidad FROM terra_brasa.reserva WHERE fecha_reserva BETWEEN $1::date-6 AND $1::date AND estado_reserva<>'Cancelada' GROUP BY fecha_reserva",[fecha])).rows;
    assert.equal(data.actividad.length,7);
    for(const d of data.actividad)assert.equal(d.cantidad,series.find(r=>r.fecha===d.fecha)?.cantidad??0);
    const mesas=(await db.query('SELECT * FROM terra_brasa.mesa ORDER BY numero_mesa')).rows;
    assert.deepEqual(data.mesas.map(m=>m.id_mesa),mesas.map(m=>m.id_mesa));
    assert.equal(data.mesas_ocupadas+data.mesas_libres+data.mesas_no_disponibles,mesas.length);
    checks.push({fecha,...expected,ingresos:Number(income.total),filas:codes.length,mesas:mesas.length});
  }
  const now=new Intl.DateTimeFormat('es-PE',{dateStyle:'long',timeStyle:'short',timeZone:'America/Lima'}).format(new Date());
  const report=`# Verificación del panel de administración\n\nEjecución: ${now} (America/Lima).\n\nSe consultó la API local con la cuenta de administrador y se comparó su respuesta con PostgreSQL de la aplicación, sin crear ni modificar reservas.\n\n| Fecha | Reservas vigentes | Comensales | Pendientes | Ingresos cobrados | Filas de agenda | Mesas |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: |\n${checks.map(c=>`| ${c.fecha} | ${c.reservas} | ${c.personas} | ${c.pendientes} | S/ ${c.ingresos.toFixed(2)} | ${c.filas} | ${c.mesas} |`).join('\n')}\n\nResultado: todos los valores coinciden. También coinciden los códigos de reserva de la agenda, las siete fechas del gráfico y los identificadores de las mesas.\n\nLas reservas y comensales se agrupan por fecha de visita. Los ingresos se agrupan por fecha de pago aprobado; el estado del salón corresponde al momento actual. La agenda incluye cancelaciones, que se excluyen de los indicadores de reservas vigentes. Un cero representa la ausencia de registros en ese filtro.\n\nPara repetir: \`node scripts/verify-admin.mjs\` con el backend y PostgreSQL encendidos. Requiere que la cuenta demo de administrador conserve sus credenciales.\n`;
  await writeFile(new URL('../docs/VERIFICACION_ADMIN.md',import.meta.url),report);
  console.log(JSON.stringify({resultado:'Coincide con PostgreSQL',comprobaciones:checks},null,2));
} finally {await db.end();}
