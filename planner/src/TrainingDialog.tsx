import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Check, ChevronDown, GraduationCap, X } from 'lucide-react';
import type { Project } from './model';
import { guideChoices, guideTarget, liveCue, rememberHint, trainingComplete, type Cue, type Hint } from './training';
import { alignGuide, revealControl } from './guide-layout';
import { steps } from './assistant';
import { guideTasks, type GuideActivity } from './guide-progress';
import './training.css';

type Props = {
  activity: GuideActivity;
  project:Project|null; step:number; roomId:string; pointId:string; exported:number;
  start:number; restart:number; save:(step:number)=>void; exit:(n:number)=>void;
};
type Current = {host:HTMLElement; cue:Cue};
const nameFields='[data-guide="project-name"],[data-guide="room-name"],.floor-editor input:not([type=file]),.circuit-heading input';

function StepProgress({project, step, activity, withoutPdf}: {
  project: Project; step: number; activity: GuideActivity; withoutPdf: boolean;
}) {
  const tasks = useMemo(() => guideTasks(project, step, activity, withoutPdf), [project, step, activity, withoutPdf]);
  const done = tasks.filter(t => t.done === t.total).length;
  const summary = `${steps[step]} — wykonano ${done} z ${tasks.length} zadań`;
  return <details className="live-tasks">
    <summary aria-label={summary} title="Lista zadań tego kroku">
      <span className="live-progress" aria-hidden="true">
        {tasks.map(t => <i key={t.label} title={`${t.label} · ${t.done}/${t.total}`}>
          <span style={{width: `${100 * t.done / t.total}%`}}/>
        </i>)}
      </span>
      <span aria-live="polite" aria-atomic="true">{done}/{tasks.length}</span>
      <ChevronDown size={13} aria-hidden="true"/>
    </summary>
    <ul>{tasks.map(t => <li key={t.label}>
      <span>{t.label}</span>
      {t.done === t.total ? <Check size={14} aria-label="Wykonano" role="img"/> : <span>{t.done}/{t.total}</span>}
    </li>)}</ul>
  </details>;
}

