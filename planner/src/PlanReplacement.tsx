import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, FileUp, RefreshCw } from 'lucide-react';
import type { Attachment, FloorPlan, Project } from './model';
import { samePlan } from './floors';
import { cm, items, type Edit, type XY } from './architecture';
import { Drawing, useSheet } from './ArchitectureDrawing';
import { fitSheets, pageInUse, replaced } from './architecture-geometry';

type Props={
  project:Project; page:FloorPlan; edit:Edit; busy:boolean; close:()=>void;
  upload:(file:File)=>Promise<Attachment|undefined>;
};

// Replacing a revision is a temporary operation on the current PDF page only.
export function PlanReplacement({project,page,edit,busy,upload,close}:Props) {
  const [target,setTarget]=useState<FloorPlan>();
  const [source,markSource]=useState<XY[]>([]);
  const [dest,markDest]=useState<XY[]>([]);
  const [picking,setPicking]=useState(false);
  const [opacity,fade]=useState(.45);
  const [error,warn]=useState('');
  const input=useRef<HTMLInputElement>(null);
  const back=useRef<HTMLButtonElement>(null);
  const old=useSheet(project.id,page), next=useSheet(project.id,target);
  const first=old.image?.sheet, second=next.image?.sheet;
  const fit=first && second && fitSheets(first,second,source,dest);
  const preview=fit?.ok ? fit : undefined;
  const pickingNew=picking && source.length===3;
  const view=pickingNew || preview ? next : old;
  const files=project.attachments.filter(f=>f.mime==='application/pdf');
  const current=files.find(f=>f.id===page.documentId);
  const label=picking ? (pickingNew?'Nowy PDF':'Obecny PDF')+' · wskaż punkt '+((pickingNew?dest:source).length+1)+' z 3'
    : preview ? 'Porównaj oba rzuty przed przeniesieniem punktów' : 'Obecny rzut · '+current?.name+' · str. '+page.page;
  function reset(start=false) {
    markSource([]); markDest([]); setPicking(start); warn(''); fade(.45);
  }
  function choose(plan?:FloorPlan) { reset(); setTarget(plan); }
  function mark(point:XY) {
    if (!pickingNew) markSource([...source,point]);
    else {
      markDest([...dest,point]);
      if (dest.length===2) setPicking(false);
    }
  }
  function apply() {
    if (!preview || !first || !second || busy) return;
    try {
      const updated=replaced(project,first,second,source,dest);
      if (!confirm('Przenieść obrysy, punkty i wymiary na nową stronę? Dotychczasowy PDF zostanie w projekcie.')) return;
      edit(p=>{
        Object.assign(p,updated);
        if (!updated.planView) delete p.planView;
      });
      close();
    } catch (e) { warn(e instanceof Error?e.message:'Sprawdź dopasowanie stron.'); }
  }
  useEffect(()=>{back.current?.focus({preventScroll:true});},[]);
  const locked=busy || picking;
  const same=target && samePlan(page,target);
  const occupied=target && !same && pageInUse(project,target);
  const rows=preview ? items(project).filter(i=>!i.node && samePlan(i.pos,page)).map(i=>({...i,pos:{...i.pos!,...target!}})) : [];
  return <section className="architect inline-architecture plan-revision" aria-label="Podmiana PDF"
    onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation(); if (picking) reset(); else close();}}}>
    <div className="arch-body">
      <Drawing p={project} sheet={view.image?.sheet} image={view.image?.canvas} error={view.error} message={label}
        under={preview?old.image?.canvas:undefined} opacity={opacity} rows={rows} select={()=>{}} plain
        map={preview?.map} corners={preview && [{x:0,y:0},{x:1,y:0},{x:0,y:1}].map(preview.map)}
        marks={picking ? (pickingNew ? dest : source) : []} click={picking?mark:undefined} clear={()=>reset()}/>
      <aside className="arch-panel" aria-label="Wybór nowego rzutu">
        <div className="arch-room"><strong>Podmiana PDF</strong>
          <button type="button" className="quiet" ref={back} onClick={close}><ArrowLeft size={15}/>Wróć do rzutu</button>
        </div>
        <p>Wybierz nowszą wersję rzutu. Obrysy, punkty i wymiary przeniesiesz po porównaniu obu stron.</p>
        <input ref={input} hidden type="file" accept="application/pdf" aria-label="Nowy plik PDF" onChange={async e=>{
          const file=e.target.files?.[0]; e.target.value='';
          if (!file) return;
          const added=await upload(file);
          if (added?.mime==='application/pdf') choose({documentId:added.id,page:1});
          else warn('Nie udało się dodać PDF. Sprawdź plik i spróbuj ponownie.');
        }}/>
        <button type="button" className="outline" disabled={locked} onClick={()=>input.current?.click()}><FileUp size={15}/>Wczytaj nowy PDF</button>
        <label>Nowy rzut<select aria-label="Nowy rzut" disabled={locked} value={target?.documentId??''} onChange={e=>choose(e.target.value?{documentId:e.target.value,page:1}:undefined)}>
          <option value="">Wybierz z plików projektu</option>
          {files.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
        </select></label>
        {target && <label>Strona nowego rzutu<select aria-label="Strona nowego rzutu" value={target.page} disabled={locked || !next.image}
          onChange={e=>choose({...target,page:Number(e.target.value)})}>
          {Array.from({length:next.image?.pages??target.page},(_,k)=><option key={k} value={k+1}>{k+1}</option>)}
        </select></label>}
        {same && <small>Wybierz inną stronę lub plik.</small>}
        {occupied && <p role="alert">Ta strona jest już używana w projekcie. Wczytaj nowy PDF lub wybierz wolną stronę.</p>}
        {picking ? <strong role="status">{label}</strong> : <p>Wskaż dwa odległe narożniki i trzeci punkt poza ich linią. Na nowym rzucie kliknij te same miejsca w tej samej kolejności.</p>}
        {picking ? <button className="outline" onClick={()=>pickingNew && dest.length ? markDest(dest.slice(0,-1)) : markSource(source.slice(0,-1))}
          disabled={!source.length}>Cofnij punkt</button> :
          <button className={preview?'outline':'primary'} disabled={busy || !first || !second || same || occupied} onClick={()=>reset(true)}>
            {source.length?'Wskaż ponownie':'Wskaż punkty kontrolne'}</button>}
        {dest.length===3 && !preview && <p role="alert">Nie udało się dopasować stron. Wskaż trzy bardziej oddalone punkty poza jedną linią.</p>}
        {preview && <>
          <label>Widoczność starego rzutu<input type="range" min="0" max="1" step=".05" value={opacity} onChange={e=>fade(Number(e.target.value))}/></label>
          <p>Odchyłka kontrolna · {cm(preview.error)} pkt PDF. Sprawdź nałożenie rzutów i pozycje punktów.</p>
          <button className="primary" disabled={busy || occupied} onClick={apply}><RefreshCw size={15}/>Zatwierdź podmianę</button>
        </>}
        {(error || old.error || next.error) && <p role="alert">{error || 'Nie można otworzyć tej strony PDF.'}</p>}
      </aside>
    </div>
  </section>;
}
