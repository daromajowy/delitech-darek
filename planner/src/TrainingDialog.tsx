import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { GraduationCap, ListChecks, MousePointer2, MousePointerClick } from 'lucide-react';
import { Icon } from './components';
import { steps } from './assistant';
import { chapterStart, chapters, lessons, practicePosition } from './training';
import { LayoutIcon } from './SensorPicker';
import { f50, variants } from './sensor-layout';
import { ThemeSwitch, type usePlannerTheme } from './PlannerTheme';
import { TrainingPlan } from './TrainingPlan';
import './training.css';

const rooms = ['Salon','Jadalnia','Kuchnia','Gabinet','Hol','Łazienka','Sypialnia'];
const positions = [[19,46],[54,46],[82,46],[14,76],[40,73],[61,75],[84,75]];
const icons = ['Layers','Lightbulb','SlidersHorizontal','Waypoints','FileText'];
const functions = [['Światło','Lightbulb'],['Osłony','Blinds'],['Klimat','Thermometer'],['Multimedia','Clapperboard'],['Ochrona','LockKeyhole'],['Energia','Zap'],['Ogród','Trees'],['Zewnętrzne','Fence']];
const scenes = [['Kino','Clapperboard'],['Wieczór','Sunset'],['Poranek','Sunrise'],['Noc','Moon'],['Wyjście','LogOut'],['Relax','Armchair'],['Goście','Users'],['Kolacja','Utensils']];
const num = (i: number) => String(i+1).padStart(2,'0');
const icon = (name:string, size=16) => <Icon name={name} size={size}/>;
const clamp = (n:number,min:number,max:number) => Math.max(min,Math.min(n,max));

function positionTip(el: HTMLElement) {
  const button = el.querySelector<HTMLElement>('[data-goal]');
  const ring = el.querySelector<HTMLElement>('.ks-ring');
  const tip = el.querySelector<HTMLElement>('.ks-guide');
  if (!button || !tip || !ring) return;
  const f = el.getBoundingClientRect(), b=button.getBoundingClientRect();
  const x=b.left-f.left, y=b.top-f.top, cx=x+b.width/2, cy=y+b.height/2;
  Object.assign(ring.style,{left:x-3+'px', top:y-3+'px',width:b.width+6+'px',height:b.height+6+'px'});
  if (getComputedStyle(tip).position !== 'absolute') return;
  const gap = 21, w=tip.offsetWidth,h=tip.offsetHeight;
  const run = el.querySelector<HTMLElement>('.ks-run')?.getBoundingClientRect();
  const left = x>w+gap+14 && x>f.width*.45;
  let side = left ? 'left' : 'right';
  let l = left ? x-gap-w : x+b.width+gap, t = cy-h*.34;
  if (run) {
    side = button.dataset.goal==='run' ? 'below':'center';
    l=run.left-f.left+(run.width-w)/2; t=run.bottom-f.top+gap;
  } else if (button.dataset.goal==='next' || l+w>f.width-10) {
    side = cy > f.height*.5 ? 'above':'below';
    l = cx-w/2; t=side==='above' ? y-gap-h : y+b.height+gap;
  }
  l=clamp(l,11,f.width-w-11); t=clamp(t,11,f.height-h-11);
  const axis = side==='left'||side==='right';
  Object.assign(tip.style,{left:l+'px',top:t+'px'});
  tip.dataset.side=side;
  tip.style.setProperty('--tip',clamp((axis ? cy-t : cx-l)-6,13,(axis ? h:w)-25)+'px');
}

type Props = {
  start: number; appearance: ReturnType<typeof usePlannerTheme>;
  save: (step:number) => void; exit: (step:number) => void;
};

