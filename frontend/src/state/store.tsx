import { createContext,useContext,useState,useEffect,useRef,type ReactNode } from 'react';
import { api,ApiError } from '../api/client';
export type User={id_cliente:number;nombres:string;correo:string;rol:'cliente'|'administrador'|'personal'};
export type Item={id_platillo:number;cantidad:number;termino_coccion?:string;observaciones?:string;nombre:string;precio:number};
export type Preference={nombre:string;descripcion?:string};
export type Draft={fecha:string;hora:string;asistentes:number;id_mesa:number;numero_mesa:number;capacidad:number;items:Item[];alergias:Preference[];restricciones:Preference[];sin_restricciones:boolean};
export function today() {return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
export function tomorrow() {const d=new Date(`${today()}T12:00:00-05:00`); d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);}
export const emptyDraft=():Draft=>({fecha:tomorrow(),hora:'',asistentes:2,id_mesa:0,numero_mesa:0,capacidad:0,items:[],alergias:[],restricciones:[],sin_restricciones:true});
function storedDraft():Draft {
  try {
    const draft:Draft = {...emptyDraft(),...JSON.parse(sessionStorage.getItem('tb-draft')||'{}')};
    // Los borradores anteriores asignaban la misma cocción a toda la cantidad.
    draft.items = draft.items.flatMap(item=>Array.from({length:Math.min(20,item.cantidad)},()=>({...item,cantidad:1})));
    return draft;
  } catch {return emptyDraft();}
}
const Context=createContext<any>(null);
export function Store({children}:{children:ReactNode}) {
  const [user,setUser]=useState<User|null>(null),[ready,setReady]=useState(false),[draft,setDraft]=useState<Draft>(storedDraft);
  const [sessionError,setSessionError]=useState('');
  const sessionRequest=useRef(0);
  useEffect(()=>{sessionStorage.setItem('tb-draft',JSON.stringify(draft));},[draft]);
  async function retrySession(){const id=++sessionRequest.current;setSessionError('');setReady(false);if(!sessionStorage.getItem('tb-token')){setReady(true);return;}try{const data=await api('/auth/me');if(id===sessionRequest.current)setUser(data.user);}catch(error){if(id!==sessionRequest.current)return;if(error instanceof ApiError&&error.status===401){sessionStorage.removeItem('tb-token');setUser(null);}else setSessionError((error as Error).message);}finally{if(id===sessionRequest.current)setReady(true);}}
  useEffect(()=>{void retrySession();return()=>{sessionRequest.current++;};},[]);
  function login(data:{user:User;token:string}) {sessionRequest.current++;sessionStorage.setItem('tb-token',data.token);setUser(data.user);setSessionError('');setReady(true);}
  function logout(){sessionRequest.current++;sessionStorage.removeItem('tb-token');setUser(null);setSessionError('');setReady(true);}
  function update(patch:Partial<Draft>) {setDraft(d=>({...d,...patch}));}
  return <Context.Provider value={{user,ready,sessionError,retrySession,draft,update,login,logout,reset:()=>setDraft(emptyDraft())}}>{children}</Context.Provider>;
}
export const useStore=()=>useContext(Context) as {user:User|null;ready:boolean;sessionError:string;retrySession:()=>Promise<void>;draft:Draft;update:(p:Partial<Draft>)=>void;login:(d:{user:User;token:string})=>void;logout:()=>void;reset:()=>void};
