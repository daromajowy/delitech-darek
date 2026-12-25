import { forgetFixture } from './dali';
import { usePlanLayers } from './LayerContext';
import { visibleCircuit } from './installation';
import { isSocketBox } from './box-modules';
import { WallEditor } from './WallEditor';
import { switchUses } from './wall-set';
import { useEffect, useRef, useState } from 'react';
import { Check, Field, Icon } from './components';
import { acFields, areas, backupFields, baseFields, blank, buildingFields, cabinetNames,
  fieldsFor, inAutomation, installations, isCabinet, isRoute, layers, otherFields, parties, passive, pins, scopeNames, scopeOf,
  shownValue, signals, socketTypes, type Details, type FieldSpec, type Layer, type Scope } from './installation';
import { homeCatalog, portInUse, zoneName, type HomeDevice } from './home-devices';
import type { Circuit, Project } from './model';
import type { CircuitTools } from './useCircuitTools';

type Edit = (fn: (p: Project) => void) => void;
export function DetailFields({fields, data, change, circuit}: {
  fields: FieldSpec[]; data?: Details; change: (key:string,value:string)=>void; circuit?: Circuit;
}) {
  return <div className="spec-fields">{fields.map(([key,label,options,min=0]) => {
    const value = circuit ? shownValue(circuit,key) : data?.[key] ?? '';
    return <Field key={key} label={label}>{typeof options === 'number'
      ? <input aria-label={label} type="number" min={min} max={options} value={value}
          onChange={e=>change(key,e.target.value ? String(Math.min(options,Math.max(min,Math.trunc(Number(e.target.value))))) : '')}/>
      : options ? <select aria-label={label} value={value} onChange={e=>change(key,e.target.value)}>
          <option value="">{blank}</option>{options.map(v=><option key={v}>{v}</option>)}
        </select>
      : <input aria-label={label} value={value} type={key==='phone'?'tel':'text'} placeholder={blank} maxLength={150} onChange={e=>change(key,e.target.value)}/>}
    </Field>;
  })}</div>;
}

export function CabinetField({project, value, change}: {project:Project; value?:string; change:(id:string)=>void}) {
  const cabinets = cabinetNames(project);
  return <Field label="Rozdzielnica lub RACK"><select value={value ?? ''} onChange={e=>change(e.target.value)}>
    <option value="">{cabinets.size ? 'Bez przypisania' : 'Dodaj szafę w Przestrzeni'}</option>
    {[...cabinets].map(([id,label])=><option key={id} value={id}>{label}</option>)}
  </select></Field>;
}

