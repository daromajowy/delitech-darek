import { useState } from 'react';
import { Icon } from './components';
import type { Circuit, Project } from './model';
import { describeSet, inserts, isSwitch, resizeSet, slotTitle, switches, switchTargets, twoKeys, type Insert, type WallModule, type WallSet } from './wall-set';
import './wall-set.css';

export function ModuleIcon({type}:{type:Insert}) {
  if (isSwitch(type)) return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="1.5"/>
    {twoKeys(type) && <path d="M12 3V21"/>}
    {type==='Roletowy' ? <path d="M9 10L12 7L15 10 M9 14L12 17L15 14"/> :
      type==='Przycisk chwilowy' ? <circle r="3" cx="12" cy="12"/> : <path d={twoKeys(type)?'M6 17H9 M15 17H18':'M9 17H15'}/>}
  </svg>;
  if (type==='Gniazdo 230 V') return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="12" r=".7"/><circle cx="15.5" cy="12" r=".7"/><path d="M10 6H14 M10 18H14"/>
  </svg>;
  return <Icon name={type.includes('RJ45')?'Network':type==='TV / SAT'?'Tv':type==='USB'?'BatteryCharging':type==='Zaślepka'?'PanelTop':'Ellipsis'} size={21}/>;
}

export function FrameMini({set}:{set:WallSet}) {
  return <span aria-hidden="true" className="frame-mini" data-axis={set.direction}>
    {set.slots.map((m,i)=><ModuleIcon key={i} type={m.type}/>)}
  </span>;
}

export function WallEditor({item,project,update}:{
  item:Circuit;project:Project;update:(fn:(c:Circuit)=>void)=>void;
}) {
  const [picked,pick]=useState(0);
  const set=item.wallSet!;
  const n=set.slots.length, index=Math.min(picked,n-1), slot=set.slots[index];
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
    update(c=>resizeSet(c,count));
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
        <button type="button" key={count} disabled={count===1&&!isSwitch(set.slots[0].type)}
          aria-label={'Liczba pól · '+count} aria-pressed={count===n} onClick={()=>resize(count)}>{count}</button>)}</div>
      {n>1 && <div role="group" aria-label="Ułożenie ramki">{(['horizontal','vertical'] as const).map(axis=>
        <button key={axis} type="button" aria-pressed={axis===set.direction} onClick={()=>change(s=>{s.direction=axis;})}>
          {axis==='vertical'?'Pion':'Poziom'}</button>)}</div>}
    </div>
    <div className="wall-preview" data-axis={set.direction}>
      <div className="wall-frame" role="group" aria-label={describeSet(set)}>
        {set.slots.map((s,i)=><button key={i} type="button" aria-label={'Pole '+(i+1)+' · '+slotTitle(s)}
          title={slotTitle(s)} aria-pressed={i===index} onClick={()=>pick(i)}><small>{i+1}</small><ModuleIcon type={s.type}/></button>)}
      </div>
      <div className="wall-order"><strong>{n===1?'Mechanizm':'Pole '+(index+1)+' z '+n}</strong>
        {n>1 && <div><button type="button" aria-label="Przesuń pole wcześniej" disabled={!index} onClick={()=>move(-1)}><Icon name={vertical?'ChevronUp':'ChevronLeft'} size={15}/></button>
          <button type="button" aria-label="Przesuń pole dalej" disabled={index===n-1} onClick={()=>move(1)}><Icon name={vertical?'ChevronDown':'ChevronRight'} size={15}/></button></div>}
      </div>
    </div>
    <label>{n===1?'Rodzaj włącznika':'Osprzęt · pole '+(index+1)}
      <select aria-label="Mechanizm w ramce" value={slot.type} onChange={e=>selectType(e.target.value as Insert)}>
        {n>1 && <optgroup label="Gniazda i osprzęt">{inserts.map(v=><option key={v}>{v}</option>)}</optgroup>}
        <optgroup label="Włączniki analogowe">{switches.map(v=><option key={v}>{v}</option>)}</optgroup>
      </select>
    </label>
    {isSwitch(slot.type) ? <>
      {linked()}{twoKeys(slot.type)&&linked(true)}
      <small>Wybierz obwód poza KNX lub opisz działanie. Punkt świetlny dodasz w kroku 02 w sekcji „Poza KNX”.</small>
    </> : <label>Opis pola<input aria-label="Opis pola" maxLength={100} value={slot.label??''} placeholder="Np. gniazdo przy biurku" onChange={e=>patch({label:e.target.value})}/></label>}
  </section>;
}
