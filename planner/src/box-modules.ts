import type { Circuit } from './model';
import type { electricalSymbols } from './electrical-symbols';

export const floorFinishes=['Deska','Panele','Mikrocement','Wykładzina','Gres'];
export const isSocketBox=(c?:Circuit)=>c?.control==='Floorbox' || c?.control==='Gniazdo blatowe';
export const boxModules=[
  {key:'sockets', label:'230 V', symbol:'Gniazdo 230 V'},
  {key:'boxLan', label:'RJ45', symbol:'RJ45'},
  {key:'boxUsb', label:'USB-A', symbol:'USB'},
  {key:'boxTypeC', label:'USB-C', symbol:'USB-C'},
  {key:'boxHdmi', label:'HDMI', symbol:'HDMI'},
  {key:'boxTv', label:'TV / SAT', symbol:'TV / SAT'},
] as const;
export type BoxKey=typeof boxModules[number]['key'];
export type BoxSymbol={symbol:keyof typeof electricalSymbols; count:number; label:string};

export function boxCount(c:Circuit,key:BoxKey) {
  const count=Number(c.details?.[key]);
  return Number.isInteger(count) && count>0 ? Math.min(count,100) : key==='sockets'?1:0;
}

export function changeCount(c:Circuit,key:BoxKey,n:number) {
  if (!isSocketBox(c) || !Number.isInteger(n) || n<(key==='sockets'?1:0) || n>100) return;
  const data=c.details??={};
  if (n===0) delete data[key];
  else data[key]=String(n);
  if (key==='sockets' && Number(data.switched)>n) data.switched=String(n);
}

export function boxContent(c:Circuit):BoxSymbol[] {
  return !isSocketBox(c) ? [] : boxModules.flatMap(({key,label,symbol})=>{
    const count=boxCount(c,key);
    return count ? [{label,symbol,count}] : [];
  });
}

// Keep every connector type visible without covering the room with a large box.
export function boxSymbols(c:Circuit):BoxSymbol[] {
  const groups=boxContent(c);
  return groups.reduce((sum,g)=>sum+g.count,0)>6 ? groups
    : groups.flatMap(g=>Array.from({length:g.count},()=>({...g,count:1})));
}
export function boxSummary(c:Circuit) {
  return boxContent(c).map(g=>g.count+' × '+g.label).join(', ');
}
