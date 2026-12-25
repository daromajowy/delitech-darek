import { useState } from 'react';
import { Magnet } from 'lucide-react';
import { Icon, Tool } from './components';
import { measure } from './architecture-geometry';
import { uid, type Project, type Room } from './model';
import { cm, design, distance, knownScale, setPageScale, unit, type Edit, type Sheet, type XY } from './architecture';

export type MeasureMode = 'scale' | 'measure';

export function MeasurementMagnet({active, toggle}: {active:boolean; toggle:()=>void}) {
  return <button className="measure-magnet" type="button" aria-pressed={active} onClick={toggle}
    title="Przyciąganie do linii i przecięć PDF. Przytrzymaj Alt, aby chwilowo je wyłączyć.">
    <Magnet size={15} aria-hidden/>Przyciąganie
  </button>;
}

export function PlanMeasure({ project, edit, room, pickDevice, page, mode, points, reset, close, snapping, toggleSnap }: {
  pickDevice:boolean;
  snapping: boolean; toggleSnap: () => void;
  project: Project; edit: Edit; room?: Room; page: Sheet; mode: MeasureMode; points: XY[];
  reset: () => void; close: () => void;
}) {
  const [a, b] = points;
  const scale = knownScale(project, page);
  const calibration = mode === 'scale';
  const [name, rename] = useState('');
  const [value, change] = useState('');
  const [checked, verify] = useState(false);
  const measured = !calibration && scale && b ? cm(distance(page, a, b) * unit(scale)) : undefined;
  const length = value ? Number(value) : measured;

  function save() {
    if (!a || !b || !length || length <= 0 || length > 100000 || distance(page, a, b) === 0) return;
    if (calibration) {
      if (scale && !confirm('Przeliczyć wymiary z PDF na tej stronie? Wymiary ręczne pozostaną bez zmian.')) return;
      edit(p => setPageScale(p, { ...page, a, b, cm: length }));
    } else if (room) {
      const id = uid();
      edit(p => {
        const data = design(p);
        data.measurements.push({ id, documentId: page.documentId, page: page.page, roomId: room.id,
          label: name.trim(), a, b, ...(value ? { manual: length, checked } : {}) });
        data.hidden = data.hidden?.filter(l => l !== 'Wymiary');
      });
    }
    close();
  }
  return <form className="measure-strip" aria-label={calibration ? 'Kalibracja rzutu' : 'Pomiar na rzucie'}
    onSubmit={e => { e.preventDefault(); save(); }}
    onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
    <strong>{calibration ? 'Skala · str. ' + page.page : room?.name}</strong>
    {!b && <MeasurementMagnet active={snapping} toggle={toggleSnap}/>}
    {!b ? <span role="status">{a ? 'Wskaż koniec odcinka' : calibration ? 'Wskaż początek odcinka o znanej długości' : pickDevice ? 'Kliknij urządzenie lub wskaż początek odcinka' : 'Wskaż początek odcinka. Aby wybrać urządzenie, włącz warstwę Wymiary.'}</span> : <>
      {!calibration && <input aria-label="Nazwa wymiaru" maxLength={90} placeholder="Nazwa wymiaru" value={name} onChange={e => rename(e.target.value)}/>}
      {measured != null && <span>PDF · {measured} cm</span>}
      <label>{calibration ? 'Długość' : 'Ręcznie'}
        <input type="number" aria-label={calibration ? 'Długość (cm)' : 'Wymiar ręczny (cm)'} placeholder={measured ? 'Opcjonalnie' : 'cm'}
          autoFocus={calibration} required={!measured} value={value} min={0.1} max={100000} step={0.1}
          onChange={e => { change(e.target.value); if (!e.target.value) verify(false); }}/> cm
      </label>
      {!calibration && value && <label><input type="checkbox" checked={checked} onChange={e => verify(e.target.checked)}/>Sprawdzono na budowie</label>}
      <button type="submit" className="primary" disabled={!length || length <= 0 || length > 100000}>
        {calibration ? 'Zapisz skalę' : 'Zapisz wymiar'}
      </button>
    </>}
    {a && <button type="button" className="quiet" onClick={reset}><Icon name="RotateCcw" size={14}/>Od nowa</button>}
    <button type="button" className="quiet" onClick={close}>Anuluj</button>
  </form>;
}

export function RoomMeasurements({ project, room, edit }: { project: Project; room: Room; edit: Edit }) {
  const values = project.architecture?.measurements.filter(m => m.roomId === room.id);
  if (!values?.length) return null;
  return <details className="flow-details room-measurements">
    <summary>Wymiary · {values.length}<Icon name="ChevronDown" size={16}/></summary>
    {values.map(m => <div key={m.id} className="row spread">
      <span>{m.label && m.label + ' · '}{measure(project, m)}</span>
      <Tool icon="Trash2" label={'Usuń wymiar ' + (m.label || measure(project, m))} onClick={() => {
        if (confirm('Usunąć wymiar ' + (m.label || measure(project,m)) + '?')) edit(p => {
          const a = design(p);
          a.measurements = a.measurements.filter(v => v.id !== m.id);
        });
      }}/>
    </div>)}
  </details>;
}
