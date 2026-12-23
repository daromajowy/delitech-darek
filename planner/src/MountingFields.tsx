import { useState } from 'react';
import { fromEnd, type End } from './wall-geometry';
import { useWallTarget } from './WallPicker';
import { Icon } from './components';
import { items, mount, knownScale, type Edit, type Item } from './architecture';
import { uid, type Project } from './model';
import { samePlan } from './floors';
import { roomVertices } from './room-geometry';
import { assignMount, mountingSides, type Side } from './mounting';

type Props = { project: Project; edit: Edit; target: string; pin?: number };

export function MountingFields({ project, edit, target, pin = 0 }: Props) {
  const rows = items(project).filter(i => i.key === target || i.c?.id === target);
  const [picked, pick] = useState('');
  const item = rows.find(i => i.key === picked) ?? rows[pin] ?? rows[0];
  if (!item) return null;
  const wall = project.architecture?.walls.find(w => w.id === item.d.wall);
  return <details className="mounting-fields" key={target}>
    <summary>
      <Icon name="Ruler" size={16}/>Montaż
      <small>{[wall?.name, wall && item.d.offset != null && 'od '+(item.d.dimension??'A')+' '+fromEnd(wall.length,item.d.offset,item.d.dimension??'A') + ' cm', item.height != null ? 'H ' + item.height + ' cm' : !wall && 'Wysokość i ściana'].filter(Boolean).join(' · ')}</small>
      <Icon name="ChevronDown" size={15}/>
    </summary>
    {rows.length > 1 && <label>Znacznik na rzucie
      <select aria-label="Znacznik na rzucie" value={item.key} onChange={e => pick(e.target.value)}>
        {rows.map(i => <option value={i.key} key={i.key}>{i.code} · {i.name}</option>)}
      </select>
    </label>}
    <MountForm key={[item.key, item.room.id, item.d.wall, item.d.dimension, item.d.offset, item.height, item.pos?.x, item.pos?.y].join('/')}
      project={project} item={item} edit={edit}/>
  </details>;
}

function SidePlan({ project, item, side }: { project: Project; item: Item; side: Side }) {
  const area = item.room.planArea;
  if (!area || !side.a || !side.b || (side.wall && !samePlan(side.wall.axis, area))) return null;
  const sheet = side.wall?.axis ?? knownScale(project, area);
  if (!sheet) return null;
  const scale = Math.min(92 / (area.width * sheet.width), 58 / (area.height * sheet.height));
  const x = (n: number) => 62 + (n - area.x - area.width/2) * sheet.width * scale;
  const y = (n: number) => 43 + (n - area.y - area.height/2) * sheet.height * scale;
  return <svg className="mount-plan" viewBox="0 0 124 86" role="img" aria-label="Wybrana ściana na obrysie pokoju. Pomiar od A do B">
    <polygon points={roomVertices(area).map(v => x(v.x)+','+y(v.y)).join(' ')} fill="var(--soft)" stroke="var(--muted)" strokeWidth="1.5"/>
    <line x1={x(side.a.x)} y1={y(side.a.y)} x2={x(side.b.x)} y2={y(side.b.y)} stroke="var(--accent)" strokeWidth="4"/>
    {[side.a,side.b].map((v,i) => <g key={i} transform={'translate('+x(v.x)+','+y(v.y)+')'}>
      <circle r="9" fill="var(--accent)"/><text textAnchor="middle" y="3.5" fontSize="10" fill="var(--surface)">{i ? 'B' : 'A'}</text>
    </g>)}
  </svg>;
}

