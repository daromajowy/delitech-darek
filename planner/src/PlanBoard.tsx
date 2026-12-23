import { usePlanLayers } from './LayerContext';
import { Overlay, Segment } from './ArchitectureDrawing';
import { items, knownScale } from './architecture';
import { closestLine, isLine, lightAngle, snapDevice } from './wall-geometry';
import { DimensionStrip, Dimensions } from './Dimensions';
import { WallStrip } from './WallStrip';
import { roomSides } from './mounting';
import { WallEdges, useDimension, useWallEditor, type Edge } from './WallPicker';
import { PlanMeasure, type MeasureMode } from './PlanMeasure';
import { architectureLayer, isRoute, layerOf, layersOf, pinCode, pins, type Layer } from './installation';
import { circuitCodes } from './circuit-plan';
import type { ControlChoice } from './control-palette';
import { IntegrationPin, type PinTools } from './AccessPoints';
import { integrationPins, accessPointRoom, type PinSource } from './access-points';
import { CameraField } from './CameraField';
import { pointIcon } from './detector-config';
import { useEffect, useLayoutEffect, useRef, useMemo, useState, type ReactNode } from "react";
import { useDndMonitor, useDraggable } from "@dnd-kit/core";
import { TransformComponent, TransformWrapper, type ReactZoomPanPinchRef } from "react-zoom-pan-pinch";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { Icon, Tool } from "./components";
import { documentBlob } from "./documents";
import { normalizedDrop, type Placement, type Attachment, type PlanVertex, type Point, type Project, type Room, type RoomPlanArea } from "./model";
import { MAX_ROOM_VERTICES, polygonRoomArea, roomLabelPosition, roomPolygonError, roomVertices } from './room-geometry';
import { layoutRoomLabels } from './room-labels';
import { layoutPlanMarkers } from './plan-markers';
import { markerColors, roomColorStyle } from './room-colors';
import { actionProblem } from './behavior';
import { actionDescription } from './scene-timing';
import { conflictingPlacements, planChangeMessage, roomFloor, samePlan, setFloorPlan } from './floors';
import { reviewCamera, type PlanReviewFocus } from './review-camera';
import { PlanToneSelect, usePlanAppearance } from './PlanAppearance';
import { detectorSource, roomSensorSource, isFunctionDetector } from './circuit-plan';
import { homeCatalog, isRoomSensor } from './home-devices';
import { boxSymbols } from './box-modules';
import { usePlanTrash } from './PlanTrash';
import { circuitItem, type PlanItem } from './plan-removal';
import { CircuitPin, useCircuitDrop } from './CircuitCanvas';
import { PlanSight, usePlanPointer } from './PlanSight';
import { Magnet } from 'lucide-react';
import { useEdgePan } from './useEdgePan';
import { useRoomGuides } from './useRoomGuides';
import { roomCursor } from './room-snap';
import { clickPosition, dragPosition, nudgeHint, nudgePlacement } from './plan-position';
import type { CircuitTools } from './useCircuitTools';
import './review-plan.css';
export type { PlanReviewFocus } from './review-camera';

function moveCamera(ref: ReactZoomPanPinchRef, x: number, y: number, scale: number, duration: number) {
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  function snap() {
    // A zero-duration setTransform snaps synchronously but leaves a previous
    // tween running in this library. A same-position tween cancels its frames.
    void ref.setTransform(x, y, scale, 0);
    void ref.setTransform(x, y, scale, 1, 'linear');
  }
  const state = ref.state;
  if (!duration || preference.matches || (state.positionX === x && state.positionY === y && state.scale === scale)) {
    snap();
    return;
  }
  const onPreferenceChange = (event: MediaQueryListEvent) => { if (event.matches) snap(); };
  preference.addEventListener('change', onPreferenceChange);
  void ref.setTransform(x, y, scale, duration, 'easeInOutCubic')
    .finally(() => preference.removeEventListener('change', onPreferenceChange));
}

function Marker({ point, room, selected, affected, select, edit, readOnly, canTrash }: { canTrash?: boolean; point: Point; room?: Room; selected: boolean; affected?: boolean; select: () => void; edit: (fn: (p: Project) => void) => void; readOnly?: boolean }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: `marker-${point.id}`, disabled: readOnly && !canTrash, data: { pointId: point.id, planItem: {kind:'point',id:point.id} } });
  const pos = point.placement!;
  return <button ref={setNodeRef} {...(readOnly && !canTrash ? {} : listeners)} {...(readOnly ? {} : attributes)} className={`plan-marker ${point.detector ? "detector-marker" : ""} ${selected ? "selected" : ""}`} title={`${point.code} · ${point.name}${point.detector ? ` · ${point.sensor}` : ""}${readOnly ? '' : ' · ' + nudgeHint}`} aria-label={`Punkt ${point.code} na rzucie`}
    data-point-id={point.id} data-affected={affected} style={{ ...markerColors(room, 'point'), left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, opacity: isDragging ? 0.4 : 1 }}
    onClick={e => { e.stopPropagation(); select(); }} onKeyDown={e => {
      const moved = !readOnly && nudgePlacement(pos, e.currentTarget.parentElement!.getBoundingClientRect(), e.key, e.shiftKey);
      if (moved) {
        e.preventDefault(); e.stopPropagation();
        edit(p => { const pt = p.points.find(x => x.id === point.id); if (pt) pt.placement = moved; });
      }
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(); }
    }}><Icon name={pointIcon(point)} size={13} /><strong className="pin-code">{point.code}</strong></button>;
}

