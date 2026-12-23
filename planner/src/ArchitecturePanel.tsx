import { useEffect, useState, useRef } from 'react';
import { fromEnd, type End } from './wall-geometry';
import { ArrowLeft, Ruler, PanelsTopLeft, FileText, LampCeiling, Layers, Blocks, FileInput, MessagesSquare } from 'lucide-react';
import { type Project, type FloorPlan, type Room, uid } from './model';
import { roomFloor, samePlan } from './floors';
import { type Layer } from './installation';
import {
  type Edit,
  type Item,
  type Wall,
  type Sheet,
  type XY,
  type Trade,
  design,
  phases,
  knownScale,
  setPageScale,
  reverseWall,
  wallPosition,
  mount,
  projected,
  cm,
  distance,
  unit,
  items,
  nodeAt,
  noteFor,
  trades,
} from './architecture';
import { fitSheets, measure, replaced } from './architecture-geometry';
import { Shopping, Kits } from './ArchitectureKits';
import { concerns, insertKit, type Kit } from './architecture-sets';
import { MeasurementMagnet } from './PlanMeasure';
import { Drawing, useSheet } from './ArchitectureDrawing';
import { PointEditor, NumberField, FileField, type Upload } from './ArchitecturePoint';
import { Reviews } from './ProjectReviews';
import { dxf } from './architecture-dxf';
import { download } from './App';
import './architecture.css';

const views = [
  ['Wymiary', Ruler], ['Ściany', PanelsTopLeft], ['Sufit', LampCeiling], ['Koordynacja', Layers],
  ['Zestawy', Blocks], ['Podmiana PDF', FileInput], ['Uzgodnienia', MessagesSquare], ['Karta pokoju', FileText],
] as const;
type Props = {
  p: Project;
  roomId: string;
  initial: string;
  initialWall?: string;
  initialItem?: string;
  selectRoom: (id: string) => void;
  close: () => void;
  step: number;
  edit: Edit;
  persist: () => Promise<Project>;
  upload: Upload;
  busy: boolean;
  user?: number;
  layers: Layer[];
  error?: string;
};
type Mode = 'scale' | 'measure' | 'wall' | 'mount' | 'move' | 'trade' | 'kit' | 'old' | 'new';
export function ArchitecturePanel(props: Props) {
  const r = props.p.rooms.find((o) => o.id === props.roomId) ?? props.p.rooms[0];
  const [wallId, show] = useState(props.initialWall ?? '');
  const back = useRef<HTMLButtonElement>(null);
  const close = useRef(props.close);
  close.current = props.close;
  useEffect(() => {
    const trigger = document.activeElement;
    back.current?.focus({preventScroll: true});
    back.current?.scrollIntoView({block:'nearest'});
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      e.preventDefault();
      close.current();
    }
    window.addEventListener('keydown',escape);
    return () => {
      window.removeEventListener('keydown',escape);
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({preventScroll:true});
    };
  }, []);
  const [tab, go] = useState(props.initial);
  const [role, choose] = useState('Elektryk');
  const [selected, select] = useState(props.initialItem ?? '');
  return (
    <div className="architect inline-architecture" role="region" aria-label="Narzędzia rysunkowe">
      <div className="arch-nav" role="group" aria-label="Widok rysunku">
        <button ref={back} className="arch-back" onClick={props.close} title="Wróć do konfiguratora (Esc)">
          <ArrowLeft size={16}/>{['Rzut','Funkcje','Sterowanie','Działanie domu','Podsumowanie'][props.step]}
        </button>
        {views.map(([t, Symbol]) => (
          <button key={t} aria-pressed={tab === t} onClick={() => go(t)}><Symbol size={16}/>{t}</button>
        ))}
      </div>
      {r ? (
        <Workspace
          {...props}
          key={r.id + tab}
          wallId={wallId} show={show}
          room={r}
          role={role}
          choose={choose}
          tab={tab}
          go={go}
          selected={selected}
          select={select}
          jump={(key) => {
            const i = items(props.p).find((o) => o.key === key);
            if (i) {
              props.selectRoom(i.room.id);
              select(key);
              go('Wymiary');
            }
          }}
        />
      ) : (
        <p>Dodaj pierwsze pomieszczenie na dolnym pasku.</p>
      )}
    </div>
  );
}

