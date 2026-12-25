import { daliWarnings, groupOf, isDali, lampKey, lightState } from './dali';
import { canCommand, equipment, socketTypes, inAutomation } from './installation';
import { roomFloor, roomLabels, samePlan } from './floors';
import type { Binding, Category, Circuit, Project, Room, Scene } from './model';
import { detectorRuleLabel, pauseClimate, restoreClimate, lockShades, unlockShades } from './detector-config';
import { coverage, isRoomSensor, mountingRoom, readingPorts, readingCommand, climateCommands, ventilationLevels, canWrite, deviceAction, homeName, homePort, homePorts, homeQuestions, legacyLabel } from './home-devices';
import { commandsOf } from './key-commands';
import { frameConflicts } from './sensor-layout';
import { sceneRoomIds } from './scene-rooms';
import { hasSetpoint, isExteriorHeating, isRoofWindow, setpointMin, setpointMax, temperatureDown, temperatureUp } from './circuit-catalog';

import { actionDescription, allowsSlats, awningPosition, blindPosition, hasShadePosition, isBlind, positionCommand, shadePosition, tiltOnly, lightsOff, lightsOn, maxSeconds, scheduleLight, type LightQueue, type SceneSettings } from './scene-timing';

export type Command = Pick<Binding, 'target' | 'action'> & SceneSettings;
export const isDimmable = (c: Circuit) => c.kind === 'Oświetlenie' && ['Ściemnianie', 'DALI', 'RGBW'].includes(c.control);
export const findCircuit = (p: Project, id: string) => p.rooms.flatMap(r => r.circuits).find(c => c.id === id);
const percentage = /^(100|[1-9]?\d)%$/;
const temperature = /^(\d+(?:\.\d+)?)°C$/;

// These are brief/simulation commands; compatibility is confirmed for the selected device.
const gateActions = {
  'Brama wjazdowa': ['Otwórz', 'Zamknij', 'Stop'], 'Brama garażowa': ['Otwórz', 'Zamknij', 'Stop'],
};
const wicketPulse = 'Otwórz furtkę (impuls)';
const integrationActions: Partial<Record<Category, Record<string, string[]>>> = {
  'Muzyka i kino': {
    'Audio / multiroom': ['Odtwórz', 'Pauza', 'Wycisz'],
    Telewizor: ['Włącz', 'Wyłącz'], Projektor: ['Włącz', 'Wyłącz'], Amplituner: ['Włącz', 'Wyłącz', 'Wycisz'],
    'Ekran projekcyjny': ['Wysuń ekran', 'Schowaj ekran', 'Stop'],
  },
  'Ochrona i dostęp': {
    Alarm: ['Uzbrój', 'Rozbrój'],
    ...gateActions,
    Furtka: ['Zwolnij elektrozaczep'],
  },
  Zewnętrzne: { ...gateActions, Furtka: [wicketPulse] },
  'Energia i ładowanie': {
    'Ładowarka samochodu': ['Rozpocznij ładowanie', 'Zatrzymaj ładowanie'],
    Floorbox: ['Włącz', 'Wyłącz'], 'Gniazdo blatowe': ['Włącz', 'Wyłącz'], 'Gniazdo sterowane': ['Włącz', 'Wyłącz'],
  },
  'Ogród i woda': {
    Nawadnianie: ['Włącz', 'Wyłącz'], 'Zawór wody': ['Otwórz', 'Zamknij'], Pompa: ['Włącz', 'Wyłącz'],
    'Robot koszący': ['Rozpocznij koszenie', 'Wróć do stacji'],
  },
};
const integrationStates: Record<string, string> = {
  [wicketPulse]: 'Wysłano impuls otwarcia',
  Odtwórz: 'Odtwarzanie', Pauza: 'Wstrzymane', Wycisz: 'Wyciszone',
  'Wysuń ekran': 'Ekran wysunięty', 'Schowaj ekran': 'Ekran schowany',
  Uzbrój: 'Uzbrojone', Rozbrój: 'Rozbrojone', 'Zwolnij elektrozaczep': 'Wysłano impuls otwarcia',
  'Rozpocznij ładowanie': 'Ładowanie', 'Zatrzymaj ładowanie': 'Ładowanie zatrzymane',
  'Rozpocznij koszenie': 'Koszenie', 'Wróć do stacji': 'Powrót do stacji',
};

