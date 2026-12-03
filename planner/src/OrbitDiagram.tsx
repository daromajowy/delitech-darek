import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './components';
import type { OrbitModel, OrbitSource } from './orbit-model';
import './orbit-diagram.css';

type Props = { model: OrbitModel; activeSource: string | null; runId: number; onSource: (id: string) => void };
type Point = { x: number; y: number };
type Edge = { id: string; side: 'in' | 'out'; d: string };

function previewItems<T>(items: T[], limit: number, active: (item: T) => boolean) {
  if (items.length <= limit) return items;
  return [...items.filter(active), ...items.filter(item => !active(item))].slice(0, limit);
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
  const left = { x: c.x - hub.offsetWidth / 2, y: c.y };
  const right = { x: c.x + hub.offsetWidth / 2, y: c.y };
  return [
    ...sources.map(el => {
      const p = center(el);
      return { side: 'in' as const, id: el.closest<HTMLElement>('[data-source]')!.dataset.source!, d: curve(p, left) };
    }),
    ...targets.map((el, i) => {
      const p = center(el);
      return { side: 'out' as const, id: String(i), d: curve(right, p) };
    }),
  ];
}

export function OrbitDiagram({ model, activeSource, runId, onSource }: Props) {
  const chart = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const chartId = useId();
  const { inputs, rooms } = model;
  const previewLimit = narrow ? 1 : 2;
  const limit = expanded ? Infinity : previewLimit;
  const hasMore = inputs.length > previewLimit || rooms.length > previewLimit || rooms.some(r => r.effects.length > previewLimit);
  const selectedSource = activeSource ?? (model.kind === 'sensor' ? inputs[0]?.id : undefined);
  const visibleInputs = previewItems(inputs, limit, source => source.id === selectedSource);
  const visibleRooms = previewItems(rooms, limit, room => room.effects.some(item => item.executed));
  const direct = model.kind === 'key' && !model.via && inputs.length === 1 && rooms.length === 1 && rooms[0].effects.length === 1;
  useLayoutEffect(() => {
    const el = chart.current;
    if (!el) return;
    const measure = () => {
      setNarrow(el.clientWidth <= 520);
      const next = measureEdges(el, direct);
      setEdges(previous => next.length === previous.length && next.every((edge, i) => edge.d === previous[i].d && edge.id === previous[i].id && edge.side === previous[i].side) ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.querySelectorAll('.orb-input,.orb-core,.orb-room,.orb-direct-device').forEach(n => observer.observe(n));
    return () => observer.disconnect();
  }, [model, direct, limit, selectedSource]);
  const effect = direct ? rooms[0].effects[0] : null;
  const isSensor = model.kind === 'sensor';
  const primaryName = isSensor ? model.title : model.via || model.title;

  return <div className="orb-canvas" role="group" aria-label={'Schemat połączeń · ' + primaryName}>
    <div id={chartId} className={expanded ? 'orb-scroll expanded' : 'orb-scroll'} tabIndex={expanded ? 0 : undefined}>
    <div ref={chart} className={'orb-chart' + (direct ? ' orb-direct' : '')}>
      <svg className="orb-wires" aria-hidden="true"><g key={runId}>
        {edges.map(edge => {
          const lit = runId > 0 && (edge.side === 'in'
            ? edge.id === selectedSource
            : direct ? effect?.executed : visibleRooms[Number(edge.id)]?.effects.some(item => item.executed));
          return <g key={edge.side + edge.id}>
            <path d={edge.d} className={'orb-wire' + (lit ? ' orb-wire-lit' : '')} data-edge={edge.side} data-from={edge.side === 'in' ? edge.id : undefined}/>
            {lit && <path d={edge.d} pathLength="1" className={'orb-wire-run orb-wire-' + edge.side}/>}
          </g>;
        })}
      </g></svg>
      <div className="orb-inputs">
        {visibleInputs.map(source => <InputNode key={source.id} source={source} direct={direct} eventInHub={isSensor} active={runId > 0 && selectedSource === source.id} onSource={onSource}/>)}
        {!inputs.length && <span className="orb-empty">Brak przypisanego urządzenia</span>}
      </div>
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
        </div>{isSensor && model.via && <small className="orb-scene-link">Przypisana scena „{model.via}”</small>}</div>
        <div className="orb-rooms">{visibleRooms.map((room, i) => {
          return <div key={i} className="orb-room">
            <div className="orb-room-title"><i className="orb-port" data-port="target" aria-hidden="true"/>
              <Icon name={room.icon} size={18}/><strong>{room.name}</strong></div>
            {previewItems(room.effects, limit, item => item.executed === true).map((item, index) => <div data-result="" data-executed={item.executed} className="orb-effect" key={index}>
              <Icon name={item.icon} size={14}/><span>{item.label}</span><b>{item.value}</b>
            </div>)}
          </div>;
        })}
          {!rooms.length && <span className="orb-empty">{isSensor ? 'Brak przypisanych urządzeń dla tego zdarzenia' : 'Brak przypisanych działań'}</span>}
        </div>
      </>}
    </div>
    </div>
    {hasMore && <button className="quiet orb-expand" type="button" aria-controls={chartId} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <Icon name={expanded ? 'ChevronUp' : 'ChevronDown'} size={14}/>{expanded ? 'Zwiń schemat' : 'Pokaż cały schemat'}
      <span>Pomieszczenia ({rooms.length}) · Działania ({rooms.reduce((count, room) => count + room.effects.length, 0)})</span>
    </button>}
  </div>;
}
