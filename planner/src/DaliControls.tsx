import { useState, type PointerEvent } from 'react';
import { clamp, daliSpec, fitLook, hclKelvin, minKelvin, maxKelvin, typeLabel, type Dali, type DaliLook } from './dali';
import type { Circuit } from './model';
import type { Command } from './behavior';
import { lightsOff } from './scene-timing';

function wheelColor(hue:number,saturation:number) {
  return '#'+[0,4,2].map(n=>{
    const k=(n+hue*6)%6;
    const value=1-saturation*Math.max(0,Math.min(k,4-k,1));
    return Math.round(255*value).toString(16).padStart(2,'0');
  }).join('');
}
function cursor(color:string) {
  const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const high=Math.max(r,g,b),delta=high-Math.min(r,g,b);
  if (!delta) return {left:'50%',top:'50%'};
  const angle=Math.PI/3*(high===r?(g-b)/delta:high===g?2+(b-r)/delta:4+(r-g)/delta);
  return {left:(50+48*Math.cos(angle)*delta/high)+'%',top:(50+48*Math.sin(angle)*delta/high)+'%'};
}
function Wheel({color,change,name}:{color:string;change:(color:string)=>void;name:string}) {
  const move=(e:PointerEvent<HTMLDivElement>)=>{
    const rect=e.currentTarget.getBoundingClientRect();
    const x=(e.clientX-rect.left)/rect.width-.5, y=(e.clientY-rect.top)/rect.height-.5;
    change(wheelColor((Math.atan2(y,x)/Math.PI/2+1)%1,Math.min(1,Math.hypot(x,y)*2)));
  };
  return <div className="dali-wheel-row">
    <div className="dali-wheel" aria-hidden="true" onPointerDown={e=>{if(e.button===0){e.currentTarget.setPointerCapture(e.pointerId);move(e);}}}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))move(e);}}>
      <i style={cursor(color)}/>
    </div>
    <label><input type="color" aria-label={'Kolor · '+name} value={color} onChange={e=>change(e.target.value)}/>{color.toUpperCase()}</label>
  </div>;
}

function Channels({d,look,name,change}:{d:Dali;look:DaliLook;name:string;change:(v:DaliLook)=>void}) {
  const low=minKelvin(d), high=maxKelvin(d);
  const automatic=look.automatic ?? (look.kelvin==null && d.hcl);
  const kelvin=automatic?hclKelvin(d,new Date().getHours()):look.kelvin??clamp(3000,low,high);
  return <>
    {d.type==='TW' && <><label className="dali-level"><span>{kelvin} K</span>
      <input type="range" className="dali-kelvin" aria-label={'Barwa bieli · '+name} min={low} max={high} value={kelvin}
        onChange={e=>change({...look,kelvin:+e.target.value,automatic:undefined})}/></label>
      {d.hcl && <button className="outline dali-hcl" type="button" aria-pressed={!!automatic}
        onClick={()=>change({...look,automatic:!automatic||undefined,kelvin:automatic?kelvin:undefined})}>HCL · {automatic?'automatycznie':'ręcznie'}</button>}</>}
    {(d.type==='RGB'||d.type==='RGBW') && <Wheel color={look.color??'#ffffff'} name={name}
      change={color=>change({...look,color})}/>}
    {d.type==='RGBW' && <label className="dali-level"><span>W · {look.white??0}%</span><input type="range" aria-label={'Kanał biały · '+name}
      min={0} max={100} value={look.white??0} onChange={e=>change({...look,color:look.color??'#ffffff',white:+e.target.value})}/></label>}
  </>;
}

const suggestions=[
  {name:'Poranek',level:80,kelvin:4000,fade:30}, {name:'Praca',level:100,kelvin:5000,fade:2},
  {name:'Kolacja',level:40,kelvin:2700,fade:5}, {name:'Kino',level:10,kelvin:2200,fade:10},
  {name:'Noc',level:5,kelvin:2200,fade:3}
];

export function DaliAction({item,value,label,change,scene}:{item:Circuit;value:Command;label:string;change:(v:Command)=>void;scene?:boolean}) {
  const d=daliSpec(item), look=value.look??{};
  const update=(patch:DaliLook)=>change({...value,look:fitLook(patch,item)});
  const colored=look.color||look.kelvin||look.automatic;
  return <div className="dali-action">
    <div className="row spread"><strong>{typeLabel(d.type)}</strong>
      <label>Przejście (s)<input type="number" aria-label={'Czas przejścia · '+label} min={0} max={3600} step={1} placeholder="0"
        value={look.fade??''} onChange={e=>{ const n=+e.target.value; if (Number.isInteger(n)&&n>=0&&n<=3600) update({...look,fade:n||undefined}); }}/></label>
    </div>
    {scene && (d.type==='TW'||d.type==='DT6') && <select aria-label={'Propozycje światła · '+label} value="" onChange={e=>{
      const preset=suggestions.find(x=>x.name===e.target.value);
      if (preset) change({...value,action:preset.level+'%',look:fitLook({kelvin:preset.kelvin,fade:preset.fade},item)});
    }}>
      <option value="">Propozycje światła…</option>
      {suggestions.map(x=><option key={x.name} value={x.name}>{x.name} · {x.level}%{d.type==='TW'?' · '+clamp(x.kelvin,minKelvin(d),maxKelvin(d))+' K':''} · {x.fade} s</option>)}
    </select>}
    {d.type!=='DT6' && !lightsOff(value.action) && <>
      <label className="check"><input type="checkbox" checked={!!colored} onChange={e=>update(e.target.checked ?
        {...look,...(d.type==='TW'?d.hcl?{automatic:true}:{kelvin:clamp(3000,minKelvin(d),maxKelvin(d))}:{color:'#ffffff'})} :
        {fade:look.fade})}/>Ustaw barwę</label>
      {colored && <Channels d={d} look={look} name={label} change={update}/>}
    </>}
  </div>;
}

export function ScreenColor({d,name,initial}:{d:Dali;name:string;initial:DaliLook}) {
  const [trial, setTrial]=useState<DaliLook>();
  return <div className="sc5-color"><Channels d={d} look={trial??initial} name={name} change={setTrial}/></div>;
}
