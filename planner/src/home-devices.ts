import { canCommand, acFields, cameraFields, describeFields, type Details } from './installation';
import { commandsOf } from './key-commands';
import { setpoints } from './circuit-catalog';
import { supportsClimateReadings } from './detector-config';
import catalog from '../../knx-backend/app/Support/home-devices.json' with { type: 'json' };
import type { Category, Placement, Point, Project, Room } from './model';
import { accessPointLocation, isNetwork, type AccessPoint, type MonitoringCamera } from './access-points';
import { keepPosition } from './floors';

export type HomeKind = keyof typeof catalog;
export type Access = 'pending' | 'read' | 'write' | 'both' | 'off';
export type MeasurementCommand = { target: string; action: string; scope?: 'room' };
export type ReadingRule = {
  command?: MeasurementCommand;
  direction: 'above' | 'below'; threshold: number; hysteresis: number; hold: number;
  sceneId: string; clear: 'keep' | 'restore';
};
export type HomeChannel = { id: string; key: string; access: Access; rule?: ReadingRule };
export type HomeDevice = {
  details?: Details;
  zones?: { name: string; rooms: string[] }[];
  id: string; code: string; kind: HomeKind; name: string; location: string; locationRoomId?: string | null;
  manufacturer: string; model: string; gateway: string; connection: string;
  roomIds: string[]; circuitIds: string[]; channels: HomeChannel[];
  placement?: Placement;
  accessPoints?: AccessPoint[];
  cameras?: MonitoringCamera[];
  tabletFunctions?: string[];
  notes: string; schedule: string; limits: string; priority: string; sourceId: string;
  boostMinutes: number; restart: string;
};
type ChannelSpec = { name: string; commands?: string[]; unit?: string; limit?: number[]; initial?: number; delta?: number };
type Spec = { title: string; scope?: string; previousTitle?: string; icon: string; sector: string; channels: Record<string, ChannelSpec> };
export const homeCatalog: Record<HomeKind, Spec> = catalog;
export const homeKinds = Object.keys(homeCatalog) as HomeKind[];
export type RoomSensor = 'humidity' | 'leak';
export const isRoomSensor = (kind?: string): kind is RoomSensor => kind === 'humidity' || kind === 'leak';
export const integrationKind = (kind: HomeKind) => homeCatalog[kind].scope === 'project';
// Preserve the familiar order of the first ten tiles. Old sensors remain editable in saved projects.
const additionalIntegrations: HomeKind[] = ['weather','meter','ac','tablet'];
export const projectIntegrations = [
  ...homeKinds.filter(k => integrationKind(k) && !additionalIntegrations.includes(k)),
  ...additionalIntegrations,
];
// A tablet is a user interface, not a command target for another key or scene.
export const tabletFunctions = Object.entries(catalog.tablet.functions);
export const tabletScope = (d: HomeDevice) => tabletFunctions
  .filter(([id]) => d.tabletFunctions?.includes(id)).map(([,label]) => label).join(', ');