function integrationCommands(c: Circuit): string[] {
  if (c.control === 'Przejście' && canCommand(c)) return ['Zwolnij elektrozaczep'];
  if (['Pompa wody','Pompa ścieków','Uzdatnianie wody','Stacja ładowania kosiarki'].includes(c.control)) return ['Włącz','Wyłącz'];
  const group = Object.hasOwn(integrationActions, c.kind) ? integrationActions[c.kind] : undefined;
  return group && Object.hasOwn(group, c.control) ? group[c.control] : [];
}

const isSwitch = (c: Circuit) => c.kind === 'Oświetlenie' || isExteriorHeating(c) ||
  (c.kind === 'Energia i ładowanie' && (equipment.includes(c.control) || socketTypes.slice(0,3).includes(c.control))) ||
  (c.kind === 'Pozostałe' && c.control === 'Gniazdo sterowane');

export function initialStateOptions(c: Circuit): string[] {
  if (!canCommand(c) || c.control === 'Do ustalenia') return [];
  if (c.kind === 'Osłony') return ['Otwarte', 'Zamknięte'];
  if (c.kind === 'Klimat') return hasSetpoint(c) || c.control === 'Wentylacja' ? climateCommands(c.control) : ['Komfort', 'Eco'];
  if (isSwitch(c)) return ['Wyłączone', 'Włączone', ...(isDimmable(c) ? ['10%', '20%', '50%', '100%'] : [])];
  const states: Record<string, string> = { ...integrationStates, Włącz: 'Włączone', Wyłącz: 'Wyłączone', Otwórz: 'Otwarte', Zamknij: 'Zamknięte' };
  return [...new Set(integrationCommands(c).filter(a => a !== 'Zwolnij elektrozaczep' && a !== wicketPulse).map(a => states[a]).filter(Boolean))];
}

export function actionOptions(p: Project, target: string, scene = false, detector = false): string[] {
  if (p.scenes.some(s => s.id === target)) return ['Uruchom scenę', 'Do ustalenia'];
  const port = homePort(p, target);
  if (port && canWrite(port)) return [...port.field.commands!, 'Do ustalenia'];
  const c = findCircuit(p, target);
  return circuitActions(c, scene, detector);
}

function circuitActions(c: Circuit | undefined, scene: boolean, detector: boolean): string[] {
  if (!c || !canCommand(c) || c.control === 'Do ustalenia') return ['Do ustalenia'];
  let values: string[] = [];
  if (isSwitch(c)) {
    values = ['Włącz', 'Wyłącz'];
    if (!scene && !detector) values.unshift('Włącz / wyłącz');
    if (isDimmable(c)) values.push(...Array.from({ length: 11 }, (_, i) => `${i * 10}%`), ...(!scene && !detector ? ['Rozjaśnij', 'Przyciemnij', 'Ściemnianie'] : []));
  } else if (c.kind === 'Osłony') values = scene || detector
    ? ['Otwórz', 'Zamknij', 'Stop']
    : ['Otwórz / stop', 'Zamknij / stop', 'Stop'];
  else if (c.kind === 'Klimat') {
    values = climateCommands(c.control);
    if (!scene && !detector && hasSetpoint(c)) values.splice(2, 0, temperatureUp, temperatureDown);
  }
  else values = integrationCommands(c);
  if (scene && hasShadePosition(c)) {
    if (isBlind(c)) values.push(tiltOnly);
    values.push(...Array.from({length: 9}, (_, i) => positionCommand(10 * (i + 1), c.control === 'Markiza')));
  }
  if (detector && c.kind === 'Klimat' && c.control !== 'Wentylacja') values.push(pauseClimate, restoreClimate);
  if (detector && c.kind === 'Osłony') values.push(lockShades, unlockShades);
  return [...values, 'Do ustalenia'];
}

