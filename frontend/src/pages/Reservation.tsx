import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError, money } from '../api/client';
import { useStore, today, tomorrow, type Item } from '../state/store';
import { Feedback } from '../components/atoms/Feedback';
import { TableMap, type Table } from '../components/molecules/TableMap';
import { Receipt, type ReceiptData } from '../components/organisms/Receipt';

type Slot = {hora:string; mesas_libres:number};
type Dish = {id:number; nombre:string; precio:number; categoria:string; descripcion:string; ingredientes:string; disponibilidad:boolean; permite_coccion:boolean};
type Reservation = ReceiptData & {
  codigo_reserva:string; estado_reserva:string; fecha_reserva:string; hora_reserva:string;
  numero_asistentes:number; vence_pago_iso:string; creado_iso:string; estado_correo?:string; metodo_pago?:string;
};
type ListedReservation = Reservation & {id_pedido:number|null; puede_cancelar:boolean};

function Progress({step, solo = false}:{step:number; solo?:boolean}) {
  const steps = ['Fecha y mesa', ...(solo ? [] : ['Pedido opcional']), solo ? 'Resumen' : 'Resumen y pago', 'Confirmación'];
  const current = solo && step > 1 ? step - 1 : step;
  return <div className="progress" aria-label={`Paso ${current} de ${steps.length}`}>
    {steps.map((label, index)=><span key={label} aria-current={index + 1 === current ? 'step' : undefined}
      className={index + 1 === current ? 'current' : index + 1 < current ? 'done' : ''}>0{index + 1} <b>{label}</b></span>)}
  </div>;
}

