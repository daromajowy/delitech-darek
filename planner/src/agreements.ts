import { cabinetNames, cabinetRows, circuitInfo, inAutomation, projectInfo, scopeNames, scopeOf } from './installation';
import { keyLabel, sensorLabel, isScreen } from './sensor-layout';
import { commandsOf } from './key-commands';
import { readingPorts, measurementText, pointReadings, isIntegration, legacyLabel, homeCatalog, homeDetails, homeFunctionDescription, homeName, homePorts, ruleText } from './home-devices';
import { reviewItems, type Command } from './behavior';
import { actionDescription } from './scene-timing';
import { circuitCodes } from './circuit-plan';
import { detectorConnections, detectorRuleLabel, pointIcon } from './detector-config';
import { roomFloor } from './floors';
import { categoryIcon, type Binding, type Category, type FloorPlan, type Point, type Project, type Room } from './model';
import { panelFinish } from './panel-finishes';
import { roomPalette } from './room-colors';
import { sceneRoomIds } from './scene-rooms';
import { isLsTouch, touchPages } from './touch-pages';

export interface AgreementField { menuId?: string; label: string; value: string; issueIndex?: number }
export interface AgreementGroup { menuId?: string; title: string; fields: AgreementField[]; icon?: string }
export interface AgreementEntry extends AgreementGroup { meta?: string; groups: AgreementGroup[] }
export interface AgreementSection { id: string; title: string; icon: string; empty: string; entries: AgreementEntry[] }

