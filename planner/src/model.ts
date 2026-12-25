import { daliSpec, groupOf, isDali } from './dali';
import { visibleCircuit, homeLayer, type Layer, inAutomation, canCommand, clearPins, type Scope, type Details } from './installation';
import { homePorts, canWrite, detachHomeReferences, type ReadingRule, type HomeDevice } from './home-devices';
import { detachCommands, type KeyPress } from './key-commands';
import { reviewItems } from './behavior';
import { clonePointControls, ensureTouchPages, isLsTouch } from './touch-pages';
import { assignRoomColors } from './room-colors';
import { normalizeFloors, roomLabels } from './floors';
import { sceneChoiceLabels } from './scene-rooms';
import { tiltOnly, type SceneSettings } from './scene-timing';
import { detectorKinds } from './detector-config';
import { panelFinishes } from './panel-finishes';
import { f50Display, type JungModule, type Rockers } from './sensor-layout';
import { exteriorControls, roofWindow, temperatureControl, temperatureDown, temperatureUp } from './circuit-catalog';
export { categoryIcon } from './circuit-catalog';
export { finishes } from './panel-finishes';
export type Category = "Oświetlenie" | "Osłony" | "Klimat" | "Muzyka i kino" | "Ochrona i dostęp" | "Energia i ładowanie" | "Ogród i woda" | "Zewnętrzne" | "Pozostałe";
export type Priority = "Konieczne" | "Opcjonalne";
export interface Circuit {
  dali?: import('./dali').Dali;
  wallSet?: import('./wall-set').WallSet;
  scope?: Scope;
  details?: Details;
  cabinetId?: string;
  extraPlacements?: Placement[];
  id: string;
  name: string;
  kind: Category;
  control: string;
  priority: Priority;
  spec: string;
  placement?: Placement;
  planNumber?: number;
  offPlan?: boolean;
}
export interface Room {
  id: string;
  name: string;
  floor: string;
  floorId?: string;
  area: number | null;
  notes: string;
  circuits: Circuit[];
  planArea?: RoomPlanArea;
  color?: string;
}
export interface Binding extends KeyPress {
  id: string;
  label?: string;
  notes?: string;
  hold?: KeyPress;
  reserved?: boolean;
}
export interface Placement {
  documentId: string;
  page: number;
  x: number;
  y: number;
}
export interface PlanVertex { x: number; y: number }
export interface RoomPlanArea extends Placement {
  width: number;
  height: number;
  /** Page-relative vertices. Older projects without vertices use the rectangular bounds. */
  vertices?: PlanVertex[];
}
export interface PlanView {
  documentId: string;
  page: number;
  zoom: number;
  centerX: number;
  centerY: number;
}
export interface FloorPlan { documentId: string; page: number }
export interface Floor { id: string; name: string; plan?: FloorPlan; roomsConfirmed?: boolean }
export interface TouchPage {
  id: string;
  name: string;
  bindingIds: string[];
}
export interface Point {
  id: string;
  roomId: string;
  name: string;
  sensor: string;
  finish: string;
  height: number | null;
  status: string;
  notes: string;
  bindings: Binding[];
  frame?: JungModule[];
  rockers?: Rockers;
  panelPages?: TouchPage[];
  code?: string;
  deviceType?: string;
  model?: string;
  photoId?: string;
  placement?: Placement;
  detector?: DetectorConfig;
}
export type DetectorKind = 'motion' | 'presence' | 'multi' | 'window' | 'door';
export type DetectorEvent = 'detected' | 'absent' | 'opened' | 'closed';
export interface DetectorRule {
  id: string;
  event: DetectorEvent;
  condition: 'always' | 'dark' | 'day' | 'night';
  luxThreshold: number;
  delaySeconds: number;
  actions: Binding[];
}
export interface DetectorConfig {
  kind: DetectorKind;
  humidity?: ReadingRule;
  temp?: ReadingRule;
  connection: 'knx' | 'binary' | 'alarm' | 'undecided';
  manualOverride: boolean;
  rules: DetectorRule[];
}
export interface SceneTrialResult {
  testedAt: number;
  ok: boolean;
  initial?: [string, string][];
  stale?: boolean;
}
export interface Scene {
  trial?: SceneTrialResult;
  id: string;
  name: string;
  icon: string;
  area: string;
  priority: Priority;
  triggers: string[];
  exception: boolean;
  notes: string;
  actions: (Binding & SceneSettings)[];
  roomId?: string;
  roomIds?: string[];
}
export interface Integration {
  id: string;
  name: string;
  enabled: boolean;
  model: string;
  notes: string;
}
export interface Attachment {
  id: string;
  name: string;
  size: number;
  mime: string;
}
export interface Project {
  architecture?: import('./architecture').Architecture;
  brief?: Details;
  work?: Record<string, Details>;
  id: string;
  revision: number;
  updatedAt: string;
  name: string;
  studio: string;
  studioLogo?: string; // A small PNG data URL, stored with each version of the project.
  contact: string;
  email: string;
  type: string;
  city: string;
  area: number | null;
  stage: string;
  date: string;
  budget: string;
  priority: string;
  scope: string[];
  notes: string;
  rooms: Room[];
  floors?: Floor[];
  points: Point[];
  scenes: Scene[];
  integrations: Integration[];
  attachments: Attachment[];
  submissions: { id: string; revision: number; createdAt: string }[];
  homeDevices?: HomeDevice[];
  nextHomeNumber?: number;
  nextAccessPointNumber?: number;
  nextCameraNumber?: number;
  nextPointNumber?: number;
  nextCircuitNumber?: number;
  planView?: PlanView;
}
export function roomIcon(name: string) {
  if (/salon/i.test(name)) return 'Sofa';
  if (/jadal/i.test(name)) return 'Utensils';
  if (/gabinet|biuro/i.test(name)) return 'BriefcaseBusiness';
  if (/kuchni/i.test(name)) return 'CookingPot';
  if (/łazien/i.test(name)) return 'Bath';
  if (/sypial/i.test(name)) return 'Moon';
  return 'DoorOpen';
}
export const categories: Category[] = [
  "Oświetlenie",
  "Osłony",
  "Klimat",
  "Muzyka i kino",
  "Ochrona i dostęp",
  "Energia i ładowanie",
  "Ogród i woda",
  "Zewnętrzne",
  "Pozostałe",
];
export const controls: Record<Category, string[]> = {
  Oświetlenie: [
    "Włącz / wyłącz",
    "Ściemnianie",
    "DALI",
    "RGBW",
    "Do ustalenia",
  ],
  Osłony: [
    "Rolety",
    "Żaluzje z lamelami",
    "Zasłony",
    "Markiza",
    roofWindow,
    "Do ustalenia",
  ],
  Klimat: [
    temperatureControl,
    "Ogrzewanie podłogowe",
    "Klimatyzacja",
    "Wentylacja",
    "Do ustalenia",
  ],
  "Muzyka i kino": ["Do ustalenia", "Audio / multiroom", "Telewizor", "Projektor", "Amplituner", "Ekran projekcyjny"],
  "Ochrona i dostęp": ["Do ustalenia", "Wideodomofon", "Brama wjazdowa", "Brama garażowa", "Furtka", "Kamera IP", "Czujnik dymu"],
  "Energia i ładowanie": ["Do ustalenia", "Floorbox", "Gniazdo blatowe", "Gniazdo sterowane"],
  "Ogród i woda": ["Do ustalenia", "Nawadnianie", "Zawór wody", "Pompa", "Basen", "Robot koszący", "Czujnik wilgotności gleby"],
  Zewnętrzne: ["Do ustalenia", ...exteriorControls],
  Pozostałe: [
    "Gniazdo sterowane",
    "Inne",
    "Do ustalenia",
  ],
};
export interface Sensor {
  name: string;
  image?: string;
  keys: number;
  finishes: string[];
  deviceType: string;
  description?: string;
}
export const sensors: Sensor[] = [
  {
    name: "JUNG F50",
    deviceType: "Sensor KNX",
    image: "jung-f50.webp",
    keys: 4,
    finishes: panelFinishes('JUNG F50').map(f => f.id),
    description: "Pogląd w serii LS 990. Dobieramy klawisze, pole opisowe i ramkę w wybranym wykończeniu.",
  },
  {
    name: f50Display,
    deviceType: "Sensor KNX",
    keys: 8,
    finishes: panelFinishes(f50Display).map(f => f.id),
    description: "Regulator pokojowy JUNG LS 5292 D 1ST (4 klawisze) lub LS 5294 D 1ST (8 klawiszy). Temperatura na LCD jest przykładowa.",
  },
  {
    name: "JUNG F40",
    deviceType: "Sensor KNX",
    image: "jung-f40.webp",
    keys: 4,
    finishes: panelFinishes('JUNG F40').map(f => f.id),
    description: "Pogląd w serii LS 990. Wykończenie klawiszy i ramki dobieramy do wybranego modułu.",
  },
  {
    name: "JUNG LS TOUCH",
    deviceType: "Panel dotykowy",
    image: "jung-ls-touch.png",
    keys: 6,
    finishes: panelFinishes('JUNG LS TOUCH').map(f => f.id),
    description: "Pogląd z ramką LS 990. Kolorystykę ekranu można dopasować do wykończenia; ustawienia uzgadniamy w ETS.",
  },
  {
    name: "Ekinex FF · bez ramki (NF)",
    deviceType: "Sensor KNX",
    image: "ekinex-ff-nf.png",
    keys: 4,
    finishes: panelFinishes('Ekinex FF · bez ramki (NF)').map(f => f.id),
    description: "Ekinex FF ED2 bez ramki. Każda kołyska ma pola A i B. Funkcje uzgadniamy w ETS.",
  },
  {
    name: "JUNG Smart Control 5″",
    deviceType: "Panel dotykowy",
    image: "jung-smart-control-5.webp",
    keys: 6,
    finishes: panelFinishes('JUNG Smart Control 5″').map(f => f.id),
    description: "Panel dotykowy 5″ · SC 5 SW. Wizualizacja KNX wymaga serwera Smart Visu lub Visu Pro. Montaż pionowy; zasilanie PoE lub 24 V DC.",
  },
];
export function selectSensor(point: Point, name: string): void {
  delete point.frame;
  delete point.rockers;
  point.sensor = name;
  const sensor = sensors.find(s => s.name === name);
  if (sensor) {
    point.deviceType = sensor.deviceType;
    if (!sensor.finishes.includes(point.finish)) point.finish = sensor.finishes[0];
    // A previous custom model must not override the selected catalogue device in the brief.
    delete point.model;
  }
  delete point.photoId;
  if (isLsTouch(point)) ensureTouchPages(point);
}
export const uid = () => crypto.randomUUID();
export const emptyRoom = (
  name = "Nowe pomieszczenie",
  floor = "Parter",
): Room => ({ id: uid(), name, floor, area: null, notes: "", circuits: [] });
export const newCircuit = (kind: Category): Circuit => ({
  id: uid(),
  name: "Nowy obwód",
  kind,
  control: controls[kind][0],
  priority: "Konieczne",
  spec: "",
});
export const newPoint = (roomId: string): Point => ({
  id: uid(),
  roomId,
  name: "Przy wejściu",
  sensor: "JUNG F50",
  finish: "Biały",
  height: 110,
  status: "Propozycja",
  deviceType: "Sensor KNX",
  notes: "",
  bindings: Array.from({ length: 4 }, () => ({
    id: uid(),
    target: "",
    action: "Włącz / wyłącz",
  })),
});
export const sceneTemplates = [
  ["Wyjście", "LogOut", "Dom"],
  ["Powrót", "House", "Dom"],
  ["Poranek", "Sunrise", "Dom"],
  ["Noc", "Moon", "Dom"],
  ["Kino", "Clapperboard", "Dom"],
  ["Relax", "Armchair", "Dom"],
  ["Kolacja", "Utensils", "Dom"],
  ["Goście", "Users", "Dom"],
  ["Wakacje", "Plane", "Dom"],
  ["Sprzątanie", "Sparkles", "Dom"],
  ["Ogród wieczorem", "Trees", "Na zewnątrz"],
  ["Podlewanie", "Droplets", "Na zewnątrz"],
  ["Koszenie", "Flower2", "Na zewnątrz"],
  ["Silny wiatr", "Wind", "Na zewnątrz"],
  ["Prysznic", "Droplets", "Dom"],
  ["Wyjazd", "Plane", "Dom"],
];
export const newScene = (template = sceneTemplates[0]): Scene => ({
  id: uid(),
  name: template[0],
  icon: template[1],
  area: template[2],
  priority: "Konieczne",
  triggers: [],
  exception: false,
  notes: "",
  actions: [],
});
export function newProject(): Project {
  return {
    id: uid(),
    revision: 0,
    updatedAt: "",
    name: "Nowy projekt",
    studio: "",
    contact: "",
    email: "",
    type: "Dom",
    city: "",
    area: null,
    stage: "Koncepcja",
    date: "",
    budget: "Do ustalenia",
    priority: "Komfort",
    scope: ["Oświetlenie", "Osłony", "Klimat"],
    notes: "",
    rooms: [],
    points: [],
    scenes: [],
    attachments: [],
    submissions: [],
    integrations: [
      "Google Home",
      "Amazon Alexa",
      "Apple Home",
      "Domofon",
      "Audio / multiroom",
      "Robot koszący",
      "Podlewanie ogrodu",
    ].map((name) => ({
      id: uid(),
      name,
      enabled: false,
      model: "",
      notes: "",
    })),
  };
}
export function exampleProject(): Project {
  const p = newProject();
  Object.assign(p, {
    name: "Dom w Konstancinie",
    studio: "Przykładowa pracownia",
    city: "Konstancin-Jeziorna",
    area: 180,
    stage: "Projekt wnętrz",
  });
  p.rooms = [
    "Salon",
    "Kuchnia",
    "Hol",
    "Gabinet",
    "Sypialnia",
    "Pokój 1",
    "Pokój 2",
    "Łazienka",
  ].map((n, i) => ({
    ...emptyRoom(n, i < 4 ? "Parter" : "Piętro"),
    area: [32, 18, 12, 14, 20, 16, 16, 10][i],
  }));
  const room = p.rooms[0];
  room.notes =
    "Wieczorem delikatne światło przy sofie. Bez automatycznego gaszenia podczas oglądania filmu.";
  room.circuits = ["Sufit", "Stół", "LED w zabudowie", "Kinkiety"].map(
    (name, i) => ({
      ...newCircuit("Oświetlenie"),
      name,
      control: i === 1 || i === 2 ? "Ściemnianie" : "Włącz / wyłącz",
      priority: i === 2 ? "Opcjonalne" : "Konieczne",
      spec: i === 2 ? "" : "Typ opraw do potwierdzenia",
    }),
  );
  room.circuits.push(
    {
      ...newCircuit("Osłony"),
      name: "Zasłony przy tarasie",
      control: "Zasłony",
    },
    {
      ...newCircuit("Osłony"),
      name: "Żaluzja południowa",
      control: "Żaluzje z lamelami",
    },
  );
  p.points = ["Przy wejściu", "Przy sofie", "Przy tarasie"].map((name) => ({
    ...newPoint(room.id),
    name,
  }));
  p.scenes = sceneTemplates.slice(0, 9).map(newScene);
  const kino = p.scenes.find((s) => s.name === "Kino")!;
  kino.triggers = ["Przycisk", "Aplikacja"];
  kino.exception = true;
  kino.actions = room.circuits.slice(0, 3).map((c, i) => ({
    id: uid(),
    target: c.id,
    action: i === 2 ? "20%" : "Wyłącz",
  }));
  kino.actions.push({
    id: uid(),
    target: room.circuits[4].id,
    action: "Zamknij",
  });
  p.points[0].bindings = p.points[0].bindings.map((b, i) => ({
    ...b,
    target: i === 3 ? kino.id : room.circuits[i].id,
    action:
      i === 3 ? "Uruchom scenę" : i === 1 ? "Ściemnianie" : "Włącz / wyłącz",
  }));
  return p;
}
export function duplicateRoom(p: Project, roomId: string): Project {
  const copy = structuredClone(p),
    old = copy.rooms.find((r) => r.id === roomId);
  if (!old) return copy;
  const ids = new Map<string, string>();
  const room = structuredClone(old);
  room.id = uid();
  room.name += " (kopia)";
  delete room.planArea;
  delete room.color;
  room.circuits.forEach((c) => {
    const id = uid();
    ids.set(c.id, id);
    c.id = id;
    clearPins(c);
    delete c.planNumber;
  });
  // A copied room keeps its internal groups but needs new physical line and address assignments.
  const lines = new Set(copy.rooms.flatMap(r=>r.circuits).filter(isDali).map(c=>daliSpec(c).line));
  const remap = new Map<number,number>();
  for (const c of room.circuits) if (isDali(c)) {
    const d = c.dali ??= daliSpec(c);
    if (!remap.has(d.line)) {
      let line=1;
      while (lines.has(line)) line++;
      if (line>999) return p;
      lines.add(line);
      remap.set(d.line,line);
    }
    d.line=remap.get(d.line)!;
    delete d.addresses;
    if (d.members) d.members=d.members.map(m=>({...m,target:ids.get(m.target) ?? m.target}));
  }
  for (const c of room.circuits) if (c.cabinetId && ids.has(c.cabinetId)) c.cabinetId=ids.get(c.cabinetId);
  for (const c of room.circuits) for (const s of c.wallSet?.slots ?? []) {
    if (s.target) s.target=ids.get(s.target) ?? s.target;
    if (s.target2) s.target2=ids.get(s.target2) ?? s.target2;
  }
  copy.rooms.push(room);
  copy.points.push(
    ...p.points
      .filter((pt) => pt.roomId === roomId)
      .map((pt) => ({
        ...structuredClone(pt),
        id: uid(),
        roomId: room.id,
        code: undefined,
        placement: undefined,
        ...clonePointControls(pt, ids),
      })),
  );
  return normalizeProject(copy);
}
export function removeTargets(p: Project, ids: string[]): Project {
  const n = structuredClone(p),
    invalid = new Set(ids);
  detachHomeReferences(n, invalid);
  for (const r of n.rooms) for (const c of r.circuits) for (const s of c.wallSet?.slots ?? []) {
    if (s.target && invalid.has(s.target)) delete s.target;
    if (s.target2 && invalid.has(s.target2)) delete s.target2;
  }
  for (const r of n.rooms) for (const c of r.circuits) if (c.cabinetId && invalid.has(c.cabinetId)) delete c.cabinetId;
  for (const d of n.homeDevices ?? []) {
    for (const pin of [...d.accessPoints ?? [], ...d.cameras ?? []]) if (pin.cabinetId && invalid.has(pin.cabinetId)) delete pin.cabinetId;
    for (const z of d.zones ?? []) z.rooms = z.rooms.filter(id => !invalid.has(id));
  }
  n.points.forEach((pt) =>
    [...pt.bindings, ...(pt.detector?.rules.flatMap(r => r.actions) ?? [])].forEach((b) => {
      detachCommands(b, invalid);
      detachCommands(b.hold, invalid);
    }),
  );
  n.scenes.forEach((s) =>
    s.actions.forEach((b) => {
      if (invalid.has(b.target)) {
        b.target = "";
        if (b.action === tiltOnly) b.action = "Do ustalenia";
        delete b.look;
        delete b.slatAngle;
        delete b.delaySeconds;
        delete b.offAfterSeconds;
      }
    }),
  );
  return n;
}
export function targets(p: Project, visible?:readonly Layer[], current?:string) {
  const labels = roomLabels(p);
  return [
    ...p.rooms.flatMap((r) =>
      r.circuits.filter(c=>canCommand(c) && (!visible || c.id===current || visibleCircuit(c,visible))).map((c) => ({ id: c.id, label: `${labels.get(r.id)} · ${c.name}` })),
    ),
    ...homePorts(p).filter(port=>canWrite(port) && (!visible || current===port.id || visible.includes(homeLayer(port.device.kind)))).map(port => ({ id: port.id, label: port.label })),
    ...Array.from(sceneChoiceLabels(p), ([id, name]) => ({ id, label: `Scena · ${name}` })),
  ];
}
export function summary(p: Project) {
  const circuits = p.rooms.flatMap((r) => r.circuits).filter(c=>inAutomation(c)&&!groupOf(c));
  return {
    rooms: p.rooms.length,
    circuits: circuits.length,
    lights: circuits.filter((c) => c.kind === "Oświetlenie").length,
    dim: circuits.filter((c) =>
      ["Ściemnianie", "DALI", "RGBW"].includes(c.control),
    ).length,
    shades: circuits.filter((c) => c.kind === "Osłony").length,
    points: p.points.length,
    scenes: p.scenes.length,
  };
}
export function issues(p: Project): string[] {
  return reviewItems(p).map(item => item.label);
}
export const attachmentUrl = (project: string, id: string) =>
  `index.php?api=file&project=${encodeURIComponent(project)}&id=${encodeURIComponent(id)}`;

