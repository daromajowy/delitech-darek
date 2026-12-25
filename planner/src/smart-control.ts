import { daliSpec, isDali, readLook } from './dali';
import { actionDescription } from './scene-timing';
import { isDimmable, type SimState } from './behavior';
import { presetIcon, hasSetpoint, setpointMax, setpointMin } from './circuit-catalog';
import { homePorts, ventilationLevels } from './home-devices';
import { canCommand } from './installation';
import { commandsOf, type KeyCommand } from './key-commands';
import type { Circuit, Point, Project } from './model';
import { sceneChoiceLabels } from './scene-rooms';
import { hasShadePosition, shadePosition } from './scene-timing';

export const smartGroups = {
  Oświetlenie: 'Lightbulb', Osłony: 'Blinds', Klimat: 'Thermometer', Sceny: 'Clapperboard', Pozostałe: 'Layers',
};
type Group = keyof typeof smartGroups;
type Target = { name: string; icon: string; group: Group; circuit?: Circuit };
type Scale = { name: string; min: number; max: number; value?: number; format: (value: number) => string };
const percent = (value: number) => value + '%';

// A direction, a toggle or a mode does not imply a known percentage or temperature.
export function smartScale(c: Circuit, state: string): Scale | undefined {
  if (!canCommand(c)) return;
  const level = state.split(' · Lamele ')[0];
  if (isDimmable(c)) {
    const value = /^(100|[1-9]?\d)%$/.test(level) ? parseInt(level) : ['Wyłącz', 'Wyłączone'].includes(level) ? 0 : undefined;
    return { name: 'Jasność', min: 0, max: 100, value, format: percent };
  }
  if (hasShadePosition(c)) {
    const awning = c.control === 'Markiza';
    const action = level === 'Otwarte' ? 'Otwórz' : level === 'Zamknięte' ? 'Zamknij'
      : level.replace(/^Zamknięcie /, 'Zamknij na ').replace(/^Wysunięcie /, 'Wysuń na ');
    return { name: awning ? 'Wysunięcie' : 'Zamknięcie', min: 0, max: 100, value: shadePosition(action, awning), format: percent };
  }
  if (hasSetpoint(c)) {
    const degrees = Number(/^(\d+)°C$/.exec(level)?.[1]);
    return { name: 'Temperatura', min: setpointMin, max: setpointMax,
      value: degrees >= setpointMin && degrees <= setpointMax ? degrees : undefined, format: n => n + '°C' };
  }
  if (c.kind === 'Klimat' && c.control === 'Wentylacja') {
    const speed = ventilationLevels.indexOf(level) + 1;
    return { name: 'Bieg wentylacji', min: 1, max: ventilationLevels.length,
      value: speed || undefined, format: n => ventilationLevels[n - 1] };
  }
}

export function smartRows(project: Project, point: Point, states: SimState = {}) {
  const targets = new Map<string, Target>();
  for (const room of project.rooms) for (const c of room.circuits) {
    const group = c.kind === 'Oświetlenie' || c.kind === 'Osłony' || c.kind === 'Klimat' ? c.kind : 'Pozostałe';
    targets.set(c.id, { name: c.name, icon: presetIcon(c.kind, c.control), group, circuit: c });
  }
  const labels = sceneChoiceLabels(project);
  for (const s of project.scenes) targets.set(s.id, { name: labels.get(s.id) || s.name, icon: s.icon, group: 'Sceny' });
  for (const port of homePorts(project)) targets.set(port.id, { name: port.label, icon: port.icon, group: 'Pozostałe' });
  const describe = (cmd: KeyCommand) => (targets.get(cmd.target)?.name || 'Brak celu') + ' · ' + actionDescription(cmd);
  return point.bindings.map((binding, index) => {
    const tap = commandsOf(binding).filter(cmd => cmd.target);
    const hold = commandsOf(binding.hold).filter(cmd => cmd.target);
    const main = tap[0] ?? hold[0];
    const target = main && targets.get(main.target);
    const multi = (tap.length || hold.length) > 1;
    const free = !main && !binding.reserved;
    const name = binding.reserved ? 'Rezerwa' : binding.label?.trim() || (free ? 'Dodaj funkcję'
      : (target?.name || 'Brak celu') + (multi ? ' +' + ((tap.length || hold.length) - 1) : ''));
    const d = tap.length===1 && target?.circuit && isDali(target.circuit) ? daliSpec(target.circuit) : undefined;
    const state = tap.length === 1 ? (d ? states[main.target]?.split(' · ')[0] : states[main.target]) || main.action : '';
    const scale = tap.length === 1 && target?.circuit ? smartScale(target.circuit, state) : undefined;
    const status = free || binding.reserved ? '' : !tap.length ? 'Przytrzymanie' :
      multi ? 'Działania · ' + tap.length : !target ? 'Wybierz ponownie' : state;
    return {
      dali: d, look:d && states[main.target] ? readLook(states[main.target]) : main?.look,
      id: binding.id, number: index + 1, name, status, scale, free, reserved: !!binding.reserved,
      group: multi ? 'Pozostałe' as const : target?.group,
      icon: free ? 'Plus' : binding.reserved ? 'LockKeyhole' : multi ? 'Layers' : target?.icon || 'CircleHelp',
      tap: tap.map(describe), hold: hold.map(describe),
    };
  });
}
export type SmartRow = ReturnType<typeof smartRows>[number];
