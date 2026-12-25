import { describeDali, fixtureCount, groupOf } from './dali';
import { boxSummary } from './box-modules';
import type { Circuit, Placement, Project } from './model';

import { describeSet, moduleLayer, slotTitle, wallControls } from './wall-set';

export type Scope = 'knx' | 'integration' | 'plan';
export const scopeNames = { knx: 'Sterowanie KNX', integration: 'Integracja', plan: 'Poza KNX · tylko na rzucie' };
export type Details = Record<string, string>;
export type FieldSpec = readonly [key: string, label: string, options?: readonly string[] | number, min?: number];
export const blank = 'Do ustalenia';
export const dimensionLayer = 'Wymiary';
export const layers = ['KNX', 'Elektryka', 'Sieć', 'AV', 'Ochrona', dimensionLayer] as const;
export type Layer = typeof layers[number];
export const scopeOf = (c: Circuit): Scope => c.scope ?? 'knx';
export const inAutomation = (c: Circuit) => scopeOf(c) !== 'plan';
export const installations = (p: Project) => p.rooms.flatMap(room => room.circuits.map(c => ({ room, c })));
export const isRoute = (c: Circuit) => c.control === 'Trasa teletechniczna';
export const isCabinet = (c: Circuit) => ['Rozdzielnica', 'Szafa RACK'].includes(c.control);
export const pins = (c: Circuit): Placement[] => c.placement ? [c.placement, ...c.extraPlacements ?? []] : [];
export const pinCode = (code: string, index: number) => index ? code + '.' + (index + 1) : code;
export function clearPins(c: Circuit) {
  if (c.control==='DALI' && !groupOf(c) && fixtureCount(c)>1) (c.details??={}).fixtures=String(fixtureCount(c));
  delete c.placement;
  delete c.extraPlacements;
}