export const deviceTypes = ["Sensor KNX", "Przycisk", "Panel dotykowy", "Czujnik", "Inne"];
export const keyActions = ["Włącz / wyłącz", "Włącz", "Wyłącz", "Ściemnianie", "Rozjaśnij", "Przyciemnij", "Otwórz / stop", "Zamknij / stop", "Stop", "Temperatura", temperatureUp, temperatureDown, "Uruchom scenę", "Inna funkcja", "Do ustalenia"];

// Assign once, so placing another circuit in an earlier room never changes a printed reference.
export function numberPlacedCircuits(p: Project) {
  const circuits = p.rooms.flatMap(r => r.circuits);
  const used = new Set<number>();
  let next = Number.isSafeInteger(p.nextCircuitNumber) && p.nextCircuitNumber! > 0 ? p.nextCircuitNumber! : 1;
  for (const c of circuits) {
    if (c.planNumber && Number.isSafeInteger(c.planNumber) && c.planNumber > 0 && !used.has(c.planNumber)) {
      used.add(c.planNumber);
      next = Math.max(next, c.planNumber + 1);
    } else delete c.planNumber;
  }
  for (const c of circuits) if (c.placement && !c.planNumber) c.planNumber = next++;
  if (next > 1) p.nextCircuitNumber = next;
}

