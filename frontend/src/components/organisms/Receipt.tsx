import { money } from '../../api/client';
import type { Preference } from '../../state/store';

export type ReceiptData = {
  fecha?:string;
  fecha_reserva?:string;
  hora?:string;
  hora_reserva?:string;
  codigo_reserva?:string;
  numero_mesa:number;
  capacidad:number;
  ubicacion?:string;
  asistentes?:number;
  numero_asistentes?:number;
  estado_reserva?:string;
  estado_pedido?:string|null;
  items?:{nombre:string;cantidad:number;termino_coccion?:string|null;observaciones?:string|null;precio?:number;subtotal?:number|string}[];
  alergias?:Preference[];
  restricciones?:Preference[];
  sin_restricciones?:boolean;
  total?:number|string;
};

export function Receipt({r}:{r:ReceiptData}) {
  const preferences=(list?:Preference[])=>list?.map(pref=>pref.nombre).join(', ')||'Ninguna';
  const items = r.items ?? [];
  const total = r.total ?? items.reduce((sum,item)=>sum+(item.precio ?? 0)*item.cantidad,0);
  return <article className="receipt">
    <div className="eyebrow">TERRA &amp; BRASA · TU RESERVA</div>
    <h2>{r.codigo_reserva || 'Detalle de tu visita'}</h2>
    <dl>
      <div><dt>Fecha y hora</dt><dd>{r.fecha_reserva || r.fecha} · {(r.hora_reserva || r.hora)?.slice(0,5)}</dd></div>
      <div><dt>Mesa</dt><dd>M{String(r.numero_mesa).padStart(2,'0')}{r.ubicacion && ` · ${r.ubicacion}`}</dd></div>
      <div><dt>Asistentes</dt><dd>{r.numero_asistentes || r.asistentes}</dd></div>
      {r.estado_reserva && <div><dt>Estado</dt><dd>{r.estado_reserva}</dd></div>}
      {r.estado_pedido && <div><dt>Estado del pedido</dt><dd>{r.estado_pedido}</dd></div>}
    </dl>
    <hr/>
    {items.length ? items.map((item,index)=><div className="receipt-item" key={index}>
      <span>{item.cantidad} × {item.nombre}{item.termino_coccion && <small>{item.termino_coccion}</small>}
        {item.observaciones && <small className="portion-note">{item.observaciones}</small>}</span>
      <strong>{money(item.subtotal ?? (item.precio ?? 0)*item.cantidad)}</strong>
    </div>) : <p><strong>Solo mesa.</strong> Puedes pedir tus platos cuando llegues.</p>}
    <hr/>
    <p><strong>Alergias</strong> · {preferences(r.alergias)}</p>
    <p><strong>Restricciones</strong> · {r.sin_restricciones?'Ninguna':preferences(r.restricciones)}</p>
    <div className="total"><span>{r.codigo_reserva?'Total':'Total estimado'}</span><strong>{money(total)}</strong></div>
    <p className="receipt-note">Tu mesa se reserva por dos horas desde la hora de llegada.</p>
  </article>;
}