export const isIntegration = (d: HomeDevice) => integrationKind(d.kind);
// Old projects can retain explicit zones and a mounting room until the designer moves them.
export const hasLegacyRooms = (d: HomeDevice) => isIntegration(d) && (!!d.locationRoomId || d.roomIds.length > 0);
export const projectWide = (d: HomeDevice) => isIntegration(d) && !hasLegacyRooms(d);
export const integrationScope = 'Integracja z KNX bez dostawy urządzenia';
export function legacyKind(name: string) {
  return homeKinds.find(k => integrationKind(k) && (homeCatalog[k].previousTitle === name || homeCatalog[k].title === name));
}
export function legacyLabel(name: string) {
  const kind = legacyKind(name);
  return kind ? homeCatalog[kind].title : name;
}
export function homeTitle(d: HomeDevice) {
  const spec = homeCatalog[d.kind], name = d.name.trim();
  if (!name || name === spec.previousTitle || name === spec.title) return spec.title;
  return isIntegration(d) ? spec.title + ' · ' + name : name;
}
export const accessNames: Record<Access,string> = {
  pending: 'Do potwierdzenia', read: 'Odczyt', write: 'Sterowanie', both: 'Odczyt i sterowanie', off: 'Poza zakresem',
};
export const connectionOptions = ['Do potwierdzenia', 'KNX', 'Modbus RTU', 'Modbus TCP', 'BACnet', 'SG Ready', 'Styk bezpotencjałowy', 'API / IP', 'Inny'];
const uuid = () => crypto.randomUUID();
export function addHomeDevice(project: Project, kind: HomeKind, room?: Room) {
  if (integrationKind(kind)) room = undefined;
  const devices = project.homeDevices ??= [];
  const number = Math.max(1, project.nextHomeNumber ?? 1, ...devices.map(d => Number(d.code.slice(2)) + 1));
  const spec = homeCatalog[kind];
  const d: HomeDevice = {
    id: uuid(), code: 'U-' + String(number).padStart(2, '0'), kind, name: spec.title,
    locationRoomId: room?.id ?? null, location: '', manufacturer: '', model: '', gateway: '', connection: connectionOptions[0],
    roomIds: room ? [room.id] : [], circuitIds: [], notes: '', schedule: '', limits: '', priority: '',
    sourceId: '', boostMinutes: 15, restart: '',
    channels: Object.keys(spec.channels).map(key => ({ key, id: uuid(), access: 'pending' })),
  };
  devices.push(d);
  project.nextHomeNumber = number + 1;
  return d;
}

export const homeName = (d: HomeDevice) => d.code + ' · ' + homeTitle(d);
export const zoneName = (room: Room) => room.name + ' · ' + room.floor;
// Installation is independent of the rooms served. Older devices have only
// text. Recognise the old default only when it names a single matching zone.
export function mountingRoom(p: Project, d: HomeDevice) {
  if (d.locationRoomId !== undefined) return p.rooms.find(r => r.id === d.locationRoomId);
  if (!d.location.trim() || d.roomIds.length !== 1) return;
  const matches = p.rooms.filter(r => r.name === d.location);
  return matches.length === 1 && matches[0].id === d.roomIds[0] ? matches[0] : undefined;
}

export function retainMountingPosition(p: Project, d: HomeDevice, id: string) {
  if (!d.placement || d.locationRoomId === id) return true;
  const from = mountingRoom(p, d), to = p.rooms.find(r => r.id === id);
  return !!from && !!to && keepPosition(p, from, to, d.placement);
}

export function assignMountingRoom(p: Project, d: HomeDevice, id: string) {
  if (id && !p.rooms.some(r => r.id === id)) return;
  if (!retainMountingPosition(p, d, id)) delete d.placement;
  if (d.locationRoomId === undefined && mountingRoom(p, d)) d.location = '';
  // An explicit choice of free text must not be interpreted as legacy data.
  d.locationRoomId = id || null;
}

export function moveIntegrationToProject(p: Project, d: HomeDevice) {
  if (!hasLegacyRooms(d)) return;
  // Preserve the installation note without keeping a dependency on the room.
  d.location = homeLocation(p, d);
  d.locationRoomId = null;
  d.roomIds = [];
}

export function homeLocation(p: Project, d: HomeDevice) {
  if (projectWide(d)) return 'Cały projekt';
  const room = mountingRoom(p, d);
  if (!room) return d.location;
  return [zoneName(room), d.locationRoomId && d.location.trim()].filter(Boolean).join(' · ');
}