// Codes are persistent identities shared by the floor plan and the brief, not array indexes.
export function normalizeProject(source: Project): Project {
  const p = structuredClone(source);
  normalizeFloors(p);
  // An empty associative array is encoded as [] by older PHP saves.
  if (Array.isArray(p.work)) delete p.work;
  for (const room of p.rooms) for (const circuit of room.circuits) {
    if (circuit.kind === 'Klimat' && circuit.control === 'Grzejnik') circuit.control = temperatureControl;
  }
  numberPlacedCircuits(p);
  assignRoomColors(p.rooms);
  let next = Math.max(1, p.nextPointNumber ?? 1, ...p.points.map(pt => Number(pt.code?.match(/^P(\d+)$/)?.[1] ?? 0) + 1));
  const seen = new Set<string>();
  p.points.forEach(pt => {
    if (!pt.code || !/^P\d{2,}$/.test(pt.code) || seen.has(pt.code)) pt.code = `P${String(next++).padStart(2, "0")}`;
    seen.add(pt.code);
    if (pt.detector?.kind === 'multi') {
      const previous = ['Czujnik obecności, wilgotności i temperatury', 'Czujnik 3 w 1'];
      if (previous.includes(pt.name)) pt.name = detectorKinds.multi.label;
      if (previous.includes(pt.sensor)) pt.sensor = detectorKinds.multi.label;
    }
    pt.deviceType ??= sensors.find(s => s.name === pt.sensor)?.deviceType ?? "Sensor KNX";
    if (isLsTouch(pt)) ensureTouchPages(pt);
  });
  p.nextPointNumber = next;
  return p;
}

