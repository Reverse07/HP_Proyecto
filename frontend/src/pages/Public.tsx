import { useState,type FormEvent } from 'react';
import { Link,useNavigate,useSearchParams } from 'react-router-dom';
import { api,ApiError } from '../api/client';
import { useStore } from '../state/store';
import { Feedback } from '../components/atoms/Feedback';
import { Landing } from './Landing';
export function Home() {return <Landing/>;}
export function Auth({register=false}:{register?:boolean}) {
  const {login}=useStore(),navigate=useNavigate();const [params]=useSearchParams();
  const back=params.get('volver')||'/reservar',safeBack=back.startsWith('/')&&!back.startsWith('//')?back:'/reservar';
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[fields,setFields]=useState<Record<string,string[]>>({});
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();setError('');setFields({});const data=Object.fromEntries(new FormData(e.currentTarget));
    if(register&&!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(String(data.contrasena))) {setFields({contrasena:['Usa al menos 8 caracteres con mayúscula, minúscula y número.']});return;}
    setBusy(true);try{const result=await api(`/auth/${register?'register':'login'}`,'POST',data);login(result);navigate(result.user.rol==='administrador'?'/admin':result.user.rol==='personal'?'/cocina':safeBack);}catch(e){setError((e as Error).message);if(e instanceof ApiError)setFields(e.fields);}finally{setBusy(false);}
  }
  return <section className="auth-layout"><div><p className="eyebrow">TU PRÓXIMA BUENA MESA</p><h1>{register?'Hazte un lugar.':'Qué bueno verte.'}</h1><p className="lead">Inicia tu experiencia en Terra & Brasa. Tu pedido se conserva mientras ingresas.</p><p className="muted">Reserva con al menos un día de anticipación.</p></div><form className="panel" onSubmit={submit}><h2>{register?'Crear una cuenta':'Iniciar sesión'}</h2>{(register?['nombres','apellidos','correo','telefono','contrasena']:['correo','contrasena']).map(name=><label key={name}>{({nombres:'Nombres',apellidos:'Apellidos',correo:'Correo electrónico',telefono:'Celular (opcional)',contrasena:'Contraseña'} as Record<string,string>)[name]}<input name={name} type={name==='contrasena'?'password':name==='correo'?'email':name==='telefono'?'tel':'text'} required={name!=='telefono'} minLength={name==='contrasena'&&register?8:undefined} pattern={name==='telefono'?'[0-9]{9}':undefined} autoComplete={name==='contrasena'?(register?'new-password':'current-password'):name==='correo'?'email':undefined}/>{fields[name]&&<small className="field-error">{fields[name].join(' ')}</small>}</label>)}<Feedback error={error}/><button disabled={busy}>{busy?'Un momento…':register?'Crear cuenta':'Ingresar →'}</button><p>{register?'¿Ya tienes una cuenta?':'¿Primera vez por aquí?'} <Link to={`${register?'/login':'/registro'}?volver=${encodeURIComponent(safeBack)}`}>{register?'Iniciar sesión':'Registrarte'}</Link></p></form></section>;
}