export function CircuitDetails({item,project,update,tools,canPlace}: {
  item:Circuit; project:Project; update:(fn:(c:Circuit,p:Project)=>void)=>void; tools:CircuitTools; canPlace:boolean;
}) {
  const scope = scopeOf(item);
  const fields = fieldsFor(item);
  const count = pins(item).length;
  const route = isRoute(item);
  const fixed = passive.includes(item.control);
  const analog=switchUses(project,item.id);
  const used = portInUse(project,item.id) || project.homeDevices?.some(d=>d.circuitIds.includes(item.id));
  const setScope = (next:Scope) => {
    if ((next==='plan' && used) || (next!=='plan' && analog)) return;
    update(c => {
      c.scope=next;
      if (next==='plan' && c.control==='Gniazdo sterowane') {
        c.control='Gniazdo ścienne';
        c.name=c.name.replace(/^Gniazdo sterowane(?= \d+$|$)/,c.control);
      }
      if (next === 'plan' && c.details) {
        delete c.details.switched;
        delete c.details.write;
      }
    });
  };
  const change = (key:string, value:string) => {
    if (key === 'write' && value !== 'Tak' && used) { tools.setNotice('Odłącz najpierw powiązania przejścia.'); return; }
    update(c=>{
      const data = c.details ??= {};
      data[key]=value;
      if (key==='sockets' && Number(data.switched)>Number(value||1)) data.switched=value||'1';
      if (key==='method' && c.kind==='Oświetlenie' && value==='DALI') c.control='DALI';
      if (key==='method' && c.control==='DALI' && value!=='DALI') c.control='Ściemnianie';
    });
  };
  return <div className="circuit-spec" data-scope={scope}>
    {fixed ? <strong>{scopeNames.plan}</strong> : <div className="scope-choice" role="group" aria-label="Zakres punktu">
      {(['knx','integration','plan'] as const).map(s=><button type="button" key={s} aria-pressed={scope===s}
        disabled={(s!=='plan' && analog) || (s==='plan' && !!used) || (s==='knx' && signals.includes(item.control))}
        onClick={()=>setScope(s)}>{s==='knx'?'Sterowanie KNX':s==='plan'?'Tylko na rzucie':'Integracja'}</button>)}
    </div>}
    {!inAutomation(item) ? <small>{item.wallSet?'Poza KNX · wybierz pole i ustaw jego mechanizm.':'Poza KNX · punkt informacyjny. Bez scen i sterowania KNX.'}</small>
      : used ? <small>Przed wyłączeniem sterowania usuń powiązania ze scenami, klawiszami, urządzeniami lub regułami.</small>
      : scope==='integration' && <small>Połączenie z KNX. Dostawę urządzenia ustal osobno.</small>}
    {item.kind==='Osłony' && item.control.startsWith('Pergola') && <small>Oświetlenie dodaj w zakładce Światło, wybierając oprawę „Pergola · oświetlenie”.</small>}
    {signals.includes(item.control) && <small>Informacja o sygnale. Nie jest poleceniem ani projektem instalacji zabezpieczającej.</small>}
    {analog && <small>Przed zmianą zakresu odłącz ten punkt od włącznika analogowego.</small>}
    {item.wallSet && <WallEditor item={item} project={project} update={update}/>}
    {!isSocketBox(item) && <DetailFields fields={fields.filter(([k])=>k!=='height' && (k!=='write'||inAutomation(item)))} circuit={item} change={change}/>}
    {canPlace && count>0 && (item.kind==='Oświetlenie'||route) && <div className="row pin-row">
      <small>{route?'Punkty trasy':'Oprawy na rzucie'} · {count}</small>
      <button type="button" className="outline" disabled={count>=500 || tools.placing} onClick={()=>tools.startPlacing(count)}>
        <Icon name="Plus" size={14}/>{route?'Kolejny punkt':'Dodaj oprawę'}</button>
      {count>1 && <button className="quiet" type="button" onClick={()=>{tools.cancel();update((c,p)=>{forgetFixture(p,c,count-1); c.extraPlacements?.pop();});}}>Cofnij ostatni</button>}
    </div>}
    {socketTypes.includes(item.control) && inAutomation(item) && <small>Gniazda sterowane w tej grupie działają razem.</small>}
    <details className="flow-details compact">
      <summary>Szafa, rezerwa i zakres wyceny<Icon name="ChevronDown" size={14}/></summary>
      {!isCabinet(item) && <CabinetField project={project} value={item.cabinetId} change={id=>update(c=>{c.cabinetId=id||undefined;})}/>}
      <DetailFields fields={baseFields} circuit={item} change={change}/>
    </details>
  </div>;
}

export function BriefFields({project,edit,backup=false}:{project:Project;edit:Edit;backup?:boolean}) {
  const visible=usePlanLayers();
  const change = (k:string,v:string)=>edit(p=>{(p.brief??={})[k]=v;});
  if (backup) return <details className="flow-details outside-panel">
    <summary><Icon name="Zap" size={16}/>Poza KNX · zasilanie rezerwowe<Icon name="ChevronDown" size={14}/></summary>
    <DetailFields fields={backupFields} data={project.brief} change={change}/>
    <small>Ustalenia branżowe. Sygnały nie uruchamiają sterowania.</small>
    <h4>Odbiory rezerwowe</h4>
    <div className="home-choices">{installations(project).filter(({c})=>!isCabinet(c)&&!isRoute(c)&&visibleCircuit(c,visible)).map(({room,c})=>
      <Check key={c.id} label={room.name+' · '+c.name} checked={c.details?.backup==='Tak'} onChange={on=>edit(p=>{
        const item=p.rooms.find(r=>r.id===room.id)!.circuits.find(v=>v.id===c.id)!;
        (item.details??={}).backup=on?'Tak':'Nie';
      })}/>)}</div>
  </details>;
  return <div className="wide project-spec">
    <h3>Opracowanie · kondygnacje {project.floors?.length ?? 0}</h3>
    <DetailFields fields={buildingFields} data={project.brief} change={change}/>
    <details className="flow-details outside-panel"><summary>Poza KNX · uzgodnienia branżowe<Icon name="ChevronDown" size={14}/></summary>
      <DetailFields fields={otherFields} data={project.brief} change={change}/>
    </details>
  </div>;
}