function Workspace({
  p,
  room,
  tab,
  go,
  wallId,
  show,
  edit,
  upload,
  persist,
  busy,
  user,
  layers,
  selected,
  select,
  jump,
  error,
  role,
  choose,
}: Props & {
  wallId: string;
  show: (id: string) => void;
  role: string;
  choose: (v: string) => void;
  room: Room;
  tab: string;
  go: (v: string) => void;
  selected: string;
  select: (key: string) => void;
  jump: (key: string) => void;
}) {
  const [snapping,setSnapping] = useState(true);
  const [mode, act] = useState<Mode>(),
    [marks, mark] = useState<XY[]>([]),
    [manual, setLength] = useState<number>(),
    [height, setH] = useState<number>(270),
    [name, rename] = useState(''),
    [checked, verify] = useState(false);
  const [changes, filter] = useState(false),
    [phase, limit] = useState(''),
    [trade, setTrade] = useState<Trade>('Nawiewnik');
  const [replacement, replace] = useState<FloorPlan>(),
    [src, source] = useState<XY[]>([]),
    [dst, dest] = useState<XY[]>([]),
    [opacity, fade] = useState(0.45);
  const [kit, setKit] = useState<{ kit: Kit; mirror: boolean }>(),
    [warning, warn] = useState(''),
    [loading, run] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const a = p.architecture,
    walls = a?.walls.filter((w) => w.roomId === room.id) ?? [],
    wall = walls.find((w) => w.id === (wallId || a?.details.find((d) => d.key === selected)?.wall)) ?? walls[0];
  const all = items(p),
    picks = all.filter((i) => i.room === room);
  const floor = roomFloor(p, room);
  const page = room.planArea ?? floor?.plan ?? picks.find((i) => i.pos)?.pos;
  const wallMode = tab === 'Ściany' && mode !== 'wall' && !!wall;
  const old = useSheet(p.id, page, tab === 'Wymiary' || tab === 'Ściany'),
    next = useSheet(p.id, tab === 'Podmiana PDF' ? replacement : wallMode ? wall?.background : undefined);
  const sheet = old.image?.sheet,
    scale = knownScale(p, page);
  const files = p.attachments.filter((f) => f.mime === 'application/pdf');
  const newSheet = next.image?.sheet,
    fit = sheet && newSheet ? fitSheets(sheet, newSheet, src, dst) : undefined;
  const preview = tab === 'Podmiana PDF' && fit && mode !== 'old' && mode !== 'new' ? fit : undefined;
  const secondary = wallMode || mode === 'new' || !!preview;
  const view = secondary ? next : old;
  const [x, y] = marks;
  const measured = scale && x && y ? cm(distance(scale, x, y) * unit(scale)) : undefined;
  const rows = picks.filter(
    (i) =>
      (!phase || phase === (i.d.phase ?? 'Nowe')) &&
      (!i.layers.length || i.layers.some((l) => layers.includes(l))) &&
      (tab !== 'Sufit' ||
        i.c?.kind === 'Oświetlenie' ||
        i.c?.kind === 'Klimat' ||
        i.pt?.detector ||
        (i.node && ['Nawiewnik', 'Wywiewnik', 'Rewizja', 'Profil LED'].includes(i.node.kind))),
  );
  const active = rows.find((i) => i.key === selected) ?? rows[0];
  const start = (m?: Mode) => {
    act(m);
    mark([]);
    warn('');
    rename('');
    setLength(undefined);
    verify(false);
  };
  const pick = (key: string) => {
    select(key);
    start();
    panel.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };
  function click(v: XY) {
    if (mode === 'mount' && active && wall) {
      const {offset, height: h} = wallPosition(wall,v);
      if (h > (active.pt ? 500 : 10000)) return warn('Wysokość poza zakresem punktu.');
      edit((p) =>
        mount(p, active.key, {
          wall: wall.id,
          offset, dimension: active.d.dimension??'A',
          height: h,
          origin: 'Ręcznie',
          check: false,
        }),
      );
      start();
      return;
    }
    if (!sheet || !page) return;
    const pos = { documentId: page.documentId, page: page.page, ...v };
    if (mode === 'move' && active?.pos) {
      if (active.node?.end) {
        const tx = active.node.end.x + v.x - active.pos.x,
          ty = active.node.end.y + v.y - active.pos.y;
        if (tx < 0 || tx > 1 || ty < 0 || ty > 1)
          return warn('Koniec odcinka wykracza poza rysunek. Wskaż inne miejsce.');
      }
      edit((p) => {
        const i = items(p).find((o) => o.key === active.key)!;
        if (i.node?.end) {
          const end = { x: i.node.end.x + v.x - i.pos!.x, y: i.node.end.y + v.y - i.pos!.y };
          if (end.x < 0 || end.x > 1 || end.y < 0 || end.y > 1) return;
          i.node.end = end;
        }
        Object.assign(i.pos!, pos);
      });
      start();
      return;
    }
    if (mode === 'kit' && kit) {
      if (room.circuits.length + kit.kit.entries.filter((o) => o.c).length > 200)
        return warn('Limit 200 obwodów w pomieszczeniu.');
      const copy = structuredClone(p);
      const keys = insertKit(copy, room.id, kit.kit, sheet, v, kit.mirror);
      if (!keys.length) return warn('Zestaw wychodzi poza arkusz. Wskaż inne miejsce.');
      edit((p) => Object.assign(p, copy));
      pick(keys[0]);
      go('Wymiary');
      return;
    }
    if (mode === 'old' || mode === 'new') {
      const dots = [...marks, v];
      if (dots.length === 3) {
        if (mode === 'old') {
          source(dots);
          start('new');
        } else {
          dest(dots);
          start();
        }
      } else mark(dots);
      return;
    }
    if (mode === 'trade') {
      const pair = ['Profil LED', 'Otwarcie frontu', 'Zabudowa'].includes(trade);
      if (pair && !x) {
        mark([v]);
        return;
      }
      if (pair && distance(sheet, x, v) < 1) return;
      const copy = structuredClone(p);
      const key = nodeAt(
        copy,
        room.id,
        trade,
        { ...pos, ...(x ?? v) },
        pair ? v : undefined,
        trade.endsWith(' LED')
          ? active?.c?.kind === 'Oświetlenie'
            ? active.c.id
            : active?.node?.target
          : undefined,
      );
      edit((p) => Object.assign(p, copy));
      pick(key);
      return;
    }
    if (!x || y) mark([v]);
    else if (distance(sheet, x, v) > 1) mark([x, v]);
  }
  function saveDrawing() {
    const n = manual ?? measured;
    if (!n || !mode) return;
    const id = uid();
    if (mode === 'wall') {
      const w: Wall = {
        id,
        roomId: room.id,
        name: name.trim() || 'Ściana ' + (walls.length + 1),
        height,
        length: n,
      };
      if (x && y && sheet) w.axis = { ...sheet, a: x, b: y };
      edit((p) => design(p).walls.push(w));
      show(id);
      start();
      go('Ściany');
      return;
    }
    if (!sheet || !x || !y) return;
    if (mode === 'scale') {
      if (
        scale &&
        !confirm('Zmienić skalę tej strony? Wymiary z PDF zostaną przeliczone. Sprawdź wcześniej zapisane ściany.')
      )
        return;
      edit((p) => setPageScale(p, { ...sheet, a: x, b: y, cm: n }));
    } else {
      edit((p) =>
        design(p).measurements.push({
          id,
          roomId: room.id,
          documentId: sheet.documentId,
          page: sheet.page,
          a: x,
          b: y,
          label: name.trim(),
          manual,
          checked: checked && !!manual,
        }),
      );
    }
    start();
  }
  const action = ['scale', 'measure', 'wall'].includes(mode ?? '');
  const hint =
    mode === 'old' || mode === 'new'
      ? (mode === 'old' ? 'Stary PDF' : 'Nowy PDF') + ' · wskaż punkt ' + (marks.length + 1) + ' z 3'
      : mode === 'move'
        ? 'Wskaż nowe miejsce na rzucie'
        : mode === 'kit'
          ? 'Wskaż początek zestawu'
          : mode === 'mount'
            ? 'A i B · odległości od końców ściany. H · wysokość od podłogi'
            : mode === 'trade'
              ? x
                ? 'Wskaż koniec odcinka lub drugi narożnik'
                : 'Wskaż miejsce na rzucie'
              : !page && !wallMode
                ? 'Przypisz PDF do kondygnacji w Przestrzeni.'
                : action
                  ? !x
                    ? 'Wskaż początek A'
                    : !y
                      ? 'Wskaż koniec B'
                      : 'Uzupełnij wymiar w panelu obok'
                  : wallMode
                    ? 'Widok od A do B · posadzka na dole'
                    : !sheet
                      ? 'Wczytywanie rzutu…'
                      : scale
                        ? 'Skala ustawiona · str. ' + sheet.page
                        : 'Bez skali · dostępne pomiary ręczne';
  const issues = concerns(p, room.id);
  async function file(kind: 'pdf' | 'xlsx' | 'dxf') {
    run(true);
    warn('');
    try {
      const latest = await persist(),
        label = room.name + '-r' + latest.revision;
      if (kind === 'dxf' && scale)
        download(
          new Blob(
            [
              dxf(
                latest,
                scale,
                p.rooms.filter((r) => roomFloor(p, r)?.id === floor?.id).map((r) => r.id),
              ),
            ],
            { type: 'application/dxf' },
          ),
          room.floor + '-r' + latest.revision + '.dxf',
        );
      else {
        const { roomCard, buildXlsx } = await import('./exports');
        if (kind === 'pdf') download(await roomCard(latest, room.id, role, changes), label + '-' + role + '.pdf');
        else download(await buildXlsx(latest), p.name + '-r' + latest.revision + '.xlsx');
      }
    } catch {
      warn('Nie udało się przygotować pliku. Sprawdź zapis i dostępność rysunków.');
    } finally {
      run(false);
    }
  }
  function chooser(value: FloorPlan | undefined, set: (page?: FloorPlan) => void) {
    return (
      <>
        <label>
          Plik PDF
          <select
            value={value?.documentId ?? ''}
            onChange={(e) => set(e.target.value ? { documentId: e.target.value, page: 1 } : undefined)}
          >
            <option value="">Wybierz PDF</option>
            {files.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        {value && (
          <NumberField
            label="Strona"
            integer
            min={1}
            max={200}
            value={value.page}
            update={(n) => set({ ...value, page: n ?? 1 })}
          />
        )}
        <FileField
          p={p}
          upload={upload}
          label="Dodaj PDF"
          pdf
          change={(id) => id && set({ documentId: id, page: 1 })}
        />
      </>
    );
  }
  const pointSelect = (
    <label>
      Punkt · {rows.length}
      <select value={active?.key ?? ''} onChange={(e) => pick(e.target.value)}>
        {rows.map((i) => (
          <option key={i.key} value={i.key}>
            {i.code} · {i.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="arch-body">
      <Drawing
        p={p}
        room={room}
        wall={wallMode ? wall : undefined}
        image={view.image?.canvas}
        snapPoints={snapping && (mode==='move' || mode==='trade' || mode==='kit')}
        measuring={action} guides={snapping ? view.image?.guides : undefined}
        sheet={view.image?.sheet}
        error={view.error}
        message={hint}
        rows={mode === 'new' ? [] : rows}
        active={active}
        marks={marks}
        click={mode ? click : undefined}
        clear={() => start()}
        select={pick}
        map={preview?.map}
        under={preview ? old.image?.canvas : undefined}
        corners={
          preview
            ? [
                { x: 0, y: 0 },
                { x: 1, y: 0 },
                { x: 0, y: 1 },
              ].map(preview.map)
            : undefined
        }
        opacity={opacity}
        plain={tab === 'Podmiana PDF'}
      />
      <aside ref={panel} className="arch-panel" aria-label={tab + ' · ' + room.name}>
        <div className="arch-room"><strong>{tab}</strong><span>{room.floor} · {room.name}</span></div>
        {(error || warning || view.error) && (
          <p role="alert">{error || warning || 'Nie można otworzyć tej strony PDF.'}</p>
        )}
        {tab === 'Wymiary' && !action && (
          <>
            <div className="arch-pair">
              <button className={scale ? 'outline' : 'primary'} disabled={!sheet} onClick={() => start('scale')}>
                {scale ? 'Zmień skalę' : 'Ustaw skalę'}
              </button>
              <button className={scale ? 'primary' : 'outline'} disabled={!sheet} onClick={() => start('measure')}>
                + Wymiar
              </button>
            </div>
            {a?.measurements
              .filter((m) => m.roomId === room.id && samePlan(m, page))
              .map((m) => (
                <div key={m.id} className="arch-record">
                  <span>
                    {m.label} · {measure(p, m)}
                  </span>
                  <button
                    aria-label="Usuń wymiar"
                    onClick={() =>
                      edit((p) => {
                        design(p).measurements = design(p).measurements.filter((o) => o.id !== m.id);
                      })
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            <button className="outline" onClick={() => start('wall')}>
              + Rozwinięcie ściany
            </button>
          </>
        )}
        {action && (
          <>
            <h3>{mode === 'scale' ? 'Skala tej strony' : mode === 'wall' ? 'Nowa ściana' : 'Linia wymiarowa'}</h3>
            <p>
              {mode === 'scale'
                ? 'Wskaż końce znanego odcinka na rzucie. Podaj rzeczywistą długość w cm.'
                : mode === 'wall'
                  ? 'Wskaż lewy i prawy koniec na rzucie lub wpisz długość bez powiązania z PDF.'
                  : 'Wskaż dwa punkty. Możesz nadpisać pomiar wartością z budowy.'}
            </p>
            <MeasurementMagnet active={snapping} toggle={()=>setSnapping(v=>!v)}/>
            {mode !== 'scale' && (
              <label>
                Nazwa
                <input maxLength={90} value={name} onChange={(e) => rename(e.target.value)} />
              </label>
            )}
            {measured != null && mode !== 'scale' && <p>Z PDF · {measured} cm</p>}
            <NumberField label="Długość (cm)" value={manual} update={setLength} />
            {mode === 'wall' && (
              <NumberField label="Wysokość ściany (cm)" value={height || undefined} update={(n) => setH(n ?? 0)} />
            )}
            {mode === 'measure' && manual != null && (
              <label className="arch-check">
                <input type="checkbox" checked={checked} onChange={(e) => verify(e.target.checked)} />
                Sprawdzono na budowie
              </label>
            )}
            <button
              className="primary"
              disabled={
                mode === 'wall'
                  ? !height || (!!x && !y) || !(manual ?? measured)
                  : !y || !(mode === 'scale' ? manual : (manual ?? measured))
              }
              onClick={saveDrawing}
            >
              {mode === 'scale' ? 'Zapisz skalę' : mode === 'wall' ? 'Utwórz ścianę' : 'Zapisz wymiar'}
            </button>
            <button className="outline" onClick={() => start()}>
              Anuluj rysowanie
            </button>
          </>
        )}
        {tab === 'Ściany' && !action && (
          <>
            {wall && (
              <>
                <label>
                  Rozwinięcie
                  <select
                    value={wall.id}
                    onChange={(e) => {
                      show(e.target.value);
                      start();
                    }}
                  >
                    {walls.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
                {pointSelect}
                {active && (
                  <WallControls
                    key={active.key + wall.id + active.d.dimension + '-' + active.d.offset + '-' + active.height}
                    wall={wall}
                    i={active}
                    edit={edit}
                    place={() => start('mount')}
                  />
                )}
                <details>
                  <summary>Podkład i kierunek ściany</summary>
                  <label>
                    Nazwa ściany
                    <input
                      value={wall.name}
                      maxLength={100}
                      onChange={(e) =>
                        edit((p) => {
                          design(p).walls.find((w) => w.id === wall.id)!.name = e.target.value;
                        })
                      }
                    />
                  </label>
                  <p>Wybierz PDF przycięty do krawędzi tej ściany. Tło wypełni cały prostokąt.</p>
                  {chooser(wall.background, (background) =>
                    edit((p) => {
                      design(p).walls.find((w) => w.id === wall.id)!.background = background;
                    }),
                  )}
                  <button className="outline" onClick={() => edit((p) => reverseWall(p, wall.id))}>
                    Odwróć kierunek A / B
                  </button>
                  <button
                    className="outline"
                    onClick={() => {
                      if (confirm('Usunąć tylko rozwinięcie? Punkty zostaną na rzucie.'))
                        edit((p) => {
                          design(p).walls = design(p).walls.filter((w) => w.id !== wall.id);
                        });
                    }}
                  >
                    Usuń widok ściany
                  </button>
                </details>
              </>
            )}
            {!wall && (
              <p>Dodaj ścianę pomieszczenia. Oznaczenia na ścianie i rzucie korzystają z tych samych punktów.</p>
            )}
            <button className={wall ? 'outline' : 'primary'} onClick={() => start('wall')}>
              + Nowa ściana
            </button>
          </>
        )}
        {tab === 'Karta pokoju' && (
          <>
            <h3>
              {room.name} · {picks.length} poz.
            </h3>
            <label>
              Wydanie dla
              <select value={role} onChange={(e) => choose(e.target.value)}>
                {['Elektryk', 'Stolarz', 'Integrator', 'Inwestor', 'Sufit'].map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <label className="arch-check">
              <input type="checkbox" checked={changes} onChange={(e) => filter(e.target.checked)} />
              Tylko zmiany · pomiń „Pozostaje”
            </label>
            <button className="primary" disabled={busy || loading} onClick={() => file('pdf')}>
              Pobierz kartę PDF
            </button>
            <p>Wydanie obejmuje wybrany zakres pokoju, również na ukrytych warstwach.</p>
            <details>
              <summary>Zestawienie i DXF kondygnacji</summary>
              <button className="outline" disabled={busy || loading} onClick={() => file('xlsx')}>
                Excel · cały projekt
              </button>
              <button className="outline" disabled={busy || loading || !scale} onClick={() => file('dxf')}>
                Pobierz punkty DXF
              </button>
              <p>
                DXF · mm, bez tła PDF.{' '}
                {scale
                  ? 'Początek w pierwszym punkcie skali, oś X w kierunku drugiego.'
                  : 'Najpierw ustaw skalę na tej stronie.'}
              </p>
              <Shopping p={p} />
            </details>
            {picks.map((i) => (
              <button key={i.key} className="arch-row" onClick={() => jump(i.key)}>
                <strong>
                  {i.code} · {i.name}
                </strong>
                <br />
                {noteFor(p, i)}
              </button>
            ))}
          </>
        )}
        {tab === 'Koordynacja' && (
          <>
            <h3>Poza KNX</h3>
            <div className="arch-pair">
              {trades.map((t) => (
                <button
                  key={t}
                  className="arch-choice"
                  aria-pressed={t === trade && mode === 'trade'}
                  disabled={!sheet}
                  onClick={() => {
                    setTrade(t);
                    start('trade');
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
            <details>
              <summary>Widoczność na głównym rzucie</summary>
              {['Koordynacja', 'Wymiary'].map((label) => (
                <label className="arch-check" key={label}>
                  <input
                    type="checkbox"
                    checked={!a?.hidden?.includes(label)}
                    onChange={() =>
                      edit((p) => {
                        const a = design(p),
                          v = a.hidden ?? [];
                        a.hidden = v.includes(label) ? v.filter((o) => o !== label) : [...v, label];
                      })
                    }
                  />
                  {label}
                </label>
              ))}
            </details>
          </>
        )}
        {tab === 'Sufit' && (
          <>
            <p>Wybierz oznaczenie lampy, aby przypisać typ i kierunek.</p>
            {a?.fixtures.map((f) => (
              <div className="arch-record" key={f.id}>
                {f.symbol} · {f.model || 'Do ustalenia'}{' '}
                <b>{rows.filter((i) => i.d.fixtureId === f.id && i.pos).length} szt.</b>
              </div>
            ))}
            <button
              className="outline"
              onClick={() => {
                choose('Sufit');
                go('Karta pokoju');
              }}
            >
              Karta pomieszczenia
            </button>
          </>
        )}
        {!action && ['Wymiary', 'Koordynacja', 'Sufit', 'Uzgodnienia'].includes(tab) && (
          <>
            {picks.length > 0 && (
              <>
                <label>
                  Filtr remontu
                  <select
                    value={phase}
                    onChange={(e) => {
                      limit(e.target.value);
                      start();
                    }}
                  >
                    <option value="">Wszystkie punkty</option>
                    {phases.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                {pointSelect}
              </>
            )}
            {active ? (
              <PointEditor
                key={active.key}
                i={active}
                p={p}
                upload={upload}
                edit={edit}
                tasks={tab === 'Uzgodnienia'}
                ceiling={tab === 'Sufit'}
                move={() =>
                  samePlan(page, active.pos) ? start('move') : warn('Wybierz punkt na bieżącej stronie.')
                }
                showWall={() => {
                  show(active.d.wall ?? '');
                  select(active.key);
                  go('Ściany');
                }}
              />
            ) : (
              <p>Brak punktów w tym widoku. Sprawdź warstwy lub dodaj obwody w kroku 02.</p>
            )}
            {issues.length > 0 && (
              <>
                <h3>Do sprawdzenia · {issues.length}</h3>
                {issues.map((o, k) => (
                  <button key={k} className="arch-row" onClick={() => jump(o.key)}>
                    {o.text}
                  </button>
                ))}
              </>
            )}
          </>
        )}
        {tab === 'Uzgodnienia' && (
          <>
            <details>
              <summary>Otwarte w projekcie · {a?.tasks.filter((t) => !t.done).length ?? 0}</summary>
              {a?.tasks
                .filter((t) => !t.done)
                .map((t) => (
                  <button className="arch-row" key={t.id} onClick={() => jump(t.key)}>
                    {t.text} · {t.who} {t.due}
                  </button>
                ))}
            </details>
            <details>
              <summary>Komentowanie i akceptacja</summary>
              <ReviewButton p={p} persist={persist} jump={jump} />
            </details>
          </>
        )}
        {tab === 'Zestawy' && (
          <Kits
            p={p}
            user={user}
            sheet={sheet}
            rows={rows}
            insert={(kit, mirror) => {
              setKit({ kit, mirror });
              start('kit');
            }}
          />
        )}
        {tab === 'Podmiana PDF' && (
          <>
            <h3>Nowy podkład</h3>
            {chooser(replacement, (f) => {
              replace(f);
              source([]);
              dest([]);
              start();
            })}
            <p>Wybierz dwa odległe narożniki i trzeci punkt z boku. Powtórz w tej samej kolejności na nowym PDF.</p>
            <button
              className="outline"
              disabled={!sheet || !newSheet || samePlan(sheet, newSheet)}
              onClick={() => {
                source([]);
                dest([]);
                start('old');
              }}
            >
              Wskaż punkty kontrolne
            </button>
            {dst.length === 3 &&
              (!fit?.ok ? (
                <p role="alert">Dopasowanie niepewne. Wskaż trzy bardziej oddalone punkty poza jedną linią.</p>
              ) : (
                <>
                  <label>
                    Widoczność starego rzutu
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step=".05"
                      value={opacity}
                      onChange={(e) => fade(Number(e.target.value))}
                    />
                  </label>
                  <p>Odchyłka kontroli · {cm(fit.error)} pkt PDF. Sprawdź nałożenie obu rysunków.</p>
                  <button
                    className="primary"
                    onClick={() => {
                      try {
                        const copy = replaced(p, sheet!, newSheet!, src, dst);
                        if (
                          confirm('Przenieść wszystkie oznaczenia tej strony? Stary plik zostanie w projekcie.')
                        ) {
                          edit((p) => Object.assign(p, copy));
                          go('Wymiary');
                        }
                      } catch (e) {
                        warn(e instanceof Error ? e.message : 'Sprawdź dopasowanie.');
                      }
                    }}
                  >
                    Zatwierdź podmianę
                  </button>
                </>
              ))}
          </>
        )}
      </aside>
    </div>
  );
}
function ReviewButton({
  p,
  persist,
  jump,
}: {
  p: Project;
  persist: () => Promise<Project>;
  jump: (k: string) => void;
}) {
  const [open, set] = useState(false);
  return open ? (
    <Reviews id={p.id} persist={persist} focus={jump} />
  ) : (
    <button className="outline" onClick={() => set(true)}>
      Zapisz i otwórz uzgodnienia
    </button>
  );
}
function WallControls({ wall: w, i, edit, place }: { wall: Wall; i: Item; edit: Edit; place: () => void }) {
  const assigned = i.d.wall === w.id,
    projectedCm = projected(w, i.pos);
  const [input, change] = useState<number | undefined>(assigned ? i.d.offset : projectedCm);
  const [from,chooseEnd]=useState<End>(i.d.dimension??'A');
  const [h, set] = useState<number | undefined>(i.height);
  const [reference, ref] = useState(i.d.reference ?? 'Oś ramki'),
    [checked, verify] = useState(i.d.origin === 'Budowa');
  if (i.pos && w.axis && !samePlan(i.pos, w.axis)) return <p>Punkt znajduje się na innej stronie.</p>;
  return (
    <>
      <p>
        {assigned
          ? 'Punkt przypisany · ' + (i.d.offset==null?'—':fromEnd(w.length,i.d.offset,from)) + ' cm od '+from
          : 'Wskaż punkt na ścianie lub wpisz wymiary.'}
      </p>
      <div className="cad-end">{(['A','B'] as const).map(end=><button type="button" key={end}
        onClick={()=>chooseEnd(end)} aria-pressed={from===end}>Od {end}</button>)}</div>
      <div className="arch-pair">
        <NumberField key={from} label={'Od '+from+' (cm)'} value={input==null?undefined:fromEnd(w.length,input,from)}
          max={w.length} update={n=>change(n==null?undefined:fromEnd(w.length,n,from))} />
        <NumberField label="H od posadzki (cm)" value={h} integer max={i.pt ? 500 : 10000} update={set} />
      </div>
      <label>
        Odniesienie
        <input maxLength={120} value={reference} onChange={(e) => ref(e.target.value)} />
      </label>
      <label className="arch-check">
        <input type="checkbox" checked={checked} onChange={(e) => verify(e.target.checked)} />
        Sprawdzono na budowie
      </label>
      {h != null && h > w.height && <p role="alert">H przekracza wysokość ściany.</p>}
      <button
        className="primary"
        disabled={h == null || input == null || input < 0 || input > w.length || h > w.height}
        onClick={() =>
          edit((p) =>
            mount(p, i.key, {
              wall: w.id,
              offset: input, dimension: from,
              height: h,
              reference,
              origin: checked ? 'Budowa' : input === projectedCm ? 'Z rzutu' : 'Ręcznie',
              check: false,
            }),
          )
        }
      >
        Zapisz na ścianie
      </button>
      <button className="outline" onClick={place}>
        Wskaż miejsce na ścianie
      </button>
      {assigned && (
        <button
          className="outline"
          onClick={() => edit((p) => mount(p, i.key, { wall: undefined, offset: undefined, origin: undefined }))}
        >
          Odłącz od ściany
        </button>
      )}
    </>
  );
}
