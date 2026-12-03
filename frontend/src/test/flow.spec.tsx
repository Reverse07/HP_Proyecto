import { describe,it,expect,vi,beforeEach,afterEach } from 'vitest';
import { render,screen,fireEvent,waitFor,cleanup } from '@testing-library/react';
import { MemoryRouter,Routes,Route } from 'react-router-dom';
import { TableMap } from '../components/molecules/TableMap';
import { Store,today,tomorrow } from '../state/store';
import { Reserve,Menu,Checkout,Confirmation } from '../pages/Reservation';
import { App } from '../App';
import { api,ApiError } from '../api/client';
const draft={fecha:tomorrow(),hora:'12:30',asistentes:2,id_mesa:1,numero_mesa:1,capacidad:2,items:[{id_platillo:1,cantidad:1,nombre:'Lomo',precio:48}],alergias:[],restricciones:[],sin_restricciones:true};
function mount(page:any,path='/'){return render(<MemoryRouter initialEntries={[path]}><Store>{page}</Store></MemoryRouter>);}
beforeEach(()=>{sessionStorage.clear();vi.stubGlobal('fetch',vi.fn(async(url:string)=>({ok:true,status:200,json:async()=>url.includes('/auth/me')?{user:{id_cliente:1,nombres:'Ana',rol:'cliente'}}:url.includes('/horarios')?{slots:[]}:url.includes('/mesas')?{mesas:[]}:{platillos:[]}})));});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.useRealTimers();});
describe('Flujo de reserva',()=>{
  it('permite volver a consultar una reserva cuando la carga inicial falla',async()=>{
    let fails=true;
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:!fails,status:fails?503:200,json:async()=>fails?{error:{message:'La base de datos no está disponible.'}}:{reserva:{codigo_reserva:'TB-0001',estado_reserva:'Confirmada',fecha_reserva:tomorrow(),hora_reserva:'12:30',numero_mesa:1,capacidad:2,numero_asistentes:2,total:48,items:[]}}})));
    mount(<Checkout/>,'/resumen?codigo=TB-0001');
    expect(await screen.findByRole('alert')).toHaveTextContent('base de datos');
    fails=false;fireEvent.click(screen.getByRole('button',{name:'Reintentar consulta de la reserva'}));
    expect(await screen.findByText('Ver detalle de la reserva →')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('FE-CP02 fecha de hoy muestra anticipación mínima',async()=>{mount(<Reserve/>);fireEvent.change(screen.getByLabelText('Fecha de tu visita'),{target:{value:today()}});expect(await screen.findAllByText('La reserva requiere al menos 1 día de anticipación')).not.toHaveLength(0);expect(screen.getByText('Continuar al menú →')).toBeDisabled();});
  it('FE-CP03 mapa distingue ocupada, insuficiente y elegida',()=>{const select=vi.fn();render(<TableMap selected={1} onSelect={select} tables={[{id:1,numero:1,capacidad:2,ubicacion:'Salón',estado:'libre',apta:true},{id:2,numero:2,capacidad:2,ubicacion:'Salón',estado:'ocupada',apta:false},{id:3,numero:3,capacidad:2,ubicacion:'Terraza',estado:'libre',apta:false}]}/>);expect(screen.getByRole('button',{name:/M01/})).toHaveAttribute('aria-pressed','true');expect(screen.getByRole('button',{name:/M02/})).toBeDisabled();expect(screen.getByRole('button',{name:/M03/})).toHaveTextContent('Capacidad insuficiente');});
  it('FE-CP08 permite confirmar solo mesa aunque exista un pedido en el borrador',async()=>{
    sessionStorage.setItem('tb-draft',JSON.stringify({...draft,id_mesa:0}));
    const fetchMock=vi.fn(async(url:string,_options?:RequestInit)=>({ok:true,status:201,json:async()=>url.includes('/mesas')
      ? {mesas:[{id:1,numero:1,capacidad:2,ubicacion:'Salón',estado:'libre',apta:true}]}
      : url.includes('/horarios') ? {slots:[{hora:'12:30',mesas_libres:1}]}
      : {reserva:{codigo:'TB-1001',estado:'Confirmada',total:0}}}));
    vi.stubGlobal('fetch',fetchMock);
    mount(<Routes><Route path="/reservar" element={<Reserve/>}/><Route path="/resumen" element={<Checkout/>}/>
      <Route path="/reserva/:codigo" element={<p>Confirmación de visita</p>}/></Routes>,'/reservar');
    fireEvent.click(await screen.findByRole('button',{name:/M01.*Sugerida/}));
    fireEvent.click(screen.getByRole('button',{name:'Reservar solo mesa →'}));
    fireEvent.click(screen.getByRole('button',{name:'Confirmar sin pagar →'}));
    expect(await screen.findByText('Confirmación de visita')).toBeInTheDocument();
    const call=fetchMock.mock.calls.find(([url,options])=>url.endsWith('/reservas')&&options?.method==='POST');
    expect(JSON.parse(String(call?.[1]?.body)).items).toEqual([]);
    expect(fetchMock.mock.calls.some(([url])=>url.endsWith('/pago'))).toBe(false);
  });
  it('configura dos porciones del mismo plato de manera independiente',async()=>{
    sessionStorage.setItem('tb-draft',JSON.stringify({...draft,items:[{...draft.items[0],cantidad:2,termino_coccion:'Al punto'}]}));
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,status:200,json:async()=>({platillos:[
      {id:1,nombre:'Lomo',precio:48,categoria:'Brasa',disponibilidad:true,permite_coccion:true},
    ]})})));
    mount(<Menu/>,'/menu?pedido=1');
    const first=await screen.findByLabelText('Cocción de Lomo, porción 1');
    const second=screen.getByLabelText('Cocción de Lomo, porción 2');
    fireEvent.change(second,{target:{value:'Bien cocido'}});
    fireEvent.change(screen.getByLabelText('Indicación para Lomo, porción 1'),{target:{value:'Salsa aparte'}});
    expect(first).toHaveValue('Al punto');
    expect(second).toHaveValue('Bien cocido');
    expect(screen.getByLabelText('Indicación para Lomo, porción 2')).toHaveValue('');
    expect(JSON.parse(sessionStorage.getItem('tb-draft')!).items.map((item:any)=>item.termino_coccion)).toEqual(['Al punto','Bien cocido']);
  });
  it('guía el pago por método y permite reintentar un rechazo',async()=>{
    const expiry=new Date(Date.now()+30*60000).toISOString();
    const fetchMock=vi.fn(async(_url:string,options?:RequestInit)=>{
      if (options?.method==='POST') {
        const rejected=JSON.parse(String(options.body)).datos.codigo==='000000';
        return {ok:!rejected,status:rejected?402:200,json:async()=>rejected?{error:{message:'Pago rechazado'}}:{ok:true}};
      }
      return {ok:true,status:200,json:async()=>({reserva:{codigo_reserva:'TB-1002',estado_reserva:'Pendiente de pago',
        vence_pago_iso:expiry,total:'48.00',numero_mesa:1,capacidad:2}})};
    });
    vi.stubGlobal('fetch',fetchMock);
    mount(<Routes><Route path="/resumen" element={<Checkout/>}/><Route path="/reserva/:codigo" element={<p>Pago completado</p>}/></Routes>,'/resumen?codigo=TB-1002');
    expect(await screen.findByRole('heading',{name:'2. Elige el método de pago'})).toBeInTheDocument();
    expect(screen.queryByLabelText('Celular')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Yape'}));
    fireEvent.click(screen.getByRole('button',{name:'Completar con datos de prueba'}));
    expect(screen.getByLabelText('Celular')).toHaveValue('987654321');
    fireEvent.change(screen.getByLabelText('Código de aprobación'),{target:{value:'000000'}});
    fireEvent.click(screen.getByRole('button',{name:'Pagar S/ 48.00 →'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('Pago rechazado');
    fireEvent.click(screen.getByRole('button',{name:'Completar con datos de prueba'}));
    fireEvent.click(screen.getByRole('button',{name:'Pagar S/ 48.00 →'}));
    expect(await screen.findByText('Pago completado')).toBeInTheDocument();
  });
  it('exporta el horario confirmado al calendario con la hora de Lima',async()=>{
    const create=vi.fn((_file:Blob)=>'blob:reserva');
    vi.stubGlobal('URL',class extends URL {
      static createObjectURL=create;
      static revokeObjectURL=vi.fn();
    });
    const download=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,status:200,json:async()=>({reserva:{
      codigo_reserva:'TB-1003',estado_reserva:'Confirmada',fecha_reserva:'2030-06-18',hora_reserva:'20:30:00',
      numero_mesa:1,capacidad:2,numero_asistentes:2,total:0,items:[],
    }})})));
    try {
      mount(<Routes><Route path="/reserva/:codigo" element={<Confirmation/>}/></Routes>,'/reserva/TB-1003');
      fireEvent.click(await screen.findByRole('button',{name:'Agregar al calendario'}));
      const file=create.mock.calls[0][0];
      const contents=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result));
        reader.onerror=()=>reject(reader.error);
        reader.readAsText(file);
      });
      expect(contents).toContain('DTSTART:20300619T013000Z');
      expect(contents).toContain('DTEND:20300619T033000Z');
      expect((download.mock.contexts[0] as HTMLAnchorElement).download).toBe('TB-1003.ics');
    } finally {
      download.mockRestore();
    }
  });
  it('FE-CP07 conserva pedido tras 409 y vuelve al mapa',async()=>{sessionStorage.setItem('tb-draft',JSON.stringify(draft));vi.stubGlobal('fetch',vi.fn(async(url:string)=>({ok:!url.endsWith('/reservas'),status:url.endsWith('/reservas')?409:200,json:async()=>url.endsWith('/reservas')?{error:{message:'La mesa ya no está disponible'}}:{}})));mount(<Routes><Route path="/resumen" element={<Checkout/>}/><Route path="/reservar" element={<p>Mapa recuperado</p>}/></Routes>,'/resumen');fireEvent.click(screen.getByText('Confirmar reserva →'));await screen.findByText('Mapa recuperado');expect(JSON.parse(sessionStorage.getItem('tb-draft')!).items).toEqual(draft.items);});
  it('FE-CP06 redirige al login y conserva ruta de retorno',async()=>{mount(<App/>,'/resumen');expect(await screen.findByRole('heading',{name:'Qué bueno verte.'})).toBeInTheDocument();expect(screen.getByRole('link',{name:'Registrarte'})).toHaveAttribute('href','/registro?volver=%2Fresumen');});
});