export function Reserve() {
  const {draft,update} = useStore();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [tables,setTables] = useState<Table[]>([]);
  const [slots,setSlots] = useState<Slot[]>([]);
  const [slotError,setSlotError] = useState('');
  const [tableError,setTableError] = useState('');
  const [loadingSlots,setLoadingSlots] = useState(false);
  const [loadingTables,setLoadingTables] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const validDate = draft.fecha > today();

  useEffect(()=>{
    let active = true;
    setSlots([]);
    setSlotError('');
    setLoadingSlots(validDate);
    if (!validDate) return;
    api<{slots:Slot[]}>(`/disponibilidad/horarios?fecha=${draft.fecha}&asistentes=${draft.asistentes}`)
      .then(data=>{if(active)setSlots(data.slots);})
      .catch(error=>{if(active)setSlotError(error.message);})
      .finally(()=>{if(active)setLoadingSlots(false);});
    return ()=>{active=false;};
  },[draft.fecha,draft.asistentes,validDate,refresh]);

  useEffect(()=>{
    let active = true;
    setTables([]);
    setTableError('');
    setLoadingTables(Boolean(draft.hora && validDate));
    if (!draft.hora || !validDate) return;
    api<{mesas:Table[]}>(`/disponibilidad/mesas?fecha=${draft.fecha}&hora=${draft.hora}&asistentes=${draft.asistentes}`)
      .then(data=>{if(active)setTables(data.mesas);})
      .catch(error=>{if(active)setTableError(error.message);})
      .finally(()=>{if(active)setLoadingTables(false);});
    return ()=>{active=false;};
  },[draft.fecha,draft.hora,draft.asistentes,validDate,refresh]);

  const suggested = tables.filter(table=>table.apta).sort((a,b)=>a.capacidad-b.capacidad || a.numero-b.numero)[0];
  const selected = tables.find(table=>table.id===draft.id_mesa && table.apta);
  const error = slotError || tableError;
  const loading = loadingSlots || loadingTables;
  const canContinue = selected && validDate && !loading && !tableError;

  return <section>
    <Progress step={1}/>
    <h1>Elige tu próxima <em>mesa.</em></h1>
    <p className="lead">Reserva tu lugar en el salón o la terraza. Puedes pedir tus platos aquí o cuando llegues.</p>
    {params.has('conflicto') && <p className="alert" role="alert">Otra reserva ocupó esa mesa. Elige otra. Tu pedido sigue guardado.</p>}
    <div className="booking-layout">
      <div>
        <div className="panel controls">
          <label>Fecha de tu visita
            <input type="date" min={tomorrow()} value={draft.fecha} required
              onChange={e=>update({fecha:e.target.value,id_mesa:0,hora:'',items:[]})}/>
            { !validDate && <small className="field-error">La reserva requiere al menos 1 día de anticipación</small> }
          </label>
          <label>Asistentes
            <input type="number" min="1" max="30" value={draft.asistentes}
              onChange={e=>update({asistentes:Math.max(1,Math.min(30,Math.trunc(Number(e.target.value)))),id_mesa:0})}/>
          </label>
          <fieldset>
            <legend>Hora de llegada</legend>
            <div className="chips">{slots.map(slot=><button key={slot.hora} className={draft.hora===slot.hora?'chip active':'chip'}
              aria-pressed={draft.hora===slot.hora} disabled={slot.mesas_libres===0 && draft.hora!==slot.hora}
              onClick={()=>update({hora:slot.hora,id_mesa:0})}>{slot.hora}
              <small>{slot.mesas_libres ? `${slot.mesas_libres} ${slot.mesas_libres===1?'mesa':'mesas'}` : 'Completo'}</small>
            </button>)}</div>
            {!loadingSlots && !slotError && slots.length===0 && validDate && <p>No hay horarios para esta fecha.</p>}
            <small>Tu mesa se reserva por dos horas desde la hora de llegada.</small>
          </fieldset>
        </div>
        <Feedback error={error} loading={loading}/>
        {error && <button className="secondary" onClick={()=>setRefresh(n=>n+1)}>Reintentar disponibilidad</button>}
        {draft.hora && validDate && tables.length>0 && <div className="panel">
          <h2>Encuentra tu lugar</h2>
          {suggested && <p className="muted">La mesa sugerida es la que mejor se ajusta al tamaño de tu grupo.</p>}
          <TableMap tables={tables} selected={selected?.id ?? 0} recommended={suggested?.id}
            onSelect={table=>update({id_mesa:table.id,numero_mesa:table.numero,capacidad:table.capacidad})}/>
          {!suggested && <p className="alert">No hay mesas para {draft.asistentes} personas en este horario. Revisa los horarios con mesas libres.</p>}
        </div>}
      </div>
      <aside className="panel sticky">
        <h2>Tu visita</h2>
        <dl>
          <div><dt>Fecha</dt><dd>{draft.fecha || 'Por elegir'}</dd></div>
          <div><dt>Hora</dt><dd>{draft.hora || 'Por elegir'}</dd></div>
          <div><dt>Personas</dt><dd>{draft.asistentes}</dd></div>
          <div><dt>Mesa</dt><dd>{selected ? `M${String(selected.numero).padStart(2,'0')} · ${selected.ubicacion}` : 'Por elegir'}</dd></div>
        </dl>
        <button className="full" disabled={!canContinue} onClick={()=>navigate('/resumen?solo=1')}>Reservar solo mesa →</button>
        <button className="secondary full" disabled={!canContinue} onClick={()=>navigate('/menu?pedido=1')}>Continuar al menú →</button>
      </aside>
    </div>
  </section>;
}

const allergies = ['Frutos secos','Gluten','Lácteos','Mariscos','Huevo','Soya'];
const restrictions = ['Vegetariano','Vegano','Sin lactosa','Sin gluten','Halal'];

