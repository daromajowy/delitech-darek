import type { Category, Circuit } from './model';

export const roofWindow = 'Siłownik okna dachowego';
export const exteriorControls = [
  'Podgrzewanie podjazdu', 'Podgrzewanie schodów', 'Brama wjazdowa', 'Furtka', 'Brama garażowa',
] as const;

export const categoryIcon: Record<Category, string> = {
  Oświetlenie: 'Lightbulb', Osłony: 'Blinds', Klimat: 'Thermometer', 'Muzyka i kino': 'Clapperboard',
  'Ochrona i dostęp': 'LockKeyhole', 'Energia i ładowanie': 'Zap', 'Ogród i woda': 'Trees',
  Zewnętrzne: 'Fence', Pozostałe: 'Ellipsis',
};
const exteriorIcons: Record<typeof exteriorControls[number], string> = {
  'Podgrzewanie podjazdu': 'CarFront', 'Podgrzewanie schodów': 'ThermometerSun',
  'Brama wjazdowa': 'Construction', Furtka: 'DoorOpen', 'Brama garażowa': 'Warehouse',
};

export const isRoofWindow = (c: Pick<Circuit, 'kind' | 'control'>) => c.kind === 'Osłony' && c.control === roofWindow;
export const isExteriorHeating = (c: Circuit) => c.kind === 'Zewnętrzne' &&
  (c.control === 'Podgrzewanie podjazdu' || c.control === 'Podgrzewanie schodów');

export function circuitIcon({kind, control}: {kind: Category; control?: string}) {
  if (kind === 'Osłony' && control === roofWindow) return 'PanelTopOpen';
  if (kind === 'Zewnętrzne' && control && Object.hasOwn(exteriorIcons, control))
    return exteriorIcons[control as keyof typeof exteriorIcons];
  return categoryIcon[kind];
}
