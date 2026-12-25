import { DaliAction } from './DaliControls';
import { isDali } from './dali';
import { usePlanLayers } from './LayerContext';
import { canWrite, homePort, homePorts, ventilationLevels } from './home-devices';
import { actionOptions, actionProblem, canReceiveScene, findCircuit, isDimmable, legacyShadeKeys } from './behavior';
import { Field, Select } from './components';
import { type Command } from './behavior';
import { targets, type Project } from './model';
import { temperatureDown, temperatureUp } from './circuit-catalog';
import { allowsSlats, hasShadePosition, isBlind, positionCommand, shadePosition, tiltOnly, lightsOff, lightsOn, maxSeconds } from './scene-timing';

function ShadeSetting({ title, label, value, max, unit, change }: {
  title: string; label: string; value?: number; max: number; unit: string; change: (n?: number) => void;
}) {
  return <div className="shade-setting" role="group" aria-label={label}>
    <span>{title}</span>
    <input type="range" min={0} max={max} step={1} aria-label={label}
      aria-valuetext={value === undefined ? 'Bez ustawienia' : value + unit} data-unset={value === undefined}
      value={value ?? 0} onChange={e => change(e.currentTarget.valueAsNumber)}/>
    <input type="number" min={0} max={max} step={1} placeholder="—" aria-label={label + ' (' + unit + ')'}
      value={value ?? ''} onChange={e => {
        const input = e.currentTarget;
        if (!input.validity.valid) return;
        change(input.value === '' ? undefined : input.valueAsNumber);
      }}/>
    <span>{unit}</span>
  </div>;
}