function Preferences() {
  const {draft,update} = useStore();
  const [other,setOther] = useState({alergias:'',restricciones:''});
  function toggle(key:'alergias'|'restricciones',nombre:string) {
    const current = draft[key];
    if (current.some(pref=>pref.nombre===nombre)) {
      update({[key]:current.filter(pref=>pref.nombre!==nombre),sin_restricciones:false});
    } else if (current.length<20) {
      update({[key]:[...current,{nombre}],sin_restricciones:false});
    }
  }
  return <div className="panel">
    <h2>Alergias y restricciones</h2>
    <label className="check"><input type="checkbox" checked={draft.sin_restricciones}
      onChange={e=>update({sin_restricciones:e.target.checked,...(e.target.checked ? {alergias:[],restricciones:[]} : {})})}/>
      No tengo alergias ni restricciones
    </label>
    {(['alergias','restricciones'] as const).map(key=>{
      const options = key==='alergias'?allergies:restrictions;
      const selected = draft[key];
      return <fieldset key={key}>
        <legend>{key==='alergias'?'Alergias':'Restricciones alimentarias'}</legend>
        <div className="chips">{options.map(name=>{
          const active = selected.some(pref=>pref.nombre===name);
          return <button key={name} className={`chip ${active?'active':''}`} aria-pressed={active}
            disabled={!active && selected.length>=20} onClick={()=>toggle(key,name)}>{name}</button>;
        })}</div>
        <label>Otra {key==='alergias'?'alergia':'restricción'}
          <input value={other[key]} maxLength={80} onChange={e=>setOther({...other,[key]:e.target.value})}/>
        </label>
        <button className="secondary" disabled={!other[key].trim() || selected.length>=20} onClick={()=>{
          const name = other[key].trim();
          if (!selected.some(pref=>pref.nombre.toLowerCase()===name.toLowerCase())) toggle(key,name);
          setOther({...other,[key]:''});
        }}>Agregar {key==='alergias'?'alergia':'restricción'}</button>
        <div className="chips">{selected.filter(pref=>!options.includes(pref.nombre)).map(pref=>
          <button className="chip active" key={pref.nombre} onClick={()=>toggle(key,pref.nombre)}>{pref.nombre} ×</button>)}</div>
      </fieldset>;
    })}
  </div>;
}

function orderTotal(items:Item[]) {
  return items.reduce((sum,item)=>sum+Math.round(item.precio*100)*item.cantidad,0)/100;
}

