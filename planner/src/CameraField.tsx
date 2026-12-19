import { useState, type PointerEvent } from 'react';
import { Icon } from './components';
import { cameraBearing, cameraRadius, cameraRay, sectorPath, type Lens } from './camera-geometry';
import type { MonitoringCamera } from './access-points';

type Angle = keyof Lens;

function AngleInput({ name, label, value, change }: {
  name: Angle; label: string; value: number; change: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const min = name === 'direction' ? 0 : 1, max = name === 'direction' ? 359 : 360;
  const valid = (v: string) => !!v.trim() && Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max;
  return <div className="camera-angle">
    <span>{label}</span>
    <input type="range" min={min} max={max} step="1" value={value}
      aria-label={label + ' · suwak'} aria-valuetext={value + '°'} onChange={e => change(Number(e.target.value))}/>
    <label><input type="number" step="1" min={min} max={max} aria-label={label + ' w stopniach'}
      aria-invalid={draft !== undefined && !valid(draft)} value={draft ?? value} onBlur={() => setDraft(undefined)}
      onChange={e => { const v = e.target.value; setDraft(v); if (valid(v)) change(Number(v)); }}/>°</label>
    {draft !== undefined && !valid(draft) && <small className="field-warning">Wpisz liczbę całkowitą od {min} do {max}°. Pozostaje {value}°.</small>}
  </div>;
}

export function LensControls({ camera, change }: {camera: MonitoringCamera; change: (lens: Partial<Lens>) => void}) {
  return <div className="camera-settings">
    <AngleInput name="direction" label="Kierunek" value={camera.direction} change={direction => change({direction})}/>
    <AngleInput name="fov" label="Kąt widzenia" value={camera.fov} change={fov => change({fov})}/>
    <small>0° to góra rzutu, 90° to prawo. Długość sektora jest umowna. Ściany nie ograniczają podglądu.</small>
  </div>;
}

type FieldProps = {
  camera: MonitoringCamera; width: number; height: number; scale: number; color: string;
  adjust?: (lens: Lens) => void;
};

export function CameraField({ camera, width, height, scale, color, adjust }: FieldProps) {
  const [draft, setDraft] = useState<Lens>();
  const lens = adjust && draft ? draft : camera;
  const pos = camera.placement!, x = pos.x * width, y = pos.y * height;
  const radius = cameraRadius(width, height);
  const ray = cameraRay(lens.direction, radius);
  // Keep the handle reachable at both high zoom and phone sizes.
  const length = Math.max(48, Math.min(115, radius * scale)) / scale;
  function drag(e: PointerEvent<HTMLButtonElement>, angle: Angle, commit = false) {
    const target = e.currentTarget;
    if (!target.hasPointerCapture(e.pointerId)) return;
    const rect = target.parentElement!.getBoundingClientRect();
    const dx = e.clientX - rect.x - pos.x * rect.width, dy = e.clientY - rect.y - pos.y * rect.height;
    if (Math.hypot(dx, dy) < 6) return;
    const bearing = cameraBearing(dx,dy);
    const next = angle === 'direction' ? { direction: bearing, fov: camera.fov }
      : { direction: camera.direction, fov: Math.max(1, Math.abs((bearing - camera.direction + 540) % 360 - 180) * 2) };
    if (commit) adjust?.(next); else setDraft(next);
  }
  function handle(angle: Angle) {
    const main = angle === 'direction';
    const degrees = lens.direction + (main ? 0 : lens.fov / 2);
    const offset = cameraRay(degrees, length);
    const title = (main ? 'Obróć kamerę ' : 'Zmień kąt widzenia ') + camera.code;
    return <button type="button" className={'camera-handle ' + angle} role="slider" aria-label={title} title={title + ' · przeciągnij lub użyj strzałek'}
      aria-valuemin={main ? 0 : 1} aria-valuemax={main ? 359 : 360} aria-valuenow={lens[angle]} aria-valuetext={lens[angle] + '°'}
      style={{ left: x + offset.x, top: y + offset.y, transform: `translate(-50%, -50%) scale(${1/scale}) rotate(${degrees}deg)` }}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        e.stopPropagation(); e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => drag(e,angle)}
      onPointerUp={e => { drag(e,angle,true); setDraft(undefined); }}
      onLostPointerCapture={() => setDraft(undefined)}
      onClick={e => e.stopPropagation()}
      onKeyDown={e => {
        const step = e.shiftKey ? 10 : 1;
        const delta = ['ArrowRight','ArrowUp'].includes(e.key) ? step : ['ArrowLeft','ArrowDown'].includes(e.key) ? -step : 0;
        if (!delta && e.key !== 'Home' && e.key !== 'End') return;
        e.stopPropagation(); e.preventDefault();
        const value = e.key === 'Home' ? (main ? 0 : 1) : e.key === 'End' ? (main ? 359 : 360) : lens[angle] + delta;
        adjust?.({ ...lens, [angle]: main ? (value + 360) % 360 : Math.max(1, Math.min(360, value)) });
      }}>
      {main ? <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1 15 15 8 11 1 15Z" fill="currentColor"/></svg>
        : <Icon name="ChevronRight" size={14}/>}
    </button>;
  }
  return <>
    <svg className="camera-sector" width={width} height={height} viewBox={`0 0 ${width} ${height}`} data-camera-field={camera.id}
      aria-hidden="true" style={{ color: adjust ? 'var(--accent)' : color }}>
      <g transform={`translate(${x} ${y})`}>
        <path d={sectorPath(lens,radius)} fill="currentColor" fillOpacity={adjust ? .21 : .13} stroke="currentColor"
          strokeOpacity={adjust ? .95 : .7} vectorEffect="non-scaling-stroke" strokeWidth={adjust ? 1.6 : 1.15}/>
        <line x2={ray.x} y2={ray.y} stroke="currentColor" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" strokeWidth="1.25"/>
      </g>
    </svg>
    {adjust && handle('direction')}
    {adjust && (draft || Math.sin(lens.fov * Math.PI / 720) * length * scale > 15) && handle('fov')}
  </>;
}