export function Responsibility({project,edit}:{project:Project;edit:Edit}) {
  return <details className="flow-details work-scope">
    <summary><Icon name="ListTree" size={17}/>Zakres do wyceny i odpowiedzialność · {Object.keys(project.work??{}).length}/5<Icon name="ChevronDown" size={15}/></summary>
    <p className="small muted">Zaznacz uzgodnione części zlecenia. Każda część trafi do osobnej pozycji w zestawieniu. Puste pole oznacza otwartą decyzję.</p>
    <div className="work-sections">{areas.map(area=>{
      const row = project.work?.[area];
      return <div key={area}>
        <Check label={area} checked={!!row} onChange={on=>{
          if (!on && row && Object.values(row).some(Boolean) && !confirm('Usunąć ustalenia dla części „'+area+'”?')) return;
          edit(p=>{const work=p.work??={}; if(on)work[area]={Projekt:''}; else { delete work[area]; if(!Object.keys(work).length) delete p.work; }});
        }}/>
        {row && <div className="spec-fields">{parties.map(part=><Field key={part} label={part}>
          <input aria-label={area+' · '+part} maxLength={120} value={row[part]??''} placeholder={blank} list="work-parties"
            onChange={e=>edit(p=>{p.work![area][part]=e.target.value;})}/>
        </Field>)}</div>}
      </div>;
    })}</div>
    <datalist id="work-parties">{['Projektant','Inwestor','Delitech','Elektryk','Wykonawca branżowy','Poza zakresem'].map(v=><option key={v}>{v}</option>)}</datalist>
  </details>;
}

