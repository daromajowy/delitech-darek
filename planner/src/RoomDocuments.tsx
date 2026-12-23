import { fromEnd } from './wall-geometry';
import { useState } from 'react';
import { items, type Item, type Wall } from './architecture';
import { measure } from './architecture-geometry';
import { Icon } from './components';
import type { Project } from './model';

export type CardActions = {
  roomId: string;
  busy: boolean;
  exportCards: (roomId?: string) => Promise<void>;
  openDrawing: (tab: string, roomId: string) => void;
};

function Elevation({ wall, points }: { wall: Wall; points: Item[] }) {
  const scale = Math.min(256 / wall.length, 125 / wall.height);
  const width = wall.length * scale, height = wall.height * scale;
  const left = (284 - width) / 2;
  return <figure className="wall-preview">
    <figcaption>{wall.name}<small>{wall.length} × {wall.height} cm</small></figcaption>
    <svg viewBox="0 0 284 155" role="img" aria-label={'Rozwinięcie ściany ' + wall.name}>
      <rect x={left} y={136-height} width={width} height={height} stroke="var(--muted)" fill="var(--bg)" rx="1"/>
      <text x={left} y={151}>A</text><text x={left+width} textAnchor="end" y={151}>B</text>
      {points.map((i, index) => {
        if (i.height == null || i.height > wall.height || i.d.offset == null) return null;
        const x = left + i.d.offset * scale, y = 136 - i.height * scale;
        return <g key={i.key} data-menu-id={i.c?.id ?? i.key} data-pin={i.index}>
          <path d={'M'+(i.d.dimension==='B'?left+width:left)+' '+y+'H'+x+'V136'} stroke="var(--muted)" strokeDasharray="3 3" fill="none"/>
          <circle cx={x} cy={y} r={8} fill="var(--accent)"><title>{i.code} · {i.name}</title></circle>
          <text x={x} y={y + 3.2} fontSize={index >= 99 ? 7 : 9} textAnchor="middle" fill="var(--surface)">{index + 1}</text>
        </g>;
      })}
    </svg>
    {points.map((i, index) => <div key={i.key} data-menu-id={i.c?.id ?? i.key} data-pin={i.index} className="mount-row">
      <span><b>{index + 1}</b>{i.code} · {i.name}</span>
      <span>{i.d.offset == null ? 'Brak odległości' : (i.d.dimension??'A')+' + ' + fromEnd(wall.length,i.d.offset,i.d.dimension??'A') + ' cm'} · {i.height == null ? 'Brak wysokości' : 'H ' + i.height + ' cm'}</span>
      {(i.d.check || (i.height != null && i.height > wall.height)) && <small>Sprawdź położenie</small>}
    </div>)}
  </figure>;
}

export function RoomDocuments({project, roomId, busy, exportCards, openDrawing}: CardActions & {project: Project}) {
  const [picked, pick] = useState(roomId);
  const room = project.rooms.find(r => r.id === picked) ?? project.rooms[0];
  const walls = project.architecture?.walls.filter(w => w.roomId === room.id) ?? [];
  const measures = project.architecture?.measurements.filter(m => m.roomId === room.id) ?? [];
  const points = items(project).filter(i => i.room.id === room.id);
  return <section className="room-documents" aria-label="Karty pomieszczeń i rozwinięcia ścian">
    <div className="card-actions">
      <h3><Icon name="FileText" size={17}/>Karty pomieszczeń</h3>
      <select aria-label="Pomieszczenie do karty" value={room.id} onChange={e => pick(e.target.value)}>
        {project.rooms.map(r => <option key={r.id} value={r.id}>{r.floor} · {r.name}</option>)}
      </select>
      <button type="button" className="primary" disabled={busy} onClick={() => exportCards(room.id)}>
        <Icon name="Download" size={16}/>Pobierz kartę PDF</button>
      {project.rooms.length > 1 && <button type="button" className="outline" disabled={busy} onClick={() => exportCards()}>
        Wszystkie w PDF · {project.rooms.length}</button>}
    </div>
    <details>
      <summary><Icon name="ChevronDown" size={15}/>Rozwinięcia ścian · {walls.length}
        <small className="doc-counts">Wymiary · {measures.length} · Punkty · {points.length}</small></summary>
      {!!measures.length && <div className="room-measures">{measures.map(m => <span key={m.id}>
        {m.label && m.label + ' · '}{measure(project, m)}</span>)}</div>}
      {walls.length ? <div className="wall-previews">{walls.map(w => <Elevation key={w.id} wall={w} points={points.filter(i => i.d.wall === w.id)}/>)}</div> :
        <p>W kroku 02 lub 03 wybierz urządzenie i przypisz mu ścianę w sekcji „Montaż”. Tutaj pojawi się jej rozwinięcie.</p>}
      <div className="card-actions">
        <small>Karta dla elektryka zawiera także punkty z ukrytych warstw.</small>
        <button type="button" className="quiet" onClick={()=>openDrawing('Ściany',room.id)}>Edytuj ściany</button>
        <button type="button" className="quiet" onClick={()=>openDrawing('Karta pokoju',room.id)}>Inni odbiorcy i DXF</button>
      </div>
    </details>
  </section>;
}