export const outsideHeating = ['Podgrzewanie rynien', 'Podgrzewanie rur spustowych', 'Wpust dachowy', 'Wpust tarasowy', 'Prowadnica okna'];
export const movableShades = ['Okiennice', 'Moskitiery', 'Okno z napędem', 'Pergola · dach', 'Pergola · osłona boczna'];
export const garden = ['Pompa wody', 'Pompa ścieków', 'Poziom zbiornika', 'Uzdatnianie wody', 'Stacja ładowania kosiarki'];
export const alerts = ['Zbicie szyby', 'Tlenek węgla (CO)', 'Gaz ziemny', 'Gaz płynny (LPG)'];
export const socketTypes = ['Gniazdo ścienne', 'Gniazdo elewacyjne', 'Gniazdo ogrodowe', 'Floorbox', 'Gniazdo blatowe', 'Gniazdo sterowane'];
export const building = ['Rozdzielnica', 'Szafa RACK', 'Przyłącze', 'Przepust', 'Trasa teletechniczna'];
const appliances = ['AGD', 'Płyta grzewcza', 'Sauna', 'Winda', 'Gniazdo siłowe'];
const bath = ['Okap · silnik wbudowany', 'Okap · silnik zewnętrzny', 'Wentylator kanałowy', 'Toaleta myjąca', 'Grzałka grzejnika'];
const unusual = ['Akwarium', 'Zielona ściana', 'Odkurzacz centralny', 'Kominek elektryczny', 'Promiennik tarasowy'];
const audio = ['Głośnik', 'Para stereo', 'Subwoofer', 'Punkt sprzętowy'];
export const equipment = [...appliances, ...bath, ...unusual];
export const passive = [...wallControls, ...building, 'Punkt TV', 'RJ45', ...audio];
export const signals = [...alerts, 'Poziom zbiornika'];
export const planGroups: [string, Circuit['kind'], string[], string][] = [
  ['Osprzęt', 'Pozostałe', wallControls, 'LayoutGrid'],
  ['Gniazda', 'Energia i ładowanie', socketTypes.slice(0,5), 'PlugZap'],
  ['Telewizja i sieć', 'Muzyka i kino', ['Punkt TV','RJ45'], 'Network'],
  ['Audio i kino', 'Muzyka i kino', audio, 'Speaker'],
  ['Osobne zasilanie', 'Energia i ładowanie', appliances, 'Zap'],
  ['Kuchnia i łazienka', 'Energia i ładowanie', bath, 'CookingPot'],
  ['Inne odbiorniki', 'Energia i ładowanie', unusual, 'Ellipsis'],
  ['Szafy i przyłącza', 'Zewnętrzne', building, 'Layers'],
  ['Oświetlenie', 'Oświetlenie', ['Włącz / wyłącz'], 'Lightbulb'],
];
export const methodNames = ['Przekaźnik', 'Ściemnianie fazowe', '1–10 V', 'DALI', 'DMX', 'PWM'];
export const fixtureTypes = ['Oprawa sufitowa','Kinkiet','Lampa wisząca','LED w meblu','LED w suficie','Neon','Elewacja','Ogród','Pergola · oświetlenie','Inna'];
const yesNo = ['Tak', 'Nie'];
const zone: FieldSpec = ['zone','Strefa'];
const height: FieldSpec = ['height','Wysokość (cm)', 10000, 0];
const power: FieldSpec = ['power','Zasilanie wg danych urządzenia'];
export const cameraFields: FieldSpec[] = [
  ['mount','Montaż',['Elewacja','Słup','Sufit','Wewnętrzny','Inny']], ['camera','Rodzaj kamery',['Tubowa','Kopułkowa','PTZ','Termowizyjna','Inna']],
  ['power','Zasilanie',['PoE','Osobne','Inne']], ['lan','Punkty sieciowe',16,0], ['supply','Punkty zasilania',16,0],
];
export const acFields: FieldSpec[] = [
  ['unit','Typ jednostki',['Split','Multisplit','Klimakonwektor wodny','Inna']],
  ['communication','Sposób komunikacji',['KNX','Bramka producenta','Modbus','BACnet','Styki','Inny']],
];
export const buildingFields: FieldSpec[] = [
  ['document','Opracowanie',['Koncepcja','Projekt techniczny','Projekt wykonawczy','Techniczny i wykonawczy','Dokumentacja powykonawcza']],
  ['building','Stan budynku',['Planowany','W budowie','Stan surowy','Stan deweloperski','Zamieszkały','Remont']],
  ['phone','Telefon (opcjonalnie)'], ['heatSource','Źródło ogrzewania',['Pompa ciepła','Kocioł gazowy','Kocioł elektryczny','Sieć ciepłownicza','Hybrydowe','Inne']],
  ['heatNotes','Opis źródła ciepła'],
];
export const otherFields: FieldSpec[] = [
  ['earth','Uziemienie',['W zakresie','Poza zakresem','Istniejące']], ['lightning','Ochrona odgromowa',['W zakresie','Poza zakresem','Istniejąca']],
  ['roof','Rodzaj dachu'], ['pv','Lokalizacja PV'], ['designer','Projektant branżowy'],
];
export const backupFields: FieldSpec[] = [
  ['generator','Zasilanie rezerwowe',['Agregat','UPS','Magazyn energii','Inne','Brak']],
  ['transfer','Przełączanie',['Ręczne','Automatyczne (SZR)','Inne']],
  ['signals','Sygnały stanu do KNX (uzgodnienie)'],
];
export const parties = ['Projekt','Dostawa','Montaż','Okablowanie','Integracja'];
export const areas = ['Wnętrza','Teren','Instalacje dodatkowe','Rozdzielnice','Szafy RACK'];
export const areaName = (c: Circuit) => c.control === 'Rozdzielnica' ? areas[3] : c.control === 'Szafa RACK' ? areas[4]
  : ['Zewnętrzne','Ogród i woda'].includes(c.kind) || ['Gniazdo ogrodowe','Gniazdo elewacyjne'].includes(c.control) ? areas[1]
  : !inAutomation(c) ? areas[2] : areas[0];
export const baseFields: FieldSpec[] = [['backup','Obwód rezerwowy',yesNo],['area','Część wyceny',areas]];

export function layersOf(c: Circuit): Layer[] {
  return c.wallSet ? [...new Set(c.wallSet.slots.map(s=>moduleLayer(s.type)))] : [layerOf(c)];
}
export const categoryLayer = (kind:Circuit['kind']):Layer =>
  kind === 'Ochrona i dostęp' ? 'Ochrona' : kind === 'Muzyka i kino' ? 'AV' : 'KNX';
export const homeLayer = (kind:string):Layer =>
  kind==='lan'||kind==='wifi' ? 'Sieć' : kind==='alarm'||kind==='monitoring' ? 'Ochrona' : 'KNX';
