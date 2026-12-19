import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, GraduationCap, MousePointer2, MousePointerClick, X } from 'lucide-react';
import type { Project } from './model';
import { steps } from './assistant';
import { chapterOf, liveCue, trainingComplete, type Cue } from './training';
import './training.css';

type Props = {
  project:Project|null; step:number; roomId:string; pointId:string; busy:boolean; exported:number;
  start:number; go:(n:number)=>void; save:(step:number)=>void; exit:(n:number)=>void;
};
type Current = {host:HTMLElement; cue:Cue};
const clamp = (n:number,min:number,max:number)=>Math.max(min,Math.min(n,max));

// The outline is a sibling of the real control, including inside native modal dialogs.
// Nothing in this layer catches pointer events over the plan or emits drawing events.
function align(target:HTMLElement, card:HTMLElement, ring:HTMLElement) {
  const box=target.getBoundingClientRect();
  const width=document.documentElement.clientWidth, height=window.innerHeight;
  const left=clamp(box.left,4,width-4), right=clamp(box.right,4,width-4);
  const top=clamp(box.top,4,height-4), bottom=clamp(box.bottom,4,height-4);
  const cx=(left+right)/2, cy=(top+bottom)/2;
  const visible=right>left && bottom>top && !!target.getClientRects().length;
  ring.hidden=!visible;
  if (visible) Object.assign(ring.style,{left:left-3+'px', top:top-3+'px', width:right-left+6+'px', height:bottom-top+6+'px'});
  const w=card.offsetWidth,h=card.offsetHeight,margin=10,gap=20;
  const dialog=target.closest('dialog')?.getBoundingClientRect();
  let x=cx-w/2, y=cy-h/2, side='above';
  if (!visible || card.dataset.mini==='true') {
    x=width-w-margin; y=height-h-margin;
    const dock = document.querySelector('.room-dock')?.getBoundingClientRect();
    if (!dialog && dock && dock.bottom > y && dock.top < height) {
      const map = document.querySelector('.stage-map')?.getBoundingClientRect();
      if (map) x=map.left+(map.width-w)/2;
      y=dock.top > h+2*margin ? dock.top-h-margin : margin;
    }
  } else if (dialog && dialog.right+gap+w+margin<=width) { x=dialog.right+gap;side='right'; }
  else if (dialog && dialog.top-gap-h>=margin) { y=dialog.top-gap-h; }
  else if (right+gap+w+margin<=width) { x=right+gap;side='right'; }
  else if (left-gap-w>=margin) { x=left-gap-w;side='left'; }
  else if (bottom+gap+h<=height-margin) { y=bottom+gap;side='below'; }
  else if (top-gap-h>=margin) y=top-gap-h;
  else {
    x=cx>width/2?margin:width-margin-w;
    y=cy>=height/2?margin:height-h-margin;
  }
  // Keep the result button usable when the guide moves on to “Dalej”.
  if (visible && target.matches('[data-guide="next"]') && card.dataset.mini!=='true') {
    const tools=document.querySelector('.orbit-workspace .stage-toolbar');
    const bar=tools?.getBoundingClientRect();
    const start=tools?.firstElementChild?.getBoundingClientRect().left;
    if (bar && start!==undefined && bar.top<Math.max(margin,y)+h && bar.bottom>y) {
      if (start-gap-w>=margin) x=start-gap-w;
      else if (bar.bottom+gap+h<=height-margin) {
        y=bar.bottom+gap;
        side='below';
      }
    }
  }
  card.dataset.side=side;
  Object.assign(card.style,{left:clamp(x,margin,width-w-margin)+'px',top:clamp(y,margin,height-h-margin)+'px'});
}

