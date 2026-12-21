import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { SceneTrials } from './SceneTrials';
import { trialStatus, type RunTrials } from './scene-trials';
import { Play } from 'lucide-react';
import { Icon } from './components';
import { ruleText } from './home-devices';
import type { ReadingContext } from './detector-behavior';
import { Field, Check } from './components';
import { findCircuit, initialStateOptions, type Command } from './behavior';
import { DetectorConditions, defaultDetectorContext } from './DetectorEditor';
import type { DetectorContext, DetectorSimulation } from './detector-behavior';
import type { DetectorEvent, Point, Project, Scene } from './model';
import { useSidebarViewport } from './useSidebarViewport';
import { useHorizontalWheel } from './useHorizontalWheel';
import type { MarkActivity } from './guide-progress';
import { OrbitDiagram } from './OrbitDiagram';
import { SensorKeys } from './SensorPreview';
import { hasSetpoint, isTemperatureStep, setpoints } from './circuit-catalog';
import { needsInitialState, orbitCommands, orbitModel, orbitOptions, orbitRoomGroups, type OrbitOption, type OrbitModel } from './orbit-model';
import './orbit-review.css';

export interface OrbitPlanSelection {
  model: OrbitModel | undefined;
  option: OrbitOption | undefined;
  source: OrbitOption | undefined;
  sequence: number;
  onPointSelect: (pointId: string) => void;
  setInitialState: (id: string, value: string) => void;
}

interface Props {
  runTrials: RunTrials;
  markActivity: MarkActivity;
  project: Project;
  sceneId: string;
  setSceneId: (id: string) => void;
  editRoom: (id: string, scene?: string) => void;
  simulation: DetectorSimulation;
  run: (commands: Command | Command[], initial?: DetectorSimulation['values']) => void;
  runReading: (id: string, context: ReadingContext) => void;
  runDetector: (point: Point, event: DetectorEvent, context: DetectorContext) => void;
  reset: () => void;
  advance: () => void;
  setInitial: (id: string, value: string) => void;
  openHandoff: () => void;
  openAgreements: () => void;
  renderPlan: (selection: OrbitPlanSelection) => ReactNode;
}

function ChoiceList({ project, tested, label, items, selected, choose, empty, inspected, rowRef }: {
  project?:Project; tested?:Scene[]; label: string; items: OrbitOption[]; selected?: OrbitOption; choose: (option: OrbitOption) => void; empty: string;
  inspected?: string; rowRef?: RefObject<HTMLDivElement | null>;
}) {
  const groups = useMemo(() => project && orbitRoomGroups(project,items), [project,items]);
  const renderChoice = (option: OrbitOption) => {
    const sensor = option.kind === 'sensor';
    const scene = option.kind === 'scene';
    const entry = tested?.find(s => s.id === option.id);
    const status = entry && trialStatus(entry);
    const active = sensor ? selected?.kind === 'sensor' && selected.pointId === option.pointId : selected?.id === option.id;
    return <button key={option.id} type="button" className={`nav-entry orbit-selection${active ? ' selected' : ''}`} aria-pressed={active}
      data-point-id={option.pointId} data-inspected={inspected && inspected === option.pointId ? true : undefined}
      data-sensor-id={sensor ? option.pointId : undefined} title={scene ? option.tileTitle + ' · ' + status : undefined} onClick={() => choose(option)}>
      {entry?.trial && <i className="scene-test-mark" aria-label={status} data-status={status}>
        {entry.trial.stale ? '↻' : entry.trial.ok ? '✓' : '!'}</i>}
      <Icon name={option.icon} size={scene ? 21 : 17}/><span><strong>{scene ? option.tileTitle : option.title}</strong>{!scene && <small>{option.detail}</small>}</span>
    </button>;
  };
  return <section className="summary-choice-group" aria-label={label}>
    <h3>{label}</h3>
    {groups ? groups.map(group => <section className="orbit-room" key={group.roomId ?? null} data-room={group.roomId}>
      <h4><Icon name={group.icon} size={15}/>{group.title}</h4>
      <div className="orbit-choices">{group.items.map(renderChoice)}</div>
    </section>) : <div className="orbit-choices" ref={rowRef}>{items.map(renderChoice)}</div>}
    {!items.length && <p className="summary-empty-list">{empty}</p>}
  </section>;
}

