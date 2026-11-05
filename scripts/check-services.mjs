import { spawnSync } from 'node:child_process';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config({path:fileURLToPath(new URL('../.env',import.meta.url)),quiet:true});
const config={host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||5433),database:process.env.DB_NAME||'terra_brasa',user:process.env.DB_USER||'terra',password:process.env.DB_PASSWORD||'terra123',connectionTimeoutMillis:5000};
async function database(){const db=new pg.Client(config);try{await db.connect();const result=await db.query("SELECT to_regclass('terra_brasa.restaurante') IS NOT NULL AS lista");if(!result.rows[0].lista)throw new Error('ESQUEMA_PENDIENTE');if(!(await db.query('SELECT id_restaurante FROM terra_brasa.restaurante WHERE id_restaurante=1')).rowCount)throw new Error('ESQUEMA_PENDIENTE');}finally{await db.end().catch(()=>{});}}
function smtp(){return new Promise((resolve,reject)=>{const socket=connect({host:process.env.SMTP_HOST||'localhost',port:Number(process.env.SMTP_PORT||1025)});socket.setTimeout(3000);socket.once('connect',()=>{socket.destroy();resolve();});socket.once('error',reject);socket.once('timeout',()=>{socket.destroy();reject(new Error('SMTP_NO_DISPONIBLE'));});});}
try {
  const initial=await Promise.allSettled([database(),smtp()]);
  if(initial.some(r=>r.status==='rejected')){
    const docker=spawnSync('docker',['info','--format','{{.ServerVersion}}'],{stdio:'ignore',timeout:15000,windowsHide:true});
    if(docker.status!==0)throw new Error('DOCKER_APAGADO');
    console.log('Preparando PostgreSQL y MailHog, conservando los datos existentes…');
    const started=spawnSync('docker',['compose','up','-d','--wait','postgres','mailhog'],{cwd:fileURLToPath(new URL('..',import.meta.url)),stdio:'inherit',timeout:60000,windowsHide:true});
    if(started.status!==0)throw new Error('SERVICIOS_NO_DISPONIBLES');
    await database();await smtp();
  }
  console.log('PostgreSQL y correo disponibles. Iniciando la aplicación.');
}catch(error){
  const messages={DOCKER_APAGADO:'Abre Docker Desktop y espera a que termine de iniciar. Luego ejecuta npm.cmd run dev.',ESQUEMA_PENDIENTE:'La base de datos todavía no tiene el esquema del proyecto. Revisa la sección de inicialización del README antes de cargar datos.',SERVICIOS_NO_DISPONIBLES:'No se pudieron iniciar PostgreSQL y MailHog. Revisa Docker Desktop y ejecuta npm.cmd run db:up.'};
  console.error('No se iniciará la web con servicios incompletos. '+(messages[error.message]||'Revisa DB_HOST, DB_PORT, DB_NAME y las credenciales de .env, además de PostgreSQL y MailHog.'));
  process.exitCode=1;
}