describe('Vistas según el rol',()=>{
  it('conserva la sesión durante una caída y permite recuperar la conexión',async()=>{
    sessionStorage.setItem('tb-token','token-prueba');let outage=true;
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>({ok:!outage,status:outage?503:200,json:async()=>outage?{error:{message:'No hay conexión con la base de datos. Abre Docker Desktop.'}}:url.includes('/auth/me')?{user:{id_cliente:2,nombres:'Admin',rol:'administrador'}}:{reservas:[]}})));
    mount(<App/>,'/admin');
    expect(await screen.findByRole('alert')).toHaveTextContent('Docker Desktop');
    expect(sessionStorage.getItem('tb-token')).toBe('token-prueba');
    expect(screen.queryByRole('heading',{name:'Qué bueno verte.'})).not.toBeInTheDocument();
    outage=false;fireEvent.click(screen.getByRole('button',{name:'Reintentar conexión'}));
    expect(await screen.findByRole('heading',{name:'Panel de administración'})).toBeInTheDocument();
  });
  it('una carga fallida del catálogo no permite publicar una carta vacía',async()=>{
    sessionStorage.setItem('tb-token','token-prueba');
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>({ok:url.includes('/auth/me'),status:url.includes('/auth/me')?200:503,json:async()=>url.includes('/auth/me')?{user:{id_cliente:2,nombres:'Admin',rol:'administrador'}}:{error:{message:'La base de datos no está disponible.'}}})));
    mount(<App/>,'/admin');await screen.findByRole('heading',{name:'Panel de administración'});
    fireEvent.click(screen.getByRole('button',{name:'Menú'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('base de datos');
    expect(screen.getByRole('button',{name:/Publicar carta del/})).toBeDisabled();
    expect(screen.getByRole('button',{name:'Nuevo platillo +'})).toBeDisabled();
  });
  it('administración consulta el resumen y las reservas para la fecha elegida',async()=>{
    sessionStorage.setItem('tb-token','token-prueba');
    const fetchMock=vi.fn(async(url:string)=>({ok:true,status:200,json:async()=>url.includes('/auth/me')?{user:{id_cliente:2,nombres:'Admin',rol:'administrador'}}:url.includes('/dashboard')?{fecha:new URL(url).searchParams.get('fecha'),reservas_fecha:3,comensales_fecha:8,ingresos_fecha:'94.00',pendientes_fecha:1,mesas:[],actividad:[],proximas:[],pedidos:[]}:{reservas:[]}}));
    vi.stubGlobal('fetch',fetchMock);mount(<App/>,'/admin');
    expect(await screen.findByText('S/ 94.00')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Fecha'),{target:{value:tomorrow()}});
    await waitFor(()=>expect(fetchMock.mock.calls.some(([url])=>url.includes('/admin/dashboard?fecha='+tomorrow()))).toBe(true));
    expect(fetchMock.mock.calls.some(([url])=>url.includes('/admin/reservas?fecha='+tomorrow()))).toBe(true);
    expect(await screen.findByText('S/ 94.00')).toBeInTheDocument();
    expect(screen.getByText('Ingresos cobrados')).toBeInTheDocument();
  });
  it('cocina guarda el cambio mediante la API y vuelve a consultar el pedido',async()=>{
    sessionStorage.setItem('tb-token','token-prueba');
    let estado='Registrado';
    const fetchMock=vi.fn(async(url:string,options?:RequestInit)=>{
      if(options?.method==='PATCH')estado=JSON.parse(String(options.body)).estado;
      return {ok:true,status:200,json:async()=>url.includes('/auth/me')?{user:{id_cliente:3,nombres:'Cocina',rol:'personal'}}:url.includes('/estado')?{ok:true}:{pedidos:[{id_pedido:1,codigo_reserva:'TB-0001',fecha_reserva:tomorrow(),hora_reserva:'12:30',numero_mesa:1,ubicacion:'Salón',estado,platillos:[],alergias:[],restricciones:[]}]}};
    });
    vi.stubGlobal('fetch',fetchMock);
    mount(<App/>,'/cocina');
    fireEvent.click(await screen.findByRole('button',{name:'Pasar a En preparación →'}));
    expect(await screen.findByRole('button',{name:'Pasar a Entregado →'})).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url,options])=>url.endsWith('/pedidos/1/estado')&&options?.method==='PATCH'&&JSON.parse(String(options.body)).estado==='En preparación')).toBe(true);
    expect(fetchMock.mock.calls.filter(([url])=>url.includes('/pedidos?')).length).toBeGreaterThanOrEqual(2);
  });
  for(const [rol,ruta,titulo] of [['administrador','/admin','Panel de administración'],['personal','/cocina','Panel de cocina']]) {
    it('abre la vista propia al ingresar como '+rol,async()=>{
      vi.stubGlobal('fetch',vi.fn(async(url:string)=>({ok:true,status:200,json:async()=>url.includes('/auth/login')?{token:'token-prueba',user:{id_cliente:2,nombres:'Equipo',rol}}:{pedidos:[],reservas:[],mesas:[]}})));
      mount(<App/>,'/login');
      fireEvent.change(screen.getByLabelText('Correo electrónico'),{target:{value:'equipo@terrabrasa.pe'}});
      fireEvent.change(screen.getByLabelText('Contraseña'),{target:{value:'Prueba123!'}});
      fireEvent.click(screen.getByRole('button',{name:'Ingresar →'}));
      expect(await screen.findByRole('heading',{name:titulo})).toBeInTheDocument();
      expect(screen.getByRole('link',{name:rol==='administrador'?'Administración':'Cocina'})).toHaveAttribute('href',ruta);
      expect(screen.queryByRole('link',{name:'Mis reservas'})).not.toBeInTheDocument();
      expect(screen.queryByRole('link',{name:'Reservar'})).not.toBeInTheDocument();
    });
  }
  it('cocina redirige desde administración y muestra pedidos futuros sin filtro de hoy',async()=>{
    sessionStorage.setItem('tb-token','token-prueba');
    const fetchMock=vi.fn(async(url:string)=>({ok:true,status:200,json:async()=>url.includes('/auth/me')?{user:{id_cliente:3,nombres:'Cocina',rol:'personal'}}:{pedidos:[]}}));
    vi.stubGlobal('fetch',fetchMock);
    mount(<App/>,'/admin');
    expect(await screen.findByRole('heading',{name:'Panel de cocina'})).toBeInTheDocument();
    await waitFor(()=>expect(fetchMock.mock.calls.some(([url])=>url.includes('/pedidos?'))).toBe(true));
    expect(fetchMock.mock.calls.some(([url])=>url.includes('/admin/'))).toBe(false);
    expect(fetchMock.mock.calls.filter(([url])=>url.includes('/pedidos?')).every(([url])=>!url.includes('fecha='))).toBe(true);
    expect(screen.getByRole('checkbox',{name:'Todas las fechas'})).toBeChecked();
  });
});

describe('Comunicación con el servidor',()=>{
  it('explica una respuesta que no es JSON',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:false,status:502,json:async()=>{throw new SyntaxError('HTML inválido');}})));
    await expect(api('/menu')).rejects.toThrow('respuesta inválida');
  });
  it('explica un fallo de red y conserva el tipo de error',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>{throw new TypeError('Failed to fetch');}));
    await expect(api('/menu')).rejects.toBeInstanceOf(ApiError);
  });
  it('limita la espera y no repite automáticamente una escritura',async()=>{
    vi.useFakeTimers();
    const fetchMock=vi.fn((_url:string,options:RequestInit)=>new Promise((_resolve,reject)=>{options.signal?.addEventListener('abort',()=>reject(new Error('aborted')));}));
    vi.stubGlobal('fetch',fetchMock);
    const result=expect(api('/reservas','POST',{})).rejects.toThrow('antes de repetir una operación');
    await vi.advanceTimersByTimeAsync(20000);await result;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