export function PlanBoard({ project, panelRequest, drawRequest, panRequest, circuits, sceneCircuitCodes, pinTools, dropControl, point, select, edit, upload, busy, dragging, floorId, roomId, selectRoom, roomMode = false, previewScene, readOnly = false, focusRoom = false, reviewFocus, reviewMode = !!reviewFocus, reviewPageNavigation, selectFloor, inspectorToggle, toggleFocus, roomCheck, openTools }: {
  openTools?: (wall?: string) => void;
  selectFloor?: (id: string) => void; inspectorToggle?: ReactNode; toggleFocus?: () => void; roomCheck?: ReactNode;
  dropControl?: (choice:ControlChoice, position:Placement) => void;
  panelRequest?: object;
  drawRequest?: {roomId:string};
  panRequest?: {roomId:string};
  circuits?: CircuitTools;
  sceneCircuitCodes?: CircuitTools['codes'];
  pinTools?: PinTools;
  project: Project; point?: Point; select: (id: string) => void; edit: (fn: (p: Project) => void) => void;
  upload: (file: File) => Promise<Attachment | undefined>; busy: boolean; dragging: boolean;
  floorId?: string; roomId?: string; selectRoom?: (id: string) => void; roomMode?: boolean; previewScene?: Project['scenes'][number]; readOnly?: boolean; focusRoom?: boolean;
  reviewFocus?: PlanReviewFocus; reviewMode?: boolean; reviewPageNavigation?: ReactNode;
}) {
  const plans = project.attachments.filter(a => a.mime === "application/pdf");
  const room = project.rooms.find(r => r.id === roomId);
  const floor = project.floors?.find(f => f.id === floorId) ?? roomFloor(project, room);
  const preferredPlan = reviewFocus ?? (focusRoom ? room?.planArea : undefined) ?? point?.placement ?? room?.planArea ?? floor?.plan;
  const [docId, setDocId] = useState(preferredPlan?.documentId ?? (floor ? '' : project.planView?.documentId ?? plans[0]?.id ?? ''));
  const [pageNumber, setPageNumber] = useState(preferredPlan?.page ?? 1);
  const appearance = usePlanAppearance(docId, pageNumber);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  const [failure, setFailure] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<"pan" | "place" | "room" | "polygon" | MeasureMode>("pan");
  const [corner, setCorner] = useState<PlanVertex | null>(null);
  const [vertices, setVertices] = useState<PlanVertex[]>([]);
  const pointer = usePlanPointer(!readOnly || !!circuits || !!pinTools);
  const [snapping,setSnapping] = useState(true);
  const wallEditor = useWallEditor();
  const [pickedWall, pickWall] = useState<Edge>();
  const [drawingError, setDrawingError] = useState('');
  const [followEffects, setFollowEffects] = useState(true);
  const [expanded, setExpanded] = useState(false);
  useLayoutEffect(()=>{ if (panelRequest) setExpanded(false); },[panelRequest]);
  const visibleLayers = usePlanLayers();
  const show = (layer:Layer)=>reviewMode || visibleLayers.includes(layer);
  const [scale, setScale] = useState(1);
  const [size, setSize] = useState({ width: 640, height: 560 });
  const container = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const transform = useRef<ReactZoomPanPinchRef>(null);
  const panGesture = useRef({ x: 0, y: 0, moved: false });
  const editorView = useRef<{ page: PDFPageProxy; roomId?: string; width: number; height: number; usingTools: boolean } | undefined>(undefined);
  const lastPanRequest = useRef(panRequest);
  const pendingPan = useRef<{roomId:string; zoom:number} | undefined>(undefined);
  const reviewCameraKey = useRef('');
  const latest = useRef({ project, edit }); latest.current = { project, edit };
  const activeFloor = useRef(floor?.id); activeFloor.current = floor?.id;
  const viewedContext = useRef<{ roomId?: string; pointId?: string } | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const [rendered, setRendered] = useState(false);
  const paintedSheet = useRef<{ docId: string; pageNumber: number; page: PDFPageProxy } | null>(null);
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", close);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", close); };
  }, [expanded]);
  useEffect(() => {
    if (docId && !plans.some(a => a.id === docId)) { setDocId(floor ? '' : plans[0]?.id ?? ''); setPageNumber(1); }
  }, [project.attachments, docId]);
  useEffect(() => {
    const el = container.current; if (!el) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(el); return () => observer.disconnect();
  }, [expanded]);
  useEffect(() => {
    let disposed = false, task: ReturnType<typeof import("./pdf").openPdf> | undefined;
    setPdf(null); setPage(null); setFailure(""); setLoading(!!docId);
    if (docId) (async () => {
      const data = await (await documentBlob(project.id, docId)).arrayBuffer();
      if (disposed) return;
      const { openPdf } = await import("./pdf");
      if (disposed) return;
      task = openPdf(data);
      const doc = await task.promise;
      if (disposed) { await task.destroy(); return; }
      if (doc.numPages > 200) { await task.destroy(); throw new Error("Rzut może mieć maksymalnie 200 stron."); }
      setPageNumber(n => Math.max(1, Math.min(n, doc.numPages))); setPdf(doc); setLoading(false);
    })().catch(e => { if (!disposed) { setFailure(e.name === "PasswordException" ? "Ten PDF wymaga hasła. Dodaj kopię bez blokady PDF." : "Nie udało się wczytać PDF. Sprawdź plik i spróbuj ponownie."); setLoading(false); } });
    return () => { disposed = true; void task?.destroy(); };
  }, [project.id, docId]);
  useEffect(() => {
    let disposed = false; setPage(null); setRendered(false);
    if (pdf) pdf.getPage(pageNumber).then(p => { if (!disposed) setPage(p); }).catch(() => { if (!disposed) setFailure("Nie można otworzyć strony PDF."); });
    return () => { disposed = true; };
  }, [pdf, pageNumber]);
  const viewport = page?.getViewport({ scale: 1 });
  const pageWidth = viewport?.width ?? 842, pageHeight = viewport?.height ?? 595;
  const fit = Math.min(Math.max(1, size.width - 32) / pageWidth, Math.max(1, size.height - 32) / pageHeight);
  useEffect(() => {
    if (!page || !canvas.current) return;
    let disposed = false, render: ReturnType<PDFPageProxy["render"]> | undefined;
    const node = canvas.current;
    const delay = setTimeout(() => {
      const resolution = Math.min(Math.max(scale, fit) * (devicePixelRatio || 1), Math.sqrt(14000000 / (pageWidth * pageHeight)), 6);
      const vp = page.getViewport({ scale: resolution });
      // Re-render complex plans offscreen so zooming keeps the preceding bitmap
      // visible until PDF.js has completed the sharper one.
      const target = reviewMode ? document.createElement('canvas') : node;
      target.width = Math.ceil(vp.width); target.height = Math.ceil(vp.height);
      render = page.render({ canvas: target, viewport: vp });
      render.promise.then(() => {
        if (disposed) return;
        if (target !== node) {
          node.width = target.width; node.height = target.height;
          node.getContext('2d')!.drawImage(target, 0, 0);
        }
        appearance.inspect(node);
        paintedSheet.current = { docId, pageNumber, page };
        setRendered(true);
      }).catch(e => {
        if (!disposed && e.name !== "RenderingCancelledException") setFailure("Błąd renderowania rzutu PDF.");
      }).finally(() => { if (target !== node) { target.width = 0; target.height = 0; } });
    }, 130);
    return () => { disposed = true; clearTimeout(delay); render?.cancel(); };
  }, [page, scale, fit, pageWidth, pageHeight, reviewMode]);
  function controlPosition(x:number, y:number) {
    if (readOnly || !page || !sheetReady || !sheet.current || !container.current) return;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !sheet.current.contains(document.elementFromPoint(x,y))) return;
    const pos=normalizedDrop(x,y,sheet.current.getBoundingClientRect());
    return pos && snapPosition(pos);
  }
  function place(id: string, x: number, y: number) {
    const position = controlPosition(x,y);
    if (!position) return;
    edit(p => { const pt = p.points.find(v => v.id === id); if (pt) pt.placement = { documentId: docId, page: pageNumber, ...position }; });
    select(id); drawingMode("pan");
  }
  function drawingMode(next: typeof mode) {
    setCorner(null); setVertices([]); setDrawingError(''); setMode(next);
    if (next !== 'pan') pickWall(undefined);
    if (next !== 'pan') container.current?.focus({ preventScroll: true });
  }
  useEffect(()=>{
    if (mode==='place' && !point) drawingMode('pan');
  },[mode,point?.id]);
  function saveRoomArea(area: RoomPlanArea) {
    if (!roomId || readOnly) return;
    edit(p => { const room = p.rooms.find(r => r.id === roomId); if (room) room.planArea = area; });
    drawingMode('pan');
  }
  function finishPolygon() {
    const error = roomPolygonError(vertices);
    if (error) { setDrawingError(error); return; }
    saveRoomArea(polygonRoomArea(docId, pageNumber, vertices));
  }
  function undoVertex() { setVertices(points => points.slice(0, -1)); setDrawingError(''); }
  function markRoom(x: number, y: number, touch: boolean, free: boolean) {
    if (!roomId || !sheet.current || readOnly) return;
    const rect = sheet.current.getBoundingClientRect();
    const raw = normalizedDrop(x, y, rect);
    if (!raw) return;
    const {point:pos,closing} = roomCursor(raw,vertices,rect,touch,free ? undefined : snapAnchors,findLines);
    container.current?.focus({ preventScroll: true });
    setDrawingError('');
    if (mode === 'polygon') {
      if (closing) { finishPolygon(); return; }
      if (vertices.length >= MAX_ROOM_VERTICES) { setDrawingError(`Maksymalnie ${MAX_ROOM_VERTICES} narożników. Zamknij obrys lub cofnij punkt.`); return; }
      const last = vertices.at(-1);
      if (last && last.x === pos.x && last.y === pos.y) return;
      setVertices(points => [...points, pos]); return;
    }
    if (!corner) { setCorner(pos); return; }
    const width = Math.abs(corner.x - pos.x), height = Math.abs(corner.y - pos.y);
    if (width < 0.01 || height < 0.01) { setDrawingError('Zaznacz większy obszar pomieszczenia.'); return; }
    saveRoomArea({ documentId: docId, page: pageNumber, x: Math.min(corner.x, pos.x), y: Math.min(corner.y, pos.y), width, height });
  }
  const previousRooms = useRef(project.rooms);
  const previousDrawRequest = useRef(drawRequest);
  useEffect(() => {
    const added = room && !previousRooms.current.some(r => r.id === room.id);
    previousRooms.current = project.rooms;
    const requested = drawRequest !== previousDrawRequest.current && drawRequest?.roomId === roomId;
    previousDrawRequest.current = drawRequest;
    const startRoom = (added || requested) && roomMode && !readOnly && docId && room && !samePlan(room.planArea, floor?.plan);
    drawingMode(startRoom ? 'room' : 'pan');
  }, [roomId, docId, pageNumber, readOnly, roomMode, drawRequest]);
  useEffect(() => {
    const changedPointWithinRoom = viewedContext.current?.roomId === roomId && viewedContext.current?.pointId !== point?.id;
    viewedContext.current = { roomId, pointId: point?.id };
    const position = reviewFocus ?? (roomMode && !readOnly ? floor?.plan : undefined) ?? (focusRoom && !changedPointWithinRoom ? room?.planArea : undefined) ?? point?.placement ?? room?.planArea ?? floor?.plan;
    if (position && project.attachments.some(a => a.id === position.documentId)) {
      if (roomMode && !readOnly && (position.documentId !== docId || position.page !== pageNumber)) setPage(null);
      setDocId(position.documentId); setPageNumber(position.page);
    }
    else if (floor) { setDocId(''); setPageNumber(1); }
  }, [point?.id, roomId, floor?.id, floor?.plan?.documentId, floor?.plan?.page, focusRoom, reviewFocus?.documentId, reviewFocus?.page]);
  function choosePlan(documentId: string, page: number) {
    const plan = documentId ? { documentId, page } : undefined;
    if (roomMode && !readOnly && floor && !samePlan(floor.plan, plan)) {
      const current = latest.current.project;
      const count = conflictingPlacements(current, current.rooms.filter(r => roomFloor(current, r)?.id === floor.id).map(r => r.id), plan, floor.id);
      if (count && !confirm(planChangeMessage(count))) return;
      latest.current.edit(p => setFloorPlan(p, floor.id, plan));
    }
    if (activeFloor.current !== floor?.id) return;
    setPage(null); setDocId(documentId); setPageNumber(page);
  }
  function zoomStep(direction: number) {
    const ref = transform.current; if (!ref) return;
    const next = Math.max(fit / 2, Math.min(fit * 10, fit * (Math.round(ref.state.scale / fit * 10) + direction) / 10));
    const ratio = next / ref.state.scale;
    moveCamera(ref, size.width / 2 - (size.width / 2 - ref.state.positionX) * ratio, size.height / 2 - (size.height / 2 - ref.state.positionY) * ratio, next, 180);
  }
  function dropIntegrationPin(source: PinSource, x: number, y: number) {
    const hit = Number.isFinite(x) && Number.isFinite(y) && sheet.current?.contains(document.elementFromPoint(x,y));
    const pos = hit && sheet.current && sheetReady && samePlan(floor?.plan, plan) && normalizedDrop(x,y,sheet.current.getBoundingClientRect());
    pinTools?.put(source, pos ? { ...plan, ...snapPosition(pos) } : undefined);
  }
  const plan = { documentId: docId, page: pageNumber };
  const pinOwner = pinTools?.active && project.homeDevices?.find(d => d.id === pinTools.editor);
  const selection: PlanItem | undefined = point ? {kind:'point',id:point.id} : pinOwner && pinTools
    ? {kind:pinOwner.kind === 'monitoring' ? 'camera' : 'ap', deviceId:pinOwner.id, id:pinTools.active}
    : circuitItem(circuits?.current);
  const trash = usePlanTrash(project,edit,pointer,plan,selection);
  useDndMonitor({
    onDragStart(event) {
      if (event.active.data.current?.integrationPin) { pinTools?.cancel(); pinTools?.setDrag(event.active.data.current.integrationPin); }
    },
    onDragCancel(event) { if (event.active.data.current?.integrationPin) pinTools?.cancel(); },
    onDragEnd(event) {
      if (event.active.data.current?.circuit) return;
      if (trash.drop(event)) {
        if (event.active.data.current?.integrationPin) pinTools?.cancel();
        return;
      }
      if (event.active.data.current?.integrationPin) {
        const at = dragPosition(event.activatorEvent as PointerEvent, event.delta, pointer.current.last);
        dropIntegrationPin(event.active.data.current.integrationPin, at.x, at.y);
        return;
      }
      const id = event.active.data.current?.pointId as string | undefined;
      const choice = event.active.data.current?.newControl as ControlChoice | undefined;
      if ((!id && !choice) || !page || readOnly || roomMode) return;
      const { x, y } = dragPosition(event.activatorEvent as PointerEvent, event.delta, pointer.current.last);
      if (choice) {
        const position = controlPosition(x,y);
        if (!position) return;
        if (!samePlan(floor?.plan,plan)) { setDrawingError('Wróć do rzutu tej kondygnacji.'); return; }
        dropControl?.(choice,{...plan,...position});
        drawingMode('pan');
      } else if (id) place(id,x,y);
    }
  });
  const roomsById = new Map(project.rooms.map(r => [r.id, r]));
  const floorRooms = new Set(project.rooms.filter(r => !floor || roomFloor(project, r)?.id === floor.id).map(r => r.id));
  const markers = project.points.filter(p => show('KNX') && (floorRooms.has(p.roomId) || reviewFocus?.pointIds.includes(p.id)) && p.placement?.documentId === docId && p.placement.page === pageNumber);
  // Scenes share the floor's pins, even before a first scene exists. Only the circuits tab supplies editing tools.
  const codes = circuits?.codes ?? sceneCircuitCodes ?? (!reviewMode && roomMode ? circuitCodes(project) : undefined);
  const markedRooms = project.rooms.filter(r => floorRooms.has(r.id) && r.planArea?.documentId === docId && r.planArea.page === pageNumber);
  useLayoutEffect(() => {
    const node = sheet.current;
    if (!node) return;
    layoutPlanMarkers(node, scale, fit);
    if (!markedRooms.length) return;
    const areas = markedRooms.map(r => r.planArea!);
    const update = () => layoutRoomLabels(node, areas);
    update();
    // Font loading, responsive pin captions and scene results can resize
    // individual items even when the transform and the sheet stay unchanged.
    const observer = new ResizeObserver(update);
    node.querySelectorAll('.room-label, .plan-marker, .circuit-pin, .camera-handle').forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [page, docId, pageNumber, floor?.id, size, scale, fit, project.rooms, project.points, project.homeDevices,
    visibleLayers, pinTools?.active, pinTools?.editor, pinTools?.placing, point?.id, roomId, focusRoom, previewScene, reviewFocus, reviewMode, !!circuits, !!sceneCircuitCodes, circuits?.item?.id, circuits?.sensor?.id]);
  const activeFocus = reviewFocus?.documentId === docId && reviewFocus.page === pageNumber ? reviewFocus : undefined;
  const preview = new Map(previewScene?.actions.map(action => [action.target,
    actionProblem(project, action, false, true) ? 'Do ustalenia' : actionDescription(action)]));
  const litRooms = new Set(activeFocus?.roomIds ?? markedRooms.filter(r =>
    previewScene?.roomIds?.includes(r.id) || previewScene?.roomId === r.id || r.circuits.some(c => preview.has(c.id))
  ).map(r => r.id));
  const litPoints = new Set(activeFocus?.pointIds);
  const effectView = followEffects && activeFocus ? reviewCamera(markedRooms.filter(r => litRooms.has(r.id)).map(r => r.planArea!),
    markers.filter(p => litPoints.has(p.id)).map(p => p.placement!), size, pageWidth, pageHeight, fit) : undefined;
  const measuring = mode === 'measure' || mode === 'scale';
  const measuredPage = knownScale(project, plan);
  const drawing = mode === 'room' || mode === 'polygon';
  const snapAnchors = measuring && snapping ? [] : drawing && snapping ? markedRooms.filter(r=>r.id!==roomId).flatMap(r => roomVertices(r.planArea!)) : undefined;
  const svgPoints = (points: PlanVertex[]) => points.map(p => `${p.x * pageWidth},${p.y * pageHeight}`).join(' ');
  const positioning = !!circuits?.placing || !!pinTools?.placing;
  useEffect(() => {
    if (measuring && (positioning || dragging)) drawingMode('pan');
  }, [positioning, dragging, measuring]);
  const aiming = mode !== 'pan' || positioning || dragging;
  const roomArea = room?.planArea;
  const areaView = (focusRoom || (reviewMode && followEffects)) && roomArea?.documentId === docId && roomArea.page === pageNumber ? {
    zoom: Math.min((size.width - 32) / (roomArea.width * pageWidth), (size.height - 32) / (roomArea.height * pageHeight)) / fit,
    centerX: roomArea.x + roomArea.width / 2, centerY: roomArea.y + roomArea.height / 2,
  } : undefined;
  const reviewView = effectView ?? (reviewMode && !reviewFocus ? areaView : undefined);
  // A saved pan/zoom may belong to a different screen. Keep manual adjustments local
  // to the current view and fit the sheet or the selected room on each new layout.
  const targetView = reviewMode ? reviewView : areaView;
  const initialScale = Math.max(fit / 2, Math.min(fit * 10, fit * (targetView?.zoom ?? 1)));
  const initialX = size.width / 2 - pageWidth * initialScale * (targetView?.centerX ?? 0.5);
  const initialY = size.height / 2 - pageHeight * initialScale * (targetView?.centerY ?? 0.5);
  const sheetReady = rendered && (!reviewMode || (paintedSheet.current?.docId === docId && paintedSheet.current.pageNumber === pageNumber && paintedSheet.current.page === page));
  const findLines = useRoomGuides((drawing || measuring) && snapping && sheetReady && paintedSheet.current?.page===page &&
    paintedSheet.current?.docId===docId && paintedSheet.current?.pageNumber===pageNumber ? page ?? undefined : undefined,
    canvas,plan,project,markedRooms,roomId,measuring);
  useEdgePan(drawing && sheetReady && !dragging && !positioning && scale>fit*1.001,transform,sheet,pointer);
  const architectureOn=visibleLayers.includes(architectureLayer) && !reviewMode;
  const pageSheet={...plan,width:pageWidth,height:pageHeight};
  const outlines=useMemo(()=>project.rooms.filter(r=>samePlan(r.planArea,plan) && floorRooms.has(r.id))
    .map(room=>({room,lines:roomSides(project,room).filter(isLine)})),[project,docId,pageNumber,floor?.id]);
  const walls=outlines.flatMap(({room,lines})=>lines.filter(side=>side.wall).map(side=>({room,side})));
  const [dimension,selectDimension]=useDimension();
  const drawn=useMemo(()=>architectureOn && (dimension || project.architecture?.details.some(d=>d.dimension)) ?
    items(project).filter(row=>samePlan(row.pos,plan) && row.layers.some(show) && floorRooms.has(row.room.id) &&
      (!row.c || (codes && (!dropControl || row.c.wallSet)))) : [],
    [project,dimension,architectureOn,docId,pageNumber,visibleLayers,floor?.id,!!codes,!!dropControl]);
  const editing=dimension && drawn.find(i=>i.key===dimension.key);
  useEffect(()=>{
    if (dimension && (!architectureOn || aiming || !editing)) selectDimension();
    if (dimension || !architectureOn) pickWall(undefined);
  },[dimension,architectureOn,aiming,editing?.key]);
  function snapHit(pos:PlanVertex,owner?:string) {
    const event=pointer.current.last, rect=sheet.current?.getBoundingClientRect();
    if (!architectureOn || !snapping || event?.altKey || !rect) return;
    return snapDevice(outlines,pos,rect,owner??roomId,event?.pointerType==='touch');
  }
  function snapPosition(pos:PlanVertex,owner?:string) {
    return snapHit(pos,owner)?.pos??pos;
  }
  function pointCursor(pos:PlanVertex) {
    const hit=snapHit(pos,circuits?.current?.roomId);
    if (hit) return {point:hit.pos,hint:hit.line.wall?'Ściana':'Granica',guides:[{a:hit.line.a,b:hit.line.b,source:'Ściana' as const}]};
  }
  const available=editing ? roomSides(project,editing.room,editing.pos,true).filter(isLine).filter(s=>s.length>0) : [];
  const chosen=editing && (available.find(s=>s.id===(dimension?.side??editing.d.wall??editing.d.boundary)) ??
    closestLine(available,editing.pos!,pageSheet)?.line);
  const edgeRoom=editing?.room.id ?? (openTools ? roomId : wallEditor?.roomId);
  const edges:Edge[]=!sheetReady || aiming || !architectureOn || previewScene ? [] :
    outlines.flatMap(({room,lines})=>(editing ? available : lines).filter(side=>editing ? room.id===edgeRoom :
      openTools || !!side.wall || (room.id===edgeRoom && wallEditor?.sides.some(s=>s.id===side.id)))
      .map(side=>({room,side})))
    .sort((a,b)=>Number(!!a.side.wall)-Number(!!b.side.wall) || Number(a.room.id===edgeRoom)-Number(b.room.id===edgeRoom));
  const selectedWall=edges.find(({room:r,side})=>r.id===edgeRoom && (editing
    ? side.id===chosen?.id : openTools
    ? pickedWall?.room.id===r.id && samePlan(pickedWall.room.planArea,plan) && pickedWall.side.id===side.id
    : side.id===wallEditor?.selected));
  function pickEdge(edge: Edge, offset?: number) {
    if (editing) return selectDimension({key:editing.key,side:edge.side.id});
    if (!openTools) {
      if (edge.room.id===wallEditor?.roomId) wallEditor.pick(edge.side.id,offset);
      return;
    }
    if (edge.room.id !== roomId) selectRoom?.(edge.room.id);
    pickWall(edge);
  }
  const circuitRooms = codes ? project.rooms.filter(r => floorRooms.has(r.id)) : [];
  const assignedPage = samePlan(room?.planArea ?? floor?.plan, plan);
  const circuitDrop = useCircuitDrop(circuits, circuitRooms, plan, sheet, sheetReady && assignedPage, pointer, trash.drop,snapPosition);
  // A new execution recentres even when it repeats the same scene after a manual pan.
  const cameraKey = [docId, pageNumber, activeFocus?.revision ?? '', initialX, initialY, initialScale].join('|');
  useEffect(() => {
    if (!reviewMode || !sheetReady || !page) { reviewCameraKey.current = ''; return; }
    if (cameraKey === reviewCameraKey.current) return;
    reviewCameraKey.current = cameraKey;
    const ref = transform.current;
    if (!ref) return;
    moveCamera(ref, initialX, initialY, initialScale, 490);
  }, [reviewMode, sheetReady, page, cameraKey, initialX, initialY, initialScale]);
  useLayoutEffect(() => {
    // Only the room strip in Space requests a pan. Capture the zoom before
    // switching floors, since a different PDF page remounts TransformWrapper.
    if (lastPanRequest.current !== panRequest) {
      lastPanRequest.current = panRequest;
      const zoom = pendingPan.current?.zoom ?? (transform.current?.state.scale ?? fit) / fit;
      pendingPan.current = panRequest && roomMode && !readOnly ? {roomId:panRequest.roomId, zoom} : undefined;
    }
    if (pendingPan.current?.roomId !== roomId || !floor?.plan && !roomArea) pendingPan.current = undefined;
    if (reviewMode || !page || !transform.current) return;
    const previous = editorView.current;
    editorView.current = { page, roomId, ...size, usingTools: !!pickedWall || drawing || measuring };
    if (pendingPan.current) {
      if (!samePlan(floor?.plan ?? roomArea, plan)) return;
      const {zoom} = pendingPan.current;
      pendingPan.current = undefined;
      const samePage = previous?.page === page;
      const marked = roomArea && samePlan(roomArea, plan);
      if (samePage && !marked) return;
      const center = marked ? roomLabelPosition(roomArea) : {x:0.5, y:0.5};
      const scale = samePage ? transform.current.state.scale : fit * zoom;
      moveCamera(transform.current, size.width/2 - center.x*pageWidth*scale,
        size.height/2 - center.y*pageHeight*scale, scale, samePage ? 460 : 0);
      return;
    }
    if (!previous || previous.page !== page) return;
    // Opening and closing the dimension strip changes the canvas height. Keep
    // the user's zoom relative to fit and the same centre in PDF coordinates.
    if (openTools && (pickedWall || drawing || measuring || previous.usingTools) && previous.width === size.width) {
      const current = transform.current;
      const oldFit = Math.min(Math.max(1,previous.width-32)/pageWidth,Math.max(1,previous.height-32)/pageHeight);
      const ratio = fit/oldFit;
      moveCamera(current, size.width/2 - (previous.width/2 - current.state.positionX)*ratio,
        size.height/2 - (previous.height/2 - current.state.positionY)*ratio, current.state.scale*ratio, 0);
      return;
    }
    const roomChange = focusRoom && previous.roomId !== roomId
      && previous.width === size.width && previous.height === size.height;
    moveCamera(transform.current, initialX, initialY, initialScale, roomChange ? 460 : 0);
  }, [reviewMode, focusRoom, page, roomId, panRequest, size.width, size.height, initialX, initialY, initialScale]);
  function fitView() {
    if (transform.current) moveCamera(transform.current, initialX, initialY, initialScale, 460);
  }
  const navigationTools = page && <div className="plan-floating-tools" role="group" aria-label="Nawigacja po rzucie">
        <button className={`tool ${!aiming ? "selected" : ""}`} title="Przesuwanie rzutu" aria-label="Przesuwanie rzutu" aria-pressed={!aiming} onClick={() => { circuits?.cancel(); pinTools?.cancel(); drawingMode("pan"); }}><Icon name="Hand"/></button>
        {!readOnly && !roomMode && show('KNX') && <button className={`tool ${mode === "place" ? "selected" : ""}`} disabled={!point} title="Wskaż pozycję wybranego punktu" aria-label="Wskaż pozycję wybranego punktu" aria-pressed={mode === "place"} onClick={() => drawingMode("place")}><Icon name="MapPinPlus"/></button>}
        <Tool icon="Minus" label="Pomniejsz rzut" onClick={() => zoomStep(-1)}/><output>{Math.round(scale / fit * 100)}%</output>
        <Tool icon="Plus" label="Powiększ rzut" onClick={() => zoomStep(1)}/>
        <Tool icon="Scan" label={effectView ? 'Dopasuj obszar działania' : areaView ? "Dopasuj pomieszczenie" : "Dopasuj cały rzut"} onClick={fitView}/>
        <PlanToneSelect {...appearance}/>
      </div>;
  const fileControls = <>
    <div className="plan-heading">
      {reviewPageNavigation || <h3><Icon name="Map" />{focusRoom && room ? `Rzut · ${room.name}` : floor ? `Rzut · ${floor.name}` : reviewMode ? 'Rzut' : roomMode ? 'Rzut i pomieszczenia' : 'Rzut i punkty sterowania'}</h3>}
      {reviewMode && (reviewFocus || roomArea) && <button className="quiet" type="button" aria-pressed={followEffects} onClick={() => setFollowEffects(!followEffects)}><Icon name="Scan" size={16}/>{followEffects ? 'Pełny rzut' : reviewFocus ? 'Zbliż działanie' : 'Zbliż pokój'}</button>}
      {!reviewMode && !previewScene && (focusRoom ? room?.area != null && <span>{room.area} m²</span> : <span>{markers.length} pkt</span>)}
      {(!focusRoom || docId) && <Tool icon={expanded ? "Minimize2" : "Maximize2"} label={expanded ? "Zamknij duży rzut" : "Powiększ obszar rzutu"} onClick={() => setExpanded(v => !v)} />}
      {!expanded && inspectorToggle}
    </div>
    {selectFloor && <label className="quiet floor-switch" title={floor?.name}>
      <Icon name="Layers" size={16}/><span>{floor?.name || 'Kondygnacja'}</span><Icon name="ChevronDown" size={14}/>
      <select aria-label="Przejdź do kondygnacji" value={floor?.id ?? ''} onChange={e=>selectFloor(e.target.value)}>
        {project.floors?.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </label>}
    {reviewMode && reviewFocus ? <div className="plan-toolbar review-page-caption">
      <span>{plans.find(p => p.id === reviewFocus.documentId)?.name}</span><span>Str. {reviewFocus.page}</span>
    </div> : <div className="plan-toolbar">
      <select aria-label="Rzut PDF" value={docId} onChange={e => choosePlan(e.target.value, 1)} disabled={busy}>
        <option value="">{floor ? 'Brak PDF dla tej kondygnacji' : 'Brak rzutu PDF'}</option>{plans.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      {!readOnly && <Tool icon="Upload" label="Wczytaj rzut PDF" disabled={busy} onClick={() => input.current?.click()} />}
      <input ref={input} type="file" accept="application/pdf" aria-label="Plik rzutu PDF" hidden onChange={async e => {
        const file = e.target.files?.[0]; e.target.value = "";
        if (file) { const a = await upload(file); if (a?.mime === "application/pdf") choosePlan(a.id, 1); }
      }}/>
      <div className="plan-pages"><Tool icon="ChevronLeft" label="Poprzednia strona rzutu" disabled={!pdf || pageNumber <= 1} onClick={() => choosePlan(docId, pageNumber - 1)} />
        <span>{pageNumber} / {pdf?.numPages ?? "—"}</span><Tool icon="ChevronRight" label="Następna strona rzutu" disabled={!pdf || pageNumber >= pdf.numPages} onClick={() => choosePlan(docId, pageNumber + 1)} />
        {selectFloor && pdf && <select aria-label="Strona rzutu" value={pageNumber} onChange={e => choosePlan(docId, Number(e.target.value))}>
          {Array.from({length:pdf.numPages},(_,i) => <option key={i} value={i+1}>{i+1}/{pdf.numPages}</option>)}
        </select>}
      </div>
    </div>}
    {!reviewMode && (page || (!expanded && toggleFocus)) && <div className="plan-actions">
      {navigationTools}
    {!expanded && toggleFocus && <button className="quiet room-closeup" type="button" aria-pressed={focusRoom}
      aria-label={focusRoom ? 'Cała kondygnacja' : 'Zbliż pokój'} title={focusRoom ? 'Cała kondygnacja' : 'Zbliż pokój'} onClick={toggleFocus}>
      <Icon name="Scan" size={16}/>{focusRoom ? 'Cała kondygnacja' : 'Zbliż pokój'}
    </button>}
    </div>}
    {!reviewMode && page && (circuits || pinTools || dropControl) && trash.button}
  </>;
  const toggleMeasure = (next: MeasureMode) => {
    circuits?.cancel();
    drawingMode(next === mode ? 'pan' : next);
  };
  const drawingTools = roomMode && !readOnly && page && <div className="plan-room-tools" role="group" aria-label="Kształt pomieszczenia">
      <span>Oznacz:</span>
      <button type="button" className={mode === 'room' ? 'selected' : ''} disabled={!roomId} aria-pressed={mode === 'room'} onClick={() => drawingMode('room')}><Icon name="LayoutGrid" size={17}/>Prostokąt</button>
      <button type="button" className={mode === 'polygon' ? 'selected' : ''} disabled={!roomId} aria-pressed={mode === 'polygon'} onClick={() => drawingMode('polygon')}><Icon name="Shapes" size={17}/>Wielokąt</button>
      {!drawing && <>
        <button type="button" className={mode === 'scale' ? 'selected' : 'scale-toggle'} disabled={!sheetReady}
          aria-label={measuredPage ? 'Zmień skalę' : 'Ustaw skalę'} aria-pressed={mode === 'scale'} title={measuredPage ? 'Zmień skalę tej strony' : 'Ustaw skalę tej strony'}
          onClick={() => toggleMeasure('scale')}><Icon name={measuredPage ? 'Check' : 'Ruler'} size={16}/><span className="scale-name">{measuredPage ? 'Zmień skalę' : 'Ustaw skalę'}</span><span className="scale-short">Skala</span></button>
        <button type="button" className={mode === 'measure' ? 'selected' : ''} disabled={!sheetReady || !room}
          title={room ? 'Zmierz odcinek w pomieszczeniu ' + room.name : 'Najpierw dodaj pomieszczenie'}
          aria-pressed={mode === 'measure'} onClick={() => toggleMeasure('measure')}><Icon name="Plus" size={15}/>Wymiar</button>
        {openTools && <button type="button" onClick={() => {setExpanded(false); openTools();}} disabled={!room}
          aria-label="Narzędzia rysunkowe" title="Narzędzia · ściany, sufit, karty i koordynacja"><Icon name="Settings2" size={15}/><span className="tools-more">Narzędzia</span></button>}
      </>}
      {drawing && <button type="button" className={snapping ? 'selected snap-toggle' : 'snap-toggle'} aria-pressed={snapping}
        aria-label="Przyciąganie" title="Przyciąganie do linii PDF, ścian, wymiarów, narożników i kątów. Przytrzymaj Alt, aby rysować swobodnie."
        onClick={() => {setSnapping(v=>!v);container.current?.focus({preventScroll:true});}}>
        <Magnet size={16} aria-hidden/>Przyciąganie</button>}
      {drawing && <div className="plan-drawing-actions">
        {mode === 'polygon' && <><button type="button" disabled={!vertices.length} onClick={undoVertex} title="Cofnij ostatni narożnik (Backspace)"><Icon name="RotateCcw" size={16}/>Cofnij</button><button type="button" className="finish-outline" disabled={vertices.length < 3} onClick={finishPolygon}><Icon name="Check" size={16}/>Zamknij obrys</button></>}
        <button type="button" onClick={() => drawingMode('pan')} title="Anuluj rysowanie (Esc)"><Icon name="X" size={16}/>Anuluj</button>
      </div>}
    </div>;
  return <section className={`plan-board ${expanded ? "expanded" : ""}`} data-review-plan={reviewMode || undefined} data-mode={mode} data-corners={corner ? 1 : vertices.length} data-ready={sheetReady} aria-label="Rzut architektoniczny">
    {selectFloor ? <div className="plan-controls">
      <div className="plan-file-row">{fileControls}</div>
      {drawingTools}
      {!expanded && !measuring && !selectedWall && !editing && roomCheck}
      {editing && sheetReady && <DimensionStrip key={editing.key+'-'+chosen?.id} side={chosen} sides={available} row={editing}
        edit={edit} sheet={pageSheet} zoom={scale} svg={sheet.current?.querySelector<SVGSVGElement>('.room-shapes')??null}/>}
      {openTools && selectedWall && !editing && <WallStrip key={selectedWall.room.id+selectedWall.side.id}
        edge={selectedWall} project={project} edit={edit} sheet={pageSheet} saved={side=>pickWall({room:selectedWall.room,side})}
        zoom={scale} svg={sheet.current?.querySelector<SVGSVGElement>('.room-shapes')??null}
        close={()=>pickWall(undefined)} show={id=>{setExpanded(false);openTools(id);}}/>}
      {measuring && sheetReady && <PlanMeasure snapping={snapping} toggleSnap={() => setSnapping(v => !v)} key={mode + vertices.length} mode={mode} points={vertices} project={project} edit={edit} room={room}
        page={{ ...plan, width: pageWidth, height: pageHeight }} reset={() => drawingMode(mode)} close={() => drawingMode('pan')}/>}
    </div> : <>{fileControls}{drawingTools}</>}
    <div className={`plan-canvas ${aiming ? "placing" : ""} ${drawing ? "drawing" : ""}`} ref={container} tabIndex={0} aria-label="Obszar rzutu PDF" onKeyDown={e => {
      if (pinTools?.placing && e.target === container.current && e.key === 'Enter') {
        e.preventDefault();
        if (sheetReady && samePlan(floor?.plan, plan)) pinTools.put(pinTools.placing, { ...plan, x: .5, y: .5 });
        return;
      }
      if (circuits?.placing && e.target === container.current && e.key === 'Enter') {
        e.preventDefault(); circuitDrop.placeByKeyboard(); return;
      }
      if (selectedWall && openTools && e.key === 'Escape') { e.stopPropagation(); pickWall(undefined); }
      if (readOnly || mode === 'pan') return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); drawingMode('pan'); }
      if (mode === 'polygon' && e.target === container.current && e.key === 'Enter') { e.preventDefault(); finishPolygon(); }
      if (mode === 'polygon' && e.target === container.current && e.key === 'Backspace') { e.preventDefault(); undoVertex(); }
    }}>
      {page && <TransformWrapper key={`${docId}-${pageNumber}`} ref={transform} minScale={fit / 2} maxScale={fit * 10} limitToBounds={false} centerOnInit={false}
        initialScale={initialScale}
        initialPositionX={initialX}
        initialPositionY={initialY}
        panning={{ disabled: dragging || positioning || mode !== "pan", excluded: ["plan-marker", "circuit-pin", "camera-handle", "segment-grip", "cad-value"], velocityDisabled: true }}
        onPanningStart={({ state }) => {
          panGesture.current = { x: state.positionX, y: state.positionY, moved: false };
        }}
        onPanning={({ state }) => {
          // A moving polygon can stay under the pointer and receive a click on release.
          const pan = panGesture.current;
          if (Math.hypot(state.positionX - pan.x, state.positionY - pan.y) >= 4) pan.moved = true;
        }}
        onPinchStart={() => { panGesture.current.moved = true; }}
        doubleClick={{ disabled: true }} smooth={false} wheel={{ step: fit * 0.1 }} onTransform={ref => setScale(ref.state.scale)}
        onInit={ref => setScale(ref.state.scale)}>
        <TransformComponent wrapperStyle={{ width: "100%", height: "100%" }}>
          <div ref={sheet} data-document-id={docId} data-page={pageNumber} className={`plan-sheet ${focusRoom || reviewMode ? `focused-plan-sheet ${sheetReady ? 'is-rendered' : ''}` : ''}`} style={{ width: pageWidth, height: pageHeight }}
            onClickCapture={e => {
              if (mode === 'pan' && !positioning) {
                if (pickedWall && !panGesture.current.moved && !(e.target as Element).closest('.wall-hit,.segment-grip,.cad-value')) pickWall(undefined);
                return;
              }
              e.stopPropagation();
              if (!e.detail) return;
              const { x, y } = clickPosition(e.nativeEvent, pointer.current.last);
              if (measuring && sheetReady && sheet.current) {
                const rect = sheet.current.getBoundingClientRect();
                const raw = normalizedDrop(x, y, rect);
                if (raw && vertices.length < 2) {
                  const {point:pos} = roomCursor(raw,vertices,rect,pointer.current.last?.pointerType === 'touch',
                    e.altKey ? undefined : snapAnchors,findLines,true);
                  const first = vertices[0];
                  if (first && Math.hypot(pos.x-first.x, pos.y-first.y) <= .000001) {
                    setDrawingError('Wskaż inny punkt końcowy.');
                  } else {
                    setDrawingError('');
                    setVertices([...vertices, pos]);
                  }
                }
              } else if (pinTools?.placing) dropIntegrationPin(pinTools.placing, x, y);
              else if (circuits?.placing) circuitDrop.placeAt(x, y);
              else if (mode === 'place' && point) place(point.id, x, y);
              else if (drawing) markRoom(x, y, pointer.current.last?.pointerType === 'touch',e.altKey);
            }}>
            <canvas ref={canvas} data-plan-tone={sheetReady ? appearance.tone : undefined} role="img" aria-label={`Rzut PDF, strona ${pageNumber}`} style={{ width: pageWidth, height: pageHeight }}/>
            {project.architecture && !reviewMode && !previewScene && <Overlay p={project} page={{documentId:docId,page:pageNumber}} zoom={scale} showCeiling={architectureOn}/>}
            <svg className="room-shapes" width={pageWidth} height={pageHeight} viewBox={`0 0 ${pageWidth} ${pageHeight}`}>
              {markedRooms.map(r => <polygon key={r.id} data-room-id={r.id} data-drop-active={circuits?.hover === r.id} data-affected={reviewMode || previewScene ? litRooms.has(r.id) : undefined} className={`room-outline ${r.id === roomId ? 'selected' : ''}`} points={svgPoints(roomVertices(r.planArea!))} vectorEffect={focusRoom ? undefined : 'non-scaling-stroke'}
                role={reviewMode && !selectRoom ? 'img' : 'button'} aria-label={[`Pomieszczenie ${r.name} na rzucie`, ...(activeFocus?.roomEffects?.[r.id] ?? [])].join('. ')} aria-pressed={reviewMode && !selectRoom ? undefined : r.id === roomId} tabIndex={selectRoom && mode === 'pan' ? 0 : -1} style={{ ...roomColorStyle(r), ...(focusRoom ? { strokeWidth: (r.id === roomId ? 1.5 : 1) / scale } : {}), pointerEvents: mode === 'pan' && selectRoom ? 'visiblePainted' : 'none' }}
                onClick={e => {
                  e.stopPropagation();
                  if (!e.detail || !panGesture.current.moved) selectRoom?.(r.id);
                }}
                onKeyDown={e => { if (selectRoom && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectRoom(r.id); } }}/>) }
              {markedRooms.map(r => <line key={'leader-' + r.id} className="room-leader" aria-hidden="true"
                stroke="var(--room-stroke)" style={roomColorStyle(r)} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />)}
              {architectureOn && walls.map(({side})=><line key={'wall-'+side.id} data-built-wall={side.id} className="wall-mark"
                x1={side.a.x*pageWidth} y1={side.a.y*pageHeight} x2={side.b.x*pageWidth} y2={side.b.y*pageHeight}
                strokeWidth={3/scale}/>)}
              {!!edges.length && <WallEdges edges={edges} selected={selectedWall} width={pageWidth} height={pageHeight}
                zoom={scale} lastPointer={()=>pointer.current.last} moved={()=>panGesture.current.moved} pick={pickEdge}/>}
              {architectureOn && !previewScene && !project.architecture?.hidden?.includes('Wymiary') && <Dimensions project={project}
                rows={drawn} sheet={pageSheet} zoom={scale} skip={editing?.key}/>}
            </svg>
            {codes && !dropControl && circuitRooms.map(r=>r.circuits.filter(c=>isRoute(c) && show(layerOf(c)) && samePlan(c.placement,plan)).map(c=>
              <svg key={c.id} className="route-line" width={pageWidth} height={pageHeight} aria-hidden="true">
                <polyline fill="none" stroke="#159aaa" strokeWidth={2/scale} strokeDasharray={6/scale+' '+3/scale}
                  points={pins(c).map(pos=>pos.x*pageWidth+','+pos.y*pageHeight).join(' ')}/>
              </svg>))}
            {show('Ochrona') && project.homeDevices?.flatMap(device => (device.cameras ?? []).map(camera => {
              const pos = camera.placement;
              if (!pos || (floor && pos.floorId !== floor.id) || !samePlan(pos, plan)) return null;
              const active = pinTools?.editor === device.id && pinTools.active === camera.id && !aiming;
              return <CameraField key={camera.id} width={pageWidth} height={pageHeight} scale={scale} camera={camera}
                color={markerColors(accessPointRoom(project,camera), 'point').borderColor}
                adjust={active ? lens => edit(p => {
                  const target = p.homeDevices?.find(d => d.id === device.id)?.cameras?.find(c => c.id === camera.id);
                  if (target) { target.direction = lens.direction; target.fov = lens.fov; }
                }) : undefined}/>;
            }))}
            {markedRooms.map(r => {
              const effects = activeFocus?.roomEffects?.[r.id] ?? r.circuits.flatMap(c => preview.has(c.id) ? [preview.get(c.id)!] : []);
              return <span key={r.id} data-room-id={r.id} data-affected={reviewMode || previewScene ? litRooms.has(r.id) : undefined} className={`room-label ${r.id === roomId ? 'selected' : ''}`} style={{ ...roomColorStyle(r), width: 'max-content', transform: `translate(-50%, -50%) scale(${1 / scale})` }}>
                {r.name}{litRooms.has(r.id) && !!effects?.length && <small className="review-room-effects" title={effects.join(' · ')}>{effects[0]}{effects.length > 1 && ` · +${effects.length - 1}`}</small>}
              </span>;
            })}
            {markers.map(pt => codes && !dropControl && pt.detector && isFunctionDetector(pt.detector.kind) && roomsById.has(pt.roomId)
              ? <CircuitPin key={pt.id} source={detectorSource(roomsById.get(pt.roomId)!, pt.detector.kind, pt.id)} name={pt.name} code={pt.code!}
                  position={pt.placement!} room={roomsById.get(pt.roomId)!} tools={circuits}/>
              : previewScene ? null : <Marker key={pt.id} point={pt} room={roomsById.get(pt.roomId)} selected={point?.id === pt.id} affected={reviewMode ? litPoints.has(pt.id) : undefined} select={() => select(pt.id)} edit={edit} readOnly={readOnly || roomMode} canTrash={!!circuits} />)}
            {codes && circuitRooms.map(r => r.circuits.filter(c=>(!dropControl || c.wallSet) && layersOf(c).some(show) && samePlan(c.placement,plan)).flatMap(c=>pins(c).map((position,pin)=>{
              const light=c.kind==='Oświetlenie' ? lightAngle(r,outlines.find(o=>o.room===r)?.lines??[],position,pageSheet)??null : undefined;
              return <CircuitPin key={c.id+'-'+pin} source={{roomId:r.id,kind:c.kind,control:c.control,circuitId:c.id,scope:c.scope,pin}}
                light={light} wallSet={c.wallSet} sockets={boxSymbols(c)} name={c.name} code={pinCode(codes.get(c.id)!,pin)} effect={preview.get(c.id)} position={position} room={r} tools={circuits}/>;
            })))}
            {project.homeDevices?.flatMap(d => integrationPins(d).map(item => show(d.kind==='monitoring'?'Ochrona':'Sieć') && item.placement && (!floor || item.placement.floorId === floor.id) && samePlan(item.placement, plan)
              ? <IntegrationPin key={item.id} item={item} device={d} project={project} tools={pinTools}/> : null))}
            {project.homeDevices?.map(d => {
              const owner = d.locationRoomId && roomsById.get(d.locationRoomId);
              if (!show('KNX') || !isRoomSensor(d.kind) || !owner || !floorRooms.has(owner.id) || !d.placement || !samePlan(d.placement, plan)) return null;
              return <CircuitPin key={d.id} source={roomSensorSource(owner, d.kind, d.id)} name={d.name || homeCatalog[d.kind].title} code={d.code}
                position={d.placement} room={owner} tools={dropControl?undefined:circuits}/>;
            })}
            {measuring && vertices.length === 2 && <div className="arch-overlay"><Segment a={vertices[0]} b={vertices[1]}/></div>}
            {aiming && !(measuring && vertices.length === 2) && <PlanSight pointer={pointer} sheet={sheet} width={pageWidth} height={pageHeight} scale={scale}
              device={!drawing && !measuring ? pointCursor : undefined} vertices={vertices} corner={corner} anchors={snapAnchors} findLines={findLines} measuring={measuring} invalid={!!drawingError}/>}
          </div>
        </TransformComponent>
      </TransformWrapper>}
      {!docId && readOnly && circuits && room && <div className="plan-empty no-pdf-drop" data-drop-room={room.id} data-drop-active={circuits.hover === room.id}>
        <Icon name="Layers" size={32}/><h3>{room.name}</h3>
        <span>Upuść tutaj funkcję, aby dodać obwód.</span>
        <small>Po dodaniu PDF-u w kroku 01 możesz wskazać pozycję.</small>
      </div>}
      {!docId && !(readOnly && circuits && room) && <div className="plan-empty"><Icon name="FileUp" size={40}/><h3>{readOnly ? 'Pracujesz bez rzutu' : 'Rzut projektu'}</h3>{readOnly ? <small>PDF możesz dołączyć w kroku 1.</small> : <><button className="outline" disabled={busy} onClick={() => input.current?.click()}><Icon name="Upload"/>Wczytaj PDF</button><small>Bez PDF możesz pracować na liście pomieszczeń</small></>}</div>}
      {(loading || (page && !sheetReady)) && !failure && <div className="plan-message" role="status"><Icon name="LoaderCircle"/>Wczytywanie rzutu…</div>}
      {failure && <div className="plan-message error" role="alert">{failure}</div>}
      {pinTools?.placing && <div className="circuit-place-hint" role="status">
        <span>Wskaż {pinTools.placing.kind === 'camera' ? 'kamerę' : 'punkt dostępowy'} na rzucie lub naciśnij Enter</span>
        <button type="button" className="quiet" onClick={pinTools.cancel}>Anuluj</button>
      </div>}
      {circuits?.placing && <div className="circuit-place-hint" role="status">
        <span>{assignedPage ? 'Wskaż miejsce na rzucie lub naciśnij Enter' : 'Wróć do strony przypisanej do pokoju.'}</span>
        <button type="button" className="quiet" onClick={circuits.cancel}>Anuluj</button>
      </div>}
      {reviewMode && navigationTools}
    </div>
    {!reviewMode && !readOnly && <div className={`plan-status ${drawingError ? 'drawing-error' : ''}`}><span role="status">{drawingError || (roomMode ? (mode === 'polygon' ? `Narożniki: ${vertices.length}. Zamknij obrys pierwszym punktem lub Enter. ${snapping ? 'Alt · bez przyciągania.' : 'Rysowanie swobodne.'}` : mode === 'room' ? corner ? 'Kliknij przeciwległy narożnik obszaru.' : 'Kliknij pierwszy narożnik pomieszczenia.' : project.rooms.find(r => r.id === roomId)?.name ?? 'Wybierz pomieszczenie') : point ? `${point.code} · ${point.name}` : "Widok rzutu")}</span>
      {roomMode && !readOnly && !drawing && !measuring && project.rooms.find(r => r.id === roomId)?.planArea && <button className="quiet" onClick={() => edit(p => { delete p.rooms.find(r => r.id === roomId)!.planArea; })}>Usuń oznaczenie</button>}
      {!readOnly && !roomMode && point?.placement && <button className="quiet" onClick={() => edit(p => { delete p.points.find(x => x.id === point.id)!.placement; })}><Icon name="MapPinOff" size={16}/>Usuń z rzutu</button>}
      {point && !point.placement && (!readOnly && !roomMode && page ? <button className="quiet" onClick={() => {
        const center = roomArea && samePlan(roomArea,plan) ? roomLabelPosition(roomArea) : {x:0.5,y:0.5};
        edit(p => { const pt = p.points.find(x => x.id === point.id); if (pt) pt.placement = { ...plan, ...center }; });
        requestAnimationFrame(() => sheet.current?.querySelector<HTMLElement>('.plan-marker.selected')?.focus({preventScroll:true}));
      }}>Umieść w środku · przesuń strzałkami</button> : <span className="unplaced">Bez pozycji</span>)}
    </div>}
  </section>;
}
