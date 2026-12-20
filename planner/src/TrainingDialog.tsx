import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, GraduationCap, MousePointer2, MousePointerClick, X } from 'lucide-react';
import type { Project } from './model';
import { guideChoices, guideTopics, liveCue, resumeChapter, topicOf, trainingComplete, type Cue } from './training';
import { alignGuide, revealControl } from './guide-layout';
import './training.css';

type Props = {
  project:Project|null; step:number; roomId:string; pointId:string; busy:boolean; exported:number;
  start:number; go:(n:number)=>void; save:(step:number)=>void; exit:(n:number)=>void;
};
type Current = {host:HTMLElement; cue:Cue};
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
    const chapter=resumeChapter(project,start);
    if (step===0 && chapter>0) go(chapter);
  },[project?.id]);
  useLayoutEffect(()=>{setSkipped(undefined);initialExports.current=exported;},[step,project?.id]);
  useLayoutEffect(()=>{
    function refresh() {
      const dialog=Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1);
      const host=dialog??document.body;
      const cue=document.querySelector('.help-panel:popover-open') ? undefined :
        liveCue(dialog??document,project,step,roomId,pointId,skipped,completed);
      setCurrent(old=>!cue ? undefined : old?.host===host && old.cue.target===cue.target &&
        old.cue.title===cue.title && old.cue.text===cue.text && old.cue.index===cue.index &&
        old.cue.show===cue.show && old.cue.skip===cue.skip ? old : {host,cue});
    }
    let id=0;
    const queue=()=>{if(!id) id=requestAnimationFrame(()=>{id=0;refresh();});};
    const observer=new MutationObserver(changes=>{
      if(changes.some(item=>!(item.target instanceof Element && item.target.closest('#knx-szkolenie'))))queue();
    });
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:[
      'open','hidden','aria-expanded','aria-pressed','data-mode','data-corners','data-ready','data-played','data-unset','data-needs-initial','data-picked','disabled'
    ]});
    const clicked=(event:Event)=>{
      const el=event.target;
      if(!(el instanceof Element))return;
      if(el.closest('.sensor-catalog button')) setSkipped('sensor');
      if(el.closest('.sensor-key-map button')) setSkipped('key');
      if(el.closest('[data-guide="add-room"],[data-guide="add-floor"],[data-drop-room],.control-tile,.point-tile,.function-summary,.circuit-add button,.scene-idea')) setSkipped(undefined);
      if(el.closest('.key-picker footer .primary')) setSkipped(undefined);
      if((event.type==='click' && el.closest('.circuit-row .circuit-preset')) ||
        (event.type==='change' && el.closest('.circuit-heading input'))) setSkipped('settings');
      if(event.type==='change' && el.closest('.scene-editor .action-fields select[aria-label$="działanie"],.scene-editor .level-control input')) setSkipped('scene');
      if((event.type==='click' && el.closest('.key-actions .temperature-actions button')) ||
        (event.type==='change' && el.closest('.key-actions select[aria-label$="działanie"],.key-actions .level-control input'))) setSkipped('settings');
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
    const place=()=>alignGuide(target,card,ring);
    const viewport=window.visualViewport;
    if(!mini)revealControl(target);
    card.firstElementChild?.scrollTo(0,0);
    const resize=new ResizeObserver(place);
    resize.observe(target);resize.observe(card);
    if(target.parentElement)resize.observe(target.parentElement);
    const pan=new MutationObserver(place);
    if(target.matches('.plan-sheet') && target.parentElement)
      pan.observe(target.parentElement,{attributes:true,attributeFilter:['style']});
    place();
    window.addEventListener('scroll',place,true);
    window.addEventListener('resize',place);
    document.addEventListener('transitionend',place);
    document.addEventListener('animationend',place);
    viewport?.addEventListener('resize',place);
    viewport?.addEventListener('scroll',place);
    const id=requestAnimationFrame(place);
    return ()=>{
      resize.disconnect();pan.disconnect();cancelAnimationFrame(id);
      window.removeEventListener('scroll',place,true);
      window.removeEventListener('resize',place);
      document.removeEventListener('transitionend',place);
      document.removeEventListener('animationend',place);
      viewport?.removeEventListener('resize',place);
      viewport?.removeEventListener('scroll',place);
    };
  },[current,mini]);
  useEffect(()=>{
    if(!show || !current)return;
    const {cue}=current;
    const el=cue.target;
    revealControl(el);
    if (panel.current && outline.current) alignGuide(el,panel.current,outline.current);
    const open=cue.show==='open';
    // Only navigation, menus and tool selection may be demonstrated. Data changes stay manual.
    const id=window.setTimeout(()=>{
      setShow(false);
      if(!el.isConnected || el.matches(':disabled'))return;
      if(open && el.matches('button,summary') && !el.closest('form')) el.click();
      else if(cue.show==='focus') {
        el.focus({preventScroll:true});
        if(el instanceof HTMLInputElement)el.select();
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
  const topic=topicOf(cue.index);
  const intro=cue.index===0 && (!project || !!host.querySelector('.project-actions,.project-setup'));
  const done=completed && cue.index===21;
  return createPortal(<div id="knx-szkolenie" data-guide-index={cue.index}>
    <div ref={outline} className="live-ring" data-motion={show ? cue.show??'point':'idle'} hidden={mini} aria-hidden="true">
      {show && <><div className="live-example"/><MousePointer2 size={26}/></>}
    </div>
    <aside ref={panel} className="live-coach" data-mini={mini} aria-label="Asystent projektu">
      <div className="live-body">
      <div className="live-heading"><GraduationCap size={19}/><strong>Asystent</strong><small>{intro?'Start':`${topic+1}/${guideTopics.length} · ${guideTopics[topic].label}`}</small>
        <button type="button" aria-label={mini?'Rozwiń asystenta':'Zwiń asystenta'} onClick={()=>setMini(!mini)}><ChevronDown size={16}/></button>
        <button type="button" aria-label="Zamknij asystenta" onClick={()=>exit(saved.current)}><X size={16}/></button>
      </div>
      {!mini && <>
        <div className="live-progress" aria-hidden="true">{guideTopics.map((s,i)=><i key={s.from} data-active={!intro && i<=topic}/>)}</div>
        <div aria-live="polite"><h3>{cue.title}</h3><p>{show && (cue.show==='polygon'||cue.show==='rectangle')
          ? 'To przykład ruchu kursora. Wskaż narożniki swojego pokoju. Pokaz nie zapisuje obrysu.' : cue.text}</p></div>
        <div className="live-actions">
          {cue.skip && <button type="button" onClick={()=>setSkipped(cue.skip)}>{guideChoices[cue.skip]}</button>}
          {done ? <button className="live-primary" type="button" onClick={()=>exit(trainingComplete)}>Zakończ</button> :
          <button type="button" className="live-primary" disabled={show || busy} onClick={()=>setShow(true)}><MousePointerClick size={16}/>Pokaż jak</button>}
        </div>
      </>}
      </div>
    </aside>
  </div>,host);
}
