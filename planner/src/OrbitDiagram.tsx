import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon } from './components';
import { SensorPhoto } from './SensorPreview';
import type { Project } from './model';
import type { OrbitModel, OrbitSource } from './orbit-model';
import './orbit-diagram.css';

type Props = { project: Project; model: OrbitModel; activeSource: string | null; runId: number; onSource: (id: string) => void; onRoom: (id: string) => void; children: ReactNode };
type Point = { x: number; y: number };
type Edge = { id: string; side: 'in' | 'out'; d: string };

type RoomResult = OrbitModel['rooms'][number];
type Effect = RoomResult['effects'][number];

function EffectValue({ effect }: { effect: Effect }) {
  if (effect.pendingAction) return <>{effect.pendingAction}<small className="orb-unknown">{effect.value}</small></>;
  return <>{effect.before && <span className="orb-before">{effect.before} → </span>}{effect.value}</>;
}

function RoomEffects({ room, multi }: { room: RoomResult; multi: boolean }) {
  const suffix = ' · ' + room.name;
  function row(item: RoomResult['effects'][number], index: number, shared = false) {
    const label = multi && item.label.endsWith(suffix) ? item.label.slice(0, -suffix.length) || item.label : item.label;
    return <div key={index} data-result="" data-executed={item.executed} className="orb-effect" data-menu-id={item.ownerId}>
      <Icon name={item.icon} size={14}/><span title={label !== item.label ? item.label : undefined}>{label}</span>{!shared && <b><EffectValue effect={item}/></b>}
    </div>;
  }

  const categories = new Map<string, RoomResult['effects'][]>();
  for (const item of room.effects) {
    let runs = categories.get(item.category);
    if (!runs) {
      runs = [];
      categories.set(item.category, runs);
    }
    const last = runs[runs.length - 1];
    if (last && item.value && last[0].value === item.value && last[0].executed === item.executed
      && last[0].before === item.before && last[0].pendingAction === item.pendingAction) last.push(item);
    else runs.push([item]);
  }
  return <div className="orb-categories">
    {Array.from(categories, ([category, runs]) => <section key={category} className="orb-category" aria-label={category}>
      <strong className="orb-category-title">{category}</strong>
      {runs.map((items, i) => items.length === 1 ? row(items[0], i) :
        <div key={i} className="orb-effect-group" role="group" aria-label={items[0].value}>
          <p className="orb-shared-state"><b><EffectValue effect={items[0]}/></b></p>
          <div className="orb-devices">{items.map((item, index) => row(item, index, true))}</div>
        </div>)}
    </section>)}
  </div>;
}

function KeyGlyph({ source }: { source: OrbitSource }) {
  const { zones, slotIndex = -1, slotCount = 0, touch } = source;
  const count = Math.min(slotCount, 16);
  const cols = count > 1 ? 2 : 1;
  const rows = Math.max(1, Math.ceil(count / cols));
  const cells = zones?.length ? zones : Array.from({ length: count }, (_, i) => ({
    x: 45 + (i % cols) * 230 / cols, y: 40 + Math.floor(i / cols) * 240 / rows,
    width: 230 / cols - 6, height: 240 / rows - 6,
  }));
  return <svg className="orb-key-glyph" viewBox="0 0 320 320" aria-hidden="true">
    <rect x="14" y="12" width="292" height="296" rx={touch ? 27 : 36} className="orb-key-case"/>
    {source.lcd && <g>
      <rect x="110" y="48" width="100" height="224" rx="6" fill="#101516"/>
      <text x="160" y="175" textAnchor="middle" fill="#f1faf9" fontSize="44">21°</text>
    </g>}
    {cells.map((z, i) => <rect key={i} x={z.x} y={z.y} width={z.width} height={z.height} rx="9" className={i === slotIndex ? 'orb-key-lit' : 'orb-key-cell'}/>)}
    {(!cells.length || slotIndex >= cells.length) && <circle cx="160" cy="158" r="13" className="orb-key-lit"/>}
  </svg>;
}