export function layerOf(c: Pick<Circuit,'kind'|'control'|'scope'|'wallSet'>): Layer {
  if (c.wallSet) return moduleLayer(c.wallSet.slots[0].type);
  if (c.control === 'RJ45' || ['Szafa RACK','Trasa teletechniczna'].includes(c.control)) return 'Sieć';
  if (c.control === 'Przejście') return 'Ochrona';
  const layer=categoryLayer(c.kind);
  return layer==='KNX' && c.scope==='plan' ? 'Elektryka' : layer;
}
export const visibleCircuit = (c:Circuit,visible:readonly Layer[]) => layersOf(c).some(l=>visible.includes(l));
export function visiblePlanGroups(visible:readonly Layer[],space=false): typeof planGroups {
  return planGroups.flatMap(([label,kind,options,icon]):typeof planGroups=>{
    if (space ? options!==building : options===wallControls) return [];
    const available=options.filter(control=>visible.includes(layerOf({kind,control,scope:'plan'})));
    return available.length ? [[label,kind,available,icon]] : [];
  });
}
export const canCommand = (c: Circuit) => inAutomation(c) && !passive.includes(c.control) && !signals.includes(c.control)
  && (c.control === 'Przejście' ? c.details?.write === 'Tak' : c.details?.write !== 'Nie');
export const socketCount = (c: Circuit) => Number(c.details?.sockets || 1);
export const switchedCount = (c: Circuit) => inAutomation(c) ? Math.min(socketCount(c),Number(c.details?.switched || 1)) : 0;
export const lightCount = fixtureCount;
export const lightMethod = (c: Circuit) => c.details?.method || (c.control === 'DALI' ? 'DALI' : '');
export function fieldsFor(c: Circuit): FieldSpec[] {
  const k = c.control;
  if (c.wallSet) return [height,['finish','Wykończenie']];
  if (c.kind === 'Oświetlenie') return [
    ['fixture','Rodzaj oprawy',fixtureTypes],['function','Funkcja światła',['Ogólne','Zadaniowe','Dekoracyjne','Nocne','Orientacyjne']],
    ['method','Sposób sterowania',methodNames],['fixtures','Liczba opraw',500,Math.max(1,pins(c).length)],
  ];
  if (socketTypes.includes(k)) return [
    ['sockets','Liczba gniazd',100,1],height,...(inAutomation(c) ? [['switched','W tym sterowane',socketCount(c),1] as FieldSpec] : []),
  ];
  if (k === 'Punkt TV') return [
    ['mount','Montaż TV',['Ściana','Mebel','Uchwyt obrotowy','Winda TV']],height,['powerSockets','Gniazda 230 V',40,0],['lan','Gniazda RJ45',40,0],
    ['antenna','Przyłącze antenowe',yesNo],['duct','Kanał na przewody',yesNo],
  ];
  if (k === 'RJ45') return [['lan','Gniazda RJ45',48,1],height,['cable','Kategoria przewodu']];
  if (audio.includes(k) || k === 'Audio / multiroom') return [['audio','Strefa audio lub zestaw kina'],['side','Kanał / pozycja'],height];
  if (equipment.includes(k)) return [power,['load','Moc wg urządzenia'],height];
  if (c.kind === 'Klimat') {
    if (k === 'Klimatyzacja') return acFields;
    if (k === 'Wentylacja') return [zone];
    return [['emitter','Rodzaj ogrzewania',['Podłogowe','Grzejnik ścienny','Grzejnik kanałowy','Mieszane']],['fan','Wentylator',yesNo],['floorSensor','Czujnik posadzki',yesNo]];
  }
  if (c.kind === 'Osłony') return [['mount','Strona montażu',['Wewnętrzna','Zewnętrzna']],['drive','Strona napędu',['Lewa','Prawa','Środek']],['pergola','Oznaczenie okna / pergoli']];
  if (k.startsWith('Podgrzewanie') || outsideHeating.includes(k)) return [zone,['controller','Sterownik odpowiedzialny']];
  if (k === 'Przejście' || k.startsWith('Brama ') || k === 'Furtka') return [
    ['entry','Typ przejścia',['Wewnętrzne','Zewnętrzne']], ['reader','Czytnik',['Karta','Kod','Biometria','Inny','Brak']],
    ['strike','Elektrozaczep',yesNo],['system','System zarządzający'], ['read','Odczyt stanu',yesNo], ['write','Sterowanie przejściem',yesNo],
  ];
  if (signals.includes(k) || k === 'Czujnik dymu') return [['origin','Źródło sygnału'],zone,['signal','Sposób przekazania do KNX',['Wejście binarne','Bramka','Bezpośrednio KNX','Bez przekazania']]];
  if (isCabinet(c)) return [['cabinetType','Rodzaj / wielkość'],height];
  if (building.includes(k)) return [['from','Początek / przyłącze'],['to','Cel trasy lub przepustu'],['cable','Przewód / medium']];
  if (k === 'Kamera IP') return cameraFields;
  if (garden.includes(k)) return [zone,power];
  return [];
}

