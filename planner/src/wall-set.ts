import type { Circuit, Project } from './model';
import type { Layer } from './installation';

export const frameControl = 'Ramka wielokrotna';
export const switchControl = 'Włącznik analogowy';
export const wallControls = [frameControl, switchControl];
export function wallOptions(visible:readonly Layer[]){
  if (visible.includes('Elektryka')) return wallControls;
  return visible.includes('Sieć') || visible.includes('AV') ? [frameControl] : [];
}
export const switches = ['Jednobiegunowy','Świecznikowy','Schodowy','Schodowy podwójny','Krzyżowy','Przycisk chwilowy','Roletowy'] as const;
export const inserts = ['Gniazdo 230 V','RJ45','Podwójne RJ45','TV / SAT','USB','Zaślepka','Inny osprzęt'] as const;
export type Insert = typeof switches[number] | typeof inserts[number];
export type WallModule = { type: Insert; label?: string; second?: string; target?: string; target2?: string };
export type WallSet = { direction: 'horizontal'|'vertical'; slots: WallModule[] };
export const isSwitch = (t: Insert) => switches.some(s=>s===t);
export const twoKeys = (t: Insert) => t==='Świecznikowy'||t==='Schodowy podwójny';
export const moduleLayer = (t: Insert): Layer => t==='TV / SAT'?'AV':t.includes('RJ45')?'Sieć':'Elektryka';
export const slotTitle = (s: WallModule) => (isSwitch(s.type) ? 'Włącznik · ' : '') + s.type;
export function defaultSet(control: string): WallSet {
  return control===switchControl
    ? {direction:'vertical',slots:[{type:'Jednobiegunowy'}]}
    : {direction:'horizontal',slots:[{type:'Gniazdo 230 V'},{type:'Gniazdo 230 V'}]};
}
export function defaultInsert(visible:readonly Layer[]):Insert {
  return visible.includes('Elektryka')?'Gniazdo 230 V':visible.includes('Sieć')?'RJ45':'TV / SAT';
}
export function resizeSet(c: Circuit, count: number, type:Insert='Gniazdo 230 V') {
  const set=c.wallSet;
  if (!set || !Number.isInteger(count) || count>5 || count<1 || (count===1 && !isSwitch(set.slots[0].type))) return;
  set.slots.splice(count);
  while (set.slots.length<count) set.slots.push({type});
  const next=count===1?switchControl:frameControl;
  if (c.name===c.control && c.control!==next) c.name=next;
  c.control=next;
}
export function switchTargets(p: Project) {
  return p.rooms.flatMap(room=>room.circuits.filter(c=>c.scope==='plan'&&!c.wallSet&&
    (c.kind==='Oświetlenie'||c.kind==='Osłony'||['Wentylator kanałowy','Gniazdo ścienne','Gniazdo elewacyjne','Gniazdo ogrodowe'].includes(c.control)))
    .map(c=>({id:c.id,label:[room.floor,room.name,c.name].join(' · ')})));
}
export const switchUses = (p:Project,id:string) => p.rooms.some(r=>r.circuits.some(c=>c.wallSet?.slots.some(s=>s.target===id || s.target2===id)));
export function describeSet(set: WallSet) {
  return set.slots.length===1 ? 'Pojedynczy' : set.slots.length+(set.slots.length===5?' pól':' pola')+' · '+(set.direction==='vertical'?'pionowo':'poziomo');
}
export function describeSlot(slot: WallModule, labels: Map<string,string>) {
  const text=(target?:string,note?:string)=>[target && labels.get(target),note].filter(Boolean).join(' · ');
  const a=text(slot.target,slot.label), b=text(slot.target2,slot.second);
  return twoKeys(slot.type) ? ['1. '+(a||'Do ustalenia'),'2. '+(b||'Do ustalenia')].join(' / ') : a;
}
export function wallRows(p:Project,codes:Map<string,string>) {
  const labels=new Map(switchTargets(p).map(t=>[t.id,t.label]));
  return p.rooms.flatMap(r=>r.circuits.flatMap(c=>c.wallSet?.slots.map((s,i)=>[
    [r.floor,r.name].join(' · '),[codes.get(c.id),c.name].filter(Boolean).join(' · '),describeSet(c.wallSet!),
    String(i+1),slotTitle(s),describeSlot(s,labels)||'—',
  ])??[]));
}
