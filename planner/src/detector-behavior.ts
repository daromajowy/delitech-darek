import { coverage, readingPorts, homePort, readingCommand, zoneStateId, deviceAction } from './home-devices';
import type { DetectorEvent, Point, Project } from './model';
import { actionProblem, findCircuit, simulate, type Command, type Simulation } from './behavior';
import { awningPosition, blindPosition, cancelLight } from './scene-timing';
import { detectorEvents, detectorKinds, lockShades, pauseClimate, restoreClimate, unlockShades } from './detector-config';

export interface DetectorContext { period: 'day' | 'night'; lux: number; elapsedSeconds: number; manual: boolean }
export interface DetectorSimulation extends Simulation {
  /** Outcomes of automation commands that do not set a receiver's physical state. */
  readings?: Record<string, { before: Record<string, { value?: string; minSeconds: number }> }>;
  readingStatus?: string;
  controlEffects?: Record<string, string>;
  automation?: {
    paused: Record<string, { owners: string[]; previous?: string }>;
    shadeLocks: Record<string, string[]>;
  };
}

/** A virtual event, never an instruction to a KNX installation. elapsedSeconds is time in this event's state. */
export function simulateDetector(project: Project, point: Point, event: DetectorEvent, context: DetectorContext,
  previous: DetectorSimulation = { values: {}, warnings: [], changed: [] }): DetectorSimulation {
  const result: DetectorSimulation = { values: { ...previous.values }, warnings: [], changed: [],
    scheduled: previous.scheduled,
    readings: structuredClone(previous.readings),
    automation: structuredClone(previous.automation ?? { paused: {}, shadeLocks: {} }) };
  const detector = point.detector;
  if (!detector || !detectorKinds[detector.kind].events.includes(event)) {
    result.warnings.push('Zdarzenie nie pasuje do tego czujnika'); return result;
  }
  if (![context.lux, context.elapsedSeconds].every(n => Number.isFinite(n) && n >= 0)) {
    result.warnings.push('Uzupełnij prawidłowe warunki symulacji'); return result;
  }
  const rules = detector.rules.filter(rule => rule.event === event);
  if (!rules.length) result.warnings.push(`${detectorEvents[event]}: brak przypisanej reakcji`);
  const apply = automationCommands(project, point.id, context.manual, result);
  for (const rule of rules) {
    if (context.manual && detector.manualOverride) { result.warnings.push('Reakcja pominięta: aktywne pierwszeństwo ręcznego sterowania'); continue; }
    if ((rule.condition === 'dark' && context.lux >= rule.luxThreshold)
      || (rule.condition === 'day' && context.period !== 'day') || (rule.condition === 'night' && context.period !== 'night')) {
      result.warnings.push('Reakcja pominięta: warunek światła / pory dnia nie jest spełniony'); continue;
    }
    if (context.elapsedSeconds < rule.delaySeconds) {
      result.warnings.push(`Reakcja czeka jeszcze ${rule.delaySeconds - context.elapsedSeconds} s utrzymania tego stanu`); continue;
    }
    if (!rule.actions.length) result.warnings.push('Reakcja nie ma działań');
    rule.actions.forEach(action => apply(action, new Set()));
  }
  finishAutomation(result, previous);
  return result;
}

