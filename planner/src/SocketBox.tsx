import type { Circuit, Project } from './model';
import { type Detail, type Edit, mount } from './architecture';
import { boxModules, boxCount, boxSymbols, changeCount, floorFinishes, type BoxSymbol } from './box-modules';
import { FloorboxInfo } from './FloorboxInfo';
import { Icon } from './components';
import { electricalSymbols } from './electrical-symbols';
import { inAutomation, switchedCount } from './installation';
import { NumberField } from './ArchitecturePoint';
import './socket-box.css';

function Symbol({type}:{type:BoxSymbol['symbol']}) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={electricalSymbols[type]}/></svg>;
}

export function SocketSymbols({symbols}:{symbols:BoxSymbol[]}) {
  return <span className="socket-symbols" aria-hidden="true" style={{gridTemplateColumns:'repeat('+Math.min(3,symbols.length)+',auto)'}}>
    {symbols.map(({symbol,count,label},i)=><span key={i} title={count+' × '+label} data-insert={label}>
      <Symbol type={symbol}/>{count>1 && <b>×{count}</b>}
    </span>)}
  </span>;
}

export function SocketBox({item,project,edit,update}:{
  item:Circuit; project:Project; edit:Edit; update:(fn:(c:Circuit)=>void)=>void;
}) {
  const d=project.architecture?.details.find(d=>d.key===item.id);
  const set=(change:Partial<Detail>)=>edit(p=>mount(p,item.id,change));
  const floor=item.control==='Floorbox';
  const field=(key:'floor'|'cover'|'reference'|'opening'|'inserts',label:string,placeholder='')=>
    <label>{label}<input maxLength={150} value={d?.[key]??''} placeholder={placeholder}
      onChange={e=>set({[key]:e.target.value})}/></label>;
  return <section className="socket-box" aria-label={'Konfiguracja · '+item.control}>
    <div className="socket-box-title"><strong>{item.control}{floor && <FloorboxInfo standalone/>}</strong><SocketSymbols symbols={boxSymbols(item)}/></div>
    {floor ? <>
      <span>Wykończenie podłogi</span>
      <div role="group" aria-label="Wykończenie podłogi" className="socket-finishes">
        {floorFinishes.map(v=><button key={v} type="button" aria-pressed={d?.floor===v}
          onClick={()=>set({floor:d?.floor===v?undefined:v})}>{v}</button>)}
      </div>
      {d?.floor && !floorFinishes.includes(d.floor) && field('floor','Zapisane wykończenie')}
    </> : field('floor','Materiał blatu','np. drewno, kamień, laminat')}
    <div className="socket-counts" role="group" aria-label="Gniazda w zestawie">
      {boxModules.map(({key,label,symbol})=>{
        const count=boxCount(item,key), min=key==='sockets'?1:0;
        const change=(n:number)=>update(c=>changeCount(c,key,n));
        return <div key={key} data-filled={count>0}>
          <Symbol type={symbol}/><span>{label}</span>
          <button type="button" disabled={count<=min} aria-label={'Odejmij · '+label} onClick={()=>change(count-1)}><Icon name="Minus" size={13}/></button>
          <input type="number" aria-label={'Liczba gniazd · '+label} value={count} min={min} max={100}
            onFocus={e=>e.target.select()} onChange={e=>change(Math.max(min,Number(e.target.value)))}/>
          <button type="button" disabled={count>=100} aria-label={'Dodaj gniazdo · '+label} onClick={()=>change(count+1)}><Icon name="Plus" size={13}/></button>
        </div>;
      })}
    </div>
    {inAutomation(item) && <label className="socket-switched">Sterowane 230 V
      <select value={switchedCount(item)} onChange={e=>update(c=>{(c.details??={}).switched=e.target.value;})}>
        {Array.from({length:boxCount(item,'sockets')},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
      </select>
    </label>}
    <details className="flow-details compact">
      <summary>Wymiary i montaż<Icon name="ChevronDown" size={14}/></summary>
      <div className="box-pair">
        <NumberField label="Oś X (cm)" value={d?.xCm} update={xCm=>set({xCm})}/>
        <NumberField label="Oś Y (cm)" value={d?.yCm} update={yCm=>set({yCm})}/>
      </div>
      {field('reference','Początek osi')}
      <NumberField label={floor?'Głębokość podłogi (mm)':'Grubość blatu (mm)'} value={d?.depth} update={depth=>set({depth})}/>
      <NumberField label="H od posadzki (cm)" value={item.details?.height ? Number(item.details.height):undefined}
        max={10000} integer update={height=>set({height})}/>
      {field('cover','Wykończenie pokrywy')}
      {field('opening','Otwór i kierunek otwierania')}
      {field('inserts','Dodatkowe wkłady i uwagi')}
    </details>
  </section>;
}