// Existing bindings retain their original semantics until the designer replaces them.
export const legacyShadeKeys = new Map([
  ['Otwórz', 'Tylko otwieranie'],
  ['Zamknij', 'Tylko zamykanie'],
  ['Otwórz / zamknij', 'Zmiana kierunku'],
]);

export const MAX_SCENE_ACTIONS = 100;
export const canReceiveScene = (c: Circuit) => circuitActions(c, true, false).length > 1;

export function availableSceneCircuits(room: Room, scene: Scene) {
  const used = new Set(scene.actions.map(a => a.target));
  return room.circuits.filter(c => !used.has(c.id) && canReceiveScene(c));
}

export function actionProblem(p: Project, command: Command, detector = false, scene = false): string | undefined {
  if (!command.target) return 'Wybierz obwód lub scenę';
  if (command.slatAngle !== undefined || command.action === tiltOnly) {
    const angle = command.slatAngle;
    if (!isBlind(findCircuit(p, command.target)) || !allowsSlats(command.action)) return 'Kąt lameli wymaga opuszczonej żaluzji';
    if (angle === undefined || !Number.isInteger(angle) || angle < 0 || angle > 90) return 'Ustaw kąt lameli od 0° do 90°';
    if (command.delaySeconds || command.offAfterSeconds) return 'Sprawdź czasy oświetlenia';
    if (command.action === tiltOnly) return;
  }
  if (p.scenes.some(s => s.id === command.target)) return command.action === 'Uruchom scenę' ? undefined : 'Scena wymaga polecenia „Uruchom scenę”';
  const port = homePort(p, command.target);
  if (port) {
    if (!canWrite(port)) return 'Funkcja urządzenia nie jest przeznaczona do sterowania';
    if (!port.field.commands!.includes(command.action)) return 'Wybierz polecenie urządzenia';
    return;
  }
  const c = findCircuit(p, command.target);
  if (!c || !canCommand(c)) return 'Brak wskazanego obwodu';
  if (groupOf(c)?.length===0) return 'Grupa DALI nie ma opraw';
  if (command.action === 'Do ustalenia' || !command.action) return 'Ustal działanie';
  if (c.control === 'Do ustalenia') return 'Ustal rodzaj sterowania obwodem';
  if (command.delaySeconds || command.offAfterSeconds) {
    if (c.kind !== 'Oświetlenie' || !(lightsOn(command.action) || lightsOff(command.action)) ||
        (command.offAfterSeconds && !lightsOn(command.action)) ||
        [command.delaySeconds, command.offAfterSeconds].some(t => t != null && (!Number.isInteger(t) || t < 0 || t > maxSeconds)))
      return 'Sprawdź czasy oświetlenia';
  }
  if (!scene && !detector && c.kind === 'Osłony' && legacyShadeKeys.has(command.action)) return;
  if (hasShadePosition(c) && shadePosition(command.action, c.control === 'Markiza') !== undefined) return;
  if (isDimmable(c) && percentage.test(command.action)) return;
  const t = command.action.match(temperature);
  if (c.kind === 'Klimat' && c.control !== 'Wentylacja' && t && Number(t[1]) >= setpointMin && Number(t[1]) <= setpointMax) return;
  if (!circuitActions(c, scene, detector).includes(command.action)) return 'Działanie nie pasuje do rodzaju obwodu';
}