function automationCommands(project: Project, owner: string, manual: boolean, result: DetectorSimulation) {
  const memory = result.automation!;
  let remaining = 1000;
  const apply = (command: Command, path: Set<string>) => {
    if (--remaining < 0) { if (remaining === -1) result.warnings.push('Przekroczono limit złożoności sceny'); return; }
    const problem = actionProblem(project, command, path.size === 0, path.size > 0);
    if (problem) { result.warnings.push(problem); return; }
    const scene = project.scenes.find(s => s.id === command.target);
    if (scene) {
      if (path.has(scene.id)) { result.warnings.push(`Zapętlenie sceny: ${scene.name}`); return; }
      if (manual && scene.exception) { result.warnings.push(`${scene.name}: pierwszeństwo ręcznego sterowania`); return; }
      if (!scene.actions.length) result.warnings.push(`${scene.name}: brak działań`);
      scene.actions.forEach(action => apply(action, new Set([...path, scene.id])));
      return;
    }
    const circuit = findCircuit(project, command.target);
    if (!circuit) {
      const next = simulate(project, command, result.values);
      result.values = next.values; result.changed.push(...next.changed); result.warnings.push(...next.warnings);
      return;
    }
    const target = circuit.id;
    if (command.action === pauseClimate) {
      const hold = memory.paused[target] ?? { owners: [], previous: result.values[target] };
      if (!hold.owners.includes(owner)) hold.owners.push(owner);
      memory.paused[target] = hold;
      result.values[target] = 'Wstrzymane przez kontaktron'; result.changed.push(target); return;
    }
    if (command.action === restoreClimate) {
      const hold = memory.paused[target];
      if (!hold?.owners.includes(owner)) { result.warnings.push(`${circuit.name}: brak zapamiętanego trybu dla tego czujnika`); return; }
      hold.owners = hold.owners.filter(id => id !== owner);
      if (hold.owners.length) {
        (result.controlEffects ??= {})[target] = 'Inny kontaktron nadal wstrzymuje sterowanie';
        result.warnings.push(`${circuit.name}: inne okno / drzwi nadal wstrzymują sterowanie`); return;
      }
      if (hold.previous === undefined) { delete result.values[target]; result.warnings.push(`${circuit.name}: poprzedni tryb nie był ustalony`); }
      else result.values[target] = hold.previous;
      delete memory.paused[target]; result.changed.push(target); return;
    }
    if (command.action === lockShades) {
      memory.shadeLocks[target] = [...new Set([...(memory.shadeLocks[target] ?? []), owner])];
      (result.controlEffects ??= {})[target] = 'Automatyczne zamykanie zablokowane';
      result.warnings.push(`${circuit.name}: automatyczne zamykanie zablokowane`); return;
    }
    if (command.action === unlockShades) {
      memory.shadeLocks[target] = (memory.shadeLocks[target] ?? []).filter(id => id !== owner);
      (result.controlEffects ??= {})[target] = memory.shadeLocks[target].length ? 'Pozostała blokada innego czujnika' : 'Automatyczne zamykanie odblokowane';
      result.warnings.push(`${circuit.name}: ${memory.shadeLocks[target].length ? 'pozostała blokada innego czujnika' : 'automatyczne zamykanie odblokowane'}`); return;
    }
    const partialExtension = Number(awningPosition(command.action)) > 0;
    if ((command.action === 'Zamknij' || Number(blindPosition(command.action)) > 0 || partialExtension) && memory.shadeLocks[target]?.length) {
      result.warnings.push(`${circuit.name}: pominięto zamykanie — otwarte drzwi / okno`); return;
    }
    if (memory.paused[target]?.owners.length) { result.warnings.push(`${circuit.name}: pominięto automatykę — sterowanie wstrzymane`); return; }
    const next = simulate(project, command, result.values, result);
    result.scheduled = next.scheduled;
    result.values = next.values; result.changed.push(...next.changed); result.warnings.push(...next.warnings);
  };
  return apply;
}

// A later action takes ownership, even if it happens to select the same value.
export function cancelReturn(result: DetectorSimulation, id: string) {
  for (const state of Object.values(result.readings ?? {})) delete state.before[id];
}
function finishAutomation(result: DetectorSimulation, previous: DetectorSimulation) {
  result.changed = [...new Set(result.changed)]; result.warnings = [...new Set(result.warnings)];
  const targets = new Set(result.changed);
  for (const event of result.scheduled ?? []) if (!previous.scheduled?.includes(event)) targets.add(event.target);
  targets.forEach(id => cancelReturn(result, id));
  return targets;
}

export interface ReadingContext { value: number | null; seconds: number; manual: boolean }

/** Seconds measure the sustained condition on entry and time since activation on return.
 * Only the preview changes. An unknown previous state is never fabricated. */