function InputNode({ project, source, direct, active, eventInHub, onSource }: {
  project: Project; source: OrbitSource; direct: boolean; active: boolean; eventInHub: boolean; onSource: Props['onSource'];
}) {
  const panelName = source.device || source.panel && (source.panel.model || source.panel.sensor || 'Panel dotykowy');
  return <button type="button" className={'orb-input' + (active ? ' orb-active-input' : '')} data-source={source.id} data-menu-id={source.ownerId} data-binding-id={source.bindingId}
    aria-label={[source.icon ? 'Wypróbuj zdarzenie' : 'Uruchom', source.code, panelName, source.place, source.key, source.gesture].filter(Boolean).join(' · ')} onClick={() => onSource(source.id)}>
    <span className={source.panel ? 'orb-panel-face' : source.icon ? 'orb-sensor-face' : 'orb-key-face'} data-port={direct ? 'source' : undefined}>
      {source.panel ? <SensorPhoto project={project} point={source.panel}/> : source.icon ? <Icon name={source.icon} size={23}/> : <KeyGlyph source={source}/>}
    </span>
    <span className="orb-input-copy">
      <strong className="orb-code">{source.code}</strong>
      {panelName && <strong className="orb-panel-name">{panelName}</strong>}
      <span className="orb-place">{source.place}</span>
      <span className="orb-gesture">{eventInHub ? source.key : [source.key, source.gesture].filter(Boolean).join(' · ')}</span>
    </span>
    {!direct && <i className="orb-port" data-port="source" aria-hidden="true"/>}
  </button>;
}

function curve(start: Point, end: Point) {
  const bend = Math.min(88, Math.max(2, (end.x - start.x) * .52));
  return `M ${start.x} ${start.y} C ${start.x + bend} ${start.y}, ${end.x - bend} ${end.y}, ${end.x} ${end.y}`;
}

function measureEdges(chart: HTMLDivElement, direct: boolean): Edge[] {
  const rect = chart.getBoundingClientRect();
  const scale = Number(chart.style.zoom) || 1;
  const sources = [...chart.querySelectorAll<HTMLElement>('[data-port=source]')];
  const targets = [...chart.querySelectorAll<HTMLElement>('[data-port=target]')];
  const hub = chart.querySelector<HTMLElement>('[data-port=hub]');
  function center(el: HTMLElement): Point {
    const box = el.getBoundingClientRect();
    return { x: (box.left + box.width / 2 - rect.left) / scale, y: (box.top + box.height / 2 - rect.top) / scale };
  }
  if (direct && sources.length && targets.length) {
    const a = center(sources[0]), b = center(targets[0]);
    a.x += sources[0].offsetWidth / 2;
    b.x -= targets[0].offsetWidth / 2;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 10 };
    return [
      { side: 'in', id: sources[0].closest<HTMLElement>('[data-source]')!.dataset.source!, d: curve(a, mid) },
      { side: 'out', id: 'device', d: curve(mid, b) },
    ];
  }
  if (!hub) return [];
  const c = center(hub);
  const left = { x: c.x - hub.offsetWidth / 2, y: c.y };
  const right = { x: c.x + hub.offsetWidth / 2, y: c.y };
  const vertical = getComputedStyle(chart).getPropertyValue('--stacked').trim() === '1';
  const branch = (p: Point, fromHub: boolean) => {
    // At phone widths use the two outside gutters, clear of room content.
    const a = fromHub ? left : right;
    const x = fromHub ? 8 : rect.width / scale - 8;
    return `M ${a.x} ${a.y} H ${x} V ${p.y} H ${p.x}`;
  };
  return [
    ...sources.map(el => {
      const p = center(el);
      return { side: 'in' as const, id: el.closest<HTMLElement>('[data-source]')!.dataset.source!, d: vertical ? branch(p, false) : curve(p, left) };
    }),
    ...targets.map((el, i) => {
      const p = center(el);
      return { side: 'out' as const, id: String(i), d: vertical ? branch(p, true) : curve(right, p) };
    }),
  ];
}