export const sceneIdeas = [
  { name: 'Kino', icon: 'Clapperboard', description: 'Przygaszone światło i zamknięte osłony.' },
  { name: 'Wieczór', icon: 'Sunset', description: 'Nastrojowe oświetlenie i spokojny wieczór.' },
  { name: 'Noc', icon: 'Moon', description: 'Delikatne światło na drogę i cisza.' },
  { name: 'Wyjście', icon: 'LogOut', description: 'Wyłączenie wybranych świateł.' },
  { name: 'Poranek', icon: 'Sunrise', description: 'Jasne wnętrze na początek dnia.' },
  { name: 'Relax', icon: 'Armchair', description: 'Przyjemne światło do odpoczynku.' },
  { name: 'Goście', icon: 'Users', description: 'Światło gotowe na spotkanie z bliskimi.' },
  { name: 'Wakacje', icon: 'Plane', description: 'Wybrane światła wyłączone na czas wyjazdu.' },
  { name: 'Kolacja', icon: 'Utensils', description: 'Przyjemne oświetlenie do wspólnego posiłku.' },
  { name: 'Powrót', icon: 'House', description: 'Wybrane światła włączone na powrót do domu.' },
  { name: 'Sprzątanie', icon: 'Sparkles', description: 'Jasne oświetlenie ułatwiające sprzątanie.' },
];

// Match older projects without renaming saved scenes or changing their assignments.
export const sceneIdeaName = (name: string) => name === 'Relaks' ? 'Relax' : name === 'Urlop' ? 'Wakacje' : name;

/** Templates are explicit suggestions on existing receivers, never new hardware. */
export function suggestedScene(room: Room, name: string, icon: string): Scene {
  const preset = sceneIdeaName(name);
  const known = sceneIdeas.some(idea => idea.name === preset);
  const includeShades = ['Kino', 'Wieczór', 'Noc', 'Poranek', 'Relax'].includes(preset);
  const lightsOff = ['Wyjście', 'Wakacje'].includes(preset);
  const needsLightChoice = ['Wieczór', 'Noc', 'Relax'].includes(preset) && !room.circuits.some(c => canCommand(c) && isDimmable(c));
  const actions = room.circuits.filter(c => known && !groupOf(c) && canCommand(c) && (c.kind === 'Oświetlenie' || (c.kind === 'Osłony' && !isRoofWindow(c) && c.control !== 'Okno z napędem' && includeShades))).map(c => {
    let action = 'Do ustalenia';
    if (c.control !== 'Do ustalenia') {
      if (c.kind === 'Osłony') action = preset === 'Poranek' ? 'Otwórz' : 'Zamknij';
      if (c.kind === 'Oświetlenie') {
        if (lightsOff) action = 'Wyłącz';
        else if (preset === 'Poranek' || preset === 'Powrót') action = 'Włącz';
        else if (preset === 'Sprzątanie') action = isDimmable(c) ? '100%' : 'Włącz';
        else if (isDimmable(c)) action = preset === 'Noc' ? '10%' : preset === 'Kino' ? '20%' : preset === 'Goście' ? '80%' : '50%';
        else if (!needsLightChoice) action = ['Goście', 'Kolacja'].includes(preset) ? 'Włącz' : 'Wyłącz';
      }
    }
    return { id: crypto.randomUUID(), target: c.id, action };
  });
  return { id: crypto.randomUUID(), name: preset, icon, roomId: room.id, roomIds: [room.id], area: 'Dom', priority: 'Konieczne', triggers: [], exception: false, notes: '', actions };
}

/** Resolve one gesture before applying any effects. Identical assignments run once.
 * A contradictory receiver stays unchanged. Other receivers can still be previewed. */
