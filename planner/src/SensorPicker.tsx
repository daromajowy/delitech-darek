import { useRef, useState } from 'react';
import { Icon, Modal } from './components';
import { selectSensor, type Point } from './model';
import { panelArtwork } from './panel-artwork';
import { assembleFrame, deviceLayout, emptyBinding, f40, f50, ff, frameConflicts, isJung, isScreen, layoutName, modules, sensorLabel, splitFrame, variants, type DeviceLayout } from './sensor-layout';
import { ensureTouchPages, isLsTouch } from './touch-pages';
import './sensor-picker.css';

export function LayoutIcon({ layout }: { layout: DeviceLayout }) {
  const src = panelArtwork({...layout,finish:'Biały',bindings:Array(layout.keys)});
  return src ? <img alt="" src={src}/> : isScreen(layout) ? <img alt="" src="media/jung-smart-control-5.webp"/> : <Icon name="PanelTop" size={38}/>;
}

function variantTitle(v: DeviceLayout) {
  return (v.sensor === ff ? 'Ekinex FF NF' : v.sensor) + ' · ' + layoutName(v);
}

export function SensorPicker({ initial, save, close }: {
  initial: Point; save: (p: Point) => void; close: () => void;
}) {
  const [draft,setDraft] = useState(initial);
  const [position,setPosition] = useState(()=>(frameConflicts(initial.frame)[0] ?? 1)-1);
  // Keep assignments while comparing smaller and larger icons. A module keeps
  // its first binding id even when moved to another position in the frame.
  const saved = useRef(new Map<string,Point['bindings']>());
  function resize(current:Point['bindings'], count:number) {
    const id = current[0]?.id;
    const previous = id && saved.current.get(id) || [];
    if (id && current.length > previous.length) saved.current.set(id,current);
    return Array.from({length:count},(_,i) => current[i] ?? previous[i] ?? emptyBinding());
  }
  const row = splitFrame(draft);
  const selected: DeviceLayout = row[position] ?? deviceLayout(draft);
  const adding = position === row.length && row.length > 0;
  const limited = row.length > 1 || adding;
  const family = limited ? row[0].sensor : undefined;
  const conflicts = frameConflicts(row);
  // Only for the in-dialog preview while the designer fixes older frames one module at a time.
  function updateDraftFrame(next: Point) {
    const remaining = frameConflicts(row);
    if (!remaining.length) {
      assembleFrame(next,row);
      return;
    }
    next.frame = row.map(({sensor,keys})=>({sensor,keys}));
    next.bindings = row.flatMap(m=>m.bindings);
    setPosition(remaining[0]-1);
  }
  const lost = initial.bindings.filter(b => !draft.bindings.some(next => next.id === b.id) && (b.target || b.hold || b.extra?.length || b.label || b.notes));
  const select = (v: DeviceLayout) => {
    if (family && v.sensor !== family) return;
    const next = structuredClone(draft);
    if (isJung(v.sensor) && row.length) {
      const current = row[position]?.bindings ?? [];
      row[position] = {sensor:v.sensor,keys:v.keys,bindings:resize(current,v.keys)};
      updateDraftFrame(next);
    } else {
      const count = isScreen(v) || v.sensor === 'Inny sensor / panel'
        ? Math.max(1,Math.min(next.bindings.length,v.sensor === 'JUNG LS TOUCH' ? 32 : 100)) : v.keys;
      next.bindings = resize(next.bindings,count);
      selectSensor(next,v.sensor);
      if (v.rockers) next.rockers = v.rockers;
      setPosition(0);
    }
    if (next.panelPages) ensureTouchPages(next);
    setDraft(next);
  };
  function arrange(delta: number) {
    if (conflicts.length && (delta || !position)) return;
    const next = structuredClone(draft);
    const [item] = row.splice(position,1);
    if (delta) row.splice(position+delta,0,item);
    setPosition(Math.min(row.length-1,position+delta));
    updateDraftFrame(next);
    if (next.panelPages) ensureTouchPages(next);
    setDraft(next);
  }
  function apply() {
    if (adding || conflicts.length) return;
    if (lost.length && !confirm('Liczba przypisanych pól do usunięcia: ' + lost.length + '. Usunąć je i zapisać ten układ?')) return;
    save(draft);
  }
  const preview = panelArtwork(draft);
  return <Modal title="Wybierz sensor lub panel" onClose={close}>
    <section className="sensor-picker">
      {!!row.length && <div className="frame-composer">
        <div className="frame-header"><strong>JUNG LS 990 · {row.length > 1 ? 'ramka pionowa ×' + row.length : 'ramka pojedyncza'}</strong>
          {row.length < 5 && !conflicts.length && <button className="outline" type="button" aria-pressed={adding} onClick={() => setPosition(adding ? row.length-1 : row.length)}>
            <Icon name={adding ? 'X' : 'Plus'} size={15}/>{adding ? 'Anuluj dodawanie' : 'Dodaj do ramki'}</button>}</div>
        <div className="frame-view" style={{width:row.length === 1 ? 110 : 92}}>
          {preview && <img alt={sensorLabel(draft)} src={preview}/>}
          <div style={{insetBlock: `${100 * 48 / (320 + 256 * 71 / 81 * (row.length - 1))}%`}}>{row.map((m,i) => <button type="button" key={i} onClick={() => setPosition(i)} aria-pressed={i===position} aria-label={`Moduł ${i+1} · ${m.sensor}`}><span>{i+1}</span></button>)}</div>
        </div>
        {row.length>1 && !adding && <div className="frame-actions">
          <button type="button" disabled={!position || !!conflicts.length} onClick={() => arrange(-1)}><Icon name="ChevronUp" size={15}/>W górę</button>
          <button type="button" disabled={position===row.length-1 || !!conflicts.length} onClick={() => arrange(1)}>W dół<Icon name="ChevronDown" size={15}/></button>
          <button type="button" disabled={!position && !!conflicts.length} onClick={() => arrange(0)}><Icon name="Trash2" size={15}/>Usuń moduł</button>
        </div>}
        <small aria-live="polite">{adding ? 'Wybierz liczbę klawiszy kolejnego sensora '+family+'.' : row.length > 1 ? 'Edytujesz moduł '+(position+1)+' od góry. W tej ramce dostępna jest tylko seria '+family+'.' : 'Pierwszy sensor wyznacza serię całej ramki. Możesz połączyć do pięciu modułów.'}</small>
        {!!conflicts.length && <p className="field-warning" role="alert">Starsza ramka zawiera różne serie. Wybierz {family} dla modułów nr {conflicts.join(', ')}.</p>}
      </div>}
      {(family ? [family] : [f50,f40,ff,'Panele i pozostałe']).map(group =>
        <div key={group} className="sensor-catalog"><h3>{group===ff ? 'Ekinex FF · ED2 bez ramki' : group}</h3>
          <div>{variants.filter(v => group==='Panele i pozostałe' ? !isJung(v.sensor) && v.sensor !== ff : v.sensor === group).map(v =>
            <button type="button" key={variantTitle(v)} aria-label={variantTitle(v)}
              aria-pressed={!adding && selected.sensor===v.sensor && selected.keys===v.keys && selected.rockers===v.rockers}
              onClick={() => select(v)}><LayoutIcon layout={v}/><span>{isJung(v.sensor) || v.sensor===ff ? layoutName(v) : v.sensor}</span></button>)}</div>
        </div>)}
      <footer>
        <div aria-live="polite"><strong>{sensorLabel(draft)}</strong>
          {lost.length>0 && <small className="field-warning">Zmiana usunie przypisane pola ({lost.length}). Wymaga potwierdzenia.</small>}
          {draft.finish !== initial.finish && <small>Wykończenie po zmianie · {draft.finish}</small>}
          {isLsTouch(draft) && <small>Do 32 funkcji, po cztery na stronie ulubionych.</small>}
          {draft.sensor===ff && <small>Oznaczenia A/B wskazują strony kołyski.</small>}
        </div>
        <button type="button" className="quiet" onClick={close}>Anuluj</button>
        <button type="button" className="primary" disabled={adding || !!conflicts.length} onClick={apply}>Zastosuj</button>
      </footer>
    </section>
  </Modal>;
}

export function FrameTabs({point,index,choose}: {point: Point; index:number; choose:(id:string)=>void}) {
  if (modules(point).length<2) return null;
  return <div className="module-tabs" aria-label="Moduły w ramce">
    <div className="module-overview" style={{gridRow: '1 / span ' + modules(point).length}}>
      <img alt={sensorLabel(point)} src={panelArtwork(point)!}/>
    </div>
    {splitFrame(point).map((part,i) => <button type="button" key={i} aria-pressed={i===index} onClick={() => choose(part.bindings[0].id)}>
      {i+1} · {part.sensor.slice(5)}</button>)}
  </div>;
}