export function addControlPoint(p: Project, roomId: string, source?: Point, kind?: DetectorKind): Point {
  const pt = source ? { ...structuredClone(source), id: uid(), name: `${source.name} (kopia)`, roomId,
    code: undefined, placement: undefined, ...clonePointControls(source) } : newPoint(roomId);
  if (!source && kind) {
    Object.assign(pt, { name: detectorKinds[kind].label, sensor: detectorKinds[kind].label,
      deviceType: 'Czujnik', finish: 'Do ustalenia', height: null, bindings: [],
      detector: { kind, connection: kind === 'motion' || kind === 'presence' || kind === 'multi' ? 'knx' : 'undecided', manualOverride: true, rules: [] } });
  }
  const numbered = normalizeProject({ ...p, points: [...p.points, pt] });
  p.points = numbered.points;
  p.nextPointNumber = numbered.nextPointNumber;
  return p.points[p.points.length - 1];
}

export function detachDocument(p: Project, id: string) {
  p.attachments = p.attachments.filter(a => a.id !== id);
  p.homeDevices?.forEach(d => {
    if (d.placement?.documentId === id) delete d.placement;
    for (const pin of [...d.accessPoints ?? [], ...d.cameras ?? []]) if (pin.placement?.documentId === id) delete pin.placement;
  });
  p.floors?.forEach(f => { if (f.plan?.documentId === id) delete f.plan; });
  p.rooms.forEach(r => {
    if (r.planArea?.documentId === id) delete r.planArea;
    r.circuits.forEach(c => { if (c.placement?.documentId === id) clearPins(c); });
  });
  p.points.forEach(pt => {
    if (pt.placement?.documentId === id) delete pt.placement;
    if (pt.photoId === id) delete pt.photoId;
  });
  if (p.planView?.documentId === id) delete p.planView;
}

export function normalizedDrop(clientX: number, clientY: number, rect: { left: number; top: number; width: number; height: number }) {
  if (!rect.width || !rect.height) return null;
  const x = (clientX - rect.left) / rect.width, y = (clientY - rect.top) / rect.height;
  if (![x, y].every(Number.isFinite) || x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x, y };
}
