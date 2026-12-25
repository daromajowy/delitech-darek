import { useState } from 'react';
import { FileDown, FileText, MessagesSquare } from 'lucide-react';
import { items, knownScale } from './architecture';
import { roomFloor } from './floors';
import { Modal } from './components';
import { Reviews } from './ProjectReviews';
import type { ReviewItem } from './behavior';
import type { Project } from './model';

export type CardActions = {
  roomId:string; busy:boolean;
  exportCards:(roomId?:string)=>Promise<void>;
  exportDxf:(roomId:string)=>Promise<void>;
  persist?:()=>Promise<Project>;
  jump?:(item:ReviewItem)=>void;
};

export function dxfSource(project:Project,roomId:string) {
  const room=project.rooms.find(r=>r.id===roomId);
  const floor=room && roomFloor(project,room);
  return {floor,scale:knownScale(project,floor?.plan ?? room?.planArea)};
}

export function RoomDocuments({project,roomId,busy,exportCards,exportDxf,persist,jump}:CardActions & {project:Project}) {
  const [picked,pick]=useState(roomId);
  const [reviews,showReviews]=useState(false);
  const room=project.rooms.find(r=>r.id===picked) ?? project.rooms[0];
  const {floor,scale}=dxfSource(project,room.id);
  const hasScale=!!floor && !!scale;
  function openPoint(key:string) {
    const row=items(project).find(i=>i.key===key);
    if (!row || row.node || !jump) return;
    showReviews(false);
    jump({step:row.pt?2:1,roomId:row.room.id,pointId:row.pt?.id,circuitId:row.c?.id,label:row.name});
  }
  return <section className="room-documents" aria-label="Karty pomieszczeń i eksport DXF">
    <div className="card-actions">
      <h3><FileText size={17}/>Karty pomieszczeń</h3>
      <select aria-label="Pomieszczenie do karty" value={room.id} onChange={e=>pick(e.target.value)}>
        {project.rooms.map(r=><option key={r.id} value={r.id}>{r.floor} · {r.name}</option>)}
      </select>
      <button type="button" className="primary" disabled={busy} onClick={()=>exportCards(room.id)}>
        <FileDown size={16}/>Pobierz kartę PDF</button>
      {project.rooms.length>1 && <button type="button" className="outline" disabled={busy} onClick={()=>exportCards()}>
        Wszystkie w PDF · {project.rooms.length}</button>}
      <button type="button" className="outline" disabled={busy || !hasScale} onClick={()=>exportDxf(room.id)}
        title={hasScale?'Punkty całej kondygnacji w mm, bez podkładu PDF':'Ustaw skalę PDF w Przestrzeni'}>
        <FileDown size={16}/>DXF · {floor?.name || room.floor}</button>
      {persist && <button type="button" className="outline" disabled={busy} onClick={()=>showReviews(true)}>
        <MessagesSquare size={16}/>Uzgodnienia z klientem</button>}
    </div>
    <small>Karty obejmują punkty ze wszystkich warstw. {hasScale?'DXF obejmuje całą kondygnację w mm, bez podkładu PDF.':'Aby pobrać DXF, ustaw skalę rzutu tej kondygnacji w Przestrzeni.'}</small>
    {reviews && persist && <Modal title="Uzgodnienia z klientem" onClose={()=>showReviews(false)}>
      <div className="architect"><Reviews id={project.id} persist={persist} focus={openPoint}/></div>
    </Modal>}
  </section>;
}
