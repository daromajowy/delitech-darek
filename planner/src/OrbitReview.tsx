import { useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import { Icon } from './components';
import { findCircuit, initialStateOptions } from './behavior';
import { DetectorConditions, defaultDetectorContext } from './DetectorEditor';
import type { DetectorContext, DetectorSimulation } from './detector-behavior';
import { summary, type DetectorEvent, type Point, type Project } from './model';
import { OrbitDiagram } from './OrbitDiagram';
import { orbitModel, orbitOptions, type OrbitOption, type OrbitModel } from './orbit-model';
import './orbit-review.css';

interface Props {
  project: Project;
  simulation: DetectorSimulation;
  run: (target: string, action: string, label: string) => void;
  runDetector: (point: Point, event: DetectorEvent, context: DetectorContext) => void;
  reset: () => void;
  setInitial: (id: string, value: string) => void;
  openHandoff: () => void;
}

function ChoiceList({ label, items, selected, choose, empty }: {
  label: string; items: OrbitOption[]; selected?: OrbitOption; choose: (option: OrbitOption) => void; empty: string;
}) {
  return <section className="summary-choice-group" aria-label={label}>
    <h3>{label}</h3>
    <div className="orbit-choices">{items.map(option => {
      const sensor = option.kind === 'sensor';
      const active = sensor ? selected?.kind === 'sensor' && selected.pointId === option.pointId : selected?.id === option.id;
      return <button key={option.id} type="button" className="orbit-selection" aria-pressed={active}
        data-sensor-id={sensor ? option.pointId : undefined} onClick={() => choose(option)}>
        <Icon name={option.icon} size={17}/><span><strong>{option.title}</strong><small>{option.detail}</small></span>
      </button>;
    })}</div>
    {!items.length && <p className="summary-empty-list">{empty}</p>}
  </section>;
}

function Outcome({ model, played, warnings }: { model?: OrbitModel; played: boolean; warnings: string[] }) {
  const rows = model?.rooms.flatMap(room => room.effects
    .filter(effect => !played || effect.executed !== false)
    .map(effect => ({ room: room.name, ...effect }))) ?? [];
  const renderRow = (row: typeof rows[number], i: number) => <li key={i}>
    <Icon name={row.icon} size={15}/><span>{row.room} · {row.label}</span><strong>{row.value}</strong>
  </li>;
  return <section className="summary-outcome" aria-label="Podsumowanie działania">
    <h3>{played ? 'Wynik symulacji' : 'Zaplanowane działanie'}</h3>
    {rows.length ? <>
      <ul className="summary-reactions">{rows.slice(0, 3).map(renderRow)}</ul>
      {rows.length > 3 && <details><summary>Pozostałe działania ({rows.length - 3})</summary>
        <ul className="summary-reactions">{rows.slice(3).map(renderRow)}</ul></details>}
    </> : <p>{played ? 'Żadne urządzenie nie wykonało działania.' : model ? 'Brak przypisanych działań.' : 'Dodaj scenę albo skonfiguruj urządzenie w projekcie.'}</p>}
    {played && warnings.length > 0 && <div className="summary-notes">
      <Icon name="TriangleAlert" size={15}/><div><p>{warnings[0]}</p>{warnings.length > 1 && <details>
        <summary>Pozostałe informacje ({warnings.length - 1})</summary><ul>{warnings.slice(1).map(w => <li key={w}>{w}</li>)}</ul>
      </details>}</div></div>}
  </section>;
}

export function OrbitReview({ project, simulation, run, runDetector, reset, setInitial, openHandoff }: Props) {
  const options = useMemo(() => orbitOptions(project), [project]);
  const [picked, setPicked] = useState('');
  const [context, setContext] = useState<DetectorContext>(defaultDetectorContext);
  const [trial, setTrial] = useState<{option: string; source: string | null; sequence: number} | null>(null);
  const selected = options.find(o => o.id === picked) ?? options[0];
  const played = !!trial && trial.option === selected?.id;
  const model = useMemo(() => selected && orbitModel(project, options, selected, played ? simulation : undefined),
    [project, options, selected, played, simulation]);
  const scenes = options.filter(o => o.kind === 'scene');
  const keys = options.filter(o => o.kind === 'key');
  const sensors = options.filter(o => o.kind === 'sensor');
  const devices = sensors.filter(option => option.event === 'detected' || option.event === 'opened');
  const events = selected?.kind === 'sensor' ? sensors.filter(o => o.pointId === selected.pointId) : [];
  const direct = selected?.kind === 'key' && findCircuit(project, selected.command.target);
  const initialValues = direct && initialStateOptions(direct);
  const needsInitial = direct && ['Włącz / wyłącz', 'Otwórz / zamknij', 'Rozjaśnij', 'Przyciemnij'].includes(selected.command.action);
  const totals = summary(project);

  function launch(option: OrbitOption, selectionId = option.id) {
    if (option.kind === 'sensor') {
      const point = project.points.find(p => p.id === option.pointId);
      if (!point?.detector) return;
      runDetector(point, option.event, context);
    } else {
      run(option.command.target, option.command.action, option.kind === 'scene' ? `scena ${option.title}` : option.detail);
    }
    setTrial(prev => ({option: selectionId, source: option.source?.id ?? null, sequence: (prev?.sequence ?? 0) + 1}));
  }

  function choose(option: OrbitOption) {
    setPicked(option.id);
    launch(option);
  }

  function fromDiagram(id: string) {
    const option = options.find(o => o.id === id);
    if (!selected || !option) return;
    if (option.kind === 'sensor') choose(option);
    else launch(option, selected.id);
  }

  return <section className="orbit-workspace" aria-labelledby="summary-heading">
    <header className="orbit-intro">
      <div><h2 id="summary-heading">Podsumowanie</h2><p>Wybierz scenę, klawisz lub zdarzenie czujnika i sprawdź reakcję domu.</p></div>
      <button className="quiet" type="button" onClick={openHandoff}><Icon name="FolderOpen" size={16}/>Dokumentacja i przekazanie</button>
    </header>
    <div className="orbit-board">
      <aside className="summary-scenes" aria-label="Wybór sceny">
        <ChoiceList label="Sceny" items={scenes} selected={selected} choose={choose} empty="Brak scen w projekcie."/>
      </aside>
      <aside className="summary-devices" aria-label="Wybór urządzenia">
        <ChoiceList label="Klawisze" items={keys} selected={selected} choose={choose} empty="Brak przypisanych klawiszy."/>
        <ChoiceList label="Czujniki" items={devices} selected={selected} choose={choose} empty="Brak czujników w projekcie."/>
      </aside>
      <div className="orbit-content">
        {selected && model ? <>
          <div className="orbit-toolbar"><div>
            <small>{selected.kind === 'scene' ? 'Scena' : selected.kind === 'key' ? 'Klawisz' : 'Czujnik'}</small><h3>{selected.title}</h3>
          </div></div>
          {selected.kind === 'sensor' && <div className="summary-detector">
            <div className="summary-events" role="group" aria-label="Zdarzenie czujnika">{events.map(option =>
              <button type="button" key={option.id} data-sensor-event={option.event} aria-pressed={selected.id === option.id} onClick={() => choose(option)}>
                <Play size={12} aria-hidden="true"/>{option.eventLabel}</button>)}</div>
            <details className="summary-conditions"><summary>Warunki symulacji</summary>
              <DetectorConditions context={context} onChange={next => { setContext(next); setTrial(null); }}/>
              <button type="button" className="quiet" onClick={() => launch(selected)}><Play size={13}/>Sprawdź w tych warunkach</button>
            </details>
          </div>}
          <OrbitDiagram model={model} activeSource={played ? trial.source : null} runId={played ? trial.sequence : 0} onSource={fromDiagram}/>
          {needsInitial && initialValues && initialValues.length > 0 && <label className="orbit-initial">Stan początkowy w symulacji · {direct.name}
            <select value={simulation.values[direct.id] ?? ''} onChange={e => { setInitial(direct.id, e.target.value); setTrial(null); }}>
              <option value="" disabled>Wybierz stan</option>{[...new Set([...initialValues, ...(simulation.values[direct.id] ? [simulation.values[direct.id]] : [])])].map(value => <option key={value}>{value}</option>)}
            </select></label>}
          <div className="orbit-feedback"><p role="status">{played
            ? `Wypróbowano: ${selected.kind === 'sensor' ? selected.eventLabel : selected.title}.`
            : selected.kind === 'sensor' ? 'Wybierz zdarzenie, aby wypróbować reakcję.' : selected.kind === 'scene' ? 'Kliknij scenę po lewej, aby ją wypróbować.' : 'Kliknij klawisz na liście lub na schemacie.'}</p>
            <button className="quiet" type="button" onClick={() => { reset(); setTrial(null); }}><Icon name="RotateCcw" size={14}/>Resetuj podgląd</button>
          </div>
        </> : <p className="orbit-empty">W kroku „Funkcje i sceny” dodaj scenę lub przypisz działanie w kroku „Sterowanie”.</p>}
      </div>
    </div>
    <div className="summary-bottom">
      <Outcome model={model} played={played} warnings={simulation.warnings}/>
      <section className="summary-project"><h3>Projekt w liczbach</h3><dl className="summary-totals">{[
        ['Pomieszczenia',totals.rooms], ['Obwody',totals.circuits], ['Sceny',totals.scenes], ['Czujniki',devices.length],
      ].map(([label, total]) => <div key={label}><dt>{label}</dt><dd>{total}</dd></div>)}</dl></section>
    </div>
  </section>;
}