export function homePorts(p: Project) {
  return (p.homeDevices ?? []).flatMap(device => {
    const spec = homeCatalog[device.kind];
    return device.channels.map(channel => {
      const base = spec.channels[channel.key];
      const field = device.kind==='ac' && channel.key==='mode' && device.details
        ? {...base,commands:base.commands?.filter(m=>device.details?.[m]!=='Nie')} : base;
      return { id: channel.id, device, channel, field, label: homeName(device) + ' · ' + field.name,
        icon: spec.icon, category: spec.sector as Category };
    });
  });
}
export type HomePort = ReturnType<typeof homePorts>[number];
export const homePort = (p: Project, id: string) => p.homeDevices?.length ? homePorts(p).find(c => c.id === id) : undefined;
export const canRead = (port: HomePort) => port.channel.access === 'read' || port.channel.access === 'both';
export const canWrite = (port: HomePort) => !!port.field.commands && ['write','both'].includes(port.channel.access);
export const isMeter = (port: HomePort) => canRead(port) && ['kW','kWh'].includes(port.field.unit ?? '');
export function deviceAction(port: HomePort, command: string) {
  if (command === 'Przewietrzanie') return `Przewietrzanie · ${port.device.boostMinutes} min`;
  if (port.device.kind === 'valve') return 'Polecenie zamknięcia';
  return command;
}
type Reading = Pick<HomePort, 'id' | 'field' | 'channel' | 'label' | 'icon'>;
export type ReadingPort = Reading & {
  ownerId: string; code: string; title: string; place: string; leak: boolean; roomId?: string; manualOverride?: boolean; measurement?: 'humidity' | 'temp';
};
export function pointReadings(project: Project, point: Point): ReadingPort[] {
  // A standalone presence detector only specifies the measurements explicitly enabled in the brief.
  return pointReadingOptions(project, point).filter(port => point.detector?.kind === 'multi' || port.channel.rule);
}
export function pointReadingOptions(project: Project, point: Point): ReadingPort[] {
  const detector = point.detector;
  if (!detector || !supportsClimateReadings(detector.kind)) return [];
  const room = project.rooms.find(r => r.id === point.roomId);
  return (['humidity','temp'] as const).map(key => {
    const id = point.id + '/' + key;
    const spec = homeCatalog[key === 'humidity' ? 'humidity' : 'temperature'];
    const field = spec.channels[key];
    return { id, ownerId: point.id, roomId:room?.id, manualOverride:detector.manualOverride, measurement: key, icon: spec.icon, field,
      channel: { id, key, access: 'read', rule: detector[key] }, leak: false,
      label: [point.code, point.name, field.name].join(' · '), title: point.name, code: point.code ?? '', place: room ? zoneName(room) : '' };
  });
}
export function readingPorts(p: Project): ReadingPort[] {
  return [
    ...homePorts(p).filter(port => canRead(port) && port.field.limit).map(port => ({
      ...port, ownerId: port.device.id, code: port.device.code, title: homeTitle(port.device),
      place: homeLocation(p,port.device), leak: port.device.kind === 'leak',
    })),
    ...p.points.flatMap(point => pointReadings(p, point)),
  ];
}
export function setReadingRule(p: Project, port: ReadingPort, rule: ReadingRule) {
  if (port.measurement) {
    const sensor = p.points.find(pt => pt.id === port.ownerId)?.detector;
    if (sensor && supportsClimateReadings(sensor.kind)) sensor[port.measurement] = rule;
  } else {
    const channel = p.homeDevices?.find(d => d.id === port.ownerId)?.channels.find(c => c.id === port.id);
    if (channel) channel.rule = rule;
  }
}
// The sensor supplies the zone. Moving or duplicating it must never leave a stale room ID behind.
export const zoneStateId = (target: string, roomId: string) => target + '/room/' + roomId;
export const ventilationLevels = ['Bieg 1', 'Bieg 2', 'Bieg 3'];
export function climateCommands(control: string) {
  return ['Komfort', 'Eco', ...(control === 'Wentylacja' ? ventilationLevels : setpoints)];
}
export function measurementFunctions(p: Project) {
  return [
    ...homePorts(p).filter(port => canWrite(port) && port.device.kind !== 'valve').map(port => ({
      target: port.id, title: port.label, actions: port.field.commands!, device: port.device,
    })),
    ...p.rooms.flatMap(r => r.circuits.filter(c => canCommand(c) && c.kind === 'Klimat' && c.control !== 'Do ustalenia')
      .map(c => ({target:c.id, title:zoneName(r) + ' · ' + c.name, actions:climateCommands(c.control), device:undefined}))),
  ];
}