export function resolveKeyCommands(p: Project, commands: Command[]) {
  const leaf = new Map<string, Command>();
  const conflicts = new Map<string,string>();
  const warnings = new Set<string>();
  const scenes = new Map(p.scenes.map(s => [s.id,s]));
  const visited = new Set<string>();
  let budget = 1000;
  const visit = (cmd: Command, path: Set<string>) => {
    if (--budget < 0) { warnings.add('Przekroczono limit złożoności sceny'); return; }
    const problem = actionProblem(p, cmd, false, !!path.size);
    if (problem) { warnings.add(problem); return; }
    const scene = scenes.get(cmd.target);
    if (scene) {
      if (path.has(scene.id)) { warnings.add(`Zapętlenie sceny: ${scene.name}`); return; }
      if (visited.has(scene.id)) return;
      visited.add(scene.id);
      if (!scene.actions.length) warnings.add(`${scene.name}: brak działań`);
      const next = new Set([...path, scene.id]);
      for (const child of scene.actions) visit(child, next);
      return;
    }
    const before = leaf.get(cmd.target);
    if (before && actionDescription(before) !== actionDescription(cmd)) {
      const room = p.rooms.find(r => r.circuits.some(c => c.id === cmd.target));
      const name = homePort(p,cmd.target)?.label || [room?.name, findCircuit(p,cmd.target)?.name].filter(Boolean).join(' · ');
      const warning = `${name} — sprzeczne polecenia „${actionDescription(before)}” i „${actionDescription(cmd)}”. W symulacji ten cel pozostanie bez zmian.`;
      conflicts.set(cmd.target,warning);
      warnings.add(warning);
    } else leaf.set(cmd.target,cmd);
  };
  commands.forEach(cmd => visit(cmd,new Set()));
  // A group and a whole circuit (or two groups) can point at the very same lamp.
  const addressed=new Map<string,Command>();
  for (const cmd of leaf.values()) {
    const group=findCircuit(p,cmd.target);
    for (const m of groupOf(group) ?? []) {
      const key=lampKey(m);
      for (const other of [leaf.get(m.target),addressed.get(key)]) {
        if (!other || actionDescription(cmd)===actionDescription(other)) continue;
        const warning='DALI · '+(findCircuit(p,m.target)?.name??'Oprawa')+' #'+(m.pin+1)+
          ' — sprzeczne polecenia dla „'+findCircuit(p,other.target)?.name+'” i „'+group?.name+'”. Rozdziel działania.';
        if (!conflicts.has(cmd.target) || !conflicts.has(other.target)) warnings.add(warning);
        conflicts.set(cmd.target,warning);
        conflicts.set(other.target,warning);
      }
      addressed.set(key,cmd);
    }
  }
  return { commands: budget < 0 ? [] : [...leaf.values()].filter(c => !conflicts.has(c.target)), warnings: [...warnings], conflicts: [...conflicts.values()] };
}