const pending = 'Do ustalenia';
const number = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 });
const month = new Intl.DateTimeFormat('pl-PL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
function plannedMonth(value: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? month.format(new Date(value + '-01T00:00:00Z')) : value;
}
function details(...pairs: [string, string | undefined][]): AgreementField[] {
  return pairs.flatMap(([label, value]) => value?.trim() ? [{ label, value: value.trim() }] : []);
}
const join = (...parts: (string | undefined)[]) => parts.filter(part => part?.trim()).join(' · ');
const measure = (value: number | null, unit: string) => value == null ? undefined : `${number.format(value)} ${unit}`;
type DescribeCommand = (command: Command) => string;

function commandFields(actions: Binding[], describe: DescribeCommand): AgreementField[] {
  return actions.flatMap((action, index) => details(
    [`Działanie ${index + 1}`, join(action.label, describe(action))], ['Uwagi do działania', action.notes],
  ));
}

function pointGroup(p: Project, point: Point, file: (id: string) => string, describe: DescribeCommand): AgreementGroup {
  const detector = point.detector;
  const touch = isLsTouch(point);
  const finish = point.finish ? panelFinish(point.sensor, point.finish) : undefined;
  const placement = point.placement;
  const fields = details(
    ['Urządzenie', join(point.deviceType, point.frame || point.rockers ? sensorLabel(point) : point.sensor)],
    ['Model', point.model !== point.sensor ? point.model : undefined],
    ['Wykończenie', finish && (!detector || point.finish !== pending) ? join(finish.label, finish.code) : undefined],
    ['Wysokość montażu', measure(point.height, 'cm')], ['Status', point.status], ['Uwagi', point.notes],
    ['Położenie na rzucie', placement && `${file(placement.documentId)} · str. ${placement.page} · ${number.format(placement.x * 100)}% od lewej, ${number.format(placement.y * 100)}% od góry`],
    ['Zdjęcie osprzętu', point.photoId && file(point.photoId)],
  );
  if (detector) {
    fields.push(...details(['Podłączenie', detectorConnections[detector.connection]],
      ['Pierwszeństwo ręcznego sterowania', detector.manualOverride ? 'Tak' : 'Nie']));
    for (const port of pointReadings(p, point)) {
      fields.push({label: port.field.name, value: measurementText(p,port)});
    }
    detector.rules.forEach((rule, index) => {
      fields.push({ label: `Reakcja ${index + 1}`, value: detectorRuleLabel(rule) });
      fields.push(...commandFields(rule.actions, describe));
      if (!rule.actions.length) fields.push({ label: 'Działania', value: pending });
    });
  }
  point.bindings.forEach((binding, index) => {
    const key = join(`${isScreen(point) ? 'Funkcja' : 'Klawisz'} ${keyLabel(point,index)}`, binding.label);
    for (const [press,gesture] of [[binding, key],[binding.hold, key + ' · przytrzymanie']] as const) {
      const commands = commandsOf(press);
      commands.forEach((cmd, i) => fields.push({
        label: commands.length > 1 ? gesture + ' · ' + (i + 1) + '/' + commands.length : gesture,
        value: binding.reserved ? 'Rezerwa' : describe(cmd),
      }));
    }
    fields.push(...details([key + ' · uwagi', binding.notes]));
  });
  if (touch) {
    const labels = new Map(point.bindings.map((b, i) => [b.id, join(`Funkcja ${i + 1}`, b.label)]));
    touchPages(point).forEach((page, i) => {
      const positions = page.bindingIds.map((id, slot) => `Pole ${slot + 1} — ${labels.get(id) ?? 'brak przypisanej funkcji'}`);
      fields.push({ label: `Strona ${i + 1} · ${page.name || 'Bez nazwy'}`, value: positions.join('\n') || 'Brak przypisanych pól' });
    });
  }
  return { menuId:point.id, title: join(point.code, point.name) || 'Punkt sterowania', fields, icon: point.detector ? pointIcon(point) : 'PanelTop' };
}

function assignedSceneSources(p: Project, describePoint: (point: Point) => string) {
  const sceneSources = new Map<string, AgreementField[]>();
  const addSource = (command: Command, label: string, value: string) => {
    if (command.action !== 'Uruchom scenę') return;
    const list = sceneSources.get(command.target) ?? [];
    list.push({ label, value });
    sceneSources.set(command.target, list);
  };
  for (const pt of p.points) {
    const location = describePoint(pt);
    pt.bindings.forEach((b, i) => {
      const key = join(`${isLsTouch(pt) ? 'Funkcja' : 'Klawisz'} ${i + 1}`, b.label);
      for (const cmd of commandsOf(b)) addSource(cmd, location, join(key, isLsTouch(pt) ? 'Dotknięcie' : 'Naciśnięcie'));
      for (const cmd of commandsOf(b.hold)) addSource(cmd, location, join(key, 'Przytrzymanie'));
    });
    for (const rule of pt.detector?.rules ?? []) {
      for (const action of rule.actions) addSource(action, location, detectorRuleLabel(rule));
    }
  }
  for (const scene of p.scenes) {
    for (const action of scene.actions) addSource(action, 'Inna scena', scene.name);
  }
  for (const port of readingPorts(p)) {
    const target = port.channel.rule?.sceneId;
    if (target) addSource({target, action: 'Uruchom scenę'}, port.code + ' · ' + port.title, ruleText(port, p));
  }
  return sceneSources;
}

// The scene table is a summary. Full assignments are listed on the devices' pages.
export function sceneLaunchLabels(p: Project): Map<string, string> {
  const sources = assignedSceneSources(p, pt => pt.code || pt.name || 'Punkt sterowania');
  return new Map(p.scenes.map(scene => {
    const links = sources.get(scene.id) ?? [];
    const lines = links.slice(0, 4).map(({ label, value }) => join(label, value));
    if (links.length > lines.length) lines.push('… (+' + (links.length - lines.length) + ')');
    return [scene.id, [scene.triggers.join(', '), ...lines].filter(Boolean).join('\n')];
  }));
}

export function projectAgreements(p: Project, issues = reviewItems(p)): AgreementSection[] {
  const codes = circuitCodes(p);
  const files = new Map(p.attachments.map(a => [a.id, a.name]));
  const file = (id: string) => files.get(id) || 'Brak przypisanego pliku w projekcie';
  const plan = (value?: FloorPlan) => value && `${file(value.documentId)} · str. ${value.page}`;
  const floorOf = (room: Room) => roomFloor(p, room)?.name || room.floor;
  const roomNames = new Map(p.rooms.map(room => [room.id, p.rooms.some(other => other !== room && other.name === room.name)
    ? join(room.name, floorOf(room)) : room.name]));
  const targets = new Map(p.rooms.flatMap(room => room.circuits.map(c => [c.id, join(roomNames.get(room.id), c.name)] as const)));
  const ports = homePorts(p);
  const homeEntries = (integrations: boolean): AgreementEntry[] => (p.homeDevices ?? [])
    .filter(d => isIntegration(d) === integrations).map(d => ({
      menuId:d.id, title: homeName(d), meta: integrations ? undefined : homeCatalog[d.kind].title, icon: homeCatalog[d.kind].icon, fields: homeDetails(p, d),
      groups: d.channels.some(c => c.access !== 'off') ? [{title: 'Funkcje', fields: ports.filter(port => port.device.id === d.id && port.channel.access !== 'off')
        .map(port => ({label: port.field.name, value: homeFunctionDescription(p, port)}))}] : [],
    }));
  ports.forEach(port => targets.set(port.id, port.label));
  p.scenes.forEach(scene => targets.set(scene.id, `Scena „${scene.name}”`));
  const describe: DescribeCommand = command => command.target
    ? join(targets.get(command.target) || 'Brak wskazanego odbiornika w projekcie', actionDescription(command) || pending)
    : 'Odbiornik do ustalenia';
  const cabinets=cabinetNames(p);
  const roomEntries: AgreementEntry[] = p.rooms.map(room => {
    const circuitsByKind = new Map<Category, AgreementField[]>();
    for (const circuit of room.circuits.filter(inAutomation)) {
      const list = circuitsByKind.get(circuit.kind) ?? [];
      list.push({ menuId:circuit.id, label: join(codes.get(circuit.id), circuit.name), value: join(circuit.control, circuit.scope && scopeNames[scopeOf(circuit)], circuit.priority, circuit.spec, circuitInfo(circuit,cabinets,room), circuit.dali?.members ? '' : circuit.offPlan ? 'Poza rzutem' : plan(circuit.placement)) || pending });
      circuitsByKind.set(circuit.kind, list);
    }
    return {
      title: room.name, meta: join(floorOf(room), measure(room.area, 'm²')),
      fields: details(['Uwagi do pomieszczenia', room.notes], ['Obrys na rzucie', plan(room.planArea)],
        ['Kolor na rzucie', room.color && (roomPalette.find(c => c.fill === room.color)?.name ?? room.color)]),
      groups: [
        ...Array.from(circuitsByKind, ([title, fields]) => ({ title, fields, icon: categoryIcon[title] })),
        ...(room.circuits.some(c=>!inAutomation(c)) ? [{title:scopeNames.plan,icon:'Layers',fields:room.circuits.filter(c=>!inAutomation(c)).map(c=>({
          menuId:c.id,label:join(codes.get(c.id),c.name),value:join(c.control,circuitInfo(c,cabinets),c.spec,plan(c.placement)),
        }))}] : []),
        ...p.points.filter(pt => pt.roomId === room.id).map(pt => pointGroup(p, pt, file, describe)),
      ],
    };
  });
  const unassigned = p.points.filter(pt => !roomNames.has(pt.roomId));
  if (unassigned.length) roomEntries.push({ title: 'Punkty bez przypisanego pomieszczenia', fields: [], groups: unassigned.map(pt => pointGroup(p, pt, file, describe)) });

  const floors = [...(p.floors ?? [])];
  for (const room of p.rooms) {
    if (room.floor && !roomFloor(p, room) && !floors.some(f => f.name === room.floor)) floors.push({ id: room.floor, name: room.floor });
  }
  const sceneSources = assignedSceneSources(p, pt => join(roomNames.get(pt.roomId), pt.code, pt.name));
  const documents: AgreementEntry[] = p.attachments.map(a => ({
    title: a.name, meta: join(a.mime, a.size < 1024 * 1024 ? measure(a.size / 1024, 'KB') : measure(a.size / (1024 * 1024), 'MB')), fields: [], groups: [],
  }));
  if (p.submissions.length) {
    documents.push({ title: 'Przekazane wersje projektu', groups: [], fields: p.submissions.map(s => {
      const date = new Date(s.createdAt);
      return { label: `Wersja ${s.revision}`, value: Number.isNaN(date.getTime()) ? 'Data przekazania do ustalenia' : date.toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' }) };
    }) });
  }
  const openItems = new Map<string, AgreementField[]>();
  for (const [issueIndex, item] of issues.entries()) {
    const title = ['Przestrzeń', 'Funkcje i sceny', 'Sterowanie'][item.step] ?? 'Projekt';
    const list = openItems.get(title) ?? [];
    list.push({ label: `Pozycja ${list.length + 1}`, value: item.label, issueIndex });
    openItems.set(title, list);
  }

  return [
    { id: 'investment', title: 'Inwestycja', icon: 'House', empty: '', entries: [{ title: 'Założenia projektu', fields: details(
      ['Typ inwestycji', p.type], ['Miejscowość', p.city], ['Powierzchnia', measure(p.area, 'm²')], ['Etap projektu', p.stage],
      ['Planowane uruchomienie', plannedMonth(p.date)], ['Budżet automatyki', p.budget], ['Najważniejsze dla inwestora', p.priority],
      ['Zakres automatyki', p.scope.join(', ')], ['Założenia i uwagi', p.notes], ['Pracownia', p.studio], ['Osoba kontaktowa', p.contact], ['E-mail do kontaktu', p.email],
    ), groups:[
      ...(p.brief ? [{title:'Zakres opracowania',fields:projectInfo(p).map(([label,value])=>({label,value}))}]:[]),
      ...(cabinets.size ? [{title:'Poza KNX · rozdzielnice i RACK',fields:cabinetRows(p,cabinets).map(([label,value])=>({label,value}))}]:[]),
    ] }] },
    { id: 'floors', title: 'Kondygnacje i rzuty', icon: 'Map', empty: 'Brak kondygnacji w projekcie.', entries: floors.map(f => ({
      title: f.name, groups: [], fields: details(['Rzut kondygnacji', plan(f.plan) ?? 'Brak przypisanego rzutu'],
        ['Pomieszczenia', p.rooms.filter(r => (roomFloor(p, r)?.name || r.floor) === f.name).map(r => r.name).join(', ')]),
    })) },
    { id: 'rooms', title: 'Pomieszczenia i sterowanie', icon: 'DoorOpen', empty: 'Brak pomieszczeń w projekcie.', entries: roomEntries },
    { id: 'scenes', title: 'Sceny', icon: 'Clapperboard', empty: 'Brak zapisanych scen.', entries: p.scenes.map(s => {
      const names = sceneRoomIds(p, s).map(id => roomNames.get(id)!);
      const missingRoom = (s.roomIds ?? (s.roomId ? [s.roomId] : [])).some(id => !roomNames.has(id));
      if (missingRoom) names.push('Brak wskazanego pomieszczenia w projekcie');
      const sources = sceneSources.get(s.id) ?? [];
      const groups = [{ title: 'Działania', icon: 'ListTree', fields: commandFields(s.actions, describe) }, { title: 'Przypisane wywołania', icon: 'MousePointer2', fields: sources }];
      return { title: s.name, meta: join(s.area, s.priority), groups: groups.filter(g => g.fields.length), fields: details(
        ['Pomieszczenia', names.join(', ')], ['Uruchamianie', s.triggers.join(', ') || (sources.length ? undefined : pending)],
        ['Pierwszeństwo ręcznego sterowania', s.exception ? 'Tak' : 'Nie'], ['Uwagi i wyjątki', s.notes],
      ) };
    }) },
    ...(p.homeDevices?.some(d => !isIntegration(d)) ? [{
      id: 'home', title: 'Urządzenia domu', icon: 'Cpu', empty: '', entries: homeEntries(false),
    }] : []),
    { id: 'integrations', title: 'Integracje', icon: 'Network', empty: 'Brak wybranych integracji.', entries: [
      ...homeEntries(true),
      ...p.integrations.filter(i => i.enabled || i.model.trim() || i.notes.trim()).map(i => ({ title: legacyLabel(i.name), meta: i.enabled ? 'W zakresie' : 'Poza zakresem',
        fields: details(['Model lub interfejs', i.model], ['Zakres i uwagi', i.notes]), groups: [] })),
    ] },
    { id: 'documents', title: 'Pliki i przekazania', icon: 'FolderOpen', empty: 'Brak załączników i przekazanych wersji.', entries: documents },
    { id: 'pending', title: 'Do ustalenia', icon: 'ListTree', empty: 'Brak otwartych pozycji na liście projektu.', entries: Array.from(openItems,
      ([title, fields]) => ({ title, fields, groups: [] })) },
  ];
}