export function coverage(d:HomeDevice, room?:string) {
  if (!d.zones?.length) return room ? [room] : d.roomIds;
  return d.zones.filter(z=>!room || z.rooms.includes(room)).flatMap(z=>z.rooms);
}
export function zoneLabel(p:Project,d:HomeDevice,room?:string) {
  const ids = coverage(d,room);
  const name = room ? d.zones?.find(z=>z.rooms.includes(room))?.name : d.kind==='ac' ? 'Jednostka' : 'Cała centrala';
  return [name,p.rooms.filter(r=>ids.includes(r.id)).map(zoneName).join(', ') || 'Brak przypisanych pomieszczeń'].filter(Boolean).join(' · ');
}

export function readingCommand(p: Project, port: ReadingPort): MeasurementCommand | undefined {
  const rule = port.channel.rule;
  if (!rule) return;
  if (!rule.command) {
    if (p.scenes.some(s => s.id === rule.sceneId)) return {target:rule.sceneId, action:'Uruchom scenę'};
    return;
  }
  if (!port.measurement || rule.sceneId) return;
  const command = rule.command;
  const output = measurementFunctions(p).find(item => item.target === command.target);
  if (!output?.actions.includes(command.action)) return;
  if (command.scope && (command.scope !== 'room' || command.action !== 'Przewietrzanie' || !port.roomId)) return;
  if (command.action==='Przewietrzanie' && output.device?.zones?.length &&
      (!coverage(output.device, command.scope==='room' ? port.roomId : undefined).length ||
       (command.scope==='room' && output.device.details?.distribution==='Jednostrefowa'))) return;
  return command;
}

export function readingDestination(p: Project, port: ReadingPort) {
  const rule = port.channel.rule;
  const command = rule?.command;
  if (!command) return p.scenes.find(s => s.id === rule?.sceneId)?.name || 'Wybierz funkcję lub scenę';
  const output = measurementFunctions(p).find(item => item.target === command.target);
  if (!output || !readingCommand(p, port)) return 'Wybierz funkcję lub scenę';
  if (command.action === 'Przewietrzanie') {
    const scope = output.device?.zones?.length ? zoneLabel(p,output.device,command.scope==='room'?port.roomId:undefined) : command.scope === 'room' ? 'Strefa czujnika · ' + port.place + ' (wymaga sterowania strefowego)' : 'Cała centrala';
    return [output.title, command.action + ' · ' + output.device!.boostMinutes + ' min', scope].join(' · ');
  }
  return output.title + ' · ' + command.action;
}

// An explicit shortcut in the editor can set up the first write channel.
// Never change read-only or excluded channels, or pick between several systems.
export function setupBoost(p: Project, port: ReadingPort, rule: ReadingRule) {
  const point = p.points.find(pt => pt.id === port.ownerId);
  if (!port.measurement || !point?.detector || !supportsClimateReadings(point.detector.kind) || rule.sceneId || rule.command) return;
  const systems = p.homeDevices?.filter(d => d.kind === 'ventilation') ?? [];
  if (systems.length > 1 || (!systems.length && (p.homeDevices?.length ?? 0) >= 250)) return;
  const system = systems[0] ?? addHomeDevice(p,'ventilation');
  const mode = system.channels.find(c => c.key === 'mode');
  if (mode?.access !== 'pending') return;
  mode.access = 'write';
  setReadingRule(p,port,{...rule,command:{target:mode.id, action:'Przewietrzanie'}});
}

