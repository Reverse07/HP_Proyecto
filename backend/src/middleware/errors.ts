import { randomUUID } from 'node:crypto';
import type { ErrorRequestHandler } from 'express';

export function publicError(error:any):{status:number;code:string;message:string} {
  const codes=[error?.code,...(Array.isArray(error?.errors)?error.errors.map((e:any)=>e.code):[])];
  if(codes.some(code=>['ECONNREFUSED','ECONNRESET','ENOTFOUND','EHOSTUNREACH','ETIMEDOUT','57P01','57P02','57P03','53300','08001','08006'].includes(code))||/connection.*(timeout|terminated)|timeout.*connect/i.test(error?.message||''))return {status:503,code:'BASE_NO_DISPONIBLE',message:'No hay conexión con la base de datos. Abre Docker Desktop y ejecuta npm.cmd run db:up. Luego vuelve a intentar.'};
  if(codes.some(code=>['28P01','28000','3D000','42P01','3F000','42703'].includes(code)))return {status:503,code:'BASE_NO_CONFIGURADA',message:'La base de datos no está lista o su configuración no coincide. Revisa la conexión y la inicialización del proyecto.'};
  if(error?.code==='23503')return {status:422,code:'REFERENCIA_INVALIDA',message:'La categoría o el registro seleccionado ya no existe. Actualiza los datos y vuelve a elegirlo.'};
  if(error?.code==='23505')return {status:409,code:'REGISTRO_DUPLICADO',message:error.constraint==='cliente_correo_key'?'El correo ya está registrado. Inicia sesión o usa otro correo.':'El registro ya existe. Actualiza los datos antes de volver a guardarlo.'};
  if(['23514','23502','22001','22003','22P02','22007','22008'].includes(error?.code))return {status:422,code:'DATOS_INVALIDOS',message:'Revisa los datos ingresados: hay un valor vacío, fuera del rango permitido o con formato inválido.'};
  const status=Number(error?.status);
  if(status===400)return {status,code:'JSON_INVALIDO',message:'La solicitud contiene datos con formato inválido.'};
  if(status===413)return {status,code:'SOLICITUD_MUY_GRANDE',message:'La solicitud supera el tamaño permitido. Reduce la cantidad de información.'};
  if(status>=400&&status<500)return {status,code:error?.publicCode||'SOLICITUD_INVALIDA',message:error?.message||'Revisa la solicitud.'};
  return {status:500,code:'ERROR_INTERNO',message:'Ocurrió un problema inesperado. Conserva el código de referencia y comunícalo para revisar la operación.'};
}

export const errorHandler:ErrorRequestHandler=(error,req,res,_next)=>{
  const result=publicError(error),reference=randomUUID();
  if(result.status>=500)console.error('Fallo de operación',{referencia:reference,metodo:req.method,ruta:req.path,codigo:error?.code||'SIN_CODIGO',tipo:error?.name||'Error'});
  res.status(result.status).json({error:{code:result.code,message:result.message,reference,...(error?.fields?{fields:error.fields}:{})}});
};
