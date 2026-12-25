import { useState } from 'react';
import { Icon } from './components';
import { newCircuit, type Circuit, type Room, type Project } from './model';
import { circuitLimit } from './circuit-plan';
import type { CircuitTools } from './useCircuitTools';
import { daliTypes, daliSpec, fixtureCount, freeAddresses, freeGroup, groupConfig, hclKelvin, isFixture, lampKey, lineCircuits,
  minKelvin, maxKelvin, pinCount, typeLabel, type Dali, type DaliType } from './dali';
import './dali.css';

type Props = { project:Project; room:Room; item:Circuit; tools:CircuitTools; update:(fn:(item:Circuit,p:Project)=>void)=>void };
const variants = Object.keys(daliTypes) as DaliType[];

function NumberField({ name, value, min, max, change }: {
  name:string; value:number; min:number; max:number; change:(n:number)=>void;
}) {
  return <label>{name}<input type="number" key={value} min={min} max={max} defaultValue={value}
    onKeyDown={e=>{ if (e.key==='Enter') e.currentTarget.blur(); }}
    onBlur={e=>{const n=e.currentTarget.valueAsNumber;
      if (Number.isInteger(n) && n>=min && n<=max) change(n);
      else { e.currentTarget.value=String(value); e.currentTarget.setCustomValidity('Wpisz liczbę od '+min+' do '+max); e.currentTarget.reportValidity(); e.currentTarget.setCustomValidity(''); }
    }}/></label>;
}

function GroupDraft({ room, project, item, tools, update }:Props) {
  const d=daliSpec(item), editing=!!d.members;
  const [name,setName]=useState(editing ? item.name : '');
  const [number,setNumber]=useState(d.group ?? freeGroup(project,d.line));
  const picks=tools.groupDraft!;
  const selected=new Set(picks.map(lampKey));
  const busy=lineCircuits(project,d.line,editing?item.id:undefined).map(c=>c.dali?.group);
  const config=number!=null ? groupConfig(room,picks,number) : undefined;
  const duplicate=room.circuits.some(c=>(!editing || item.id!==c.id) && c.name.trim().toLowerCase()===name.trim().toLowerCase());
  const lamps=room.circuits.filter(c=>isFixture(c)&&daliSpec(c).line===d.line);
  const save=()=>{
    if (!config || !name.trim() || duplicate) return;
    const dest=editing?item:newCircuit('Oświetlenie');
    update((c,p)=>{
      const owner=p.rooms.find(r=>r.id===room.id)!;
      const group=editing?c:dest;
      group.name=name.trim();
      group.control='DALI';
      group.offPlan=true;
      group.dali={...(editing ? c.dali : {}),...config};
      if (!editing) owner.circuits.push(group);
    });
    tools.select({roomId:room.id,kind:'Oświetlenie',circuitId:dest.id});
  };
  return <section className="dali-panel" aria-label="Wybór opraw DALI">
    <strong>Wybierz oprawy · {picks.length}/64</strong>
    <small>Klikaj oprawy na rzucie lub na liście. Ponowne kliknięcie odznacza oprawę.</small>
    <div className="dali-fields"><label>Nazwa grupy<input value={name} placeholder="np. Jadalnia" maxLength={150} onChange={e=>setName(e.target.value)}/></label>
      <label>Grupa DALI<select value={number??''} onChange={e=>setNumber(Number(e.target.value))}>
        {Array.from({length:16},(_,i)=><option value={i} key={i} disabled={busy.includes(i)}>G{i}{busy.includes(i)?' · zajęta':''}</option>)}
      </select></label></div>
    <div className="dali-picks">{lamps.flatMap(c=>Array.from({length:Math.min(500,fixtureCount(c))},(_,pin)=>{
      const f={target:c.id,pin}, key=lampKey(f);
      return <button type="button" className="outline" aria-pressed={selected.has(key)} key={key} onClick={()=>tools.toggleFixture(f)}>
        <Icon name={selected.has(key)?'Check':'Plus'} size={15}/>{c.name} #{pin+1}
        {pin>=pinCount(c) && <small>bez pozycji</small>}</button>;
    }))}</div>
    {duplicate && <small role="alert">Ta nazwa jest już używana w pomieszczeniu.</small>}
    {picks.length>0 && <small>{config ? 'Wspólne sterowanie · '+typeLabel(config.type)+(config.type==='DT6'?' · tylko jasność':'') :
      'Sprawdź zakresy barwy, linię i dostępny numer grupy.'}</small>}
    <div className="row"><button type="button" className="primary" disabled={!config||!name.trim()||duplicate||busy.includes(number)}
      onClick={save}>{editing?'Zapisz grupę':'Utwórz grupę'}</button>
      <button type="button" className="quiet" onClick={tools.cancel}>Anuluj</button></div>
  </section>;
}