// Keep labels legible on larger projects. The canvas scrolls beyond the fit limit.
function fitChart(chart: HTMLDivElement, field: HTMLElement, actualSize: boolean) {
  const width = field.clientWidth;
  const height = field.clientHeight;
  if (!width || !height) return false;
  function layout(scale: number) {
    chart.style.zoom = String(scale);
    chart.style.width = width / scale + 'px';
    chart.style.minHeight = height / scale + 'px';
    return chart.getBoundingClientRect();
  }
  const full = layout(1);
  if (full.width <= width + .5 && full.height <= height + .5) return false;
  if (!actualSize) {
    let low = .85, high = 1;
    for (let i = 0; i < 9; i++) {
      const scale = (low + high) / 2;
      const box = layout(scale);
      if (box.width <= width + .5 && box.height <= height + .5) low = scale;
      else high = scale;
    }
    layout(low);
  }
  return true;
}

export function OrbitDiagram({ project, model, activeSource, runId, onSource, onRoom, children }: Props) {
  const chart = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [canEnlarge, setCanEnlarge] = useState(false);
  const [enlargedRun, setEnlargedRun] = useState<number | null>(null);
  const actualSize = enlargedRun === runId;
  const { inputs, rooms } = model;
  const itemCount = rooms.reduce((total, room) => total + 1 + room.effects.length, inputs.length);
  const selectedSource = activeSource ?? (model.kind === 'sensor' ? inputs[0]?.id : undefined);
  const direct = model.kind === 'key' && !model.group && !model.via && inputs.length === 1 && rooms.length === 1 && rooms[0].effects.length === 1;
  useLayoutEffect(() => {
    const el = chart.current;
    if (!el) return;
    const field = el.parentElement!;
    const measure = () => {
      setCanEnlarge(fitChart(el, field, actualSize));
      const next = measureEdges(el, direct);
      setEdges(previous => next.length === previous.length && next.every((edge, i) => edge.d === previous[i].d && edge.id === previous[i].id && edge.side === previous[i].side) ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(field);
    document.fonts.addEventListener('loadingdone', measure);
    return () => { observer.disconnect(); document.fonts.removeEventListener('loadingdone', measure); };
  }, [model, direct, actualSize]);
  useLayoutEffect(() => {
    const el = chart.current;
    if (!el || !runId) return;
    el.parentElement!.scrollTo(0, 0);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animations: Animation[] = [];
    function reveal(node: Element | null, delay: number, rise = false) {
      if (!node) return;
      animations.push(node.animate([
        { opacity: 0, ...(rise && { transform: 'translateY(4px)' }) },
        { opacity: 1, ...(rise && { transform: 'translateY(0)' }) },
      ], { duration: 230, delay, easing: 'ease-out', fill: 'backwards' }));
    }
    reveal(el.querySelector('.orb-inputs'), 0);
    reveal(el.querySelector('.orb-center'), 90);
    reveal(el.querySelector('.orb-direct-device'), 230);
    el.querySelectorAll('.orb-room').forEach((room, i) => {
      const delay = 180 + Math.min(i, 6) * 25;
      reveal(room.querySelector('.orb-room-title'), delay);
      reveal(room.querySelector('.orb-categories'), delay + 65, true);
    });
    return () => animations.forEach(animation => animation.cancel());
  }, [runId]);
  const effect = direct ? rooms[0].effects[0] : null;
  const isSensor = model.kind === 'sensor';
  const primaryName = model.group ? 'Cele · ' + model.group.count : isSensor ? model.title : model.via || model.title;

  return <><header className="section-heading orbit-intro">{children}
    {canEnlarge && <button type="button" className="quiet orb-zoom" aria-pressed={actualSize}
      onClick={() => setEnlargedRun(actualSize ? null : runId)}>
      <Icon name={actualSize ? 'Scan' : 'Maximize2'} size={14}/>{actualSize ? 'Dopasuj schemat' : 'Powiększ schemat'}
    </button>}
  </header>
  <div className="orb-canvas" data-actual-size={actualSize} role="region" tabIndex={0} aria-label={'Schemat połączeń · ' + primaryName}>
    <div ref={chart} className={['orb-chart', direct && 'orb-direct', !inputs.length && 'orb-no-inputs'].filter(Boolean).join(' ')}
      style={{ '--room-count': Math.max(1, rooms.length), '--item-count': itemCount } as CSSProperties}>
      <svg className="orb-wires" aria-hidden="true"><g key={runId} className={runId ? 'orb-drawing' : undefined}>
        {edges.map(edge => {
          const lit = runId > 0 && (edge.side === 'in'
            ? edge.id === selectedSource
            : direct ? effect?.executed : rooms[Number(edge.id)]?.effects.some(item => item.executed));
          const delay = edge.side === 'in' ? 20 : 145 + (direct ? 0 : Math.min(Number(edge.id), 6) * 25);
          return <g key={edge.side + edge.id} style={{ '--draw-delay': delay + 'ms' } as CSSProperties}>
            <path d={edge.d} pathLength="1" className={'orb-wire' + (lit ? ' orb-wire-lit' : '')} data-edge={edge.side} data-from={edge.side === 'in' ? edge.id : undefined}/>
            {lit && <path d={edge.d} pathLength="1" className={'orb-wire-run orb-wire-' + edge.side}/>}
          </g>;
        })}
      </g></svg>
      {inputs.length > 0 && <div className="orb-inputs">
        {inputs.map(source => <InputNode key={source.id} project={project} source={source} direct={direct} eventInHub={isSensor} active={runId > 0 && selectedSource === source.id} onSource={onSource}/>)}
      </div>}
      {effect ? <div className="orb-direct-device" data-menu-id={effect.ownerId} data-result="" data-executed={effect.executed}>
        <div className="orb-state orb-core" data-port="target">
          <Icon name={effect.icon || model.icon} size={27}/>
          <strong title={effect.value} className={effect.before || effect.pendingAction ? 'orb-transition' : undefined}>
            <EffectValue effect={effect}/>
          </strong>
        </div>
        <strong className="orb-device-name">{effect.label}</strong><span className="orb-gesture">{rooms[0].name} · {effect.category}</span>
      </div> : <>
        <div className="orb-center" data-menu-id={model.sceneId}><div className="orb-core" data-port="hub">
          <Icon name={model.icon} size={20}/>
          {model.scene ? <div className="orb-input-copy orb-scene-copy" title={primaryName}>
            <strong className="orb-panel-name">{model.scene.title}</strong>
            {model.scene.rooms && <span className="orb-gesture">{model.scene.rooms}</span>}
          </div> : <strong title={primaryName}>{primaryName}</strong>}
          <span>{isSensor ? 'Zdarzenie' : model.kind === 'scene' || model.via ? 'Scena' : model.kind === 'reading' ? 'Pomiar' : 'Klawisz'}</span>
        </div>{!inputs.length && <small className="orb-empty">Brak przypisanego urządzenia</small>}
          {!!model.group?.scenes.length && <small className="orb-scene-link">{model.group.scenes.join(' · ')}</small>}
          {isSensor && model.via && <small className="orb-scene-link">Przypisana scena „{model.via}”</small>}</div>
        <div className="orb-rooms">{rooms.map(room =>
          <div key={room.id} className="orb-room">
            <button type="button" className="orb-room-title" data-menu-id={room.id} aria-label={`Edytuj ustawienia · ${room.name}`} onClick={() => onRoom(room.id)}><i className="orb-port" data-port="target" aria-hidden="true"/>
              <Icon name={room.icon} size={18}/><strong>{room.name}</strong><Icon name="ArrowRight" size={15}/></button>
            <RoomEffects room={room} multi={rooms.length > 1}/>
          </div>)}
          {!rooms.length && <span className="orb-empty">{isSensor ? 'Brak przypisanych urządzeń dla tego zdarzenia' : 'Brak przypisanych działań'}</span>}
        </div>
      </>}
    </div>
  </div></>;
}
