import { items, type XY } from './architecture';
import { isLine, lightAngle, lightSymbol, measuredLine, fromEnd } from './wall-geometry';
import { roomSides } from './mounting';
import { samePlan } from './floors';
import { measure } from './architecture-geometry';
import { boxSymbols, type BoxSymbol } from './box-modules';
import { electricalSymbols } from './electrical-symbols';
import { moduleLayer } from './wall-set';
import { architectureLayer, layers, layersOf, isRoute, pins, pinCode, type Layer } from './installation';
import { type PDFFont, type PDFPage, PDFDocument, PDFArray, PDFDict, PDFName, StandardFonts, degrees, rgb } from "pdf-lib";
import { documentBlob } from "./documents";
import { openPdf } from "./pdf";
import { markerColors } from './room-colors';
import { accessPointRoom, accessPoints, cameras } from './access-points';
import { cameraRadius, cameraRay, sectorPath } from './camera-geometry';
import { circuitCodes } from './circuit-plan';
import { isRoomSensor } from './home-devices';
import type { Project } from "./model";

function pdfColor(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return rgb((value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

function drawDimension(page:PDFPage, font:PDFFont, coord:(v:XY)=>XY,
  measurement:NonNullable<ReturnType<typeof measuredLine>>, lane:number, height?:number) {
  const {line,from,offset}=measurement;
  const a=coord(line.a), b=coord(line.b);
  const x=b.x-a.x, y=b.y-a.y, len=Math.hypot(x,y);
  if (!len) return;
  const dx=x/len, dy=y/len;
  const origin=from==='B'?b:a, dir=from==='B'?-1:1;
  const pos=(u:number,v:number)=>({x:origin.x+dx*u+dy*v,y:origin.y+dy*u-dx*v});
  const distance=fromEnd(line.length,offset,from);
  const span=dir*distance/line.length*len;
  const color=pdfColor('#115967');
  const label=String(distance).replace('.',',')+' cm'+(height==null?'':'  h='+height);
  const textWidth=font.widthOfTextAtSize(label,7);
  const mid=Math.abs(span)>textWidth+16?span/2:span+dir*(textWidth/2+9);
  const h=27+lane*15;
  function stroke(u:number,v:number,toU:number,toV:number){
    page.drawLine({start:pos(u,v),end:pos(toU,toV),thickness:.65,color});
  }
  stroke(Math.min(0,span,mid),h,Math.max(0,span,mid),h);
  for (const [u,sign] of [[0,dir],[span,-dir]]) {
    stroke(u,0,u,h+3);
    stroke(u,h,u+sign*4,h+1.6);
    stroke(u,h,u+sign*4,h-1.6);
  }
  const angle=Math.atan2(dy,dx)*180/Math.PI;
  const relative=(angle-page.getRotation().angle+360)%360;
  const sign=relative>=90 && relative<270 ? -1 : 1;
  const rotate=degrees(angle+(sign===1?0:180));
  page.drawRectangle({...pos(mid-sign*(textWidth/2+2),h+sign*5),width:textWidth+4,height:10,color:rgb(1,1,1),rotate});
  page.drawText(label,{...pos(mid-sign*textWidth/2,h+sign*2.5),font,size:7,color,rotate});
}

export async function appendPlans(brief: Blob | null, project: Project, visible:readonly Layer[]=layers): Promise<Blob> {
  const codes = circuitCodes(project);
  const roomsById = new Map(project.rooms.map(r => [r.id, r]));
  const placedCameras = cameras(project).filter(camera => visible.includes('Ochrona') && camera.placement);
  const circuits=project.rooms.flatMap(r=>r.circuits).filter(c=>layersOf(c).some(l=>visible.includes(l)));
  const architecture=project.architecture;
  const showArchitecture=visible.includes(architectureLayer);
  const showExtras=layers.every(l=>l===architectureLayer || visible.includes(l));
  const coordination=showExtras&&!architecture?.hidden?.includes('Koordynacja') ?
    architecture?.nodes.filter(n=>showArchitecture || !['Nawiewnik','Wywiewnik','Rewizja','Profil LED'].includes(n.kind))??[]:[];
  const walls=showArchitecture?architecture?.walls??[]:[];
  const measured=showArchitecture&&!architecture?.hidden?.includes('Wymiary') ?
    items(project).filter(i=>i.d.dimension && i.pos && i.layers.some(l=>visible.includes(l))):[];
  const sides=new Map(project.rooms.map(r=>[r.id,roomSides(project,r).filter(isLine)]));
  const dimensions=showExtras&&!architecture?.hidden?.includes('Wymiary')?architecture?.measurements??[]:[];
  const markers: {placement?: import('./model').Placement; code?: string; colors: ReturnType<typeof markerColors>;
    detector:boolean; lightRoom?:import('./model').Room; outside?:boolean; box?:BoxSymbol[]; set?: import('./wall-set').WallSet}[] = [
    ...coordination.map(item=>({placement:item.placement,code:item.code,colors:markerColors(roomsById.get(item.roomId),'point'),detector:false,outside:true})),
    ...project.rooms.flatMap(r => r.circuits.filter(c => layersOf(c).some(l=>visible.includes(l))).flatMap(c=>pins(c).map((placement,i)=>({
      placement, lightRoom:c.kind==='Oświetlenie'?r:undefined, outside:c.scope==='plan', set:c.wallSet, box:boxSymbols(c), code: pinCode(codes.get(c.id)!,i), colors: markerColors(r, 'circuit'), detector: false,
    })))),
    ...(project.homeDevices ?? []).filter(d => visible.includes('KNX') && isRoomSensor(d.kind) && d.placement).map(d => ({
      placement: d.placement, code: d.code, colors: markerColors(roomsById.get(d.locationRoomId ?? ''), 'point'), detector: true,
    })),
    ...[...(visible.includes('Sieć') ? accessPoints(project) : []), ...placedCameras].filter(ap => ap.placement).map(ap => ({
      placement: ap.placement, code: ap.code, colors: markerColors(accessPointRoom(project, ap), 'point'), detector: false,
    })),
    ...project.points.filter(()=>visible.includes('KNX')).map(p => ({
      placement: p.placement, code: p.code, colors: markerColors(roomsById.get(p.roomId), 'point'), detector: !!p.detector,
    })),
  ];
  const documents = new Set(markers.flatMap(p => p.placement ? [p.placement.documentId] : []));
  dimensions.forEach(item=>documents.add(item.documentId));
  project.rooms.forEach(room => { if (room.planArea) documents.add(room.planArea.documentId); });
  project.floors?.forEach(floor => { if (floor.plan) documents.add(floor.plan.documentId); });
  if (project.planView) documents.add(project.planView.documentId);
  if (!documents.size) {
    if (brief) return brief;
    throw new Error('Najpierw przypisz rzut PDF do kondygnacji.');
  }
  const result = brief ? await PDFDocument.load(await brief.arrayBuffer()) : await PDFDocument.create();
  const font = await result.embedFont(StandardFonts.HelveticaBold);
  for (const id of documents) {
    const data = await (await documentBlob(project.id, id)).arrayBuffer();
    const loading = openPdf(data.slice(0));
    try {
      const pdf = await loading.promise;
      if (pdf.numPages > 200) throw new Error('Rzut może mieć maksymalnie 200 stron.');
      const original = await PDFDocument.load(data);
      const copies = await result.copyPages(original, original.getPageIndices());
      for (let n = 0; n < copies.length; n++) {
        const copy = copies[n];
        // Preserve the vector drawing and inert annotations, never carry PDF actions into the brief.
        copy.node.delete(PDFName.of("AA"));
        const annotations = copy.node.lookup(PDFName.of("Annots"));
        if (annotations instanceof PDFArray) {
          for (let i = annotations.size() - 1; i >= 0; i--) {
            const annotation = annotations.lookup(i);
            if (!(annotation instanceof PDFDict)) { annotations.remove(i); continue; }
            const type = annotation.get(PDFName.of("Subtype"))?.toString();
            if (["/RichMedia", "/3D", "/FileAttachment", "/Movie", "/Sound", "/Widget"].includes(type ?? "")) { annotations.remove(i); continue; }
            annotation.delete(PDFName.of("A")); annotation.delete(PDFName.of("AA"));
          }
        }
        result.addPage(copy);
        const page = await pdf.getPage(n + 1), view = page.getViewport({ scale: 1 });
        const rotation = copy.getRotation().angle;
        const angle = rotation * Math.PI / 180;
        // Draw fields below all labels. Use viewport coordinates so direction follows rotated or cropped plans.
        for (const c of circuits.filter(c=>isRoute(c) && c.placement?.documentId===id && c.placement.page===n+1)) {
          const points=pins(c).map(pos=>{
            const [x,y]=view.convertToPdfPoint(pos.x*view.width,pos.y*view.height);
            return {x,y};
          });
          points.slice(1).forEach((end,i)=>copy.drawLine({start:points[i],end,color:pdfColor('#15889b'),thickness:1,dashArray:[4,2]}));
        }
        const coord=(v:{x:number;y:number})=>{
          const [x,y]=view.convertToPdfPoint(v.x*view.width,v.y*view.height);
          return {x,y};
        };
        const current={documentId:id,page:n+1};
        for (const {axis} of walls) if (axis && samePlan(axis,current)) {
          copy.drawLine({start:coord(axis.a),end:coord(axis.b),color:pdfColor('#008d95'),thickness:1.75,opacity:.8});
        }
        const lanes=new Map<string,number>();
        for (const row of measured) if (samePlan(row.pos,current)) {
          const ref=measuredLine(project,row);
          if (!ref) continue;
          const key=row.room.id+'/'+ref.line.id;
          const lane=lanes.get(key)??0;
          drawDimension(copy,font,coord,ref,lane,row.height);
          lanes.set(key,lane+1);
        }
        for(const node of coordination)if(node.end&&node.placement.documentId===id&&node.placement.page===n+1)
          copy.drawLine({start:coord(node.placement),end:coord(node.end),color:pdfColor('#20727e'),thickness:1.6});
        for(const m of dimensions)if(m.documentId===id&&m.page===n+1){
          const start=coord(m.a),end=coord(m.b),color=pdfColor('#106573');
          copy.drawLine({start,end,color,thickness:.9});
          for(const pt of [start,end])copy.drawCircle({...pt,size:2,color});
          const label=measure(project,m).replace('Ustal skalę','?').replace('ręcznie','z pomiaru');
          copy.drawText(label,{x:(start.x+end.x)/2-4*Math.sin(angle),y:(start.y+end.y)/2+4*Math.cos(angle),size:8,font,rotate:degrees(rotation),color});
        }
        for (const camera of placedCameras) {
          const pos = camera.placement!;
          if (pos.documentId !== id || pos.page !== n + 1) continue;
          const vx = pos.x * view.width, vy = pos.y * view.height;
          const [x,y] = view.convertToPdfPoint(vx,vy);
          const ray = cameraRay(camera.direction, cameraRadius(view.width,view.height));
          const [endX,endY] = view.convertToPdfPoint(vx + ray.x, vy + ray.y);
          const radius = Math.hypot(endX - x, endY - y);
          const color = pdfColor(markerColors(accessPointRoom(project,camera),'point').backgroundColor);
          copy.drawSvgPath(sectorPath(camera,radius), { x, y, rotate: degrees(rotation), color, opacity:.15,
            borderColor:color, borderWidth:.8, borderOpacity:.85 });
          copy.drawLine({start:{x,y},end:{x:endX,y:endY}, color, thickness:.7, dashArray:[3,2]});
        }
        for (const point of markers.filter(p => p.placement?.documentId === id && p.placement.page === n + 1)) {
          const pos = point.placement!, code = point.code || "P?";
          if (![pos.x, pos.y].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) throw new Error(`Nieprawidłowa pozycja ${code}.`);
          const [x, y] = view.convertToPdfPoint(pos.x * view.width, pos.y * view.height);
          const pad=point.lightRoom?13:0;
          const width = Math.max(29, font.widthOfTextAtSize(code, 8) + 12)+pad, height = 17;
          const bx = x - width / 2 * Math.cos(angle) + height / 2 * Math.sin(angle);
          const by = y - width / 2 * Math.sin(angle) - height / 2 * Math.cos(angle);
          const borderColor = pdfColor(point.colors.borderColor);
          copy.drawRectangle({ x: bx, y: by, width, height, rotate: degrees(rotation), color: pdfColor(point.colors.backgroundColor), borderColor, borderWidth: 1,
            ...(point.outside ? {borderDashArray:[3,2]} : {}) });
          if (point.box?.length) {
            const slots=point.box, cols=Math.min(slots.length,3), rows=Math.ceil(slots.length/cols);
            const size=14, cell=slots.some(s=>s.count>1)?31:size;
            const top=pos.y*view.height+height/2+rows*size+3>view.height ? height/2+rows*size+2 : -height/2-2;
            const start=Math.max(-pos.x*view.width,Math.min(-cols*cell/2,(1-pos.x)*view.width-cols*cell));
            const offset=(u:number,v:number)=>({x:x+u*Math.cos(angle)-v*Math.sin(angle),y:y+u*Math.sin(angle)+v*Math.cos(angle)});
            slots.forEach(({symbol,count},i)=>{
              const u=start+(i%cols)*cell, v=top-(1+Math.floor(i/cols))*size;
              copy.drawRectangle({...offset(u,v),width:cell,height:size,rotate:degrees(rotation),color:rgb(1,1,1),borderColor,borderWidth:.7});
              copy.drawSvgPath(electricalSymbols[symbol],{
                ...offset(u+(count>1?1:(cell-size+2)/2),v+size-1),scale:(size-2)/24,rotate:degrees(rotation),borderWidth:1.75,borderColor,
              });
              if (count>1) copy.drawText('x'+count,{...offset(u+14,v+4),size:6,font,rotate:degrees(rotation),color:borderColor});
            });
          }
          if (point.set) {
            const {slots,direction}=point.set;
            const vertical=direction==='vertical', size=15;
            const offset=(u:number,v:number)=>({x:x+u*Math.cos(angle)-v*Math.sin(angle),y:y+u*Math.sin(angle)+v*Math.cos(angle)});
            slots.forEach(({type},i)=>{
              const u=vertical ? width/2+2 : (i-slots.length/2)*size;
              const v=vertical ? (slots.length/2-1-i)*size : -height/2-size-2;
              copy.drawRectangle({...offset(u,v),width:size,height:size,rotate:degrees(rotation),color:rgb(1,1,1),borderColor,borderWidth:.7});
              if(visible.includes(moduleLayer(type))) copy.drawSvgPath(electricalSymbols[type],{
                ...offset(u+1,v+size-1),scale:(size-2)/24,rotate:degrees(rotation),borderWidth:1.75,borderColor,
              });
            });
          }
          // A narrow stripe distinguishes detectors even in a monochrome print.
          if (point.detector) copy.drawRectangle({ x: bx, y: by, width: 3, height, rotate: degrees(rotation), color: borderColor });
          if (point.lightRoom) {
            const turn=lightAngle(point.lightRoom,sides.get(point.lightRoom.id)??[],pos,view);
            const theta=angle-(turn??0)*Math.PI/180;
            const centerX=x+(9-width/2)*Math.cos(angle), centerY=y+(9-width/2)*Math.sin(angle);
            copy.drawSvgPath(lightSymbol(turn!=null),{
              x:centerX-6*(Math.cos(theta)+Math.sin(theta)),y:centerY+6*(Math.cos(theta)-Math.sin(theta)),
              scale:.5,rotate:degrees(rotation-(turn??0)),borderWidth:1.8,borderColor:pdfColor(point.colors.color),
            });
          }
          copy.drawText(code, { x: bx + (6+pad) * Math.cos(angle) - 5 * Math.sin(angle), y: by + (6+pad) * Math.sin(angle) + 5 * Math.cos(angle), size: 8, font, rotate: degrees(rotation), color: pdfColor(point.colors.color) });
        }
      }
      for (const p of markers.filter(p => p.placement?.documentId === id)) if (p.placement!.page > pdf.numPages) throw new Error(`${p.code}: nieistniejąca strona PDF.`);
    } finally { await loading.destroy(); }
  }
  return new Blob([new Uint8Array(await result.save())], { type: "application/pdf" });
}
