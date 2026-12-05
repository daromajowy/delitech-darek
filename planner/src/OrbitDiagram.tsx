import { useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './components';
import type { OrbitModel, OrbitSource } from './orbit-model';
import './orbit-diagram.css';

type Props = { model: OrbitModel; activeSource: string | null; runId: number; onSource: (id: string) => void };
type Point = { x: number; y: number };
type Edge = { id: string; side: 'in' | 'out'; d: string };

type RoomResult = OrbitModel['rooms'][number];

function RoomEffects({ room, multi }: { room: RoomResult; multi: boolean }) {
  const suffix = ' · ' + room.name;
  function row(item: RoomResult['effects'][number], index: number, shared = false) {
    const label = multi && item.label.endsWith(suffix) ? item.label.slice(0, -suffix.length) || item.label : item.label;
    return <div key={index} data-result="" data-executed={item.executed} className="orb-effect">
      <Icon name={item.icon} size={14}/><span title={label !== item.label ? item.label : undefined}>{label}</span>{!shared && <b>{item.value}</b>}
    </div>;
  }

  const runs: RoomResult['effects'][] = [];
  for (const item of room.effects) {
    const last = runs[runs.length - 1];
    if (multi && last && item.value && last[0].value === item.value && last[0].executed === item.executed) last.push(item);
    else runs.push([item]);
  }
  return <div className={room.effects.length >= 4 ? 'orb-effects orb-effects-dense' : 'orb-effects'}>
    {runs.map((items, i) => items.length === 1 ? row(items[0], i) :
      <div key={i} className="orb-effect-group" role="group" aria-label={items[0].value}>
        <p className="orb-shared-state"><b>{items[0].value}</b></p>
        <div className={items.length >= 4 ? 'orb-effects orb-effects-dense' : 'orb-effects'}>
          {items.map((item, index) => row(item, index, true))}
        </div>
      </div>)}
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
    {cells.map((z, i) => <rect key={i} x={z.x} y={z.y} width={z.width} height={z.height} rx="9" className={i === slotIndex ? 'orb-key-lit' : 'orb-key-cell'}/>)}
    {(!cells.length || slotIndex >= cells.length) && <circle cx="160" cy="158" r="13" className="orb-key-lit"/>}
  </svg>;
}

function InputNode({ source, direct, active, eventInHub, onSource }: {
  source: OrbitSource; direct: boolean; active: boolean; eventInHub: boolean; onSource: Props['onSource'];
}) {
  return <button type="button" className={'orb-input' + (active ? ' orb-active-input' : '')} data-source={source.id}
    aria-label={[source.icon ? 'Wypróbuj zdarzenie' : 'Uruchom', source.code, source.place, source.key, source.gesture].filter(Boolean).join(' · ')} onClick={() => onSource(source.id)}>
    <span className={source.icon ? 'orb-sensor-face' : 'orb-key-face'} data-port={direct ? 'source' : undefined}>
      {source.icon ? <Icon name={source.icon} size={23}/> : <KeyGlyph source={source}/>}
    </span>
    <span className="orb-input-copy">
      <strong className="orb-code">{source.code}</strong>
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

// Join grid rows through their gutters. Wrapped rows share an outer rail.
function rowBranch(near: Point, far: Point, firstRow: number, direction: 1 | -1, reverse: boolean, rail = 3) {
  const firstLane = firstRow - direction * 7;
  const farLane = far.y - direction * 7;
  const points = [near, { x: near.x, y: firstLane }];
  if (Math.abs(firstLane - farLane) > 1) {
    points.push({ x: rail, y: firstLane }, { x: rail, y: farLane });
  }
  points.push({ x: far.x, y: farLane }, far);
  if (reverse) points.reverse();
  const vertices = points.filter((p, i) => i === 0 || p.x !== points[i-1].x || p.y !== points[i-1].y);
  let d = `M ${vertices[0].x} ${vertices[0].y}`;
  for (let i = 1; i < vertices.length - 1; i++) {
    const a = vertices[i-1], b = vertices[i], c = vertices[i+1];
    const radius = Math.min(4, Math.hypot(a.x-b.x, a.y-b.y)/2, Math.hypot(c.x-b.x, c.y-b.y)/2);
    d += ` L ${b.x + Math.sign(a.x-b.x)*radius} ${b.y + Math.sign(a.y-b.y)*radius}`;
    d += ` Q ${b.x} ${b.y} ${b.x + Math.sign(c.x-b.x)*radius} ${b.y + Math.sign(c.y-b.y)*radius}`;
  }
  const last = vertices[vertices.length-1];
  return d + ` L ${last.x} ${last.y}`;
}

function measureEdges(chart: HTMLDivElement, direct: boolean): Edge[] {
  const rect = chart.getBoundingClientRect();
  const sources = [...chart.querySelectorAll<HTMLElement>('[data-port=source]')];
  const targets = [...chart.querySelectorAll<HTMLElement>('[data-port=target]')];
  const hub = chart.querySelector<HTMLElement>('[data-port=hub]');
  function center(el: HTMLElement): Point {
    const box = el.getBoundingClientRect();
    return { x: box.left + box.width / 2 - rect.left, y: box.top + box.height / 2 - rect.top };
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
  if (chart.classList.contains('orb-multi')) {
    const hubBox = hub.getBoundingClientRect();
    const upper = { x: c.x, y: hubBox.top - rect.top }, lower = { x: c.x, y: hubBox.bottom - rect.top };
    const inputPorts = sources.map(center), roomPorts = targets.map(center);
    const inlineSources = getComputedStyle(chart).getPropertyValue('--sources-beside-hub').trim() === '1';
    const inputRows = inputPorts.map(p => p.y);
    const nearestInputRow = inlineSources ? Math.min(...inputRows) : Math.max(...inputRows);
    const inputRail = inlineSources && sources.length ? chart.querySelector('.orb-inputs')!.getBoundingClientRect().left - rect.left - 7 : 3;
    const firstRoomRow = Math.min(...roomPorts.map(p => p.y));
    return [
      ...inputPorts.map((p, i) => ({
        side: 'in' as const, id: sources[i].closest<HTMLElement>('[data-source]')!.dataset.source!,
        d: rowBranch(upper, p, nearestInputRow, inlineSources ? 1 : -1, true, inputRail),
      })),
      ...roomPorts.map((p, i) => ({ side: 'out' as const, id: String(i), d: rowBranch(lower, p, firstRoomRow, 1, false) })),
    ];
  }
  const left = { x: c.x - hub.offsetWidth / 2, y: c.y };
  const right = { x: c.x + hub.offsetWidth / 2, y: c.y };
  const stacked = getComputedStyle(chart).getPropertyValue('--stack-receivers').trim() === '1';
  const receiverTop = chart.querySelector('.orb-rooms')!.getBoundingClientRect().top - rect.top;
  const hubBottom = hub.parentElement!.getBoundingClientRect().bottom - rect.top;
  function toRoom(end: Point) {
    if (!stacked) return curve(right, end);
    // On narrow screens the receivers occupy a separate row. Route through its
    // top and left gutters so that lines never run through other room labels.
    const lane = receiverTop - 9, rail = end.x - 15, r = 4;
    return `M ${c.x} ${hubBottom} V ${lane-r} Q ${c.x} ${lane} ${c.x-r} ${lane}
      H ${rail+r} Q ${rail} ${lane} ${rail} ${lane+r} V ${end.y-r} Q ${rail} ${end.y} ${rail+r} ${end.y} H ${end.x}`;
  }
  return [
    ...sources.map(el => {
      const p = center(el);
      return { side: 'in' as const, id: el.closest<HTMLElement>('[data-source]')!.dataset.source!, d: curve(p, left) };
    }),
    ...targets.map((el, i) => {
      const p = center(el);
      return { side: 'out' as const, id: String(i), d: toRoom(p) };
    }),
  ];
}

export function OrbitDiagram({ model, activeSource, runId, onSource }: Props) {
  const chart = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<Edge[]>([]);
  const { inputs, rooms } = model;
  const selectedSource = activeSource ?? (model.kind === 'sensor' ? inputs[0]?.id : undefined);
  const direct = model.kind === 'key' && !model.via && inputs.length === 1 && rooms.length === 1 && rooms[0].effects.length === 1;
  useLayoutEffect(() => {
    const el = chart.current;
    if (!el) return;
    const measure = () => {
      const next = measureEdges(el, direct);
      setEdges(previous => next.length === previous.length && next.every((edge, i) => edge.d === previous[i].d && edge.id === previous[i].id && edge.side === previous[i].side) ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.querySelectorAll('.orb-input,.orb-core,.orb-room,.orb-direct-device').forEach(n => observer.observe(n));
    return () => observer.disconnect();
  }, [model, direct]);
  const effect = direct ? rooms[0].effects[0] : null;
  const isSensor = model.kind === 'sensor';
  const primaryName = isSensor ? model.title : model.via || model.title;

  return <div className="orb-canvas" role="group" aria-label={'Schemat połączeń · ' + primaryName}>
    <div ref={chart} className={['orb-chart', direct && 'orb-direct', !inputs.length && 'orb-no-inputs', rooms.length > 1 && 'orb-multi'].filter(Boolean).join(' ')}>
      <svg className="orb-wires" aria-hidden="true"><g key={runId}>
        {edges.map(edge => {
          const lit = runId > 0 && (edge.side === 'in'
            ? edge.id === selectedSource
            : direct ? effect?.executed : rooms[Number(edge.id)]?.effects.some(item => item.executed));
          return <g key={edge.side + edge.id}>
            <path d={edge.d} className={'orb-wire' + (lit ? ' orb-wire-lit' : '')} data-edge={edge.side} data-from={edge.side === 'in' ? edge.id : undefined}/>
            {lit && <path d={edge.d} pathLength="1" className={'orb-wire-run orb-wire-' + edge.side}/>}
          </g>;
        })}
      </g></svg>
      {inputs.length > 0 && <div className="orb-inputs">
        {inputs.map(source => <InputNode key={source.id} source={source} direct={direct} eventInHub={isSensor} active={runId > 0 && selectedSource === source.id} onSource={onSource}/>)}
      </div>}
      {effect ? <div className="orb-direct-device" data-result="" data-executed={effect.executed}>
        <div className="orb-state orb-core" data-port="target">
          <Icon name={effect.icon || model.icon} size={27}/>
          <strong title={effect.value}>{effect.value}</strong>
        </div>
        <strong className="orb-device-name">{effect.label}</strong><span className="orb-gesture">{rooms[0].name}</span>
      </div> : <>
        <div className="orb-center"><div className="orb-core" data-port="hub">
          <Icon name={model.icon} size={20}/><strong title={primaryName}>{primaryName}</strong>
          <span>{isSensor ? 'Zdarzenie' : model.kind === 'scene' || model.via ? 'Scena' : 'Klawisz'}</span>
        </div>{!inputs.length && <small className="orb-empty">Brak przypisanego urządzenia</small>}
          {isSensor && model.via && <small className="orb-scene-link">Przypisana scena „{model.via}”</small>}</div>
        <div className="orb-rooms">{rooms.map((room, i) =>
          <div key={i} className="orb-room">
            <div className="orb-room-title"><i className="orb-port" data-port="target" aria-hidden="true"/>
              <Icon name={room.icon} size={18}/><strong>{room.name}</strong></div>
            <RoomEffects room={room} multi={rooms.length > 1}/>
          </div>)}
          {!rooms.length && <span className="orb-empty">{isSensor ? 'Brak przypisanych urządzeń dla tego zdarzenia' : 'Brak przypisanych działań'}</span>}
        </div>
      </>}
    </div>
  </div>;
}