export function shownValue(c: Circuit, key: string) {
  if (key === 'write' && (c.control.startsWith('Brama ')||c.control==='Furtka') && !c.details?.write && inAutomation(c)) return 'Tak';
  if (key === 'area' && !c.details?.area) return areaName(c);
  if (key === 'switched') return String(switchedCount(c));
  if (key === 'sockets') return String(socketCount(c));
  if (key === 'fixtures') return String(lightCount(c));
  if (key === 'method') return lightMethod(c);
  if (key === 'emitter' && c.control === 'Ogrzewanie podłogowe' && !c.details?.emitter) return 'Podłogowe';
  return c.details?.[key] ?? '';
}

export function describeFields(fields: FieldSpec[], data?: Details) {
  return fields.flatMap(([key,label]) => data?.[key] ? [label + ' · ' + data[key]] : []);
}
export function circuitInfo(c: Circuit, cabinets: Map<string,string>, room?: import('./model').Room) {
  if (groupOf(c)) return describeDali(c,room);
  const set=c.wallSet;
  const modules=set?[describeSet(set),...set.slots.map((s,i)=> (i+1)+'. '+slotTitle(s))]:[];
  const content=boxSummary(c);
  if (content) modules.push(content);
  if (c.control==='DALI') modules.push(describeDali(c));
  return modules.concat([...fieldsFor(c), ...baseFields].flatMap(([key,label]) => {
    if ((key==='area' && !c.details?.area) || (key==='write' && !inAutomation(c))) return [];
    const value = shownValue(c,key);
    return value ? [label + ' · ' + value] : [];
  })).concat(c.cabinetId && cabinets.has(c.cabinetId) ? ['Szafa · ' + cabinets.get(c.cabinetId)] : []).join(' / ');
}
export function cabinetNames(p: Project) {
  return new Map(installations(p).filter(({c})=>isCabinet(c)).map(({room,c})=>[c.id, [room.floor,room.name,c.name].join(' · ')]));
}
export function cabinetRows(p: Project, names = cabinetNames(p)) {
  const links = new Map<string,string[]>();
  function add(id: string | undefined, label: string) {
    if (id && names.has(id)) links.set(id,[...links.get(id) ?? [],label]);
  }
  for(const {room,c} of installations(p)) add(c.cabinetId,room.name+' · '+c.name+' · '+scopeNames[scopeOf(c)]);
  for(const d of p.homeDevices ?? []) for (const pin of [...d.cameras ?? [], ...d.accessPoints ?? []]) add(pin.cabinetId,pin.code+' · '+pin.name);
  return [...names].flatMap(([id,label]) => (links.get(id) ?? ['Brak przypisań']).map(link=>[label,link]));
}
export function lightingRows(p:Project) {
  return p.rooms.flatMap(r=>[true,false].flatMap(active=>{
    const lights=r.circuits.filter(c=>c.kind==='Oświetlenie' && !groupOf(c) && inAutomation(c)===active);
    return lights.length ? [[r.floor+' · '+r.name,active?'Automatyka':'Poza KNX',active?lights.length:0,
      lights.reduce((sum,c)=>sum+lightCount(c),0)]] : [];
  }));
}
export function projectInfo(p: Project) {
  return [
    ['Kondygnacje', String(p.floors?.length ?? new Set(p.rooms.map(r=>r.floor)).size)],
    ...[...buildingFields, ...otherFields, ...backupFields].flatMap(field => p.brief?.[field[0]] ? [[(buildingFields.includes(field)?'':'Poza KNX · ')+field[1],p.brief[field[0]]]] : []),
    ...installations(p).filter(({c})=>c.details?.backup==='Tak').map(({room,c})=>['Poza KNX · odbiór rezerwowy',room.name+' · '+c.name]),
  ];
}
export function responsibilityRows(p: Project) {
  return areas.filter(area=>p.work?.[area]).map(area=>[area,...parties.map(part=>p.work?.[area]?.[part] || blank)]);
}