export function measurementText(p: Project, port: ReadingPort) {
  const rule = port.channel.rule;
  return rule ? ruleText(port, p) + ' → ' + readingDestination(p, port)
    : 'Odczyt · ' + port.field.unit;
}
export function defaultRule(port: Reading, sceneId: string): ReadingRule {
  return { direction: 'above', threshold: port.field.initial!, hysteresis: port.field.delta!, hold: 0,
    sceneId, clear: 'keep' };
}
export function ruleText(port: Reading, project?: Project) {
  const rule = port.channel.rule;
  if (!rule) return '';
  const boost = rule.command?.action === 'Przewietrzanie' || project?.scenes.find(s => s.id === rule.sceneId)?.actions.some(a => a.action === 'Przewietrzanie');
  const sign = rule.direction === 'above' ? '≥' : '≤';
  const unit = port.field.unit === '0 / 1' ? '' : ' ' + port.field.unit;
  return [port.field.name + ' ' + sign + ' ' + rule.threshold + unit,
    rule.hysteresis ? 'histereza ' + rule.hysteresis + unit : '',
    rule.hold ? 'przez ' + rule.hold + ' s' : 'bez zwłoki',
    boost ? 'powrót po czasie i ustaniu warunku' : rule.clear === 'restore' ? 'po ustaniu przywróć poprzednie nastawy' : 'po ustaniu bez zmiany'].filter(Boolean).join(' · ');
}
export function detachHomeReferences(p: Project, removed: Set<string>) {
  for (const pt of p.points) {
    for (const rule of [pt.detector?.humidity, pt.detector?.temp]) {
      if (rule && removed.has(rule.sceneId)) rule.sceneId = '';
      if (rule?.command && removed.has(rule.command.target)) delete rule.command;
    }
  }
  for (const d of p.homeDevices ?? []) {
    if (d.locationRoomId && removed.has(d.locationRoomId)) {
      d.locationRoomId = null;
      delete d.placement;
    }
    d.roomIds = d.roomIds.filter(id => !removed.has(id));
    d.circuitIds = d.circuitIds.filter(id => !removed.has(id));
    if (removed.has(d.sourceId)) d.sourceId = '';
    for (const channel of d.channels) {
      if (channel.rule && removed.has(channel.rule.sceneId)) channel.rule.sceneId = '';
    }
  }
}

export function portInUse(p: Project, id: string) {
  return p.points.some(pt => pt.bindings.some(b => [...commandsOf(b), ...commandsOf(b.hold)].some(cmd => cmd.target === id))
      || pt.detector?.rules.some(rule => rule.actions.some(a => a.target === id))
      || pt.detector?.humidity?.command?.target === id || pt.detector?.temp?.command?.target === id)
    || p.scenes.some(s => s.actions.some(a => a.target === id));
}

export function homeQuestions(p: Project, d: HomeDevice) {
  const questions: string[] = [];
  if (d.zones?.some(z=>!z.rooms.length || !z.name.trim())) questions.push('nazwij strefy i przypisz do nich pomieszczenia');
  if (isIntegration(d)) {
    if (!d.name.trim()) questions.push('nazwa integracji');
  } else {
    if (!d.roomIds.length) questions.push('wybierz obsługiwane strefy');
    if (!d.name.trim() || !homeLocation(p,d).trim()) questions.push('nazwa i lokalizacja');
  }
  if (d.kind === 'tablet') {
    if (!tabletScope(d)) questions.push('wybierz funkcje dostępne na tablecie');
    return questions;
  }
  if (isNetwork(d)) {
    if (!d.notes.trim()) questions.push('określ zakres integracji sieci');
    for (const ap of d.accessPoints ?? []) if (!ap.placement) questions.push(ap.code + ' · wskaż punkt dostępowy na rzucie');
    return questions;
  }
  for (const camera of d.cameras ?? []) if (!camera.placement) questions.push(camera.code + ' · wskaż kamerę na rzucie');
  if (!d.manufacturer.trim() || !d.model.trim() || d.connection === connectionOptions[0]) questions.push('producent, model i interfejs');
  if (!['KNX', connectionOptions[0]].includes(d.connection) && !d.gateway.trim()) questions.push('bramka lub sposób połączenia');
  const spec = homeCatalog[d.kind];
  const pending = d.channels.filter(c => c.access === 'pending');
  if (pending.length) questions.push('potwierdź funkcje – ' + pending.map(c => spec.channels[c.key].name).join(', '));
  if (d.channels.every(c => c.access === 'off')) questions.push('wybierz funkcje urządzenia');
  if (d.channels.some(c => c.rule && !p.scenes.some(s => s.id === c.rule!.sceneId))) questions.push('przypisz scenę do warunku');
  if (d.kind === 'valve') {
    if (!d.restart.trim()) questions.push('ustal z inwestorem sposób ponownego otwarcia');
    if (!d.channels.some(c => c.key === 'closed' && c.access === 'read')) questions.push('potwierdzenie zamknięcia zaworu');
  }
  if (d.kind === 'weather' && !d.limits.trim()) questions.push('ochrona osłon i reakcja na brak pomiaru');
  if (['charger','storage'].includes(d.kind) && (!d.sourceId || !d.priority)) questions.push('źródło pomiaru i priorytet energii');
  return questions;
}

