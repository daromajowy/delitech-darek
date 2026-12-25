import { useEffect, useState, type CSSProperties } from 'react';
import { Icon } from './components';
import { pointPhoto } from './documents';
import type { Point, Project } from './model';
import { isLsTouch, touchBindingIcon } from './touch-pages';
import { f50Display, ff, isSmartControl, keyPosition, keyLabel, moduleName } from './sensor-layout';
import { SmartControl } from './SmartControl';
import type { SimState } from './behavior';
import { TouchPanel } from './TouchPanel';
import { frameLayout, panelArtwork, panelKeyZones } from './panel-artwork';
import { finishInk, panelFinish } from './panel-finishes';
import './panel-finishes.css';

export function SensorPhoto({ project, point }: { project: Project; point: Point }) {
  const [src, setSrc] = useState('');
  const artwork = !point.photoId ? panelArtwork(point) : null;
  useEffect(() => {
    let disposed = false, release = () => {};
    setSrc('');
    if (artwork) return;
    pointPhoto(project, point).then(photo => {
      if (disposed) photo?.release(); else { release = photo?.release ?? release; setSrc(photo?.url ?? ''); }
    }).catch(() => { if (!disposed) setSrc(''); });
    return () => { disposed = true; release(); };
  }, [project.id, point.photoId, point.sensor, artwork]);
  return artwork || src ? <img src={artwork || src} data-finish={point.finish} alt={`${point.sensor} · ${panelFinish(point.sensor, point.finish).label} · ${artwork ? 'pogląd wykończenia' : `zdjęcie ${point.photoId ? 'wybrane' : 'referencyjne'}`}`}/> : <div className="sensor-placeholder"><Icon name="PanelTop" size={48}/></div>;
}

export function SensorKeys({ project, point, active, choose, simulate = false, states, pageId, changePage }: {
  project: Project; point: Point; active?: string; choose: (id: string) => void; simulate?: boolean; states?: SimState;
  pageId?: string; changePage?: (id: string) => void;
}) {
  if (isSmartControl(point)) return <SmartControl key={point.id} {...{ project, point, active, choose, simulate, states }}/>;
  if (isLsTouch(point)) return <TouchPanel key={point.id} {...{ project, point, active, choose, simulate, pageId, changePage }}/>;
  const layout = !point.photoId ? frameLayout(point) : undefined;
  const height = layout?.height ?? 320;
  const zones = !point.photoId ? panelKeyZones(point) : [], spatial = zones.length > 0;
  const index = point.bindings.findIndex(b => b.id === active);
  const selected = index < 0 ? -1 : keyPosition(point, index).module;
  const ink = finishInk(panelFinish(point.sensor, point.finish).color);
  const keys = <div className="sensor-key-map" role="group" aria-label={simulate ? 'Przetestuj klawisze' : 'Wybierz klawisz'}>
    {point.bindings.map((b, i) => {
      const zone = zones[i], label = keyLabel(point, i);
      return <button type="button" key={b.id} aria-label={`${simulate ? 'Naciśnij' : 'Edytuj'} klawisz ${label}`}
        aria-pressed={active === b.id} className={active === b.id ? 'active' : ''} onClick={() => choose(b.id)}
        data-narrow={zone && zone.width < 60 ? true : undefined}
        title={b.label || `Klawisz ${label}`} style={zone ? {
          left: `${zone.x / 3.2}%`, top: `${zone.y * 100 / height}%`,
          width: `${zone.width / 3.2}%`, height: `${zone.height * 100 / height}%`,
        } : undefined}>
        {spatial && <Icon name={touchBindingIcon(project, b)} size={18}/>}
        <span>{point.sensor === ff ? label : keyPosition(point, i).key + 1}</span>
      </button>;
    })}
  </div>;
  return <div className={`sensor-key-preview ${spatial ? 'finish-spatial' : ''}`} data-modules={layout?.inserts.length}
    style={{ '--panel-ink': ink, '--panel-ratio': 320 / height } as CSSProperties}>
    <div className="panel-key-stage">
      <SensorPhoto project={project} point={point}/>
      {layout?.inserts.map((part, i) => <span key={i} className="frame-label" aria-hidden="true"
        data-selected={i === selected} style={{ top: `${(part.y + part.size / 2) * 100 / height}%` }}>
        M{i + 1}<small>{moduleName(part.sensor)}</small>
      </span>)}
      {spatial && keys}
    </div>
    {!spatial && keys}
    {spatial && (point.sensor === f50Display || point.frame?.some(m => m.sensor === f50Display)) && <small>Temperatura na LCD jest przykładowa.</small>}
    <small>{layout ? (simulate ? 'Naciśnij klawisz, aby sprawdzić działanie' : 'Wybierz klawisz w ramce, aby przypisać funkcję') :
      point.photoId ? 'Własne zdjęcie · wykończenie zapisane w projekcie' : spatial ? 'Pogląd wykończenia · dotknij pola funkcji' : 'Pola funkcjonalne · układ zależy od wariantu urządzenia'}</small>
  </div>;
}