export function UnitFields({device:d,project,update}:{device:HomeDevice;project:Project;update:(fn:(d:HomeDevice)=>void)=>void}) {
  const ac = d.kind==='ac';
  if (!ac && d.kind!=='ventilation') return null;
  const zones=d.zones??[];
  const modes=homeCatalog.ac.channels.mode.commands??[];
  const change=(key:string,value:string)=>update(v=>{(v.details??={})[key]=value;});
  const multi=!ac && d.details?.distribution==='Wielostrefowa';
  const rooms=project.rooms;
  return <section className="unit-fields">
    <h4>{ac?'Jednostka klimatyzacji':'Zasięg centrali'}</h4>
    {ac ? <>
      <DetailFields fields={acFields} data={d.details} change={change}/>
      <h4>Dostępne tryby</h4><div className="home-choices home-pair">{modes.map(mode=>
        <Check key={mode} label={mode} checked={d.details?.[mode]!=='Nie'} onChange={on=>{
          if(!on && portInUse(project,d.channels.find(c=>c.key==='mode')!.id) && !confirm('Sprawdź polecenia w scenach i klawiszach po zmianie trybów. Kontynuować?'))return;
          change(mode,on?'Tak':'Nie');
        }}/>)}</div>
    </> : <Field label="Centrala"><select value={d.details?.distribution??''} onChange={e=>{
      const value=e.target.value;
      if (zones.length && !confirm('Zmienić podział centrali i usunąć dotychczasowe przypisania stref?')) return;
      update(v=>{(v.details??={}).distribution=value;v.zones=value?[{name:value==='Jednostrefowa'?'Cała centrala':'Strefa 1',rooms:value==='Jednostrefowa'?rooms.map(r=>r.id):[]}]:[];});
    }}><option value="">{blank}</option><option>Jednostrefowa</option><option>Wielostrefowa</option></select></Field>}
    {(ac || multi || !!d.details?.distribution) && <>
      <h4>Obsługiwane pomieszczenia</h4>
      {multi && <div className="zone-names">{zones.map((z,i)=><div key={i} className="row">
        <input aria-label={'Nazwa strefy '+(i+1)} maxLength={80} value={z.name} onChange={e=>update(v=>{v.zones![i].name=e.target.value;})}/>
        {zones.length>1 && <button type="button" className="quiet" aria-label={'Usuń '+z.name} onClick={()=>{
          if(!z.rooms.length || confirm('Usunąć strefę i odpiąć jej pomieszczenia?'))update(v=>{v.zones!.splice(i,1);});
        }}><Icon name="Trash2" size={15}/></button>}
      </div>)}<button type="button" className="outline" disabled={zones.length>=100} onClick={()=>update(v=>{(v.zones??=[]).push({name:'Strefa '+(zones.length+1),rooms:[]});})}>+ Dodaj strefę</button></div>}
      {rooms.map(r=>{
        const index=zones.findIndex(z=>z.rooms.includes(r.id));
        const assign=(i:number)=>update(v=>{
          v.zones??=[{name:'Jednostka',rooms:[]}];
          v.zones.forEach(z=>{z.rooms=z.rooms.filter(id=>id!==r.id);});
          v.zones[i]?.rooms.push(r.id);
        });
        return multi ? <Field key={r.id} label={zoneName(r)}><select value={index} onChange={e=>assign(Number(e.target.value))}>
          <option value="-1">Poza centralą</option>{zones.map((z,i)=><option key={i} value={i}>{z.name || 'Strefa '+(i+1)}</option>)}
        </select></Field> : <Check key={r.id} label={zoneName(r)} checked={index>=0} onChange={on=>assign(on?0:-1)}/>;
      })}
      {!rooms.length && <small>Dodaj pokoje w kroku 01.</small>}
    </>}
  </section>;
}

export function LayerChoices({value,change}:{value:readonly Layer[];change:(v:Layer[])=>void}) {
  return <div className="layer-choices">{layers.map(layer=><Check key={layer} label={layer} checked={value.includes(layer)}
    onChange={on=>change(on?[...value,layer]:value.filter(k=>k!==layer))}/>)}
    <button className="quiet" type="button" onClick={()=>change([...layers])}>Wszystkie</button>
  </div>;
}

export function PlanLayers({value,change}:{value:Layer[];change:(v:Layer[])=>void}) {
  const [open,setOpen]=useState(false);
  const anchor=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if (!open) return;
    const dismiss=(e:Event)=>{if(!anchor.current?.contains(e.target as Node)) setOpen(false);};
    document.addEventListener('pointerdown',dismiss,true);
    document.addEventListener('focusin',dismiss);
    return ()=>{
      document.removeEventListener('pointerdown',dismiss,true);
      document.removeEventListener('focusin',dismiss);
    };
  },[open]);
  return <div ref={anchor} className="plan-layers" onKeyDown={e=>{
    if(e.key==='Escape' && open){e.stopPropagation();setOpen(false);anchor.current?.querySelector('button')?.focus();}
  }}>
    <button type="button" className="tool" title={'Warstwy rzutu · '+(value.join(', ')||'Brak widocznych warstw')} aria-label="Warstwy rzutu" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <Icon name="Layers" size={19}/><span className="layers-label">Warstwy</span>
      {value.length!==layers.length && <small>{value.length}</small>}
    </button>
    {open && <div className="layer-popover" role="group" aria-label="Widoczność na rzucie i w panelu">
      <strong>Warstwy rzutu</strong>
      <LayerChoices value={value} change={change}/>
      <button className="quiet" type="button" onClick={()=>change(['KNX'])}>Tylko KNX</button>
    </div>}
  </div>;
}
