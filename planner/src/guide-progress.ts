import { isNetwork } from './access-points';
import { actionProblem, canReceiveScene, resolveKeyCommands, type Command } from './behavior';
import { namedRoom, roomChecks, roomFloor, samePlan } from './floors';
import { canWrite, homePorts, isRoomSensor, mountingRoom, pointReadings, readingCommand } from './home-devices';
import { commandsOf } from './key-commands';
import type { Placement, Point, Project, Room } from './model';

// Only these actions cannot be reconstructed from the project itself.
type Activity = 'trial' | 'results' | 'diagram' | 'plan' | 'documentation' | 'file';
export type GuideActivity = Partial<Record<Activity, boolean>>;
export type MarkActivity = (key: Activity) => void;
export type GuideTask = { label: string; done: number; total: number };

function task(label: string, items: boolean[]): GuideTask {
  return { label, done: items.filter(Boolean).length, total: Math.max(1, items.length) };
}
const check = (label: string, done?: boolean) => task(label, [!!done]);

function spaceTasks(p: Project, withoutPdf: boolean) {
  const floors = roomChecks(p);
  const names = task('Nazwij pomieszczenia', p.rooms.map(namedRoom));
  if (!floors.length && (withoutPdf || p.rooms.length))
    return [check('Dodaj pomieszczenie', !!p.rooms.length), names];
  return [
    check('Przypisz rzut PDF', !!floors.length),
    task('Dodaj pokoje na każdym rzucie', floors.map(f => !!f.rooms.length)),
    names,
    task('Zaznacz obrysy pomieszczeń', floors.flatMap(f => f.rooms.length
      ? f.rooms.map(room => samePlan(room.planArea, f.floor.plan)) : [false])),
    task('Potwierdź kondygnacje', floors.map(f => f.complete)),
  ];
}

function validCommands(p: Project, commands: Command[]) {
  const result = resolveKeyCommands(p, commands);
  return result.commands.length > 0 && !result.warnings.length;
}

function placements(p: Project, items: { room?: Room; placement?: Placement }[]) {
  const positions = items.flatMap(item => {
    const plan = roomFloor(p, item.room)?.plan;
    return plan ? [samePlan(item.placement, plan)] : [];
  });
  return positions.length ? [task('Wskaż położenie na rzucie', positions)] : [];
}

function functionTasks(p: Project) {
  const circuits = p.rooms.flatMap(room => {
    const names = new Set<string>();
    return room.circuits.map(c => {
      const name = c.name.trim().toLocaleLowerCase('pl');
      const ready = !!name && !names.has(name) && !!c.control && c.control !== 'Do ustalenia';
      names.add(name);
      return { room, placement: c.placement, ready, circuit: c };
    });
  });
  const detectors = p.points.filter(pt => pt.detector);
  const devices = p.homeDevices ?? [];
  const configured = [
    ...circuits.map(c => c.ready),
    ...detectors.map(pt => !!pt.name.trim()),
    ...devices.map(d => d.kind === 'tablet' ? !!d.name.trim() && !!d.tabletFunctions?.length :
      isNetwork(d) || d.channels.some(c => c.access !== 'off' && c.access !== 'pending')),
  ];
  const tasks = [
    check('Dodaj obwód lub urządzenie', !!configured.length),
    task('Ustal nazwy i funkcje', configured),
    ...placements(p, [
      ...circuits.filter(c => !c.circuit.offPlan),
      ...detectors.map(pt => ({ room: p.rooms.find(r => r.id === pt.roomId), placement: pt.placement })),
      ...devices.filter(d => isRoomSensor(d.kind)).map(d => ({ room: mountingRoom(p, d), placement: d.placement })),
    ]),
  ];
  if (!configured.length || p.scenes.length || circuits.some(c => canReceiveScene(c.circuit)) || homePorts(p).some(canWrite)) {
    tasks.push(check('Dodaj scenę', !!p.scenes.length), task('Ustaw działania scen', p.scenes.map(s =>
      validCommands(p, [{ target: s.id, action: 'Uruchom scenę' }]))));
  }
  return tasks;
}

function assignments(p: Project, point: Point) {
  if (point.detector) {
    const rules = point.detector.rules;
    const readings = pointReadings(p, point).filter(port => port.channel.rule).map(port => readingCommand(p, port));
    const target = rules.some(rule => rule.actions.some(a => !!a.target)) || readings.some(Boolean);
    const valid = (cmd: Command) => !actionProblem(p, cmd, true) &&
      (!p.scenes.some(s => s.id === cmd.target) || validCommands(p, [cmd]));
    return { target, ready: target && rules.every(rule => rule.actions.length && rule.actions.every(valid)) &&
      readings.every(cmd => cmd && valid(cmd)) };
  }
  const groups = point.bindings.filter(b => !b.reserved)
    .flatMap(b => b.hold ? [commandsOf(b), commandsOf(b.hold)] : [commandsOf(b)]);
  const target = !!point.bindings.length && groups.every(group => group.every(cmd => cmd.target));
  return { target, ready: target && groups.every(group => validCommands(p, group)) };
}

export function guideTasks(p: Project, step: number, activity: GuideActivity = {}, withoutPdf = false): GuideTask[] {
  if (step === 0) return spaceTasks(p, withoutPdf);
  if (step === 1) return functionTasks(p);
  if (step === 2) {
    const points = p.points.map(pt => assignments(p, pt));
    return [
      check('Dodaj urządzenie', !!points.length),
      ...placements(p, p.points.map(pt => ({ room: p.rooms.find(r => r.id === pt.roomId), placement: pt.placement }))),
      task('Przypisz cele sterowania', points.map(pt => pt.target)),
      task('Ustaw działania urządzeń', points.map(pt => pt.ready)),
    ];
  }
  if (step === 3) {
    const tasks = [check('Uruchom symulację', activity.trial), check('Sprawdź wynik', activity.results)];
    if (p.attachments.some(a => a.mime === 'application/pdf'))
      tasks.push(check('Porównaj przepływ i rzut', activity.diagram && activity.plan));
    return tasks;
  }
  return [check('Otwórz dokumentację', activity.documentation), check('Pobierz PDF lub Excel', activity.file)];
}