// This isolated exercise receives no project, upload, export or editing callbacks.
export function Training({start,appearance,save,exit}:Props) {
  const dialog=useRef<HTMLDialogElement>(null), frame=useRef<HTMLDivElement>(null);
  const [n,setStep]=useState(start), [index,setIndex]=useState(false);
  const [demo,setDemo]=useState(false), [zoom,setZoom]=useState(false), [floor,setFloor]=useState(false);
  const [point,setPoint]=useState([21,21]), [hint,setHint]=useState('');
  const drag=useRef<{id:number;x:number;y:number} | null>(null);
  const dropped=useRef(false);
  const [moving,setMoving]=useState(false);
  const [stage,goal,title,text] = lessons[n] ?? [4,'done','',''];
  const done = n === lessons.length;
  const lit = n===19;
  function move(step: number) {
    setIndex(false); setDemo(false); setHint(''); setMoving(false);
    if(step<=3 || step>=10) setZoom(false);
    if(step===0)setPoint([21,21]);
    if(step!==18 && step!==19) setFloor(false);
    setStep(step); save(step);
  }
  useLayoutEffect(()=>{
    const d=dialog.current!;
    d.showModal();
    return () => d.close();
  },[]);
  useLayoutEffect(()=>{
    const el=frame.current!;
    const place=()=>positionTip(el);
    const observer=new ResizeObserver(place);
    const target=el.querySelector<HTMLElement>('[data-goal]');
    observer.observe(el);
    if(target)observer.observe(target);
    const guide=el.querySelector<HTMLElement>('.ks-guide');
    if(guide)observer.observe(guide);
    place();
    const focus = el.querySelector<HTMLElement>('[data-focus]') ?? target;
    focus?.focus({preventScroll:true});
    const d=dialog.current!;
    d.scrollTop=0;
    if(focus && focus.getBoundingClientRect().bottom>d.getBoundingClientRect().bottom-8) {
      d.scrollTop=focus.getBoundingClientRect().bottom-d.getBoundingClientRect().bottom+24;
    }
    return ()=>observer.disconnect();
  },[n,index,zoom,floor,hint]);
  useEffect(()=>{
    if(!demo)return;
    const el=frame.current!;
    const cursor=el.querySelector<HTMLElement>('.ks-pointer')!, button=el.querySelector<HTMLElement>('[data-goal]')!;
    const origin=el.querySelector<HTMLElement>('.ks-demo')!.getBoundingClientRect();
    const a=cursor.getBoundingClientRect(), b=button.getBoundingClientRect();
    const at=(d:DOMRect)=>`translate(${d.x+d.width/2-a.x}px,${d.y+d.height/2-a.y}px)`;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animation=reduced ? null : cursor.animate([{transform:at(origin)},{transform:at(b),offset:.6},{transform:at(b)+' scale(.8)',offset:.75},{transform:at(b)}],{duration:930,easing:'ease-in-out',fill:'forwards'});
    const timer=setTimeout(()=>{if(n===5)setPoint([21,21]); move(n+1);},reduced?440:1100);
    return ()=>{clearTimeout(timer);animation?.cancel();};
  },[demo,n]);

  function coords(x:number,y:number) {
    const rect=frame.current!.querySelector('.ks-floor')!.getBoundingClientRect();
    return practicePosition((x-rect.left)/rect.width,(y-rect.top)/rect.height,zoom);
  }
  function place(x:number,y:number) {
    const p=coords(x,y);
    if(p){setPoint(p);move(6);}
    else setHint('Wskaż salon w lewym górnym rogu rzutu. Podświetliliśmy go na zielono.');
  }
  function dragMove(e:PointerEvent<HTMLButtonElement>){
    const from=drag.current;
    if(!from || from.id!==e.pointerId || Math.hypot(e.clientX-from.x,e.clientY-from.y)<5)return;
    const bounds=frame.current!.getBoundingClientRect();
    const ghost=frame.current!.querySelector<HTMLElement>('.ks-ghost')!;
    Object.assign(ghost.style,{left:(e.clientX-bounds.left-40)+'px',top:(e.clientY-bounds.top-18)+'px'});
    setMoving(true);
  }
  function target(id:string) {
    const active=goal===id;
    return {'data-goal':active?id:undefined,disabled:!active,'aria-describedby':active?'ks-instruction':undefined,
      onClick:()=>{if(active)move(n+1);}};
  }
  function menu() {setDemo(false);setIndex(!index);}
  function plan() {
    const x=point[0]*(zoom ? 710/300:1),y=point[1]*(zoom?460/267:1);
    const low=n>=6 && point[1]>29;
    return <div className={`ks-floor${lit?' ks-lit':''}${zoom?' is-near':''}`} onClick={e=>{
      if(n===5 && e.detail){e.stopPropagation();place(e.clientX,e.clientY);}
    }}>
      <TrainingPlan zoom={zoom}/>
      <div className="ks-tags">
        {(n===5||moving) && <div className="ks-dropzone"/>}
        {rooms.map((name,i)=>{
          if(i && (zoom || (stage===3 && !floor)))return null;
          const style={left:positions[i][0]*(zoom?710/300:1)+'%',top:(!i && low ? 15 : positions[i][1])*(zoom?460/267:1)+'%'};
          if(!i && n===1)return <button key={i} {...target('salon')} className="ks-pin selected" style={style}>{name}</button>;
          return <span key={i} className={'ks-pin'+(i?'':' selected')} style={style}>{name}</span>;
        })}
        {n===5 && <button className="ks-pin ks-place" aria-label="Umieść kinkiety w salonie" {...target('point')}
          onClick={e=>{if(!e.detail){setPoint([21,21]);move(6);}}}
          style={{left:(zoom?50:21)+'%',top:(zoom?36:21)+'%'}}>{icon('Plus')}</button>}
        {n>=6 && <span className="ks-pin ks-flex ks-light" style={{left:clamp(x,10,90)+'%',top:clamp(y,7,92)+'%'}}>{icon('Lightbulb',13)}{lit?'30%':'O-01'}</span>}
        {n>=13 && <span className="ks-pin ks-point" style={{left:'35%',top:(low?15:46)+'%'}}>P01</span>}
      </div>
    </div>;
  }
  const action=(id:string,label:string,ico:string,cls='ks-line')=><button type="button" className={cls} {...target(id)}>{icon(ico)}{label}</button>;
  function pane() {
    if(stage===0)return <><h3>Pomieszczenia</h3><span>Parter</span>{rooms.slice(0,4).map((r,i)=><div key={i} className={'ks-item'+(!i&&n===2?' good':'')}>{icon(['Sofa','Utensils','CookingPot','LampDesk'][i])}{r}</div>)}</>;
    if(n<=5)return <><h3>Funkcje · Salon</h3><p>Przeciągnij funkcję na rzut lub kliknij kafelek.</p>
      <div className="ks-grid">{functions.map(([name,ico],i)=>i ? <div key={i} className="ks-tile">{icon(ico,18)}{name}<span className="ks-add">+</span></div> :
        <button key={i} {...target('light')} className="ks-tile ks-grab" onPointerDown={e=>{
          if(e.button===0 && e.isPrimary){dropped.current=false;e.currentTarget.setPointerCapture(e.pointerId); drag.current={id:e.pointerId,x:e.clientX,y:e.clientY};}
        }} onPointerMove={dragMove} onPointerCancel={()=>{drag.current=null;setMoving(false);}}
        onPointerUp={e=>{if(moving && drag.current?.id===e.pointerId){dropped.current=true;setMoving(false);place(e.clientX,e.clientY);}drag.current=null;}}
        onClick={e=>{if(!e.detail||!dropped.current)move(4);}}>
          {icon(ico,18)}{name}<span className="ks-add">+</span></button>)}
        <div className="ks-tile ks-other">··· &ensp; Inne</div></div>
      {n===3?<><h4>Obwody i urządzenia</h4><div className="ks-group">Pierwszy obwód<small>Wybierz funkcję powyżej</small></div></>:
        <div className="ks-group"><h4>Oświetlenie</h4><div className="ks-flex"><button className="ks-line" onClick={()=>move(6)}>Dodaj obwód</button>{action('locate','Wskaż na rzucie','MapPin')}</div></div>}
    </>;
    if(n<8)return <><h3>Oświetlenie</h3><div className="ks-item">{icon('Lightbulb')}O-01 · Kinkiety</div><div className="ks-field">Pomieszczenie<span className="ks-value">Salon · Parter</span></div>
      <label className="ks-field">Rodzaj sterowania<select disabled={n!==6} data-goal={n===6?'dim':undefined} value={n===6?'Włącz / wyłącz':'Ściemnianie'} onChange={()=>move(7)}><option>Włącz / wyłącz</option><option>Ściemnianie</option></select></label></>;
    if(n===8)return <><h3>Sceny · Salon</h3><p>Wybierz propozycję sceny.</p><div className="ks-grid">{scenes.map(([name,ico],i)=><button key={name} {...target(i===1?'evening':'')} className="ks-tile">{icon(ico,18)}{name}</button>)}</div><h4>Twoje sceny</h4><p>Brak dodanych scen</p></>;
    if(n<=10)return <><h3>Sceny · Salon</h3><div className="ks-item good">{icon('Sunset')}Wieczór</div><label className="ks-field">Kinkiety · Ściemnianie<select disabled={n!==9} data-goal={n===9?'level':undefined} value={n===9?'50%':'30%'} onChange={()=>move(10)}><option>50%</option><option>30%</option></select></label><p>Scena ustawia jasność kinkietów. Pozostałe obwody zachowują swój stan.</p></>;
    if(n===11)return <><h3>Przyciski i czujniki</h3>{action('add','Dodaj urządzenie','Plus')}<p>Dodaj przycisk, czujnik lub panel do salonu.</p></>;
    if(n===12)return <><h3>Dodaj urządzenie</h3><h4>JUNG F50</h4><div className="ks-models">{variants.filter(v=>v.sensor===f50).map(v=><button key={v.keys} {...target(v.keys===4?'sensor':'')} className="ks-tile"><LayoutIcon layout={v}/>{v.keys===2?'2 klawisze':v.keys===4?'4 klawisze':v.keys+' klawiszy'}</button>)}</div></>;
    if(n===15||n===16)return <><h3>Wybierz obwody i sceny</h3><p>Klawisz 1 · Krótkie naciśnięcie</p><h4>Salon · Parter</h4><div className="ks-item">{icon('Lightbulb')}Kinkiety</div><h4>Sceny</h4>
      <button {...target('choose')} className={'ks-item'+(n===16?' good':'')}>{icon('Sunset')}Wieczór{icon(n===16?'Check':'Plus')}</button>{action('apply','Zastosuj','Check','ks-primary')}</>;
    if(stage===2)return <><h3>P01 · Przy wejściu</h3><div className="ks-split"><span>Salon · Parter</span>JUNG F50</div>
      <div className="ks-device"><LayoutIcon layout={{sensor:f50,keys:4}}/><button {...target('key')} aria-label="Klawisz 1">1</button></div>
      {n>13 && <><h4>Klawisz 1</h4><div className="ks-split">Krótkie naciśnięcie{action('pick','Dodaj kilka','Plus')}</div>{n===17 && <div className="ks-item good">{icon('Sunset')}Wieczór</div>}</>}</>;
    if(stage===3)return <><h3>Działanie domu</h3><div className="ks-item">P01 · Przy wejściu</div><h4>Symulacja</h4>
      <button data-goal={!lit?'run':undefined} className="ks-item good ks-run" onClick={()=>move(lit?18:19)}>{icon('Play')}{lit?'Powtórz próbę':'Klawisz 1'}</button>
      <div className="ks-group">Scena · Wieczór<div className="ks-divider"/>Kinkiety · {lit?'30%':'—'}</div></>;
    return <><h3>{n===20?'Spis ustaleń':'Dokumentacja'}</h3>{n===20?<><div className="ks-item">7 pomieszczeń</div><div className="ks-item">1 obwód światła</div><div className="ks-item">1 punkt sterowania</div><div className="ks-item">Scena · Wieczór</div></>:<><p>Willa Sosnowa · Projekt szkoleniowy</p>{action('preview','Pobierz PDF','FileText','ks-item good')}<p>Opis projektu i rzut ze znacznikami</p><div className="ks-item">XLSX</div><p>Zestawienie obwodów, scen i klawiszy</p></>}</>;
  }
  const guide = <section className="ks-guide ks-pop" aria-label="Wskazówka">
    <div className="ks-tutor"><span><GraduationCap size={17}/>Pierwsza scena</span><div className="ks-fill"/><small>{n+1} / {lessons.length}</small>
      <button className="ks-small-btn" aria-label="Plan szkolenia" onClick={menu}><ListChecks size={17}/></button>
      <button className="ks-small-btn" aria-label="Zamknij i zapamiętaj miejsce" onClick={()=>exit(n)}>{icon('X')}</button></div>
    <div className="ks-steps">{chapters.map((_,i)=><i key={i}><b style={{width:clamp((n-chapterStart(i))/((chapterStart(i+1)<0 ? lessons.length:chapterStart(i+1))-chapterStart(i)),0,1)*100+'%'}}/></i>)}</div>
    <div className="ks-copy" id="ks-instruction" aria-live="polite"><h3>{title}</h3><p>{hint||text}</p></div>
    <div className="ks-buttons"><button className="ks-line" aria-label="Poprzednie zadanie" disabled={!n} onClick={()=>move(n-1)}>{icon('ArrowLeft')}</button>
      <button onClick={()=>move(n+1)}>Pomiń</button><button className="ks-primary ks-demo" disabled={demo} onClick={()=>setDemo(true)}><MousePointerClick size={16}/>Pokaż jak</button></div>
  </section>;
  const page = stage===4 ? <div className="ks-page"><h3>Willa Sosnowa</h3><p>Spis ustaleń · Parter</p><TrainingPlan/>
    <div className="ks-statrow">Obwód O-01<span>Kinkiety · 30%</span></div><div className="ks-statrow">Scena „Wieczór”<span>P01 · Klawisz 1</span></div></div>
    : stage===3 && !floor ? <div className="ks-page">Scena · Wieczór<div className="ks-divider"/>
      <div className="ks-playline"><span>{icon('PanelsTopLeft',21)}Klawisz 1</span>{icon('ArrowRight')}<span>{icon('Sunset',21)}Wieczór</span>{icon('ArrowRight')}<span>{icon('Lightbulb',21)}{lit?'30%':'Kinkiety'}</span></div>{plan()}</div>
    : n===0 ? <div className="ks-empty">{icon('FileText',30)}<h3>Rzut projektu</h3>{action('pdf','Wczytaj PDF','Upload')}<small>Parter.pdf · przykład</small></div> : plan();
  const tabs:ReactNode=stage===1?<><button className={n<8?'ks-on':''} onClick={()=>move(3)}>{icon('Lightbulb',14)}Obwody</button>
    <button disabled>{icon('Cpu',14)}Urządzenia domu</button><button {...target('scenes')} className={n>=8?'ks-on':''}>{icon('Clapperboard',14)}Sceny</button></>:
    stage===3?<><button className={floor?'':'ks-on'} onClick={()=>setFloor(false)}>Przepływ</button><button className={floor?'ks-on':''} onClick={()=>setFloor(true)}>Rzut</button></>:
    stage===4?action('export','Eksport','FolderOpen'):null;
  return createPortal(<dialog id="knx-szkolenie" aria-label="Za rękę · szkolenie Projektanta KNX" ref={dialog} onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(index)menu();else exit(n);}}>
    <div className="ks-window"><div className="ks-frame" ref={frame} data-step={n} data-moving={moving} data-demonstrating={demo}>
      <header className="ks-block ks-header" inert={index||done}>
        <img className="kn-logo" alt="Delitech Automatyka" src={appearance.theme==='dark'?'brand/delitech-automatyka-negatyw.svg':'brand/delitech-automatyka.svg'}/>
        <div className="ks-ident"><strong>Willa Sosnowa</strong><small>Projekt szkoleniowy</small></div>
        <span className="ks-lessonflag ks-flex">{icon('CircleCheck',14)}Tryb ćwiczeń</span>
        <button className="ks-help" data-live="true" onClick={menu}><GraduationCap size={19}/><span>Za rękę<small>{Math.min(n+1,lessons.length)} z {lessons.length}</small></span></button>
        <div className="ks-themes"><ThemeSwitch {...appearance}/></div>
        {stage<4 && <button {...target('next')} className="ks-primary ks-topnext">Dalej {icon('ArrowRight',14)}</button>}
        <button onClick={()=>exit(n)} aria-label="Wyjdź ze szkolenia" title="Wyjdź ze szkolenia">{icon('X',19)}</button>
      </header>
      <main className="ks-main" inert={index||done}>
        <div className="ks-title"><h2><span className="ks-number">{num(stage)}</span>{steps[stage]}</h2>{tabs && <div className="ks-tabs">{tabs}</div>}</div>
        <nav className="ks-block ks-rail" aria-label="Etapy szkolenia">{steps.map((s,i)=><button key={i} aria-label={s} title={s} aria-pressed={i===stage} onClick={()=>move(chapterStart(i))}>{icon(icons[i],17)}{num(i)}</button>)}</nav>
        {!index&&!done&&guide}
        <div className="ks-board">
          <section className="ks-plan">{stage<3 && <div className="ks-plantop"><span>{icon('FileText',14)}{n?'Parter.pdf · 1/1':'Brak PDF'}</span>
            {n>0 && <div className="ks-zoom"><button data-go="fit" onClick={()=>setZoom(!zoom)}>{icon('Maximize2',13)}{zoom?'Cały rzut':'Zbliż pokój'}</button></div>}</div>}
            <div className="ks-floorhost">{page}</div></section>
          <aside className="ks-block ks-pane">{pane()}</aside>
        </div>
      </main>
      <div className="ks-block ks-footer" inert={index||done}>{stage<=1?rooms.map((r,i)=><span className={'ks-room'+(!i&&n>=2?' selected':'')} key={r}>{icon(['Sofa','Utensils','CookingPot','LampDesk','DoorOpen','Bath','BedDouble'][i])}{r}</span>)
        :<div className="ks-footlabel">{icon(icons[stage])}{stage===2?'P01 · Przy wejściu · JUNG F50':stage===3?'Wieczór · Salon':'Podsumowanie projektu'}</div>}</div>
      {!index&&!done && <div className="ks-ring" aria-hidden="true"><div className="ks-pointer" data-demo={demo}><MousePointer2 size={26}/></div></div>}
      <div hidden={!moving} className="ks-ghost">{icon('Lightbulb')}Światło</div>
      {(index||done) && <div className="ks-scrim"/>}
      {index && <section className="ks-guide ks-menu" role="dialog" aria-label="Plan szkolenia">
        <div className="ks-split"><h3>Za rękę · Pierwsza scena</h3><button onClick={menu} aria-label="Zamknij plan szkolenia">{icon('X')}</button></div>
        <p>Ćwicz na przykładowym projekcie. Możesz wrócić do dowolnej lekcji.</p>
        <div className="ks-index">{chapters.map((c,i)=><button key={i} aria-current={i===stage?'step':undefined} onClick={()=>move(chapterStart(i))}><b>{i<stage?icon('Check'):num(i)}</b>{c}</button>)}</div>
        <button data-focus className="ks-primary" onClick={menu}>Wznów · {n+1} z {lessons.length}</button>
        <div className="ks-split"><button onClick={()=>move(0)}>Od początku</button><button onClick={()=>exit(n)}>Zakończ na dziś</button></div>
      </section>}
      {done && <section className="ks-guide ks-complete"><div className="ks-finished">{icon('CircleCheck',20)}Szkolenie ukończone</div>
        <div className="ks-copy"><h3>Twoja pierwsza scena działa</h3><p>W ćwiczeniu klawisz 1 uruchamia scenę „Wieczór” i ustawia światło w salonie na 30%.</p>
        <p>W Projektancie podpowiedzi znajdziesz na pasku. Szkolenie „Za rękę” możesz ponownie włączyć w Asystencie.</p></div>
        <button data-focus className="ks-primary" onClick={()=>exit(n)}>Wróć do Projektanta</button><button onClick={()=>move(0)}>Powtórz od początku</button></section>}
    </div></div>
  </dialog>,document.body);
}
