import { commandsOf } from './key-commands';
import catalog from '../../knx-backend/app/Support/home-devices.json' with { type: 'json' };
import type { Category, Placement, Project, Room } from './model';
import { keepPosition } from './floors';

export type HomeKind = keyof typeof catalog;
export type Access = 'pending' | 'read' | 'write' | 'both' | 'off';
export type ReadingRule = {
  direction: 'above' | 'below'; threshold: number; hysteresis: number; hold: number;
  sceneId: string; clear: 'keep' | 'restore';
};
export type HomeChannel = { id: string; key: string; access: Access; rule?: ReadingRule };
export type HomeDevice = {
  id: string; code: string; kind: HomeKind; name: string; location: string; locationRoomId?: string | null;
  manufacturer: string; model: string; gateway: string; connection: string;
  roomIds: string[]; circuitIds: string[]; channels: HomeChannel[];
  placement?: Placement;
  notes: string; schedule: string; limits: string; priority: string; sourceId: string;
  boostMinutes: number; restart: string;
};
type ChannelSpec = { name: string; commands?: string[]; unit?: string; limit?: number[]; initial?: number; delta?: number };
type Spec = { title: string; icon: string; sector: string; channels: Record<string, ChannelSpec> };
export const homeCatalog: Record<HomeKind, Spec> = catalog;
export const accessNames: Record<Access,string> = {
  pending: 'Do potwierdzenia', read: 'Odczyt', write: 'Sterowanie', both: 'Odczyt i sterowanie', off: 'Poza zakresem',
};
export const connectionOptions = ['Do potwierdzenia', 'KNX', 'Modbus RTU', 'Modbus TCP', 'BACnet', 'SG Ready', 'Styk bezpotencjałowy', 'API / IP', 'Inny'];
const uuid = () => crypto.randomUUID();
export function addHomeDevice(project: Project, kind: HomeKind, room?: Room) {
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

export const homeName = (d: HomeDevice) => d.code + ' · ' + (d.name.trim() || homeCatalog[d.kind].title);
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

export function homeLocation(p: Project, d: HomeDevice) {
  const room = mountingRoom(p, d);
  if (!room) return d.location;
  return [zoneName(room), d.locationRoomId && d.location.trim()].filter(Boolean).join(' · ');
}

export function homePorts(p: Project) {
  return (p.homeDevices ?? []).flatMap(device => {
    const spec = homeCatalog[device.kind];
    return device.channels.map(channel => {
      const field = spec.channels[channel.key];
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
export function defaultRule(port: HomePort, sceneId: string): ReadingRule {
  return { direction: 'above', threshold: port.field.initial!, hysteresis: port.field.delta!, hold: 0,
    sceneId, clear: 'keep' };
}
export function ruleText(port: HomePort, project?: Project) {
  const rule = port.channel.rule;
  if (!rule) return '';
  const boost = project?.scenes.find(s => s.id === rule.sceneId)?.actions.some(a => a.action === 'Przewietrzanie');
  const sign = rule.direction === 'above' ? '≥' : '≤';
  const unit = port.field.unit === '0 / 1' ? '' : ' ' + port.field.unit;
  return [port.field.name + ' ' + sign + ' ' + rule.threshold + unit,
    rule.hysteresis ? 'histereza ' + rule.hysteresis + unit : '',
    rule.hold ? 'przez ' + rule.hold + ' s' : 'bez zwłoki',
    rule.clear === 'restore' ? 'po ustaniu przywróć poprzednie nastawy' : boost ? 'powrót po czasie i ustaniu warunku' : 'po ustaniu bez zmiany'].filter(Boolean).join(' · ');
}
export function detachHomeReferences(p: Project, removed: Set<string>) {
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
      || pt.detector?.rules.some(rule => rule.actions.some(a => a.target === id)))
    || p.scenes.some(s => s.actions.some(a => a.target === id));
}

export function homeQuestions(p: Project, d: HomeDevice) {
  const questions: string[] = [];
  if (!d.roomIds.length) questions.push('wybierz obsługiwane strefy');
  if (!d.name.trim() || !homeLocation(p,d).trim()) questions.push('nazwa i lokalizacja');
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
  add('Lokalizacja', homeLocation(p,d) || 'Do ustalenia');
  if (d.placement) add('Rzut', `${d.code} · str. ${d.placement.page}`);
  add('Strefy', p.rooms.filter(r => d.roomIds.includes(r.id)).map(zoneName).join(', ') || 'Do ustalenia');
  add('Urządzenie', [d.manufacturer, d.model].filter(Boolean).join(' · ') || 'Do ustalenia');
  add('Interfejs i bramka', [d.connection, d.gateway].filter(Boolean).join(' · '));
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
