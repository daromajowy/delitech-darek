import { useState } from 'react';
import { Icon } from './components';
import type { Circuit, Project } from './model';
import { usePlanLayers } from './LayerContext';
import { electricalSymbols } from './electrical-symbols';
import { defaultInsert, moduleLayer, describeSet, inserts, isSwitch, resizeSet, slotTitle, switches, switchTargets, twoKeys, type Insert, type WallModule, type WallSet } from './wall-set';
import './wall-set.css';

export function ModuleIcon({type}:{type:Insert}) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={electricalSymbols[type]}/>
  </svg>;
}

export function FrameMini({set}:{set:WallSet}) {
  const visible=usePlanLayers();
  return <span aria-hidden="true" className="frame-mini" data-axis={set.direction}>
    {set.slots.map((m,i)=><span className="frame-cell" key={i}>{visible.includes(moduleLayer(m.type)) && <ModuleIcon type={m.type}/>}</span>)}
  </span>;
}

export function WallEditor({item,project,update}:{
  item:Circuit;project:Project;update:(fn:(c:Circuit)=>void)=>void;
}) {
  const [picked,pick]=useState(0);
  const set=item.wallSet!;
  const visible=usePlanLayers();
  const shown=(s:WallModule)=>visible.includes(moduleLayer(s.type));
  const complete=set.slots.every(shown);
  const n=set.slots.length, index=shown(set.slots[Math.min(picked,n-1)]) ? Math.min(picked,n-1) : Math.max(0,set.slots.findIndex(shown)), slot=set.slots[index];
  const change=(fn:(s:WallSet)=>void)=>update(c=>fn(c.wallSet!));
  const vertical=set.direction==='vertical';
  const options=switchTargets(project);
  const move=(d:number)=>{
    const dest=index+d;
    change(({slots})=>{[slots[index],slots[dest]]=[slots[dest],slots[index]];});
    pick(dest);
  };
  const resize=(count:number)=>{
    if (count<n && !confirm('Skrócić ramkę? Usuniesz końcowe pola razem z opisami i przypisaniami.')) return;
    update(c=>resizeSet(c,count,defaultInsert(visible)));
    pick(count>n?n:Math.min(count-1,index));
  };
  const patch=(data:Partial<WallModule>)=>change(s=>Object.assign(s.slots[index],data));
  const selectType=(type:Insert)=>{
    const keepSwitch=isSwitch(slot.type)&&isSwitch(type);
    const losesSecond=!twoKeys(type)&&(slot.second||slot.target2);
    if ((losesSecond||(!keepSwitch&&slot.target))&&!confirm('Zmiana mechanizmu usunie niepasujące przypisania. Kontynuować?')) return;
    change(s=>{
      const next:WallModule={type,label:slot.label};
      if (keepSwitch) next.target=slot.target;
      if (twoKeys(type)) { next.target2=slot.target2; next.second=slot.second; }
      s.slots[index]=next;
    });
  };
  const linked=(second=false)=>{
    const key=second?'target2':'target',note=second?'second':'label';
    const title=twoKeys(slot.type)?(second?'Prawy klawisz':'Lewy klawisz'):'Sterowanie';
    return <div className="wall-link">
      <label>{title}<select aria-label={title} value={slot[key]??''} onChange={e=>patch({[key]:e.target.value||undefined})}>
        <option value="">Własny opis / do ustalenia</option>
        {options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}
      </select></label>
      <input aria-label={title+' · opis'} placeholder="Np. lampa przy wejściu" maxLength={100} value={slot[note]??''} onChange={e=>patch({[note]:e.target.value})}/>
    </div>;
  };
  return <section className="wall-editor" aria-label="Osprzęt w ramce">
    <div className="wall-options">
      <div role="group" aria-label="Liczba pól ramki">{[1,2,3,4,5].map(count=>
        <button type="button" key={count} disabled={(count<n&&!complete)||(count===1&&!isSwitch(set.slots[0].type))}
          aria-label={'Liczba pól · '+count} aria-pressed={count===n} onClick={()=>resize(count)}>{count}</button>)}</div>
      {n>1 && <div role="group" aria-label="Ułożenie ramki">{(['horizontal','vertical'] as const).map(axis=>
        <button key={axis} type="button" aria-pressed={axis===set.direction} onClick={()=>change(s=>{s.direction=axis;})}>
          {axis==='vertical'?'Pion':'Poziom'}</button>)}</div>}
    </div>
    <div className="wall-preview" data-axis={set.direction}>
      <div className="wall-frame" role="group" aria-label={describeSet(set)}>
        {set.slots.map((s,i)=>shown(s) ? <button key={i} type="button" aria-label={'Pole '+(i+1)+' · '+slotTitle(s)}
          title={slotTitle(s)} aria-pressed={i===index} onClick={()=>pick(i)}><small>{i+1}</small><ModuleIcon type={s.type}/></button>
          : <button key={i} type="button" disabled title={'Włącz warstwę '+moduleLayer(s.type)} aria-label={'Pole '+(i+1)+' · ukryte'}><small>{i+1}</small></button>)}
      </div>
      <div className="wall-order"><strong>{n===1?'Mechanizm':'Pole '+(index+1)+' z '+n}</strong>
        {n>1 && <div><button type="button" aria-label="Przesuń pole wcześniej" disabled={!index||!complete} onClick={()=>move(-1)}><Icon name={vertical?'ChevronUp':'ChevronLeft'} size={15}/></button>
          <button type="button" aria-label="Przesuń pole dalej" disabled={index===n-1||!complete} onClick={()=>move(1)}><Icon name={vertical?'ChevronDown':'ChevronRight'} size={15}/></button></div>}
      </div>
    </div>
    {!complete && <small>Włącz wszystkie warstwy ramki, aby przestawiać lub usuwać pola.</small>}
    <label>{n===1?'Rodzaj włącznika':'Osprzęt · pole '+(index+1)}
      <select aria-label="Mechanizm w ramce" value={slot.type} onChange={e=>selectType(e.target.value as Insert)}>
        {n>1 && <optgroup label="Gniazda i osprzęt">{inserts.filter(v=>visible.includes(moduleLayer(v))).map(v=><option key={v}>{v}</option>)}</optgroup>}
        {visible.includes('Elektryka') && <optgroup label="Włączniki analogowe">{switches.map(v=><option key={v}>{v}</option>)}</optgroup>}
      </select>
    </label>
    {isSwitch(slot.type) ? <>
      {linked()}{twoKeys(slot.type)&&linked(true)}
      <small>Wybierz obwód poza KNX lub opisz działanie. Punkt świetlny dodasz w kroku 02 w sekcji „Poza KNX”.</small>
    </> : <label>Opis pola<input aria-label="Opis pola" maxLength={100} value={slot.label??''} placeholder="Np. gniazdo przy biurku" onChange={e=>patch({label:e.target.value})}/></label>}
  </section>;
}
