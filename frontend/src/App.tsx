import { NavLink,Link,Routes,Route,Navigate,useLocation,useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useStore } from './state/store';
import { Home,Auth } from './pages/Public';
import { Reserve,Menu,Checkout,Confirmation,MyReservations } from './pages/Reservation';
import { Panel } from './pages/Panel';
const workspace=(role:string)=>role==='administrador'?'/admin':role==='personal'?'/cocina':'/';
function PanelEntry(){const {user}=useStore();return <Navigate to={user?workspace(user.rol):'/login'} replace/>;}
function Protected({children,role}:{children:ReactNode;role?:string}) {
  const {user,ready,sessionError}=useStore();const location=useLocation();
  if(!ready) return <p>Cargando tu sesión…</p>;
  if(sessionError)return null;
  if(!user) return <Navigate to={`/login?volver=${encodeURIComponent(location.pathname+location.search)}`} replace/>;
  if(role&&user.rol!==role) return <Navigate to={workspace(user.rol)} replace/>;
  return <>{children}</>;
}
export function App() {
  const {user,logout,sessionError,retrySession}=useStore();const navigate=useNavigate();
  return <div className={user&&user.rol!=='cliente'?'app-shell staff-app':'app-shell guest-app'}><a className="skip" href="#contenido">Ir al contenido</a><header><Link className="brand" to="/">Terra <em>&</em> Brasa<span>COCINA AL FUEGO · LIMA</span></Link><nav aria-label="Navegación principal">{!user||user.rol==='cliente'?<><NavLink to="/">Inicio</NavLink><NavLink to="/reservar">Reservar</NavLink><NavLink to="/menu">Menú</NavLink>{user&&<NavLink to="/mis-reservas">Mis reservas</NavLink>}</>:<NavLink to={workspace(user.rol)}>{user.rol==='administrador'?'Administración':'Cocina'}</NavLink>}</nav><div className="session">{user?<><span>{user.nombres}</span><button className="link-button" onClick={()=>{logout();navigate('/');}}>Salir</button></>:<><Link to="/login">Iniciar sesión</Link><Link className="button small" to="/registro">Registrarse</Link></>}</div></header><main id="contenido">{sessionError&&<div className="panel"><p role="alert" className="alert">{sessionError}</p><button onClick={()=>void retrySession()}>Reintentar conexión</button></div>}<Routes><Route path="/" element={user&&user.rol!=='cliente'?<Navigate to={workspace(user.rol)} replace/>:<Home/>}/><Route path="/login" element={<Auth/>}/><Route path="/registro" element={<Auth register/>}/><Route path="/reservar" element={<Reserve/>}/><Route path="/menu" element={<Menu/>}/><Route path="/resumen" element={<Protected role="cliente"><Checkout/></Protected>}/><Route path="/reserva/:codigo" element={<Protected><Confirmation/></Protected>}/><Route path="/mis-reservas" element={<Protected role="cliente"><MyReservations/></Protected>}/><Route path="/admin" element={<Protected role="administrador"><Panel key="admin"/></Protected>}/><Route path="/cocina" element={<Protected role="personal"><Panel key="cocina"/></Protected>}/><Route path="/panel" element={<Protected><PanelEntry/></Protected>}/><Route path="*" element={<section><h1>Esta página no existe</h1><Link to="/">Volver al inicio</Link></section>}/></Routes></main><footer><span className="brand">Terra <em>&</em> Brasa</span><span>Av. Principal 123, Lima · 999 888 777</span><span>Hecho para compartir alrededor del fuego.</span></footer></div>;
}
