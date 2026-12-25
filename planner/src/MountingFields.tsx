import { useState } from 'react';
import { Icon } from './components';
import { items, mount, type Edit, type Item } from './architecture';
import { pairedMarks } from './boundary-pair';
import { knownScale } from './architecture';
import { fromEnd, measuredLine } from './wall-geometry';
import { useDimension } from './WallPicker';
import { dimensionLayer } from './installation';
import { usePlanLayers } from './LayerContext';
import type { Project } from './model';

type Props = { project: Project; edit: Edit; target: string; pin?: number };

export function MountingFields({project,edit,target,pin=0}:Props) {
  const [picked,pick]=useState('');
  const rows=items(project).filter(i=>i.key===target || i.c?.id===target);
  const item=rows.find(i=>i.key===picked)??rows[pin]??rows[0];
  if (!item) return null;
  const ref=item.d.boundary && measuredLine(project,item);
  const perpendicular=pairedMarks(item,knownScale(project,item.pos));
  const info=[perpendicular?.map(m=>m.cm.toLocaleString('pl-PL')+' cm').join(' / '),ref && 'od '+ref.from+' '+fromEnd(ref.line.length,ref.offset,ref.from)+' cm',
    item.height!=null && 'H '+item.height+' cm'].filter(Boolean).join(' · ');
  return <details className="mounting-fields" key={target}>
    <summary><Icon name="Ruler" size={16}/>Montaż<small>{info || 'Wysokość i wymiar'}</small><Icon name="ChevronDown" size={15}/></summary>
    {rows.length>1 && <label>Znacznik na rzucie
      <select aria-label="Znacznik na rzucie" value={item.key} onChange={e=>pick(e.target.value)}>
        {rows.map(i=><option value={i.key} key={i.key}>{i.code} · {i.name}</option>)}
      </select>
    </label>}
    <HeightField key={item.key+'-'+item.height} project={project} item={item} edit={edit}/>
  </details>;
}

function HeightField({item,edit}:{project:Project;item:Item;edit:Edit}) {
  const [,select]=useDimension();
  const enabled=usePlanLayers().includes(dimensionLayer);
  const [value,setValue]=useState(String(item.height??''));
  const max=item.pt ? 500 : 10000;
  const invalid=!Number.isInteger(Number(value)) || Number(value)<0 || Number(value)>max;
  const changed=value!==String(item.height??'');
  function save() {
    if (!invalid && changed) edit(p=>mount(p,item.key,{height:value===''?undefined:Number(value)}));
  }
  return <div className="mount-form">
    <label>Wysokość od posadzki (cm)
      <input type="number" min={0} step={1} max={max} value={value} placeholder="Do ustalenia"
        onChange={e=>setValue(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();save();}}}/>
    </label>
    {invalid && <small role="alert">Podaj pełne centymetry od 0 do {max}.</small>}
    {changed && <button className="outline" type="button" disabled={invalid} onClick={save}>Zapisz wysokość</button>}
    {item.pos && (enabled ? <button type="button" disabled={invalid} className="outline" onClick={()=>{save();select({key:item.key});}}>
      <Icon name="Ruler" size={14}/>{item.d.boundary || item.d.edgePair?'Edytuj odległość od ściany':'Odległość od ściany'}
    </button> : <small>Włącz warstwę „Wymiary”, aby ustawić odległość od granicy.</small>)}
  </div>;
}
