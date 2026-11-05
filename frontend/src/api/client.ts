export class ApiError extends Error {
  constructor(public status:number, message:string, public fields:Record<string,string[]>={},public code='',public reference='') { super(message); }
}
const base = (import.meta as ImportMeta & {env:Record<string,string>}).env.VITE_API_URL || 'http://localhost:4000/api';
export async function api<T=any>(path:string,method='GET',body?:unknown):Promise<T> {
  let response:Response;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  let data:any;
  try {
    response=await fetch(`${base}${path}`,{method,signal:controller.signal,headers:{'Content-Type':'application/json',...(sessionStorage.getItem('tb-token')?{Authorization:`Bearer ${sessionStorage.getItem('tb-token')}`}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    try{data=await response.json();}catch(error){if(controller.signal.aborted)throw error;throw new ApiError(response.status,'El servidor devolvió una respuesta inválida. Comprueba que el backend esté encendido y vuelve a consultar.');}
  } catch(error) {
    if(error instanceof ApiError)throw error;
    throw new ApiError(0,controller.signal.aborted?'El servidor tardó demasiado en responder. Consulta tus reservas o actualiza el panel antes de repetir una operación.':'No pudimos conectar con el servidor. Comprueba que el backend esté encendido.');
  }finally{clearTimeout(timer);}
  if(!response.ok){const detail=data?.error;const fallback=response.status===401?'Tu sesión venció. Vuelve a iniciar sesión.':response.status===503?'El servicio no está disponible. Comprueba Docker Desktop y la base de datos.':'No se pudo completar la solicitud. Actualiza los datos y vuelve a intentar.';throw new ApiError(response.status,(detail?.message||fallback)+(detail?.reference?` Referencia: ${detail.reference}`:''),detail?.fields,detail?.code,detail?.reference);}
  return data;
}
export const money=(value:number|string)=>`S/ ${Number(value).toFixed(2)}`;