function MountForm({ project, item, edit }: { project: Project; item: Item; edit: Edit }) {
  const { d } = item;
  const sides = mountingSides(project, item);
  const nearest = sides.filter(s => s.gap != null).sort((a,b) => a.gap! - b.gap!)[0];
  const [choice, choose] = useState(d.wall ?? '');
  const side = sides.find(s => s.id === choice);
  const [from,chooseEnd]=useState<End>(d.dimension??'A');
  const [distance, setDistance] = useState(String(side && d.offset!=null ? fromEnd(side.length,d.offset,from) : ''));
  const [height, setHeight] = useState(String(item.height ?? ''));
  const [wallH, setWallH] = useState(String(sides.find(s => s.wall)?.wall?.height ?? 270));
  const [checked, verify] = useState(d.origin === 'Budowa');
  const [saved, done] = useState(false);
  const wallHeight = side?.wall?.height ?? Number(wallH);
  const maxH = item.pt ? 500 : 10000;
  const invalidHeight = Number(height) > maxH || Number(height) < 0 || !Number.isInteger(Number(height));
  const badOffset = side && (Number(distance) > side.length || Number(distance) < 0);
  const tooHigh = side && Number(height) > wallHeight;
  const ready = !invalidHeight && !badOffset && !tooHigh && (!choice ||
    (side && height !== '' && distance !== '' && wallHeight > 0 && wallHeight <= 10000));
  const changeSide = (id: string) => {
    choose(id);
    const next=sides.find(s=>s.id===id);
    const offset=id===d.wall ? d.offset : next?.offset;
    setDistance(String(next && offset!=null ? fromEnd(next.length,offset,from) : ''));
    verify(id === d.wall && d.origin === 'Budowa');
  };
  const form = useWallTarget({
    roomId: item.room.id, selected: choice, sides,
    pick(id, offset) {
      changeSide(id);
      const selected=sides.find(s=>s.id===id);
      if (offset!=null && selected) {setDistance(String(fromEnd(selected.length,offset,from))); verify(false);}
      done(false);
    },
  });
  function apply() {
    if (!ready) return;
    if (side) {
      const id = uid();
      edit(p => assignMount(p, item, side, {
        id, height: Number(height), wallHeight, length: side.length, offset: fromEnd(side.length,Number(distance),from), from, checked,
      }));
    } else {
      edit(p => mount(p, item.key, { height: height === '' ? undefined : Number(height),
        ...(d.boundary ? {} : {wall: undefined, offset: undefined, origin: undefined, check: false}) }));
    }
    done(true);
  }
  return <div ref={form} className="mount-form" onChange={() => done(false)}>
    <label>Wysokość od posadzki (cm)
      <input type="number" min={0} max={maxH} step={1} placeholder="Do ustalenia" value={height} onChange={e => setHeight(e.target.value)}/>
    </label>
    {(!!sides.length || !!choice) && <label>Ściana
      <select aria-label="Ściana" value={choice} onChange={e => changeSide(e.target.value)}>
        <option value="">Bez przypisania do ściany</option>
        {choice && !side && <option value={choice} disabled>Inna strona PDF · sprawdź pozycję</option>}
        {sides.map(s => <option key={s.id} value={s.id}>{s.name} · {s.length} cm{nearest === s ? ' · najbliższa' : ''}</option>)}
      </select>
    </label>}
    {sides.some(s => s.a && s.b) && <small>Kliknij ścianę na rzucie, aby wskazać miejsce montażu.</small>}
    {side && <>
      <SidePlan project={project} side={side} item={item}/>
      {side.wall && <small>{side.length} × {side.wall.height} cm · szerokość i wysokość ściany</small>}
      <div className="cad-end">{(['A','B'] as const).map(end=><button type="button" key={end} aria-pressed={from===end}
        onClick={()=>{if(from!==end && distance!=='')setDistance(String(fromEnd(side.length,Number(distance),'B')));chooseEnd(end);}}>Od {end}</button>)}</div>
      <div className="mount-distances">
        <label>Od narożnika {from} (cm)
          <input type="number" step={0.1} min={0} max={side.length} value={distance} onChange={e => setDistance(e.target.value)}/>
        </label>
        {!side.wall && <label>Wysokość ściany (cm)
          <input type="number" min={1} max={10000} step={0.1} value={wallH} onChange={e => setWallH(e.target.value)}/>
        </label>}
      </div>
      <label className="mount-check"><input type="checkbox" checked={checked} onChange={e => verify(e.target.checked)}/>Sprawdzono na budowie</label>
      <small>{item.c?.offPlan ? 'Punkt pozostanie poza rzutem.' : side.wall?.axis || !side.wall ? 'Zastosowanie przesunie znacznik na ścianę.' : 'Ściana bez osi na rzucie.'} Odległość od końca {from}.</small>
    </>}
    {!sides.length && <small>Zaznacz obrys pokoju i ustaw skalę na tej samej stronie PDF w kroku 01.</small>}
    {d.check && <small role="alert">Sprawdź położenie po zmianie projektu.</small>}
    {invalidHeight ? <small role="alert">Podaj pełne centymetry od 0 do {maxH}.</small> :
      badOffset ? <small role="alert">Wpisz odległość od 0 do {side?.length} cm.</small> :
      tooHigh ? <small role="alert">Punkt jest wyżej niż ściana.</small> :
      side && !ready && <small>Uzupełnij wysokości i odległość od {from}.</small>}
    <button className="outline" type="button" disabled={!ready} onClick={apply}>
      <Icon name="Check" size={15}/>{saved ? 'Zastosowano' : !choice && d.wall ? 'Odłącz od ściany' : 'Zastosuj montaż'}
    </button>
  </div>;
}