export type SimState = Record<string, string>;
export interface Simulation extends LightQueue { values: SimState; warnings: string[]; changed: string[] }
/** Simulation is a pure interpreter: it cannot save, contact hardware or alter the project. */
export function simulate(p: Project, command: Command | Command[], previous: SimState = {}, queue?: LightQueue): Simulation {
  const result: Simulation = { values: { ...previous }, warnings: [], changed: [] };
  if (queue?.scheduled) result.scheduled = [...queue.scheduled];
  let remaining = 1000;
  const apply = (cmd: Command, path: Set<string>) => {
    if (--remaining < 0) { if (remaining === -1) result.warnings.push('Przekroczono limit złożoności sceny'); return; }
    const problem = actionProblem(p, cmd, false, path.size > 0);
    if (problem) { result.warnings.push(problem); return; }
    const scene = p.scenes.find(s => s.id === cmd.target);
    if (scene) {
      if (path.has(scene.id)) { result.warnings.push(`Zapętlenie sceny: ${scene.name}`); return; }
      if (!scene.actions.length) result.warnings.push(`${scene.name}: brak działań`);
      scene.actions.forEach(a => apply(a, new Set([...path, scene.id])));
      return;
    }
    const port = homePort(p, cmd.target);
    if (port) {
      result.values[cmd.target] = deviceAction(port, cmd.action);
      result.changed.push(cmd.target);
      return;
    }
    const c = findCircuit(p, cmd.target)!;
    const previousValue=result.values[c.id];
    const prev = isDali(c) ? previousValue?.split(' · ')[0] : previousValue;
    let value: string | undefined;
    switch (cmd.action) {
      case 'Wyłącz': value = 'Wyłączone'; break;
      case 'Włącz': value = 'Włączone'; break;
      case 'Włącz / wyłącz':
        if (!prev) result.warnings.push(`${c.name}: stan początkowy nieznany — najpierw wybierz Włącz lub Wyłącz`);
        else value = prev === 'Wyłączone' || prev === '0%' ? 'Włączone' : 'Wyłączone';
        break;
      case 'Otwórz': value = 'Otwarte'; break;
      case 'Zamknij': value = 'Zamknięte'; break;
      case 'Otwórz / stop': case 'Zamknij / stop': {
        const direction = cmd.action === 'Otwórz / stop' ? 'Otwieranie' : 'Zamykanie';
        value = prev?.split(' · Lamele ')[0] === direction ? 'Zatrzymane · pozycja nieznana' : direction;
        break;
      }
      case 'Otwórz / zamknij':
        if (!prev || !['Otwarte', 'Zamknięte'].includes(prev.split(' · Lamele ')[0])) result.warnings.push(`${c.name}: ustal pozycję początkową`);
        else value = prev === 'Otwarte' ? 'Zamknięte' : 'Otwarte';
        break;
      case 'Stop': result.warnings.push(`${c.name}: Stop — końcowa pozycja wymaga informacji z napędu`); value = 'Zatrzymane · pozycja nieznana'; break;
      case 'Komfort': case 'Eco': value = cmd.action; break;
      case temperatureUp: case temperatureDown: {
        const current = Number(prev?.match(temperature)?.[1]);
        const next = current + (cmd.action === temperatureUp ? 1 : -1);
        if (!Number.isFinite(current) || current < setpointMin || current > setpointMax)
          result.warnings.push(`${c.name} — wybierz początkową temperaturę zadaną i powtórz próbę.`);
        else if (next < setpointMin || next > setpointMax)
          result.warnings.push(`${c.name} — zmiana o 1°C przekroczyłaby zakres ${setpointMin}–${setpointMax}°C.`);
        else value = next + '°C';
        break;
      }
      case 'Rozjaśnij': case 'Przyciemnij': {
        const level = prev === 'Wyłączone' ? 0 : prev?.match(percentage) ? parseInt(prev) : undefined;
        if (level === undefined) result.warnings.push(`${c.name}: ustal początkową jasność`);
        else value = `${Math.max(0, Math.min(100, level + (cmd.action === 'Rozjaśnij' ? 10 : -10)))}%`;
        break;
      }
      case 'Ściemnianie': result.warnings.push(`${c.name}: ustal kierunek lub docelowy poziom ściemniania`); break;
      default: value = integrationStates[cmd.action]; if (percentage.test(cmd.action) || temperature.test(cmd.action) || ventilationLevels.includes(cmd.action)) value = cmd.action;
    }
    const position = blindPosition(cmd.action);
    if (position !== undefined) value = position === '0' ? 'Otwarte' : position === '100' ? 'Zamknięte' : `Zamknięcie ${position}%`;
    const extension = awningPosition(cmd.action);
    if (extension !== undefined) value = 'Wysunięcie ' + extension + '%';
    if (cmd.slatAngle !== undefined) {
      if (cmd.action === tiltOnly) {
        if (prev === 'Otwarte') {
          result.warnings.push(c.name + ': całkowicie podniesiona żaluzja wymaga najpierw opuszczenia');
          return;
        }
        value = prev?.split(' · Lamele ')[0] || 'Wysokość bez zmian';
      }
      value += ' · Lamele ' + cmd.slatAngle + '°';
    }
    if (value !== undefined) {
      if (c.kind === 'Oświetlenie') {
        value=lightState(c,value,cmd.look,previousValue);
        scheduleLight(result, c.id, value, cmd, previousValue);
        if (cmd.delaySeconds || cmd.look?.fade) return;
      }
      result.values[c.id] = value;
      result.changed.push(c.id);
    }
  };
  if (Array.isArray(command) || p.scenes.some(s => s.id===command.target && s.actions.some(a=>groupOf(findCircuit(p,a.target))))) {
    const resolved = resolveKeyCommands(p, Array.isArray(command) ? command : [command]);
    result.warnings.push(...resolved.warnings);
    resolved.commands.forEach(cmd => apply(cmd, new Set()));
  } else apply(command, new Set());
  result.warnings = [...new Set(result.warnings)];
  result.changed = [...new Set(result.changed)];
  return result;
}