export function Menu() {
  const {draft,update} = useStore();
  const [params] = useSearchParams();
  const ordering = params.has('pedido');
  const [date,setDate] = useState(today());
  const [dishes,setDishes] = useState<Dish[]>([]);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(false);
  const selectedDate = ordering ? draft.fecha : date;
  useEffect(()=>{
    let active = true;
    setDishes([]);
    setError('');
    setLoading(Boolean(selectedDate));
    if (!selectedDate) {
      setError('Selecciona la fecha de la carta.');
      return;
    }
    api<{platillos:Dish[]}>(`/menu?fecha=${selectedDate}`)
      .then(data=>{if(active)setDishes(data.platillos);})
      .catch(cause=>{if(active)setError(cause.message);})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[selectedDate]);

  function add(dish:Dish) {
    update({items:[...draft.items,{id_platillo:dish.id,nombre:dish.nombre,precio:dish.precio,cantidad:1}]});
  }
  function remove(index:number) {
    update({items:draft.items.filter((_,position)=>position!==index)});
  }
  function updatePortion(index:number,changes:Pick<Item,'termino_coccion'|'observaciones'>) {
    update({items:draft.items.map((item,position)=>position===index?{...item,...changes}:item)});
  }

  return <section>
    {ordering && <Progress step={2}/>}
    <h1>La carta <em>del día.</em></h1>
    {ordering ? <p className="lead">Si adelantas tu pedido, puedes personalizar cada porción.</p>
      : <label className="date-picker">Fecha de la carta<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>}
    <Feedback loading={loading} error={error}/>
    <div className="booking-layout">
      <div>
        {[...new Set(dishes.map(dish=>dish.categoria))].map(category=><div className="menu-category" key={category}>
          <h2>{category}</h2>
          {dishes.filter(dish=>dish.categoria===category).map(dish=>{
            const portions = draft.items.map((item,index)=>({item,index})).filter(({item})=>item.id_platillo===dish.id);
            return <article className="dish" key={dish.id}>
              <div className="dish-icon" aria-hidden="true">{category==='Bebidas'?'◒':category==='Postres'?'◇':'♨'}</div>
              <div className="dish-info">
                <h3>{dish.nombre} <strong>{money(dish.precio)}</strong></h3>
                <p>{dish.descripcion}</p><small>{dish.ingredientes}</small>
                {!dish.disponibilidad && <span className="badge">No disponible</span>}
                {dish.disponibilidad && ordering && <>
                  <div className="quantity">
                    <button aria-label={`Quitar ${dish.nombre}`} disabled={!portions.length}
                      onClick={()=>remove(portions[portions.length-1].index)}>−</button>
                    <span aria-live="polite">{portions.length}</span>
                    <button aria-label={`Agregar ${dish.nombre}`} disabled={portions.length>=20} onClick={()=>add(dish)}>+</button>
                  </div>
                  {portions.map(({item,index},number)=><fieldset className="portion-options" key={index}>
                    <legend>Porción {number+1}</legend>
                    {dish.permite_coccion && <label>Término de cocción
                      <select aria-label={`Cocción de ${dish.nombre}, porción ${number+1}`} value={item.termino_coccion||''}
                        onChange={e=>updatePortion(index,{termino_coccion:e.target.value||undefined})}>
                        <option value="">Sin preferencia</option>
                        {['Jugoso','Al punto','Tres cuartos','Bien cocido'].map(term=><option key={term}>{term}</option>)}
                      </select>
                    </label>}
                    <label>Indicación para cocina (opcional)
                      <input aria-label={`Indicación para ${dish.nombre}, porción ${number+1}`} maxLength={200}
                        placeholder="Por ejemplo, salsa aparte" value={item.observaciones||''}
                        onChange={e=>updatePortion(index,{observaciones:e.target.value})}/>
                    </label>
                  </fieldset>)}
                </>}
              </div>
            </article>;
          })}
        </div>)}
        {!loading && !error && !dishes.length && <p className="panel">Aún no hay carta publicada para esta fecha. Puedes seguir con tu reserva de mesa.</p>}
        {ordering && <Preferences/>}
      </div>
      <aside className="panel sticky">
        <h2>{ordering?'Tu pedido':'¿Ya tienes un plan?'}</h2>
        {ordering ? <>
          {draft.items.map((item,index)=><div className="cart-row" key={index}>
            <span>{item.nombre}{item.termino_coccion && <small>{item.termino_coccion}</small>}
              {item.observaciones && <small className="portion-note">{item.observaciones}</small>}</span><strong>{money(item.precio)}</strong>
            <button className="secondary small" aria-label={`Quitar porción ${index+1} de ${item.nombre} del pedido`}
              onClick={()=>remove(index)}>×</button>
          </div>)}
          {!draft.items.length && <p className="muted">Puedes reservar tu mesa y elegir tus platos en el restaurante.</p>}
          <div className="total"><span>Total estimado</span><strong>{money(orderTotal(draft.items))}</strong></div>
          <Link className="button full" to={draft.id_mesa?'/resumen':'/reservar'}>
            {!draft.id_mesa?'Elige una mesa →':draft.items.length?'Revisar pedido →':'Continuar sin platos →'}
          </Link>
          <Link to="/reservar">← Volver a las mesas</Link>
        </> : <><p>Elige tu mesa y prepara tu pedido antes de llegar.</p><Link className="button" to="/reservar">Reservar mesa →</Link></>}
      </aside>
    </div>
  </section>;
}

type PaymentMethod = 'Yape' | 'Tarjeta';

function PaymentForm({method,busy,total,onPay}:{method:PaymentMethod;busy:boolean;total:number;onPay:(event:FormEvent<HTMLFormElement>)=>void}) {
  const [demo,setDemo] = useState(0);
  return <form autoComplete="off" onSubmit={onPay}>
    <p className="muted">Usa datos de prueba para esta simulación.</p>
    <button className="secondary small" type="button" disabled={busy} onClick={()=>setDemo(count=>count+1)}>Completar con datos de prueba</button>
    <fieldset className="payment-fields" key={demo} disabled={busy}>
      {method==='Yape' ? <>
        <label>Celular<input name="celular" inputMode="numeric" required pattern="[0-9]{9}" maxLength={9}
          defaultValue={demo?'987654321':''} placeholder="987654321"/></label>
        <label>Código de aprobación<input name="codigo" inputMode="numeric" required pattern="[0-9]{6}" maxLength={6}
          defaultValue={demo?'123456':''} placeholder="123456"/></label>
        <small>Usa 000000 para simular un pago rechazado y probar el reintento.</small>
      </> : <>
        <label>Titular<input name="titular" required minLength={2} maxLength={100} defaultValue={demo?'Cliente de prueba':''}/></label>
        <label>Número de tarjeta<input name="numero" required pattern="[0-9 ]{12,23}" inputMode="numeric"
          defaultValue={demo?'4242 4242 4242 4242':''} placeholder="4242 4242 4242 4242"/></label>
        <div className="inline">
          <label>Vencimiento<input name="vencimiento" required pattern="(0[1-9]|1[0-2])/[0-9]{2}"
            defaultValue={demo?`12/${String(Number(today().slice(2,4))+1).padStart(2,'0')}`:''} placeholder="MM/AA"/></label>
          <label>CVV<input type="password" name="cvv" required pattern="[0-9]{3,4}" inputMode="numeric" maxLength={4} defaultValue={demo?'123':''}/></label>
        </div>
      </>}
    </fieldset>
    <button className="full" disabled={busy}>{busy?'Procesando…':`Pagar ${money(total)} →`}</button>
  </form>;
}

export function Checkout() {
  const {draft,reset,update} = useStore();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const code = params.get('codigo') || '';
  const solo = params.has('solo');
  const items = solo ? [] : draft.items;
  const previewTotal = orderTotal(items);
  const [reservation,setReservation] = useState<Reservation|null>(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [method,setMethod] = useState<PaymentMethod>();
  const [clock,setClock] = useState(Date.now());
  const [detailAttempt,setDetailAttempt] = useState(0);
  const pending = reservation?.estado_reserva==='Pendiente de pago';
  useEffect(()=>{
    let active = true;
    setError('');
    setMethod(undefined);
    setReservation(null);
    if (code) {
      api<{reserva:Reservation}>(`/reservas/${code}`).then(data=>{
        if(active){setReservation(data.reserva);setClock(Date.now());}
      }).catch(cause=>{if(active)setError(cause.message);});
    }
    return ()=>{active=false;};
  },[code,detailAttempt]);
  useEffect(()=>{
    if (!pending) return;
    const timer = window.setInterval(()=>setClock(Date.now()),1000);
    return ()=>window.clearInterval(timer);
  },[pending]);
  const expires = reservation?.vence_pago_iso ? Date.parse(reservation.vence_pago_iso) : Date.parse(reservation?.creado_iso||'')+30*60000;
  const remaining = Math.max(0,Math.ceil((expires-clock)/1000));

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const {reserva} = await api<{reserva:{codigo:string;estado:string}}>('/reservas','POST',{...draft,items});
      if (reserva.estado==='Pendiente de pago') {
        navigate(`/resumen?codigo=${reserva.codigo}`,{replace:true});
      } else {
        reset();
        navigate(`/reserva/${reserva.codigo}`,{replace:true});
      }
    } catch(cause) {
      if (cause instanceof ApiError && cause.status===409) {
        update({id_mesa:0});
        navigate('/reservar?conflicto=1');
      } else setError((cause as Error).message);
    } finally {setBusy(false);}
  }

  async function pay(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!method || !remaining) return;
    setError('');
    setBusy(true);
    const datos = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api(`/reservas/${code}/pago`,'POST',{metodo:method,datos});
      reset();
      navigate(`/reserva/${code}`,{replace:true});
    } catch(cause) {
      if (cause instanceof ApiError && cause.status===409) setDetailAttempt(n=>n+1);
      else setError((cause as Error).message);
    } finally {setBusy(false);}
  }

  if (!code && (!draft.id_mesa || !draft.hora || draft.fecha<=today())) {
    return <section><h1>Primero, elige tu mesa.</h1><Link className="button" to="/reservar">Ir al mapa →</Link></section>;
  }
  return <section>
    <Progress step={3} solo={solo}/>
    <h1>{code?'Pago de tu reserva':'Revisa tu reserva.'}</h1>
    <div className="booking-layout">
      {code ? reservation && <Receipt r={reservation}/> : <Receipt r={{...draft,items}}/>}
      <div className="panel">
        <Feedback error={error}/>
        {!code ? <>
          <h2>{previewTotal>0?'1. Confirma tu pedido':'Confirma tu mesa'}</h2>
          {previewTotal>0 ? <>
            <p>Al confirmar, apartaremos tu mesa por 30 minutos. El siguiente paso es elegir Yape o tarjeta y completar el pago simulado.</p>
            <button disabled={busy} onClick={confirm}>{busy?'Confirmando…':'Confirmar reserva →'}</button>
          </> : <>
            <p>{items.length?'Tu pedido no requiere pago anticipado.':'Tu mesa quedará confirmada y podrás pedir en el restaurante.'}</p>
            <button disabled={busy} onClick={confirm}>{busy?'Confirmando…':'Confirmar sin pagar →'}</button>
          </>}
          <div className="actions"><Link to="/reservar">← Cambiar mesa</Link><Link to="/menu?pedido=1">{solo?'Ver la carta':'Editar pedido'}</Link></div>
        </> : !reservation ? (error
          ? <button className="secondary" onClick={()=>setDetailAttempt(n=>n+1)}>Reintentar consulta de la reserva</button>
          : <Feedback loading/>)
        : !pending ? <>
          <h2>{reservation.estado_reserva}</h2>
          <Link to={`/reserva/${code}`}>Ver detalle de la reserva →</Link>
        </> : !remaining ? <>
          <h2>El tiempo de pago terminó</h2><p>Tu mesa se ha liberado. Puedes crear una nueva reserva.</p>
          <Link to="/reservar">Volver al mapa →</Link>
        </> : <>
          <p className="timer" role="timer">{Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')} para pagar</p>
          <fieldset>
            <legend><h2>2. Elige el método de pago</h2></legend>
            <div className="chips">{(['Yape','Tarjeta'] as const).map(value=><button key={value}
              className={`chip ${method===value?'active':''}`} aria-pressed={method===value} disabled={busy}
              onClick={()=>{if(method!==value){setMethod(value);setError('');}}}>{value}</button>)}</div>
          </fieldset>
          {method && <><h2>3. Completa el pago simulado</h2>
            <PaymentForm key={method} method={method} total={Number(reservation.total)} busy={busy || !remaining} onPay={pay}/></>}
          <p><Link to="/mis-reservas">Ir a mis reservas</Link></p>
        </>}
      </div>
    </div>
  </section>;
}

