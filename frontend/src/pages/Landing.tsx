import { Link } from 'react-router-dom';

export function Landing(){return <>
  <section className="restaurant-hero">
    <img className="hero-photograph" src="/images/brasa-editorial.png" alt="Corte de res a la brasa con papas doradas y vegetales a la parrilla" fetchPriority="high"/>
    <div className="hero-shade"/>
    <div className="hero-copy"><p className="eyebrow"><span className="tiny-line"/> COCINA AL FUEGO · LIMA</p><h1>El fuego une.<br/>La mesa <em>reúne.</em></h1><p>Buena carne, fuego lento y tiempo para compartir.<br/>Tu próxima gran sobremesa empieza aquí.</p><div className="actions"><Link className="button" to="/reservar">Encuentra tu mesa <span aria-hidden="true">↗</span></Link><Link className="hero-menu-link" to="/menu">Descubre la carta <span aria-hidden="true">→</span></Link></div><div className="hero-footnote"><span className="status-dot"/> Reservas con un día de anticipación <span>01 — 04</span></div></div>
    <div className="hero-stamp"><span>EL SABOR ESTÁ EN</span><strong>el origen.</strong><span>TIERRA · FUEGO · MESA</span></div>
    <div className="photo-caption">FUEGO REAL. BUENOS MOMENTOS.</div>
  </section>
  <div className="restaurant-strip"><span>Hecho al fuego</span><i>✧</i><span>Salón & terraza</span><i>✧</i><span>A tu gusto, desde antes</span><i>✧</i><span>El placer de compartir</span></div>
  <section className="experience-section"><div className="experience-heading"><div><p className="eyebrow">MENOS ESPERA. MÁS SOBREMESA.</p><h2>Ven por la brasa.<br/><em>Quédate por el momento.</em></h2></div><p>Elige dónde sentarte y adelanta tus favoritos. Cuando llegues, nosotros nos encargamos del resto.</p></div><div className="experience-steps">{[['01','Tu lugar favorito','Elige la fecha, el horario y una mesa en el salón o la terraza.'],['02','El antojo manda','Explora la carta del día e indícanos tus preferencias y alergias.'],['03','Todo listo para llegar','Confirma tu reserva con un pago simulado y consulta todos los detalles.']].map(([n,title,text])=><article key={n}><span>{n}</span><h3>{title}</h3><p>{text}</p></article>)}</div></section>
  <section className="reservation-invite"><div><p className="eyebrow">HAY UN LUGAR PARA TI</p><h2>Los mejores planes<br/>empiezan en una <em>mesa.</em></h2></div><Link className="button" to="/reservar">Hagamos una reserva ↗</Link></section>
</>;}