export function simulateReading(project: Project, id: string, context: ReadingContext,
  previous: DetectorSimulation = { values: {}, warnings: [], changed: [] }): DetectorSimulation {
  const result: DetectorSimulation = { values: {...previous.values}, changed: [], warnings: [],
    scheduled: previous.scheduled,
    readings: structuredClone(previous.readings ?? {}),
    automation: structuredClone(previous.automation ?? { paused: {}, shadeLocks: {} }) };
  const status = (readingStatus: string) => ({...result, readingStatus});
  const port = readingPorts(project).find(item => item.id === id);
  const rule = port?.channel.rule;
  const command = port && readingCommand(project,port);
  if (!port || !port.field.limit || !rule || !command)
    return status('Brak odczytu z przypisaną funkcją lub sceną.');
  const { value, seconds, manual } = context;
  const [min, max] = port.field.limit;
  if (value === null) return status('Brak odczytu. Bez nowego polecenia. Sprawdź ustalenia dla awarii.');
  if (!Number.isFinite(value) || value < min || value > max || (port.field.unit === '0 / 1' && !Number.isInteger(value))
    || !Number.isInteger(seconds) || seconds < 0) return status('Sprawdź zakres pomiaru i czas w sekundach.');
  const active = result.readings![id];
  const distance = (value - rule.threshold) * (rule.direction === 'above' ? 1 : -1);
  if (!active) {
    if (distance < 0) return status('Warunek niespełniony.');
    if (seconds < rule.hold) return status(`Do uruchomienia pozostało ${rule.hold - seconds} s.`);
    if (manual && port.manualOverride) return status('Pierwszeństwo sterowania ręcznego. Bez nowego polecenia.');
    const zone = command.scope === 'room' && port.roomId ? zoneStateId(command.target, port.roomId) : undefined;
    if (zone) {
      // The room channel has an independent state. Never issue a global boost for a zone.
      const fan = homePort(project, command.target)!;
      for (const id of coverage(fan.device,port.roomId)) {
        const state=zoneStateId(command.target,id);
        result.values[state]=deviceAction(fan,command.action);
        result.changed.push(state);
      }
    } else {
      const apply = automationCommands(project, id, manual, result);
      apply(command, new Set());
    }
    const targets = finishAutomation(result, previous);
    if (!targets.size) return status(result.warnings[0] || 'Brak poleceń do wykonania.');
    const before: Record<string, { value?: string; minSeconds: number }> = {};
    for (const target of targets) {
      const output = homePort(project, zone ? command.target : target);
      if (output?.device.kind === 'valve' || port.leak) continue;
      const boost = output?.device.kind === 'ventilation' && result.values[target]?.startsWith('Przewietrzanie');
      if (rule.clear === 'restore' || boost) {
        const saved: {value?:string; minSeconds:number} = { value: previous.values[target], minSeconds: boost ? output!.device.boostMinutes * 60 : 0 };
        // If two measurements request the same boost, only the last to clear restores the original mode.
        if (boost) for (const [other,state] of Object.entries(previous.readings ?? {})) {
          const prior = state.before[target];
          if (prior?.minSeconds > 0) {
            saved.value = prior.value;
            result.readings![other].before[target] = {...prior};
          }
        }
        before[target] = saved;
      }
    }
    result.readings![id] = {before};
    return status(rule.command ? 'Warunek spełniony. Symulacja · ' + command.action + (zone ? ' · ' + port.place : '')
      : 'Warunek spełniony. Wywołano scenę w symulacji.');
  }
  if (distance >= 0 || distance > -rule.hysteresis)
    return status('Warunek nadal aktywny. Bez powtórnego wywołania.');
  let wait = 0;
  for (const [target, saved] of Object.entries(active.before)) {
    if (manual) { delete active.before[target]; continue; }
    if (seconds < saved.minSeconds) { wait = Math.max(wait, saved.minSeconds - seconds); continue; }
    if (saved.minSeconds && Object.entries(result.readings!).some(([other,state]) => other !== id && state.before[target]?.minSeconds)) {
      delete active.before[target];
      result.warnings.push('Inny pomiar nadal wymaga przewietrzania.');
      continue;
    }
    cancelLight(result, target);
    if (saved.value === undefined) {
      delete result.values[target];
      result.warnings.push('Poprzednia nastawa nie była ustalona.');
    } else result.values[target] = saved.value;
    result.changed.push(target);
    delete active.before[target];
  }
  if (wait) return status(`Warunek ustał. Do końca przewietrzania pozostało ${wait} s.`);
  delete result.readings![id];
  return status(result.changed.length ? 'Koniec warunku. Powrót do poprzednich nastaw.' : 'Koniec warunku. Bez zmiany nastaw.');
}

export function simulateManual(project: Project, command: Command | Command[], previous: DetectorSimulation): DetectorSimulation {
  const result = { ...structuredClone(previous), scheduled: undefined, ...simulate(project, command, previous.values, previous) };
  delete result.controlEffects;
  delete result.readingStatus;
  finishAutomation(result, previous);
  // A deliberate manual change supersedes a remembered automatic climate mode.
  for (const target of result.changed) if (result.automation) delete result.automation.paused[target];
  return result;
}
