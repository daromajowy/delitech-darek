import { useEffect, useRef, useState } from 'react';
import { fromEnd, isLine, snapDevice } from './wall-geometry';
import { architectureLayer } from './installation';
import { usePlanLayers } from './LayerContext';
import { roomSides } from './mounting';
import { type FloorPlan, type Project, type Room } from './model';
import { WallGuides } from './WallGuides';
import { useDrawingZoom } from './useDrawingZoom';
import { PlanSight, usePlanPointer } from './PlanSight';
import { roomCursor } from './room-snap';
import { clickPosition } from './plan-position';
import type { FindLines } from './snap-lines';
import { inspectPaper } from './plan-paper';
import { renderSheet } from './architecture-pdf';
import { measure } from './architecture-geometry';
import { roomVertices } from './room-geometry';
import { samePlan } from './floors';
import { type Item, type Sheet, type Wall, type XY, interpolate } from './architecture';

export function useSheet(project: string, page?: FloorPlan, withGuides = false) {
  const [image, set] = useState<Awaited<ReturnType<typeof renderSheet>>>(),
    [error, fail] = useState(false);
  useEffect(() => {
    let live = true;
    set(undefined);
    fail(false);
    if (page)
      renderSheet(project, page, withGuides).then(
        (v) => {
          if (live) set(v);
        },
        () => {
          if (live) fail(true);
        },
      );
    return () => {
      live = false;
    };
  }, [project, page?.documentId, page?.page, withGuides]);
  return { image: page && samePlan(image?.sheet, page) ? image : undefined, error };
}
function Background({ source }: { source: HTMLCanvasElement }) {
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = holder.current!;
    source.dataset.planTone = inspectPaper(source) ? 'dark' : 'original';
    el.replaceChildren(source);
    return () => el.replaceChildren();
  }, [source]);
  return <div ref={holder} className="arch-paper" />;
}
const pos = (v: XY) => ({ left: v.x * 100 + '%', top: v.y * 100 + '%' });
const color = '#007c85';
export function Segment({ a, b, text, area }: { a: XY; b: XY; text?: string; area?: boolean }) {
  return (
    <>
      <svg className="arch-line" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
        {area && (
          <rect
            x={Math.min(a.x, b.x) * 1000}
            y={Math.min(a.y, b.y) * 1000}
            width={Math.abs(a.x - b.x) * 1000}
            height={Math.abs(a.y - b.y) * 1000}
            fill="#b7911933"
            stroke="#996002"
            strokeDasharray="4"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <line
          x1={a.x * 1000}
          x2={b.x * 1000}
          y1={a.y * 1000}
          y2={b.y * 1000}
          strokeWidth="2"
          stroke={color}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {text && (
        <span className="arch-tag" style={pos(interpolate(a, b, 0.5))}>
          {text}
        </span>
      )}
    </>
  );
}
export function Overlay({ p, page, zoom, showCeiling=true }: { p: Project; page: FloorPlan; zoom: number; showCeiling?:boolean }) {
  const a = p.architecture;
  if (!a) return null;
  return (
    <div
      className="arch-overlay"
      aria-hidden="true"
      style={{ '--marker-scale': String(1 / zoom) } as React.CSSProperties}
    >
      {!a.hidden?.includes('Wymiary') &&
        a.measurements
          .filter((m) => samePlan(m, page))
          .map((m) => <Segment key={m.id} a={m.a} b={m.b} text={measure(p, m)} />)}
      {!a.hidden?.includes('Koordynacja') &&
        a.nodes
          .filter((n) => samePlan(n.placement, page) && (showCeiling || !['Nawiewnik','Wywiewnik','Rewizja','Profil LED'].includes(n.kind)))
          .map((n) => (
            <div key={n.id}>
              {n.end && (
                <Segment a={n.placement} b={n.end} area={['Zabudowa', 'Otwarcie frontu'].includes(n.kind)} />
              )}
              <span className="arch-tag" style={pos(n.placement)}>
                {n.code}
              </span>
            </div>
          ))}
    </div>
  );
}
type Props = {
  p: Project;
  room: Room;
  sheet?: Sheet;
  image?: HTMLCanvasElement;
  error?: boolean;
  under?: HTMLCanvasElement;
  corners?: XY[];
  opacity?: number;
  wall?: Wall;
  rows: Item[];
  active?: Item;
  select: (id: string) => void;
  click?: (v: XY) => void;
  marks: XY[];
  measuring?: boolean;
  snapPoints?: boolean;
  guides?: FindLines;
  message: string;
  clear: () => void;
  plain?: boolean;
  map?: (v: XY) => XY;
};
export function Drawing({
  p,
  room,
  sheet,
  image,
  error,
  under,
  corners,
  opacity,
  wall,
  rows,
  active,
  select,
  click,
  marks,
  measuring,
  snapPoints,
  guides,
  message,
  clear,
  plain,
  map = (v) => v,
}: Props) {
  const [cursor, hover] = useState<XY>();
  const showWalls=usePlanLayers().includes(architectureLayer);
  const pointer = usePlanPointer(!!measuring || !!snapPoints || !!(wall && click));
  const [box, resize] = useState({ w: 640, h: 500 }),
    ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => resize({ w: e.contentRect.width, h: e.contentRect.height }));
    o.observe(ref.current!);
    return () => o.disconnect();
  }, []);
  const key = [room.id, wall?.id, sheet?.documentId, sheet?.page].join('/');
  const {board,zoom,change} = useDrawingZoom(ref,key,!!click);
  useEffect(() => { hover(undefined); }, [key,measuring]);
  const ratio = wall ? wall.length / wall.height : sheet ? sheet.width / sheet.height : 1;
  const base = Math.max(1, Math.min(box.w - 32, (box.h - 48) * ratio));
  const w = base * zoom, h = w / ratio;
  const margin = zoom === 1 ? undefined : Math.max(0,(box.h-base/ratio)/2)+'px '+Math.max(0,(box.w-base)/2)+'px';
  // A bare elevation can fill the viewport at high zoom. Keep a subtle
  // 10 cm reference grid anchored at the floor and corner A.
  const grid = wall && !image && zoom>1 ? 10*w/wall.length : 0;
  const anchors = guides ? [] : undefined;
  const vertices = marks.length === 2 ? [] : marks;
  const read = (e: React.MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const at = clickPosition(e.nativeEvent,pointer.current.last);
    const raw = {
      x: Math.min(1, Math.max(0, (at.x - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (at.y - rect.top) / rect.height)),
    };
    if (snapPoints && showWalls && !e.altKey && samePlan(room.planArea,sheet)) {
      const lines=roomSides(p,room).filter(isLine);
      return snapDevice([{room,lines}],raw,rect,room.id,pointer.current.last?.pointerType==='touch')?.pos??raw;
    }
    return measuring ? roomCursor(raw,vertices,rect,pointer.current.last?.pointerType==='touch',
      e.altKey ? undefined : anchors,guides,true).point : raw;
  };
  const a = p.architecture;
  // Move only the label. The anchor stays at the exact mounting location.
  const occupied: XY[] = [];
  if (showWalls && !wall && !plain && w > 0 && h > 0)
    for (const t of a?.walls ?? []) {
      if (t.roomId === room.id && t.axis && samePlan(t.axis, sheet)) {
        const mid = interpolate(t.axis.a, t.axis.b, 0.5);
        occupied.push({ x: mid.x, y: mid.y - 28 / h });
      }
    }
  const points = rows.flatMap((i) => {
    const v = wall
      ? i.d.wall === wall.id && i.d.offset != null && i.height != null && i.height <= wall.height
        ? { x: i.d.offset / wall.length, y: 1 - i.height / wall.height }
        : undefined
      : i.pos && samePlan(i.pos, sheet)
        ? map(i.pos)
        : undefined;
    if (!v) return [];
    let label = v;
    if (w > 100 && h > 50) {
      for (const shift of [0, 27, -27, 54, -54, 81, -81, 108, -108]) {
        const test = { x: Math.min(1 - 35 / w, Math.max(35 / w, v.x)), y: v.y + shift / h };
        if (
          test.y * h < 11 ||
          test.y * h > h - 11 ||
          occupied.some((o) => Math.abs(o.x - test.x) * w < 75 && Math.abs(o.y - test.y) * h < 23)
        )
          continue;
        label = test;
        break;
      }
    }
    occupied.push(label);
    return [{ i, v, label }];
  });
  const matrix =
    corners && under && w > 0
      ? [
          ((corners[1].x - corners[0].x) * w) / under.width,
          ((corners[1].y - corners[0].y) * h) / under.width,
          ((corners[2].x - corners[0].x) * w) / under.height,
          ((corners[2].y - corners[0].y) * h) / under.height,
          corners[0].x * w,
          corners[0].y * h,
        ]
      : undefined;
  return (
    <div className="arch-drawing">
      <div className="arch-viewport" data-pan={zoom>1 && !click} ref={ref}>
        {wall || image ? (
          <div
            className={'arch-board' + (wall ? ' is-wall' : '') + (click ? ' aiming' : '')}
            ref={board} style={{ width: w, height: h, margin }}
            onMouseMove={(e) => click && !wall && !measuring && hover(read(e))}
            onMouseLeave={() => hover(undefined)}
            onClick={(e) => click?.(read(e))}
          >
            {grid>=12 && <div className="arch-wall-grid" aria-hidden="true"
              style={{backgroundSize:grid+'px '+grid+'px'}}/>}
            {image && <Background source={image} />}
            {under && matrix && (
              <div
                className="arch-compare"
                style={{
                  opacity,
                  transform: 'matrix(' + matrix.join(',') + ')',
                  width: under.width,
                  height: under.height,
                }}
              >
                <Background source={under} />
              </div>
            )}
            {wall ? (
              <>
                <span className="arch-a">A</span>
                <span className="arch-b">B</span>
                <span className="arch-base">{wall.length} cm</span>
                <span className="arch-h">{wall.height} cm</span>
              </>
            ) : (
              !plain && (
                <>
                  {room.planArea && samePlan(room.planArea, sheet) && (
                    <svg className="arch-line" viewBox="0 0 1000 1000" preserveAspectRatio="none">
                      <polygon
                        points={roomVertices(room.planArea)
                          .map((v) => v.x * 1000 + ',' + v.y * 1000)
                          .join(' ')}
                        fill="#9fbf3615"
                        stroke="#829a31"
                        strokeDasharray="5"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                  )}
                  {a?.measurements
                    .filter((m) => m.roomId === room.id && samePlan(m, sheet))
                    .map((m) => (
                      <Segment key={m.id} a={m.a} b={m.b} text={measure(p, m)} />
                    ))}
                  {showWalls && a?.walls
                    .filter((t) => t.roomId === room.id && t.axis && samePlan(t.axis, sheet))
                    .map((t) => (
                      <div key={t.id} className="arch-wall-label">
                        <Segment a={t.axis!.a} b={t.axis!.b} text={'A · ' + t.name + ' → B'} />
                      </div>
                    ))}
                </>
              )
            )}
            {points.map(({ i, v, label }) => {
              const fixture = a?.fixtures.find((f) => f.id === i.d.fixtureId);
              return (
                <div key={i.key}>
                  {wall && !click && i === active && (
                    <>
                      <Segment a={{ x: i.d.dimension==='B'?1:0, y: v.y }} b={v} text={fromEnd(wall.length,i.d.offset!,i.d.dimension??'A') + ' cm'} />
                      <Segment a={v} b={{ x: v.x, y: 1 }} text={'H ' + i.height} />
                    </>
                  )}
                  {!wall && i.node?.end && (
                    <Segment
                      a={v}
                      b={map(i.node.end)}
                      area={['Zabudowa', 'Otwarcie frontu'].includes(i.node.kind)}
                    />
                  )}
                  {!wall &&
                    !plain &&
                    i.d.previous &&
                    i.d.phase === 'Do przeniesienia' &&
                    samePlan(i.d.previous, sheet) && <Segment a={i.d.previous} b={v} text="Przenieś" />}
                  {(label.x !== v.x || label.y !== v.y) && (
                    <>
                      <Segment a={v} b={label} />
                      <span className="arch-pin-origin" style={pos(v)} />
                    </>
                  )}
                  <button
                    type="button"
                    className="arch-pin" data-menu-id={i.c?.id ?? i.key} data-pin={i.index}
                    data-phase={i.d.phase}
                    aria-pressed={i === active}
                    title={i.name}
                    style={pos(label)}
                    onClick={(e) => {
                      e.stopPropagation();
                      select(i.key);
                    }}
                  >
                    {fixture && <span style={{ transform: 'rotate(' + (i.d.angle ?? 0) + 'deg)' }}>↑</span>}
                    {fixture?.symbol ? fixture.symbol + ' · ' + i.code : i.code}
                    {a?.tasks.some((t) => t.key === i.key && !t.done) ? ' !' : ''}
                  </button>
                </div>
              );
            })}
            {marks.map((v, k) => (
              <span className="arch-mark" style={pos(v)} key={k}>
                {k + 1}
              </span>
            ))}
            {wall && click && <WallGuides wall={wall} board={board} viewport={ref} width={w} height={h}/>}
            {measuring && <PlanSight pointer={pointer} sheet={board} width={w} height={h} scale={1}
              vertices={vertices} corner={null} anchors={anchors} findLines={guides} measuring invalid={false}/>}
            {!measuring && click && cursor && marks.length === 1 && <Segment a={marks[0]} b={cursor} />}
          </div>
        ) : (
          <p>{error ? 'Nie udało się odczytać strony PDF.' : message}</p>
        )}
      </div>
      <div className="arch-caption">
        <span>{message}{grid>=12 && ' · siatka 10 cm'}</span>
        {click && (
          <button className="outline" onClick={clear}>
            Anuluj
          </button>
        )}
        <button aria-label="Oddal widok" disabled={zoom <= 1} onClick={() => change(1/1.5)}>
          −
        </button>
        <button title="Dopasuj" onClick={() => change(0)}>
          {Math.round(zoom * 100)}%
        </button>
        <button aria-label="Powiększ widok" disabled={zoom >= 8} onClick={() => change(1.5)}>
          +
        </button>
      </div>
    </div>
  );
}