function Outcome({ model, warnings }: { model: OrbitModel; warnings: string[] }) {
  const rows = model.rooms.flatMap(room => room.effects
    .filter(effect => effect.executed !== false || effect.scheduled)
    .map(effect => ({ room: room.name, ...effect })));
  const renderRow = (row: typeof rows[number], i: number) => <li key={i}>
    <Icon name={row.icon} size={15}/><span>{row.room} · {row.label}</span><strong>{row.value}</strong>
  </li>;
  return <section className="summary-outcome" aria-label="Podsumowanie działania">
    <h3>Wynik symulacji</h3>
    {rows.length ? <ul className="summary-reactions">{rows.map(renderRow)}</ul> : <p>Żadne urządzenie nie wykonało działania.</p>}
    {warnings.length > 0 && <div className="summary-notes">
      <Icon name="TriangleAlert" size={15}/><div><p>{warnings[0]}</p>{warnings.length > 1 && <details>
        <summary>Pozostałe informacje ({warnings.length - 1})</summary><ul>{warnings.slice(1).map(w => <li key={w}>{w}</li>)}</ul>
      </details>}</div></div>}
  </section>;
}

export function OrbitReview({ runTrials, project, sceneId, setSceneId, editRoom, simulation, run, runDetector, runReading, reset, advance, setInitial, openHandoff, openAgreements, renderPlan, markActivity }: Props) {

  const deviceSidebar = useSidebarViewport(1051);
  const options = useMemo(() => orbitOptions(project), [project]);
  const [picked, setPicked] = useState(sceneId);
  const [plan, setPlan] = useState(false);
  const [devicesOpen, setDevicesOpen] = useState(true);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [inspected, setInspected] = useState('');
  const [panelNotice, setPanelNotice] = useState('');
  const playNumber = useRef(0);
  const [context, setContext] = useState<DetectorContext>(defaultDetectorContext);
  const [trial, setTrial] = useState<{option: string; source: string | null; sequence: number; before: DetectorSimulation['values']} | null>(null);
  const selected = options.find(o => o.id === picked) ?? options[0];
  const played = !!trial && trial.option === selected?.id;
  const source = (played && trial.source ? options.find(o => o.id === trial.source) : undefined)
    ?? (selected?.kind !== 'scene' ? selected : undefined);
  const model = useMemo(() => selected && orbitModel(project, options, selected, played ? simulation : undefined, trial?.before),
    [project, options, selected, played, simulation, trial]);
  const scenes = options.filter(o => o.kind === 'scene');
  const sceneRow = useRef<HTMLDivElement>(null);
  useHorizontalWheel(sceneRow);
  useLayoutEffect(() => {
    if (resultsOpen && deviceSidebar.current) deviceSidebar.current.scrollTop = 0;
  }, [resultsOpen, deviceSidebar]);
  useLayoutEffect(() => {
    const row = sceneRow.current;
    const tile = row?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!row || !tile) return;
    const reveal = () => {
      const outer = row.getBoundingClientRect(), item = tile.getBoundingClientRect();
      if (item.left < outer.left) row.scrollLeft += item.left - outer.left;
      else if (item.right > outer.right) row.scrollLeft += item.right - outer.right;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(row);
    return () => observer.disconnect();
  }, [selected?.id]);
  const keys = useMemo(() => options.filter(o => o.kind === 'key'), [options]);
  const readings = useMemo(() => options.filter(o => o.kind === 'reading'), [options]);
  const [reading, setReading] = useState({ value: '', seconds: '0', manual: false });
  const sensors = useMemo(() => options.filter(o => o.kind === 'sensor'), [options]);
  const devices = useMemo(() => sensors.filter(option => option.event === 'detected' || option.event === 'opened'), [sensors]);
  const events = selected?.kind === 'sensor' ? sensors.filter(o => o.pointId === selected.pointId) : [];
  const initials = selected?.kind === 'key' ? orbitCommands(selected).flatMap(cmd => {
    if (!needsInitialState(cmd.action)) return [];
    const direct = findCircuit(project, cmd.target);
    if (!direct) return [];
    const temperature = hasSetpoint(direct) && isTemperatureStep(cmd.action);
    const initialValues = temperature ? setpoints : initialStateOptions(direct);
    const current = simulation.values[direct.id] ?? '';
    const value = temperature && !current.endsWith('°C') ? '' : current;
    return initialValues.length ? [{ direct, initialValues, temperature, value }] : [];
  }) : [];

  const needsInitial = initials.some(item => !item.value);
  useLayoutEffect(() => {
    if (!played) return;
    markActivity('trial');
    if (needsInitial) return;
    if (resultsOpen) markActivity('results');
    markActivity(plan ? 'plan' : 'diagram');
  }, [played, needsInitial, resultsOpen, plan, markActivity]);

  function launch(option: OrbitOption, selectionId = option.id, initial?: DetectorSimulation['values']) {
    setInspected('');
    setPanelNotice('');
    if (option.kind === 'reading') {
      runReading(option.port.id, { value: reading.value === '' ? null : Number(reading.value),
        seconds: reading.seconds === '' ? NaN : Number(reading.seconds), manual: reading.manual });
    } else if (option.kind === 'sensor') {
      const point = project.points.find(p => p.id === option.pointId);
      if (!point?.detector) return;
      runDetector(point, option.event, context);
    } else {
      if (option.kind === 'scene' && !initial) runTrials([option.id],simulation.values);
      run(option.kind === 'key' && option.commands ? option.commands : option.command, initial);
    }
    setTrial({ option: selectionId, source: option.source?.id ?? null, sequence: ++playNumber.current, before: initial ?? simulation.values });
  }

  function choose(option: OrbitOption) {
    setPicked(option.id);
    if (option.kind === 'reading') {
      if (selected?.id !== option.id) setReading({ value: String(option.port.channel.rule!.threshold),
        seconds: String(option.port.channel.rule!.hold), manual: false });
      setDevicesOpen(true);
      setInspected('');
      setTrial(null);
      return;
    }
    if (option.kind === 'scene') setSceneId(option.id);
    launch(option);
  }

  function fromDiagram(id: string) {
    const option = options.find(o => o.id === id);
    if (!selected || !option) return;
    if (option.kind === 'sensor' || ((option.kind === 'reading' || (option.kind === 'key' && option.commands)) && option.id !== selected.id)) choose(option);
    else launch(option, selected.id);
  }

  function inspectPoint(pointId: string) {
    setDevicesOpen(true);
    setInspected(pointId);
    setPanelNotice('');
    requestAnimationFrame(() => {
      const buttons = Array.from(deviceSidebar.current?.querySelectorAll<HTMLButtonElement>('[data-point-id]') ?? []);
      const choices = buttons.filter(button => button.dataset.pointId === pointId);
      const target = choices.find(button => button.getAttribute('aria-pressed') === 'true') ?? choices[0] ?? deviceSidebar.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    });
  }
  const unassignedPoint = inspected && !options.some(o => o.pointId === inspected)
    ? project.points.find(p => p.id === inspected) : undefined;
  const scenePanel = selected?.kind === 'scene' && model?.inputs.find(input => input.panel);
  const panelOption = source ?? (scenePanel ? keys.find(option => option.id === scenePanel.id) : undefined);
  const panel = project.points.find(p => p.id === (inspected || panelOption?.pointId) && !p.detector && p.deviceType !== 'Czujnik');
  const panelBinding = panel && panelOption?.pointId === panel.id ? panelOption.bindingId : undefined;
  const targetScene = selected && !model?.group && selected.kind !== 'sensor' && project.scenes.find(s => s.id === selected.command.target);
  return <section className="orbit-workspace" data-played={played} data-needs-initial={needsInitial} aria-label="Symulacja działania domu">
    <div className="stage-toolbar">
      <button className="quiet" aria-expanded={devicesOpen} onClick={() => { setResultsOpen(false); setDevicesOpen(!devicesOpen); }}><Icon name="PanelTop" size={16}/>Urządzenia</button>
      <button className="quiet" data-guide="simulation-results" aria-expanded={resultsOpen} onClick={() => { setDevicesOpen(true); setResultsOpen(!resultsOpen); }}><Icon name="ListTree" size={16}/>Wynik{played && simulation.warnings.length > 0 && ` (${simulation.warnings.length})`}</button>
      <SceneTrials project={project} selected={selected?.id} runTrials={runTrials} openDiagram={id => {
        const option = scenes.find(s => s.id === id);
        if (option) {
          const scene = project.scenes.find(s => s.id === id);
          setPlan(false);
          setPicked(id);
          setSceneId(id);
          launch(option,id,Object.fromEntries(scene?.trial?.initial ?? []));
        }
      }}/>
      <div className="view-switch">
        <button aria-pressed={!plan} onClick={() => setPlan(false)}><Icon name="Network" size={16}/>Przepływ</button>
        <button aria-pressed={plan} onClick={() => setPlan(true)}><Icon name="Map" size={16}/>Rzut</button>
      </div>
    </div>
    <aside hidden={!devicesOpen} ref={deviceSidebar} tabIndex={-1} className="summary-devices right-panel flow-context" aria-label="Wybór urządzenia">
        {resultsOpen && <section className="simulation-details" aria-label="Szczegóły symulacji">
          {selected && model && <>
            <div className="orbit-feedback"><p role="status">{played
              ? `Wypróbowano: ${selected.kind === 'sensor' ? selected.eventLabel : selected.title}.`
              : selected.kind === 'reading' ? 'Wybierz pomiar i sprawdź odczyt.' : selected.kind === 'sensor' ? 'Wybierz zdarzenie, aby wypróbować reakcję.' : selected.kind === 'scene' ? 'Kliknij scenę na pasku, aby ją wypróbować.' : 'Kliknij klawisz na liście lub na schemacie.'}</p>
              <button className="quiet" type="button" onClick={() => { reset(); setTrial(null); }}><Icon name="RotateCcw" size={14}/>Resetuj podgląd</button>
            </div>
            {!!initials.length && <details className="flow-details key-initials">
              <summary><span>Stany początkowe ({initials.length})</span><Icon name="ChevronDown" size={15}/></summary>
              <p className="small muted">Ustaw wartości do symulacji i ponownie naciśnij klawisz na schemacie.</p>
              {initials.map(({direct, initialValues, temperature, value}) =>
                <label className="orbit-initial" key={direct.id}>
                  {direct.name}
                  <select value={value} data-unset={!value} onChange={e => { setInitial(direct.id, e.target.value); setTrial(null); }}>
                    <option value="">{temperature ? 'Wybierz °C' : 'Wybierz stan'}</option>
                    {[...new Set(value ? [...initialValues, value] : initialValues)].map(option => <option key={option}>{option}</option>)}
                  </select>
                </label>)}
            </details>}
            {played && <Outcome model={model} warnings={simulation.warnings}/>}
          </>}
          {!selected && <p className="muted">Dodaj scenę albo urządzenie, żeby sprawdzić wynik symulacji.</p>}
          <div className="orbit-actions">
            <button type="button" className="quiet" onClick={openAgreements}><Icon name="FileText" size={16}/>Otwórz spis ustaleń</button>
            <button type="button" className="quiet" onClick={openHandoff}><Icon name="FolderOpen" size={16}/>Dokumentacja i przekazanie</button>
          </div>
        </section>}
        {unassignedPoint && <p className="summary-point-notice" role="status">{unassignedPoint.name || unassignedPoint.code} · brak przypisanych działań.</p>}
        {!!readings.length && <ChoiceList project={project} label="Pomiary domu" items={readings} selected={selected} choose={choose} empty=""/>}
        {selected?.kind === 'reading' && <div className="home-trial" role="group" aria-label="Symulacja odczytu">
          <p>{ruleText(selected.port, project)}</p>
          <div className="home-pair"><Field label={'Pomiar · ' + selected.port.field.unit}>
            <input type="number" step={selected.port.field.unit === '0 / 1' ? 1 : 'any'} placeholder="Brak odczytu"
              min={selected.port.field.limit![0]} max={selected.port.field.limit![1]} value={reading.value}
              onChange={e => {setReading({...reading, value: e.target.value}); setTrial(null);}}/>
          </Field><Field label={simulation.readings?.[selected.port.id] ? 'Od wywołania · s' : 'Trwa przez · s'}>
            <input type="number" min="0" step="1" value={reading.seconds}
              onChange={e => {setReading({...reading, seconds: e.target.value}); setTrial(null);}}/>
          </Field></div>
          <Check label="Sterowanie ręczne" checked={reading.manual} onChange={manual => { setReading({...reading, manual}); setTrial(null); }}/>
          <button type="button" className="outline" onClick={() => launch(selected)}><Play size={14}/>Sprawdź odczyt</button>
          {played && <output>{simulation.readingStatus}</output>}
          <small>Wyczyść pomiar, by sprawdzić brak odczytu.</small>
        </div>}
        <ChoiceList project={project} label="Obwody" items={keys} selected={selected} choose={choose} inspected={inspected} empty="Brak działań przypisanych do klawiszy."/>
        <ChoiceList project={project} label="Czujniki" items={devices} selected={selected} choose={choose} inspected={inspected} empty="Brak czujników w projekcie."/>
        {panel && <details className="flow-details orbit-panel-preview" key={panel.id} open={panelOption?.source?.panel?.id === panel.id}>
          <summary>Widok panelu · {panel.name || panel.code}<Icon name="ChevronDown" size={15}/></summary>
          <SensorKeys key={panel.frame ? panel.id : panelBinding} project={project} point={panel} active={panelBinding} simulate choose={id => {
            const option = keys.find(o => o.pointId === panel.id && o.bindingId === id && !o.hold);
            if (option) choose(option);
            else setPanelNotice(keys.some(o => o.pointId === panel.id && o.bindingId === id && o.hold)
              ? 'Ten klawisz działa po przytrzymaniu. Wybierz przytrzymanie w sekcji „Obwody”.'
              : 'Ten klawisz nie ma przypisanego działania.');
          }}/>
          {panelNotice && <p role="status" className="summary-point-notice">{panelNotice}</p>}
        </details>}
      </aside>
      <div className="orbit-content flow-main">
        {!plan && (selected && model ? <OrbitDiagram key={selected.id} project={project} model={model} activeSource={played ? trial.source : null} runId={played ? trial.sequence : 0} onSource={fromDiagram} onRoom={id => editRoom(id, targetScene ? targetScene.id : undefined)}>
          {selected?.kind === 'sensor' && <div className="summary-events" role="group" aria-label="Zdarzenie czujnika">{events.map(option =>
            <button type="button" key={option.id} data-sensor-event={option.event} aria-pressed={selected.id === option.id} onClick={() => choose(option)}>
              <Play size={12} aria-hidden="true"/>{option.eventLabel}</button>)}</div>}
        </OrbitDiagram> : <>
          <p className="orbit-empty">W kroku „Funkcje i sceny” dodaj scenę lub przypisz działanie w kroku „Sterowanie”.</p></>)}
        {plan && renderPlan({ option: selected, model, source, sequence: played ? trial.sequence : 0, onPointSelect: inspectPoint,
          setInitialState: (id, value) => { setInitial(id, value); setTrial(null); } })}
        {selected?.kind === 'sensor' && <details className="flow-details summary-conditions"><summary>Warunki symulacji<Icon name="ChevronDown" size={15}/></summary>
          <DetectorConditions context={context} onChange={next => { setContext(next); setTrial(null); }}/>
          <button type="button" className="quiet" onClick={() => launch(selected)}><Play size={13}/>Sprawdź w tych warunkach</button>
        </details>}
      </div>
      <footer className="simulation-strip work-strip">
        <ChoiceList tested={project.scenes} label="Sceny" items={scenes} selected={selected} choose={choose} rowRef={sceneRow} empty="Brak scen w projekcie."/>
        {selected && model && <div className="trial-actions">
          {!!simulation.scheduled?.length && <button className="outline" type="button" onClick={advance}
            title="Przewiń symulację do kolejnej zmiany światła">Przewiń +{simulation.scheduled[0].seconds} s</button>}
          <span role="status">{source?.source?.code && source.source.code + ' · '}Pomieszczenia {new Set(model.rooms.flatMap(r => r.zones ?? [r.id])).size}{model.rooms.some(r => r.zones) && ' · Urządzenia ' + model.rooms.filter(r => r.zones).length} · Działania {model.rooms.reduce((n, r) => n + r.effects.length, 0)}</span>
          {!played && selected.kind !== 'scene' && <button type="button" className="primary" onClick={() => launch(selected)}><Play size={16}/>Wypróbuj</button>}
        </div>}
      </footer>
  </section>;
}