export function DaliEditor(props:Props) {
  const {item,project,room,tools,update}=props;
  const d=daliSpec(item), group=!!d.members;
  const [showAddresses,setShowAddresses]=useState(false);
  const [hour,setHour]=useState(12), [fault,setFault]=useState('');
  const change=(patch:Partial<Dali>)=>update(c=>{ c.dali={...daliSpec(c),...patch}; });
  const related=room.circuits.filter(c=>c.dali?.members?.some(m=>m.target===item.id));
  const others=lineCircuits(project,d.line,item.id);
  const count=group?d.members!.length:fixtureCount(item);
  const fixtureName=(i:number)=>{
    const m=d.members?.[i];
    return m ? (room.circuits.find(c=>c.id===m.target)?.name??'Oprawa')+' #'+(m.pin+1) : 'Oprawa #'+(i+1);
  };
  const used=others.reduce((sum,c)=>sum+fixtureCount(c),group?0:count);
  const reserved=new Set(others.flatMap(c=>c.dali?.addresses??[]));
  const all=freeAddresses(project,item);
  const low=minKelvin(d), high=maxKelvin(d);
  const full=!group && (freeGroup(project,d.line)===undefined || room.circuits.length>=circuitLimit);
  if (tools.groupDraft) return <GroupDraft {...props}/>;
  return <section className="dali-panel" aria-label="Ustawienia DALI">
    <div className="row spread"><strong>{group ? 'Grupa G'+d.group+' · '+typeLabel(d.type) : 'Wariant DALI'}</strong>
      <small>Linia {d.line} · {used}/64</small></div>
    {!group && <div className="dali-variants">{variants.map((t,i)=><button type="button" key={t} className="outline"
      aria-pressed={t===d.type} onClick={()=>{ if(t!==d.type && (d.type==='DT6' || confirm('Zmienić wariant? Niezgodne ustawienia barwy zostaną usunięte z poleceń i grup.'))) change({type:t}); }}>
      <Icon name={['SunDim','Sun','Palette','Lightbulb'][i]} size={18}/><span>{t==='DT6'?'DT6':'DT8'}</span><small>{daliTypes[t]}</small></button>)}</div>}
    {group && <small>{d.members!.map(m=>(room.circuits.find(c=>c.id===m.target)?.name??'Oprawa')+' #'+(m.pin+1)).join(', ') || 'Wybierz oprawy do grupy.'}</small>}
    <button className="outline full" type="button" disabled={full} onClick={tools.startGroup}><Icon name="Layers" size={16}/>
      {group?'Edytuj grupę na rzucie':'Grupuj oprawy na rzucie'}</button>
    {full && <small>Brak wolnych grup na linii albo miejsca w pomieszczeniu.</small>}
    {!!related.length && <small>Grupy · {related.map(c=>c.name).join(', ')}</small>}
    {used>64 && <small role="alert" className="field-warning">Przekroczono pojemność linii. Podziel oprawy między linie.</small>}
    {d.type==='TW' && <>
      {!group && <div className="dali-fields">
        <NumberField name="Minimum (K)" value={low} min={1000} max={high-1} change={minK=>change({minK})}/>
        <NumberField name="Maksimum (K)" value={high} min={low+1} max={20000} change={maxK=>change({maxK})}/>
      </div>}
      <small>Zakres {low}–{high} K · potwierdź według danych oprawy.</small>
      <label className="check"><input type="checkbox" checked={!!d.hcl} onChange={e=>change({hcl:e.target.checked})}/>Automatyczna barwa w ciągu dnia (HCL)</label>
      {d.hcl && <><div className="dali-fields">
        <NumberField name="Świt (godz.)" value={d.day??6} min={0} max={(d.night??20)-1} change={day=>change({day})}/>
        <NumberField name="Zmierzch (godz.)" value={d.night??20} min={(d.day??6)+1} max={24} change={night=>change({night})}/>
      </div><label>Podgląd HCL · {hour}:00 · {hclKelvin(d,hour)} K
        <input aria-label="Godzina podglądu HCL" type="range" min={0} max={23} value={hour} onChange={e=>setHour(+e.target.value)}/></label></>}
    </>}
    {!group && <details className="flow-details compact" onToggle={e=>setShowAddresses(e.currentTarget.open)}><summary>Linia i adresy · {d.addresses?.filter(a=>a!=null).length??0}/{count}</summary>
      <NumberField name="Linia DALI" value={d.line} min={1} max={999} change={line=>{
        if(line!==d.line && (!related.length || confirm('Zmiana linii odłączy te oprawy od dotychczasowych grup.'))) change({line,addresses:[]});
      }}/>
      <button type="button" className="outline full" disabled={all.includes(null)} onClick={()=>change({addresses:all})}>Uzupełnij wolne adresy</button>
      <div className="dali-addresses">{showAddresses && Array.from({length:Math.min(64,count)},(_,i)=><label key={i}>Oprawa #{i+1}
        <select value={d.addresses?.[i]??''} onChange={e=>{const addresses=Array.from({length:Math.min(count,64)},(_,j)=>d.addresses?.[j]??null);
          addresses[i]=e.target.value===''?null:+e.target.value; change({addresses});}}>
          <option value="">Auto / do ustalenia</option>
          {Array.from({length:64},(_,n)=><option key={n} value={n} disabled={reserved.has(n)||!!d.addresses?.some((a,j)=>j!==i&&a===n)}>{n}</option>)}
        </select></label>)}</div>
      <small>Adresy projektowe 0–63. Potwierdź przy uruchomieniu bramki.</small>
    </details>}
    <label className="check"><input type="checkbox" checked={!!d.diagnostics} onChange={e=>change({diagnostics:e.target.checked})}/>Zaplanuj diagnostykę opraw</label>
    {d.diagnostics && <div className="dali-diagnostic">
      <label>Symulacja usterki<select value={fault} onChange={e=>setFault(e.target.value)}>
        <option value="">Brak symulowanej awarii</option>
        {Array.from({length:Math.min(count,500)},(_,i)=>[
          <option key={i} value={i+1}>{fixtureName(i)} · awaria źródła</option>,
          <option key={'b'+i} value={-i-1}>{fixtureName(i)} · brak odpowiedzi zasilacza</option>
        ])}
      </select></label>
      {fault && Math.abs(+fault)<=count && <span role="status">⚠ {fixtureName(Math.abs(+fault)-1)} · {+fault>0?'sprawdź źródło światła':'sprawdź zasilacz i połączenie z magistralą'}.</span>}
      <small>Podgląd bez połączenia z bramką. Wymaga sygnałów diagnostycznych DALI.</small>
    </div>}
  </section>;
}
