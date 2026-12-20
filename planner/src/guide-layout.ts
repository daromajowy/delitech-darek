type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;
type Side = 'above' | 'below' | 'left' | 'right';
const clamp = (n:number, min:number, max:number) => Math.max(min, Math.min(n, max));
const margin = 8, gap = 22;

// Keep the tip aligned with the highlighted control even at the edges of the screen.
export function bubblePosition(target:Box, view:Box, width:number, height:number, vertical:boolean, preferred?:Side) {
  const {left,right,top,bottom}=target;
  const cx=(left+right)/2, cy=(top+bottom)/2;
  const space={
    left:left-view.left, right:view.right-right, above:top-view.top, below:view.bottom-bottom,
  };
  const across:Side[]=space.left>=space.right ? ['left','right'] : ['right','left'];
  const along:Side[]=space.above>=space.below ? ['above','below'] : ['below','above'];
  const order=vertical ? [...along,...across] : [...across,...along];
  if(preferred)order.unshift(preferred);
  const horizontal=(s:Side)=>s==='left'||s==='right';
  const room=(s:Side)=>space[s]-gap-margin-(horizontal(s)?width:height);
  const side=order.find(s=>room(s)>=0) ?? order.reduce((a,b)=>room(a)>=room(b)?a:b);
  const x=clamp(side==='right'?right+gap:side==='left'?left-gap-width:cx-width/2,
    view.left+margin,view.right-margin-width);
  const y=clamp(side==='below'?bottom+gap:side==='above'?top-gap-height:cy-height/2,
    view.top+margin,view.bottom-margin-height);
  const tip=horizontal(side) ? clamp(cy-y,18,height-18) : clamp(cx-x,18,width-18);
  return {x,y,side,tip};
}

function viewport() {
  const v=window.visualViewport;
  const left=v?.offsetLeft??0, top=v?.offsetTop??0;
  return { left,top,right:left+Math.min(document.documentElement.clientWidth,v?.width??innerWidth),
    bottom:top+(v?.height??innerHeight) };
}

// The editor contains independently scrollable panels, dialogs and a zoomable PDF.
function visibleBox(target:HTMLElement, view:Box) {
  const clip={...view};
  for(let parent=target.parentElement;parent && parent!==document.body;parent=parent.parentElement) {
    const style=getComputedStyle(parent);
    if(style.overflowX==='visible' && style.overflowY==='visible' && !parent.matches('dialog'))continue;
    const bounds=parent.getBoundingClientRect();
    if(style.overflowX!=='visible'){
      clip.left=Math.max(clip.left,bounds.left);
      clip.right=Math.min(clip.right,bounds.right);
    }
    if(style.overflowY!=='visible'){
      clip.top=Math.max(clip.top,bounds.top);
      clip.bottom=Math.min(clip.bottom,bounds.bottom);
    }
    // A native modal is in the top layer; scroll panels behind it cannot clip it.
    if(parent.matches('dialog:modal'))break;
  }
  const rect=target.getBoundingClientRect();
  return {left:Math.max(rect.left,clip.left),right:Math.min(rect.right,clip.right),
    top:Math.max(rect.top,clip.top),bottom:Math.min(rect.bottom,clip.bottom)};
}

export function revealControl(target:HTMLElement) {
  if(target.matches('.plan-sheet'))return;
  const box=visibleBox(target,viewport()), rect=target.getBoundingClientRect();
  if(box.right-box.left<rect.width-1 || box.bottom-box.top<rect.height-1)
    target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
}

export function alignGuide(target:HTMLElement|undefined, card:HTMLElement, ring:HTMLElement) {
  const view=viewport(), box=target ? visibleBox(target,view) : view;
  const {left,right,top,bottom}=box;
  const mini=card.dataset.mini==='true';
  const point=!!target && !mini && right-left>2 && bottom-top>2 && target.isConnected;
  ring.hidden=!point;
  // Keep the vertical step switcher reachable even with the task list open.
  const steps = !card.closest('dialog') && document.querySelector('nav.steps')?.getBoundingClientRect();
  if (steps && steps.height > steps.width && left >= steps.right && view.right - steps.right >= card.offsetWidth + 2 * margin)
    view.left = Math.max(view.left, steps.right);
  card.style.maxWidth=Math.max(1,view.right-view.left-2*margin)+'px';
  const vertical=!!target?.closest('dialog,.scene-ideas,.room-dock,.topbar,.stage-toolbar,.simulation-strip');
  // On a very short screen leave the control accessible and scroll the hint itself.
  const width=card.offsetWidth;
  const narrow=Math.max(left-view.left,view.right-right)<width+gap+margin;
  const available=Math.max(top-view.top,view.bottom-bottom)-gap-margin;
  const maxHeight=point && narrow ? Math.max(100,available) : view.bottom-view.top-2*margin;
  card.style.setProperty('--guide-height',maxHeight+'px');
  const height=card.offsetHeight;
  if(!target || !point){
    delete card.dataset.side;
    const dock=document.querySelector('.room-dock')?.getBoundingClientRect();
    const base=dock && !target?.closest('dialog') && dock.top>view.top+height+margin*2
      ? Math.min(view.bottom,dock.top) : view.bottom;
    Object.assign(card.style,{left:view.right-width-margin+'px',top:base-height-margin+'px'});
    return;
  }
  Object.assign(ring.style,{left:left-3+'px',top:top-3+'px',width:right-left+6+'px',height:bottom-top+6+'px'});
  let preferred:Side|undefined;
  if(target.closest('.project-actions,.scene-ideas'))preferred='above';
  // The compact toolbar sits over the device list. Leave the first keys clickable.
  const toolbar=target.closest('.orbit-workspace > .stage-toolbar');
  if(toolbar && getComputedStyle(toolbar).display==='grid')preferred='right';
  // Point from outside the picker, leaving other circuits and scenes selectable.
  if(target.closest('dialog.key-picker')){
    const nearLeft=left-view.left<view.right-right;
    preferred=nearLeft?'left':'right';
    if(Math.min(left-view.left,view.right-right)<width+gap+margin)preferred='above';
  }
  const {x,y,side,tip}=bubblePosition(box,view,width,height,vertical,preferred);
  card.dataset.side=side;
  card.style.setProperty('--guide-tip',tip+'px');
  Object.assign(card.style,{left:x+'px',top:y+'px'});
}