export function Training({project,step,roomId,pointId,start,restart,save,exit,exported,activity}:Props) {
  const [current,setCurrent]=useState<Current>();
  const [mini,setMini]=useState(false);
  const [skipped,setSkipped]=useState<Cue['skip']>();
  const [editing,setEditing]=useState<HTMLInputElement|null>(null);
  const [history,setHistory]=useState<Hint[]>([]);
  const [review,setReview]=useState<number>();
  const initialExports=useRef(exported);
  const completed=exported>initialExports.current;
  const saved=useRef(start);
  const panel=useRef<HTMLElement>(null), outline=useRef<HTMLDivElement>(null);
  const index=current?.cue.index;
  const past=review===undefined ? undefined : history[review];
  // A previous control may no longer exist (e.g. after importing a plan).
  // Show the instruction without reopening a dialog or changing the workspace.
  const target=past && current ? guideTarget(current.host,past.selector,true) ??
    (past.selector==='.plan-empty button' ? guideTarget(current.host,'.plan-toolbar [aria-label="Wczytaj rzut PDF"]',true) : undefined)
    : current?.cue.target;

  // A hint and its back arrow only belong to the workspace where they appeared.
  useLayoutEffect(()=>{
    setHistory([]);
    setReview(undefined);
    setSkipped(undefined);
    initialExports.current=exported;
  },[step,project?.id,restart]);
  useLayoutEffect(()=>{
    if(!current)return;
    setReview(undefined);
    // Form controls may be replaced during one operation. Remember only hints
    // that stayed on screen, not transient states between two React updates.
    const id=window.setTimeout(()=>setHistory(items=>rememberHint(items,current.cue)),80);
    return ()=>window.clearTimeout(id);
  },[current]);

  // A name can be complete without a blur, especially on touch screens.
  // Wait for a pause in typing, or advance immediately on Tab/Enter.
  useLayoutEffect(()=>{
    let timer=0;
    let field:HTMLInputElement|null=null;
    const finish=()=>{
      window.clearTimeout(timer);
      if(field?.isConnected && field.matches('.circuit-heading input') && field.value.trim())
        setSkipped('name');
      field=null;
      setEditing(null);
    };
    const type=(event:Event)=>{
      const el=event.target;
      if(!(el instanceof HTMLInputElement) || !el.matches(nameFields))return;
      window.clearTimeout(timer);
      field=el;
      setEditing(el);
      if(!(event instanceof InputEvent && event.isComposing))timer=window.setTimeout(finish,850);
    };
    const blur=(event:FocusEvent)=>{if(event.target===field)finish();};
    const enter=(event:KeyboardEvent)=>{if(event.target===field && event.key==='Enter' && !event.isComposing)finish();};
    setEditing(null);
    // Let React commit the field first. Updating the guide in capture phase
    // can restore the old controlled value before the first keystroke lands.
    document.addEventListener('input',type);
    document.addEventListener('compositionend',type,true);
    document.addEventListener('focusout',blur,true);
    document.addEventListener('keydown',enter,true);
    return ()=>{
      window.clearTimeout(timer);
      document.removeEventListener('input',type);
      document.removeEventListener('compositionend',type,true);
      document.removeEventListener('focusout',blur,true);
      document.removeEventListener('keydown',enter,true);
    };
  },[step,project?.id]);

  useLayoutEffect(()=>{
    function refresh() {
      const dialog=Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1);
      const host=dialog??document.body;
      const cue=document.querySelector('.help-panel:popover-open') ? undefined :
        liveCue(dialog??document,project,step,roomId,pointId,skipped,completed,editing);
      setCurrent(old=>!cue ? undefined : old?.host===host && old.cue.target===cue.target &&
        old.cue.title===cue.title && old.cue.text===cue.text && old.cue.index===cue.index &&
        old.cue.selector===cue.selector && old.cue.skip===cue.skip ? old : {host,cue});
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
      if(!(el instanceof Element) || el.closest('#knx-szkolenie'))return;
      setReview(undefined);
      if(event.type==='click'){
        if(el.closest('.sensor-catalog button')) setSkipped('sensor');
        if(el.closest('.sensor-key-map button,.key-list button,.touch-tiles button')) setSkipped('key');
        if(el.closest('[data-guide="add-room"],[data-guide="add-floor"],[data-drop-room],.control-tile,.point-tile,.function-summary,.circuit-add button,.circuit-choice,.scene-idea,.scene-card-toggle,.scene-shortcuts button,.key-picker footer .primary')) setSkipped(undefined);
        if(step===0 && el.closest('[data-guide="add-room"],[data-drop-room]')) setSkipped('plan');
        if(el.closest('.circuit-row .circuit-preset,.key-actions .temperature-actions button')) setSkipped('settings');
      }
      if(event.type==='change' && (el instanceof HTMLInputElement || el instanceof HTMLSelectElement)){
        if(el.matches('.action-fields select[aria-label$=": cel"],.scene-add select,.scene-room-picker select')) setSkipped(undefined);
        if(el.matches('.action-fields select[aria-label$=": działanie"],.level-control input')){
          const accepted=!!el.value && el.value!=='Do ustalenia';
          if(el.closest('.scene-editor')) setSkipped(accepted ? 'scene' : undefined);
          if(el.closest('.key-actions')) setSkipped(accepted ? 'settings' : undefined);
        }
      }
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
  },[project,step,roomId,pointId,skipped,completed,editing]);
  useEffect(()=>{
    if(index===undefined)return;
    const value=completed?trainingComplete:index;
    if (value!==saved.current) {saved.current=value;save(value);}
  },[index,completed]);
  useLayoutEffect(()=>{
    if (!panel.current || !outline.current) return;
    const card=panel.current, ring=outline.current;
    const place=()=>alignGuide(target,card,ring);
    const viewport=window.visualViewport;
    if(!mini && target)revealControl(target);
    card.firstElementChild?.scrollTo(0,0);
    const resize=new ResizeObserver(place);
    resize.observe(card);
    if(target)resize.observe(target);
    if(target?.parentElement)resize.observe(target.parentElement);
    const pan=new MutationObserver(place);
    if(target?.matches('.plan-sheet') && target.parentElement)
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
  },[current,mini,target,past]);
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
  const hint=past??cue;
  const intro=hint.index===0 && /project-actions|project-setup|project-name|empty-start/.test(hint.selector);
  const progressStep=cue.index===21 ? 4 : step;
  const done=completed && cue.index===21;
  const previous=(review??history.length-1)-1;
  return createPortal(<div id="knx-szkolenie" data-guide-index={hint.index} data-review={!!past}>
    <div ref={outline} className="live-ring" hidden={mini || !target} aria-hidden="true"/>
    <aside ref={panel} className="live-coach" data-mini={mini} aria-label="Asystent projektu">
      <div className="live-body">
      <div className="live-heading">
        {!mini && previous>=0 ?
          <button type="button" className="live-back" aria-label="Poprzednia wskazówka" title="Poprzednia wskazówka"
            onClick={()=>setReview(previous)}><ArrowLeft size={17}/></button> : <GraduationCap size={19}/>}
        <strong>Asystent</strong><small>{intro?'Start':steps[progressStep]}</small>
        <button type="button" aria-label={mini?'Rozwiń asystenta':'Zwiń asystenta'} onClick={()=>setMini(!mini)}><ChevronDown size={16}/></button>
        <button type="button" aria-label="Zamknij asystenta" onClick={()=>exit(saved.current)}><X size={16}/></button>
      </div>
      {!mini && <>
        {!intro && project && <StepProgress key={progressStep} project={project} step={progressStep}
          activity={activity} withoutPdf={skipped==='plan'}/>}
        <div aria-live="polite" aria-atomic="true"><h3>{hint.title}</h3><p>{hint.text}</p></div>
        {(past || cue.skip || done) && <div className="live-actions">
          {past ? <button type="button" className="live-primary" onClick={()=>setReview(undefined)}>Bieżąca wskazówka <ArrowRight size={15}/></button> :
            done ? <button className="live-primary" type="button" onClick={()=>exit(trainingComplete)}>Zakończ</button> :
            cue.skip && <button type="button" onClick={()=>setSkipped(cue.skip)}>{guideChoices[cue.skip]}</button>}
        </div>}
      </>}
      </div>
    </aside>
  </div>,host);
}
