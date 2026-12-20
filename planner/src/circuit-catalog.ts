import type { Category, Circuit } from './model';
import type { iconMap } from './icons';

export const roofWindow = 'Siłownik okna dachowego';
export const temperatureControl = 'Sterowanie temperaturą';
export const setpointMin = 10, setpointMax = 30;
export const setpoints = Array.from({length: setpointMax - setpointMin + 1}, (_,i) => (i + setpointMin) + '°C');
// Use a hyphen for the stored command: the embedded PDF font lacks U+2212.
export const temperatureUp = 'Temperatura +1°C', temperatureDown = 'Temperatura -1°C';
export const isTemperatureStep = (action: string) => action === temperatureUp || action === temperatureDown;
export const hasSetpoint = (c: Pick<Circuit,'kind'|'control'>) => c.kind === 'Klimat'
  && [temperatureControl, 'Ogrzewanie podłogowe', 'Klimatyzacja', 'Grzejnik'].includes(c.control);
export const exteriorControls = [
  'Podgrzewanie podjazdu', 'Podgrzewanie schodów', 'Brama wjazdowa', 'Furtka', 'Brama garażowa',
] as const;

export const categoryIcon: Record<Category, string> = {
  Oświetlenie: 'Lightbulb', Osłony: 'Blinds', Klimat: 'Thermometer', 'Muzyka i kino': 'Clapperboard',
  'Ochrona i dostęp': 'LockKeyhole', 'Energia i ładowanie': 'Zap', 'Ogród i woda': 'Trees',
  Zewnętrzne: 'Fence', Pozostałe: 'Ellipsis',
};
const exteriorIcons: Record<typeof exteriorControls[number], keyof typeof iconMap> = {
  'Podgrzewanie podjazdu': 'CarFront', 'Podgrzewanie schodów': 'ThermometerSun',
  'Brama wjazdowa': 'Construction', Furtka: 'DoorOpen', 'Brama garażowa': 'Warehouse',
};

export const isRoofWindow = (c: Pick<Circuit, 'kind' | 'control'>) => c.kind === 'Osłony' && c.control === roofWindow;
export const isExteriorHeating = (c: Circuit) => c.kind === 'Zewnętrzne' &&
  (c.control === 'Podgrzewanie podjazdu' || c.control === 'Podgrzewanie schodów');

export function circuitIcon({kind, control}: {kind: Category; control?: string}) {
  if (kind === 'Osłony' && control === roofWindow) return 'PanelTopOpen';
  if (kind === 'Energia i ładowanie' && control === 'Floorbox') return 'SquarePower';
  if (kind === 'Zewnętrzne' && control && Object.hasOwn(exteriorIcons, control))
    return exteriorIcons[control as keyof typeof exteriorIcons];
  return categoryIcon[kind];
}

// Keep the familiar category symbols in diagrams and on keys. In the picker
// distinguish the individual types, including matching devices in two categories.
const presetIcons: Record<string, keyof typeof iconMap> = {
  'Włącz / wyłącz': 'Lightbulb', 'Ściemnianie': 'SunDim', DALI: 'LampCeiling', RGBW: 'Palette',
  Rolety: 'GalleryVerticalEnd', 'Żaluzje z lamelami': 'Blinds', 'Zasłony': 'SquareSplitHorizontal', Markiza: 'CloudSun',
  'Ogrzewanie podłogowe': 'Heater', [temperatureControl]: 'Thermometer', Klimatyzacja: 'Snowflake', Wentylacja: 'Fan',
  'Audio / multiroom': 'Music', Telewizor: 'Tv', Projektor: 'Projector', Amplituner: 'Speaker', 'Ekran projekcyjny': 'Presentation',
  Wideodomofon: 'Video', 'Kamera IP': 'Cctv', 'Czujnik zalania': 'Droplets', 'Czujnik dymu': 'Flame',
  Floorbox: 'SquarePower', 'Gniazdo sterowane': 'PlugZap', 'Pomiar energii': 'Gauge',
  Nawadnianie: 'Sprout', 'Zawór wody': 'Droplet', Pompa: 'Cog', Basen: 'WavesLadder',
  'Robot koszący': 'Bot', 'Czujnik wilgotności gleby': 'Flower2',
  [roofWindow]: 'PanelTopOpen', ...exteriorIcons, Inne: 'Ellipsis', 'Do ustalenia': 'CircleHelp',
};

export function presetIcon(kind: Category, control: string) {
  return Object.hasOwn(presetIcons, control) ? presetIcons[control] : categoryIcon[kind];
}
