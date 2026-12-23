import { measure } from './architecture-geometry';
import { boxSymbols, type BoxSymbol } from './box-modules';
import { electricalSymbols } from './electrical-symbols';
import { moduleLayer } from './wall-set';
import { layers, layersOf, isRoute, pins, pinCode, type Layer } from './installation';
import { PDFDocument, PDFArray, PDFDict, PDFName, StandardFonts, degrees, rgb } from "pdf-lib";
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

export async function appendPlans(brief: Blob | null, project: Project, visible:readonly Layer[]=layers): Promise<Blob> {
  const codes = circuitCodes(project);
  const roomsById = new Map(project.rooms.map(r => [r.id, r]));
  const placedCameras = cameras(project).filter(camera => visible.includes('Ochrona') && camera.placement);
  const circuits=project.rooms.flatMap(r=>r.circuits).filter(c=>layersOf(c).some(l=>visible.includes(l)));
  const architecture=project.architecture;
  const showExtras=layers.every(l=>visible.includes(l));
  const coordination=showExtras&&!architecture?.hidden?.includes('Koordynacja')?architecture?.nodes??[]:[];
  const dimensions=showExtras&&!architecture?.hidden?.includes('Wymiary')?architecture?.measurements??[]:[];
  const markers: {placement?: import('./model').Placement; code?: string; colors: ReturnType<typeof markerColors>;
    detector:boolean; outside?:boolean; box?:BoxSymbol[]; set?: import('./wall-set').WallSet}[] = [
    ...coordination.map(item=>({placement:item.placement,code:item.code,colors:markerColors(roomsById.get(item.roomId),'point'),detector:false,outside:true})),
    ...project.rooms.flatMap(r => r.circuits.filter(c => layersOf(c).some(l=>visible.includes(l))).flatMap(c=>pins(c).map((placement,i)=>({
      placement, outside:c.scope==='plan', set:c.wallSet, box:boxSymbols(c), code: pinCode(codes.get(c.id)!,i), colors: markerColors(r, 'circuit'), detector: false,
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
          const width = Math.max(29, font.widthOfTextAtSize(code, 8) + 12), height = 17;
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
          copy.drawText(code, { x: bx + 6 * Math.cos(angle) - 5 * Math.sin(angle), y: by + 6 * Math.sin(angle) + 5 * Math.cos(angle), size: 8, font, rotate: degrees(rotation), color: pdfColor(point.colors.color) });
        }
      }
      for (const p of markers.filter(p => p.placement?.documentId === id)) if (p.placement!.page > pdf.numPages) throw new Error(`${p.code}: nieistniejąca strona PDF.`);
    } finally { await loading.destroy(); }
  }
  return new Blob([new Uint8Array(await result.save())], { type: "application/pdf" });
}