export function ActionField({ project, value, change, label, scene = false, detector = false, roomId, usedTargets, compact = false }: {
  usedTargets?: Set<string>;
  compact?: boolean;
  project: Project; value: Command; change: (value: Command) => void; label: string; scene?: boolean; detector?: boolean; roomId?: string;
}) {
  const home = homePort(project, value.target);
  const options = actionOptions(project, value.target, scene, detector);
  const speeds = ventilationLevels.filter(level => options.includes(level));
  const c = findCircuit(project, value.target);
  const legacy = !scene && !detector && c?.kind === 'Osłony' && legacyShadeKeys.get(value.action);
  const current = legacy || options.includes(value.action) ? options : [value.action, ...options];
  const light = scene && c?.kind === 'Oświetlenie';
  const timing = light && (lightsOn(value.action) || lightsOff(value.action));
  const shade = scene && hasShadePosition(c);
  const awning = c?.control === 'Markiza';
  const position = shadePosition(value.action, awning);
  const setAction = (action: string) => {
    if (shade) {
      const angle = action === tiltOnly ? value.slatAngle ?? 45 : allowsSlats(action) ? value.slatAngle : undefined;
      return change({ ...value, action, slatAngle: angle });
    }
    if (isDali(c)) {
      const look = lightsOff(action) ? (value.look?.fade ? {fade:value.look.fade} : undefined) :
        action === 'Do ustalenia' ? undefined : value.look;
      return change({...value,action,look,
        delaySeconds: lightsOn(action) || lightsOff(action) ? value.delaySeconds : undefined,
        offAfterSeconds: lightsOn(action) ? value.offAfterSeconds : undefined});
    }
    if (!light) return change({ ...value, action });
    change({ ...value, action,
      delaySeconds: lightsOn(action) || lightsOff(action) ? value.delaySeconds : undefined,
      offAfterSeconds: lightsOn(action) ? value.offAfterSeconds : undefined });
  };
  const timeField = (key: 'delaySeconds' | 'offAfterSeconds', title: string) =>
    <label><span>{title}</span><input type="number" aria-label={`${label}: ${title}`} min={0} max={maxSeconds}
      step={1} placeholder={key === 'delaySeconds' ? 'Od razu' : 'Bez limitu'} value={value[key] ?? ''}
      onChange={e => {
        const n = Number(e.currentTarget.value);
        if (Number.isInteger(n) && n >= 0 && n <= maxSeconds) change({ ...value, [key]: n || undefined });
      }}/></label>;
  const dimmer = c && isDimmable(c) && /^\d+%$/.test(value.action);
  const problem = actionProblem(project, value, detector, scene);
  const room = project.rooms.find(r => r.id === roomId);
  const allowed = scene && new Set((room ? room.circuits : project.rooms.flatMap(r => r.circuits))
    .filter(circuit => canReceiveScene(circuit) && !usedTargets?.has(circuit.id)).map(circuit => circuit.id));
  if (allowed && !room) for (const port of homePorts(project)) {
    if (canWrite(port) && !usedTargets?.has(port.id)) allowed.add(port.id);
  }
  const choices = targets(project,usePlanLayers(),value.target);
  const targetName = compact && choices.find(t => t.id === value.target)?.label;
  return <div className="action-fields">
    <Field label={targetName || (home ? 'Urządzenie domu' : scene ? 'Obwód' : project.homeDevices?.length ? 'Obwód, urządzenie lub scena' : 'Obwód lub scena')}><select aria-label={`${label}: cel`} value={value.target} onChange={e => {
      const target = e.target.value;
      change({ target, action: scene || homePort(project, target) ? 'Do ustalenia' : actionOptions(project, target, scene, detector)[0] });
    }}>{(!room || !value.target) && <option value="">Do ustalenia</option>}{choices.filter(t => t.id === value.target || (allowed ? allowed.has(t.id) : !usedTargets?.has(t.id))).map(t => <option key={t.id} value={t.id}>{room?.circuits.find(c => c.id === t.id)?.name ?? t.label}</option>)}</select></Field>
    {value.target && usedTargets?.has(value.target) && <small className="field-warning">Ten cel ma kilka działań w jednej scenie. Wybierz inny obwód lub usuń powtórzenie.</small>}
    {!(project.scenes.some(s => s.id === value.target) && value.action === 'Uruchom scenę') && <Field label="Działanie">
      {shade || legacy ? <select aria-label={`${label}: działanie`} value={value.action} onChange={e => setAction(e.currentTarget.value)}>
        {legacy && <option hidden disabled value={value.action}>{legacy} (starsze ustawienie)</option>}
        {current.map(option => {
          const n = shadePosition(option, awning);
          return <option key={option} value={option}>{n !== undefined && option.includes('%') ? n + '%' : option}</option>;
        })}
      </select> : <Select label={`${label}: działanie`} value={value.action} options={current} onChange={setAction}/>}
    </Field>}
    {dimmer && <label className="level-control"><span>Jasność</span><input aria-label={`${label}: jasność`} type="range" min="0" max="100" step="1" value={parseInt(value.action)} onChange={e => setAction(`${e.target.value}%`)}/><output>{value.action}</output></label>}
    {c && isDali(c) && !detector && value.action !== 'Do ustalenia' && <DaliAction scene={scene} item={c} value={value} label={label} change={change}/>}
    {timing && <div className="scene-times">
      {timeField('delaySeconds', lightsOff(value.action) ? 'Wyłącz po (s)' : 'Włącz po (s)')}
      {lightsOn(value.action) && timeField('offAfterSeconds', 'Czas świecenia (s)')}
    </div>}
    {shade && <div className="shade-settings">
      <ShadeSetting title={awning ? 'Wysunięcie' : 'Zamknięcie'} label={label + (awning ? ': wysunięcie markizy' :
        isBlind(c) ? ': zamknięcie żaluzji' : ': zamknięcie osłony')} unit="%" max={100} value={position}
        change={n => setAction(n === undefined ? (value.slatAngle !== undefined ? tiltOnly : 'Do ustalenia') : positionCommand(n, awning))}/>
      {isBlind(c) && <>
        <ShadeSetting title="Kąt lameli" label={label + ': kąt lameli'} unit="°" max={90} value={value.slatAngle}
          change={angle => change({ ...value, slatAngle: angle, action: position ? value.action : angle === undefined ? 'Do ustalenia' : tiltOnly })}/>
        <small className="muted">0° poziomo · 90° pionowo{value.slatAngle !== undefined &&
          <button type="button" className="quiet" onClick={() => change({ ...value, slatAngle: undefined,
            action: value.action === tiltOnly ? 'Do ustalenia' : value.action })}>Usuń kąt</button>}</small>
      </>}
    </div>}
    {!!speeds.length && <div className="ventilation-actions" role="group" aria-label={`${label}: biegi wentylacji`}>
      {speeds.map(level => <button key={level} type="button" aria-pressed={value.action === level}
        onClick={() => setAction(level)}>{level}</button>)}
    </div>}
    {options.includes(temperatureUp) && <div className="temperature-actions" role="group" aria-label="Zmiana temperatury zadanej">
      {[temperatureDown, temperatureUp].map(action => <button key={action} type="button" aria-pressed={value.action===action}
        aria-label={action===temperatureDown ? 'Zmniejsz temperaturę o 1°C' : 'Zwiększ temperaturę o 1°C'}
        onClick={()=>change({...value,action})}>{action===temperatureDown?'−1°C':'+1°C'}</button>)}
    </div>}
    {problem && <small className="field-warning">{problem}. Zapisane ustawienie pozostaje do poprawy.</small>}
  </div>;
}