export function homeDetails(p: Project, d: HomeDevice) {
  const fields: {label: string; value: string}[] = [];
  const add = (label: string, value: string) => {if (value) fields.push({label, value})};
  const ports = homePorts(p);
  if (isIntegration(d)) add('Zakres', integrationScope);
  if (projectWide(d)) {
    add('Poziom', 'Cały projekt');
    add('Informacja o lokalizacji', d.location);
  } else {
    add('Lokalizacja', homeLocation(p,d) || (isIntegration(d) ? '' : 'Do ustalenia'));
    if (d.placement) add('Rzut', `${d.code} · str. ${d.placement.page}`);
    add('Strefy', p.rooms.filter(r => d.roomIds.includes(r.id)).map(zoneName).join(', ') || (isIntegration(d) ? '' : 'Do ustalenia'));
  }
  if (d.kind==='ac') {
    add('Jednostka',describeFields(acFields,d.details).join(' · '));
    add('Tryby',ports.find(v=>v.device.id===d.id && v.channel.key==='mode')?.field.commands?.join(', ') ?? '');
  }
  if (d.kind==='ventilation') add('Centrala',d.details?.distribution||'');
  for (const zone of d.zones??[]) add(zone.name || 'Strefa',p.rooms.filter(r=>zone.rooms.includes(r.id)).map(zoneName).join(', ') || 'Bez pomieszczeń');
  if (d.kind === 'tablet') {
    add('Funkcje na tablecie', tabletScope(d) || 'Do ustalenia');
    add('Tablet', [d.manufacturer, d.model].filter(Boolean).join(' · '));
    add('Połączenie z siecią', d.connection);
    add('Aplikacja lub serwer wizualizacji', d.gateway);
    add('Uwagi', d.notes);
    return fields;
  }
  add(isIntegration(d) ? 'System zewnętrzny' : 'Urządzenie', [d.manufacturer, d.model].filter(Boolean).join(' · ') || 'Do ustalenia');
  if (!isNetwork(d)) add('Interfejs i bramka', [d.connection, d.gateway].filter(Boolean).join(' · '));
  for (const ap of d.accessPoints ?? []) {
    add(ap.code, [ap.name || 'Punkt dostępowy', accessPointLocation(p, ap), ap.model, ap.notes].filter(Boolean).join(' · '));
  }
  for (const camera of d.cameras ?? []) {
    add(camera.code, [camera.name || 'Kamera', accessPointLocation(p, camera), 'kierunek ' + camera.direction + '°',
      'kąt widzenia ' + camera.fov + '°', camera.model, camera.notes, ...describeFields(cameraFields,camera.details)].filter(Boolean).join(' · '));
  }
  if (d.cameras?.length) add('Pola widzenia', '0° oznacza górę rzutu, 90° prawo. Długość sektora jest umowna, bez uwzględnienia przeszkód.');
  add('Powiązane obwody', p.rooms.flatMap(r => r.circuits.filter(c => d.circuitIds.includes(c.id)).map(c => zoneName(r) + ' · ' + c.name)).join(', '));
  add('Źródło pomiaru', ports.find(port => port.id === d.sourceId)?.label ?? '');
  add('Priorytet energii', d.priority);
  if (d.kind === 'ventilation') add('Przewietrzanie', d.boostMinutes + ' min · powrót po ustaniu warunku, jeśli nie zmieniono trybu ręcznie');
  add('Harmonogram', d.schedule);
  add('Blokady i brak odczytu', d.limits);
  add('Ponowne otwarcie', d.restart);
  add('Uwagi', d.notes);
  return fields;
}
export function homeFunctionDescription(p: Project, port: HomePort) {
  const { field, channel } = port;
  return [accessNames[channel.access], field.unit,
    canWrite(port) && field.commands?.join(', '),
    channel.rule && ruleText(port, p) + ' → ' + (p.scenes.find(s => s.id === channel.rule!.sceneId)?.name || 'Wybierz scenę'),
  ].filter(Boolean).join(' · ');
}