export function Training({project,step,roomId,pointId,start,save,exit,go,busy,exported}:Props) {
  const [current,setCurrent]=useState<Current>();
  const [mini,setMini]=useState(false);
  const [skipped,setSkipped]=useState<Cue['skip']>();
  const [show,setShow]=useState(false);
  const initialExports=useRef(exported);
  const completed=exported>initialExports.current;
  const saved=useRef(start);
  const panel=useRef<HTMLElement>(null), outline=useRef<HTMLDivElement>(null);
  const target=current?.cue.target, index=current?.cue.index;
  const resumed=useRef(false);
  useEffect(()=>{
    if (resumed.current || !project) return;
    resumed.current=true;
    if (step===0 && start>0 && chapterOf(start)>0 && project.rooms.length) go(chapterOf(start));
  },[project?.id]);
  useLayoutEffect(()=>{setSkipped(undefined);initialExports.current=exported;},[step,project?.id]);
  useLayoutEffect(()=>{
    function refresh() {
      const dialog=Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1);
      const host=dialog??document.body;
      const cue=document.querySelector('.help-panel:popover-open') ? undefined :
        liveCue(dialog??document,project,step,roomId,pointId,skipped,completed);
      setCurrent(old=>!cue ? undefined : old?.host===host && old.cue.target===cue.target &&
        old.cue.title===cue.title && old.cue.text===cue.text && old.cue.index===cue.index ? old : {host,cue});
    }
    let id=0;
    const queue=()=>{if(!id) id=requestAnimationFrame(()=>{id=0;refresh();});};
    const observer=new MutationObserver(changes=>{
      if(changes.some(item=>!(item.target instanceof Element && item.target.closest('#knx-szkolenie'))))queue();
    });
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:[
      'open','hidden','aria-expanded','aria-pressed','data-mode','data-corners','data-ready','data-played','disabled'
    ]});
    const clicked=(event:Event)=>{
      const el=event.target;
      if(!(el instanceof Element))return;
      if(el.closest('.sensor-catalog button')) setSkipped('sensor');
      if(el.closest('.sensor-key-map button')) setSkipped('key');
      if(el.closest('.key-picker footer .primary')) setSkipped(undefined);
      if(event.type==='click' && el.closest('.circuit-row .circuit-preset')) setSkipped('settings');
      if(event.type==='change' && el.closest('.scene-editor .action-fields select')) setSkipped('scene');
      queue();
    };
    document.addEventListener('click',clicked,true);
    document.addEventListener('change',clicked,true);
    document.addEventListener('input',queue,true);
    document.addEventListener('toggle',queue,true);
    refresh();
    return ()=>{
      observer.disconnect();cancelAnimationFrame(id);
      document.removeEventListener('click',clicked,true);
      document.removeEventListener('change',clicked,true);
      document.removeEventListener('input',queue,true);
      document.removeEventListener('toggle',queue,true);
    };
  },[project,step,roomId,pointId,skipped,completed,busy]);
  useEffect(()=>{
    if(index===undefined)return;
    const value=completed?trainingComplete:index;
    if (value!==saved.current) {saved.current=value;save(value);}
  },[index,completed]);
  useLayoutEffect(()=>{
    setShow(false);
    if (!target || !panel.current || !outline.current) return;
    const card=panel.current, ring=outline.current;
    const place=()=>align(target,card,ring);
    const resize=new ResizeObserver(place);
    resize.observe(target);resize.observe(card);
    place();
    window.addEventListener('scroll',place,true);
    window.addEventListener('resize',place);
    const id=requestAnimationFrame(place);
    return ()=>{resize.disconnect();cancelAnimationFrame(id);window.removeEventListener('scroll',place,true);window.removeEventListener('resize',place);};
  },[target,mini,current?.cue.title]);
  useEffect(()=>{
    if(!show || !current)return;
    const {cue}=current;
    const el=cue.target;
    el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    if (panel.current && outline.current) align(el,panel.current,outline.current);
    const open=cue.show==='open';
    // Only navigation, menus and tool selection may be demonstrated. Data changes stay manual.
    const id=window.setTimeout(()=>{
      setShow(false);
      if(!el.isConnected || el.matches(':disabled'))return;
      if(open && el.matches('button,summary') && !el.closest('form')) el.click();
      else if(cue.show==='focus') {
        const field=el.querySelector<HTMLElement>('.circuit-preset[aria-pressed=true]') ?? el;
        field.focus({preventScroll:true});
        if(field instanceof HTMLInputElement)field.select();
      }
    },open?850:cue.show==='polygon'||cue.show==='rectangle'?3200:1500);
    const cancel=(e:Event)=>{if(e.target instanceof Element && !e.target.closest('#knx-szkolenie'))setShow(false);};
    document.addEventListener('pointerdown',cancel,true);
    document.addEventListener('keydown',cancel,true);
    return ()=>{clearTimeout(id);document.removeEventListener('pointerdown',cancel,true);document.removeEventListener('keydown',cancel,true);};
  },[show,current]);
  useEffect(()=>{
    const close=(e:KeyboardEvent)=>{
      if(e.key==='Escape' && !e.defaultPrevented && current?.host===document.body && !document.querySelector('dialog[open],:popover-open'))
        exit(saved.current);
    };
    window.addEventListener('keydown',close);
    return ()=>window.removeEventListener('keydown',close);
  },[current,exit]);
  if(!current)return null;
  const {host,cue}=current;
  const done=completed && cue.index===21;
  return createPortal(<div id="knx-szkolenie" data-guide-index={cue.index}>
    <div ref={outline} className="live-ring" data-motion={show ? cue.show??'point':'idle'} hidden={mini} aria-hidden="true">
      {show && <><div className="live-example"/><MousePointer2 size={26}/></>}
    </div>
    <aside ref={panel} className="live-coach" data-mini={mini} aria-label="Przewodnik po projekcie">
      <header><GraduationCap size={19}/><strong>Za rękę</strong><small>{step+1}/5 · {steps[step]}</small>
        <button type="button" aria-label={mini?'Rozwiń przewodnik':'Zwiń przewodnik'} onClick={()=>setMini(!mini)}><ChevronDown size={16}/></button>
        <button type="button" aria-label="Zamknij przewodnik" onClick={()=>exit(saved.current)}><X size={16}/></button>
      </header>
      {!mini && <>
        <div className="live-progress" aria-hidden="true">{steps.map((s,i)=><i key={s} data-active={i<=step}/>)}</div>
        <div aria-live="polite"><h3>{cue.title}</h3><p>{show && (cue.show==='polygon'||cue.show==='rectangle')
          ? 'To przykład ruchu kursora. Wskaż narożniki swojego pokoju. Pokaz nie zapisuje obrysu.' : cue.text}</p></div>
        <footer>
          {cue.skip && <button type="button" onClick={()=>setSkipped(cue.skip)}>{cue.skip==='plan'?'Bez PDF':cue.skip==='settings'||cue.skip==='scene'?'Dalej':'Wybrano'}</button>}
          {done ? <button className="live-primary" type="button" onClick={()=>exit(trainingComplete)}>Zakończ</button> :
          <button type="button" className="live-primary" disabled={show || busy} onClick={()=>setShow(true)}><MousePointerClick size={16}/>Pokaż jak</button>}
        </footer>
      </>}
    </aside>
  </div>,host);
}