function downloadCalendar(reservation:Reservation) {
  const start = new Date(`${reservation.fecha_reserva}T${reservation.hora_reserva.slice(0,5)}:00-05:00`);
  const end = new Date(start.getTime()+2*3600000);
  const format = (date:Date)=>date.toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
  const contents = [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Terra y Brasa//Reservas//ES','BEGIN:VEVENT',
    `UID:${reservation.codigo_reserva}@terrabrasa.pe`,`DTSTAMP:${format(new Date())}`,
    `DTSTART:${format(start)}`,`DTEND:${format(end)}`,'SUMMARY:Reserva en Terra & Brasa',
    'LOCATION:Av. Principal 123\\, Lima',
    `DESCRIPTION:Reserva ${reservation.codigo_reserva} · Mesa ${reservation.numero_mesa} · ${reservation.numero_asistentes} personas`,
    'END:VEVENT','END:VCALENDAR','',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([contents],{type:'text/calendar;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${reservation.codigo_reserva}.ics`;
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function Confirmation() {
  const {codigo} = useParams();
  const [reservation,setReservation] = useState<Reservation|null>(null);
  const [error,setError] = useState('');
  useEffect(()=>{
    let active = true;
    setReservation(null);
    setError('');
    const load = ()=>api<{reserva:Reservation}>(`/reservas/${codigo}`).then(data=>{
      if(active){setReservation(data.reserva);setError('');}
    }).catch(cause=>{if(active)setError(cause.message);});
    void load();
    const timer = window.setInterval(()=>void load(),15000);
    window.addEventListener('focus',load);
    return ()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',load);};
  },[codigo]);
  const confirmed = reservation?.estado_reserva==='Confirmada' || reservation?.estado_reserva==='Pagada';

  return <section className="confirmation">
    <Progress step={4} solo={confirmed && !reservation.items?.length}/>
    <h1>{confirmed?'Tu mesa te espera.':'Tu reserva, al detalle.'}</h1>
    <Feedback error={error} loading={!reservation && !error}/>
    {reservation && <>
      <Receipt r={reservation}/>
      <div className="panel">
        {reservation.estado_reserva==='Pendiente de pago' ? <>
          <p>Pago pendiente.</p><Link className="button" to={`/resumen?codigo=${codigo}`}>Completar pago →</Link>
        </> : confirmed ? <>
          <p>{reservation.metodo_pago ? `Pago aprobado con ${reservation.metodo_pago}.` : 'Reserva sin pago anticipado.'}</p>
          <p>{reservation.estado_correo==='Enviado'?'Confirmación enviada a tu correo.':reservation.estado_correo==='Error'
            ?'El correo no se pudo enviar. Tu reserva está guardada y el administrador puede reenviarlo.'
            :'Confirmación por correo pendiente.'}</p>
        </> : <p>La reserva fue cancelada.</p>}
      </div>
      <div className="actions">
        <Link className="button" to="/mis-reservas">Ver mis reservas</Link>
        {confirmed && <button className="secondary" onClick={()=>downloadCalendar(reservation)}>Agregar al calendario</button>}
        <button className="secondary" onClick={()=>window.print()}>Imprimir comprobante</button>
        <Link to="/">Volver al inicio</Link>
      </div>
    </>}
  </section>;
}

export function MyReservations() {
  const [rows,setRows] = useState<ListedReservation[]>([]);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(true);
  const [canceling,setCanceling] = useState('');
  function load() {
    setError('');
    return api<{reservas:ListedReservation[]}>('/reservas/mias')
      .then(data=>setRows(data.reservas)).catch(cause=>setError(cause.message)).finally(()=>setLoading(false));
  }
  useEffect(()=>{void load();},[]);
  async function cancel(code:string) {
    if (!window.confirm('¿Quieres cancelar esta reserva y liberar la mesa?')) return;
    setCanceling(code);
    try {
      await api(`/reservas/${code}/cancelar`,'POST');
      await load();
    } catch(cause) {setError((cause as Error).message);}
    finally {setCanceling('');}
  }
  return <section>
    <h1>Mis <em>reservas.</em></h1>
    <Feedback error={error} loading={loading}/>
    {!loading && !error && !rows.length && <div className="panel"><h2>Tu primera mesa te espera.</h2>
      <Link className="button" to="/reservar">Hacer una reserva →</Link></div>}
    <div className="reservation-grid">{rows.map(row=><article className="panel" key={row.codigo_reserva}>
      <span className="badge">{row.estado_reserva}</span>
      <h2>{row.codigo_reserva}</h2>
      <p>{row.fecha_reserva} · {row.hora_reserva.slice(0,5)}</p>
      <p>Mesa {row.numero_mesa} · {row.numero_asistentes} personas</p>
      <strong>{row.id_pedido===null?'Solo mesa':money(row.total ?? 0)}</strong>
      <div className="actions">
        <Link to={`/reserva/${row.codigo_reserva}`}>Ver detalle →</Link>
        {row.puede_cancelar && <button className="link-button" disabled={canceling===row.codigo_reserva}
          onClick={()=>cancel(row.codigo_reserva)}>Cancelar</button>}
      </div>
    </article>)}</div>
  </section>;
}
