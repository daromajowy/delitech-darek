import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './components';
import { menuFor, type MenuActions, type MenuPage } from './menu-options';
import './project-menu.css';

const targets = '[data-menu-id],[data-circuit-id],[data-point-id],[data-home-id],[data-ap-id],[data-camera-id],[data-scene-id],[data-room-id],[data-drop-room]';
type Popup = {x:number; y:number; source:HTMLElement; pages:MenuPage[]};

function locate(node:Element, x:number, y:number, ctx:MenuActions) {
  const board=node.closest('.plan-canvas');
  if (!board) ctx={...ctx,dimension:undefined};
  if (board?.classList.contains('placing') || node.closest('.arch-board.aiming')) return;
  let owner=node.closest<HTMLElement>(targets);
  // In the scene preview a passive marker has pointer-events:none. Keep the
  // normal left-click and panning behaviour, but pick that pin on right-click.
  if (board && !node.closest('.circuit-pin,.plan-marker')) {
    const pins=Array.from(board.querySelectorAll<HTMLElement>('.plan-sheet span.circuit-pin'));
    owner=pins.reverse().find(pin=>{
      const r=pin.getBoundingClientRect();
      return x>=r.left && x<=r.right && y>=r.top && y<=r.bottom;
    }) ?? owner;
  }
  const d=owner?.dataset;
  const id=d?.menuId || d?.circuitId || d?.pointId || d?.homeId || d?.cameraId || d?.apId || d?.sceneId || d?.roomId || d?.dropRoom;
  if (id) return menuFor(ctx,{id,pin:d?.pin!==undefined ? Number(d.pin) : undefined,binding:d?.bindingId,wall:d?.wallId});
  if (ctx.room && (board || node.closest('.arch-board,.room-caption,.room-points,.space-room-config,.functions-heading')))
    return menuFor(ctx,{id:ctx.room.id});
}

export function ProjectMenu(props:MenuActions) {
  const [popup,show]=useState<Popup>();
  const current=useRef(props);
  const panel=useRef<HTMLDivElement>(null);
  const root=useRef<HTMLSpanElement>(null);
  useLayoutEffect(()=>{current.current=props;});
  useLayoutEffect(()=>{
    const workspace=root.current?.closest<HTMLElement>('.unified-workspace');
    if (!workspace) return;
    function open(e:MouseEvent|KeyboardEvent) {
      const node=e.target;
      if (!(node instanceof Element) || node.closest('input,textarea,select,[contenteditable=true],a,dialog,[aria-modal=true],[inert]')) return;
      const keyboard=e instanceof KeyboardEvent || (!e.clientX && !e.clientY);
      const rect=node.getBoundingClientRect();
      const x=keyboard?rect.left+rect.width/2:e.clientX, y=keyboard?rect.top+rect.height/2:e.clientY;
      const page=locate(node,x,y,current.current);
      if (!page?.options.length) return;
      e.preventDefault();
      e.stopPropagation();
      show({x,y,pages:[page],source:node.closest<HTMLElement>('button,[tabindex],summary') ?? document.body});
    }
    const key=(e:KeyboardEvent)=>{
      if ((e.key==='F10' && e.shiftKey) || e.key==='ContextMenu') open(e);
    };
    workspace.addEventListener('contextmenu',open,true);
    workspace.addEventListener('keydown',key,true);
    return ()=>{
      workspace.removeEventListener('contextmenu',open,true);
      workspace.removeEventListener('keydown',key,true);
    };
  },[]);
  useLayoutEffect(()=>{ show(undefined); },[props.project,props.step,props.visible]);
  useLayoutEffect(()=>{
    const el=panel.current;
    if (!popup || !el) return;
    const rect=el.getBoundingClientRect();
    el.style.left=Math.max(6,Math.min(innerWidth-rect.width-8,popup.x+4))+'px';
    el.style.top=Math.max(6,Math.min(innerHeight-rect.height-8,popup.y+4))+'px';
    const options=Array.from(el.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    el.scrollTop=0;
    (options.find(b=>!b.classList.contains('project-menu-back')) ?? options[0] ?? el).focus({preventScroll:true});
    const close=()=>show(undefined);
    const outside=(e:Event)=>{if (!(e.target instanceof Node && el.contains(e.target))) close();};
    const keys=(e:KeyboardEvent)=>{
      const index=options.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key==='Tab') return close();
      if (!['Escape','ArrowUp','ArrowDown','ArrowRight','ArrowLeft','Home','End'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key==='Escape') {
        close();
        popup.source.focus({preventScroll:true});
      } else if (e.key==='ArrowLeft') {
        if (popup.pages.length>1) show({...popup,pages:popup.pages.slice(0,-1)});
      } else if (e.key==='ArrowRight') {
        if (options[index]?.dataset.more) options[index].click();
      } else {
        const next=e.key==='Home'?0:e.key==='End'?options.length-1:index+(e.key==='ArrowUp'?-1:1);
        options[(next+options.length)%options.length]?.focus();
      }
    };
    window.addEventListener('keydown',keys,true);
    window.addEventListener('pointerdown',outside,true);
    // A panel may still be scrolling to the last selected point. Only a
    // deliberate new gesture outside the menu should dismiss it.
    window.addEventListener('wheel',outside,{capture:true,passive:true});
    window.addEventListener('blur',close);
    window.addEventListener('resize',close);
    return ()=>{
      window.removeEventListener('keydown',keys,true);
      window.removeEventListener('pointerdown',outside,true);
      window.removeEventListener('wheel',outside,true);
      window.removeEventListener('blur',close);
      window.removeEventListener('resize',close);
    };
  },[popup]);
  const page=popup?.pages.at(-1), app=root.current?.closest('.app');
  return <><span ref={root} hidden/>{popup && page && app && createPortal(
    <div className="project-menu" ref={panel} tabIndex={-1} role="menu" aria-label={page.title}
      onContextMenu={e=>e.preventDefault()}>
      {popup.pages.length>1 && <button type="button" className="project-menu-back" role="menuitem"
        onClick={()=>show({...popup,pages:popup.pages.slice(0,-1)})}><Icon name="ChevronLeft" size={15}/>Wstecz</button>}
      <header>{page.title}{page.detail && <small>{page.detail}</small>}</header>
      {page.options.map((o,i)=><button type="button" key={i} role="menuitem"
        data-more={o.more?'yes':undefined} aria-haspopup={o.more?'menu':undefined}
        data-danger={o.danger} disabled={o.disabled} onClick={()=>{
          if (o.more) show({...popup,pages:[...popup.pages,o.more()]});
          else { show(undefined); o.run?.(); }
        }}>
        <Icon name={o.icon} size={16}/><span>{o.label}{o.detail && <small>{o.detail}</small>}</span>
        {o.more && <Icon name="ChevronRight" size={14}/>}
      </button>)}
    </div>,app)}</>;
}