export function hasRoomFunction(p:Project,room:Room) {
  return !!room.circuits.length || p.points.some(pt=>pt.roomId===room.id && pt.detector)
    || !!p.homeDevices?.some(d=>coverage(d).includes(room.id) || (isRoomSensor(d.kind) && mountingRoom(p,d)?.id===room.id));
}

export interface ReviewItem { label: string; step: number; roomId?: string; pointId?: string; sceneId?: string; circuitId?: string; homeId?: string; openScenes?: boolean }
export function reviewItems(p: Project): ReviewItem[] {
  const rows: ReviewItem[] = daliWarnings(p).map(issue=>({...issue,step:1}));
  const labels = roomLabels(p);
  const roomLabel = (room: Room) => labels.get(room.id) || room.name;
  const add = (label: string, step: number, context: Partial<ReviewItem> = {}) => rows.push({ label, step, ...context });
  if (!p.rooms.length) add('Dodaj pomieszczenie', 0);
  if (!p.date) add('Termin uruchomienia', 0);
  if (p.budget === 'Do ustalenia') add('Budżet automatyki', 0);
  const ports = homePorts(p);
  const readings = readingPorts(p);
  for (const device of p.homeDevices ?? []) {
    const plan = isRoomSensor(device.kind) && roomFloor(p,mountingRoom(p,device))?.plan;
    if (plan && !samePlan(device.placement,plan)) add(homeName(device) + ' · wskaż na rzucie', 1, {homeId:device.id});
    for (const question of homeQuestions(p, device)) add(homeName(device) + ': ' + question, 1, { homeId: device.id });
  }
  p.rooms.forEach(r => {
    if (r.area === null) add(`${roomLabel(r)}: powierzchnia`, 0, { roomId: r.id });
    if (!hasRoomFunction(p,r)) add(`${roomLabel(r)}: zakres funkcji`, 1, { roomId: r.id });
    const names = new Set<string>();
    r.circuits.forEach(c => {
      const name = c.name.trim().toLocaleLowerCase('pl');
      const link = { roomId: r.id, circuitId: c.id };
      if (!name || names.has(name)) add(`${roomLabel(r)}: ${c.name || c.kind} — nadaj unikalną nazwę`, 1, link);
      names.add(name);
      const plan = roomFloor(p, r)?.plan;
      if (plan && !c.offPlan && !samePlan(c.placement, plan))
        add(`${roomLabel(r)}: ${c.name} — wskaż na rzucie lub wybierz „Poza rzutem”`, 1, link);
      if (!groupOf(c) && inAutomation(c) && (!c.spec.trim() || c.control === 'Do ustalenia')) add(`${roomLabel(r)}: ${c.name} — parametry / model`, 1, link);
    });
  });
  p.points.forEach(pt => {
    if (frameConflicts(pt.frame).length) add(`${pt.code} · ujednolić serię sensorów w ramce ${pt.sensor}`, 2, { pointId: pt.id });
    if (pt.height === null) add(`${pt.code}: wysokość montażu`, 2, { pointId: pt.id });
    const plan = roomFloor(p, p.rooms.find(r => r.id === pt.roomId))?.plan;
    if (plan && !samePlan(pt.placement, plan)) add(`${pt.code}: wskaż na rzucie`, 2, { pointId: pt.id });
    pt.bindings.forEach((b, i) => {
      if (b.reserved) return;
      for (const [press, label] of [[b,'klawisz'],[b.hold,'przytrzymanie']] as const) {
        const commands = commandsOf(press);
        const problems = commands.length ? resolveKeyCommands(p, commands).warnings : [];
        for (const problem of problems) if (problem) add(`${pt.code}, ${label} ${i + 1}: ${problem}`, 2, { pointId: pt.id });
      }
    });
    if (pt.detector) {
      if (pt.detector.connection === 'undecided') add(`${pt.code}: sposób podłączenia czujnika`, 2, { pointId: pt.id });
      const measures = readings.filter(port => port.measurement && port.ownerId === pt.id && port.channel.rule);
      for (const port of measures) {
        const cmd = readingCommand(p,port);
        if (!cmd) add(`${pt.code} · ${port.field.name}: przypisz funkcję lub scenę`, 2, {pointId:pt.id});
        if (cmd?.scope === 'room') add(`${pt.code} · ${port.place}: potwierdź niezależne przewietrzanie strefy`, 2, {pointId:pt.id});
      }
      if (!pt.detector.rules.length && !measures.length) add(`${pt.code}: dodaj reakcję czujnika`, 2, { pointId: pt.id });
      pt.detector.rules.forEach(rule => {
        if (!rule.actions.length) add(`${pt.code}: ${detectorRuleLabel(rule)} — brak działań`, 2, { pointId: pt.id });
        rule.actions.forEach(action => {
          const problem = actionProblem(p, action, true);
          if (problem) add(`${pt.code}: ${detectorRuleLabel(rule)} — ${problem}`, 2, { pointId: pt.id });
        });
      });
    }
  });
  p.scenes.forEach(s => {
    const context = { sceneId: s.id, roomId: sceneRoomIds(p, s)[0] };
    const invalid = s.actions.find(a => actionProblem(p, a, false, true));
    if ((!s.actions.length && !s.roomIds?.length) || invalid) add(`${s.name}: uzupełnij działania`, 1, {
      ...context, roomId: p.rooms.find(r => r.circuits.some(c => c.id === invalid?.target))?.id ?? context.roomId,
    });
    const repeated = s.actions.find((a, i) => a.target && s.actions.findIndex(b => b.target === a.target) !== i);
    if (repeated) add(`${s.name}: ten sam cel ma kilka działań`, 1, {
      ...context, roomId: p.rooms.find(r => r.circuits.some(c => c.id === repeated.target))?.id ?? context.roomId,
    });
    const actionTargets = new Set(s.actions.map(a => a.target));
    p.rooms.filter(r => s.roomIds?.includes(r.id) && !r.circuits.some(c => actionTargets.has(c.id))
      && !ports.some(port => actionTargets.has(port.id) && coverage(port.device).includes(r.id)))
      .forEach(r => add(`${s.name}: ${roomLabel(r)} — wybierz działania`, 1, { sceneId: s.id, roomId: r.id }));
    const launches = (command?: Command) => command?.target === s.id && command.action === 'Uruchom scenę';
    const assigned = p.points.some(pt => pt.bindings.some(b => [...commandsOf(b), ...commandsOf(b.hold)].some(launches))
      || pt.detector?.rules.some(rule => rule.actions.some(launches)));
    if (!s.triggers.length && !assigned && !readings.some(c => c.channel.rule?.sceneId === s.id)) add(`${s.name}: wybierz wyzwalanie lub przypisz klawisz`, 1, context);
    const warnings = simulate(p, { target: s.id, action: 'Uruchom scenę' }).warnings;
    if (warnings.some(w => w.startsWith('Zapętlenie'))) add(`${s.name}: zapętlenie scen`, 1, context);
  });
  p.integrations.filter(i => i.enabled && !i.model).forEach(i => add(`${legacyLabel(i.name)}: model i zakres integracji`, 1));
  return rows;
}
