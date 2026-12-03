import { useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import { Icon } from './components';
import { findCircuit, initialStateOptions, type Simulation } from './behavior';
import { type Project } from './model';
import { OrbitDiagram } from './OrbitDiagram';
import { orbitModel, orbitOptions, type OrbitOption } from './orbit-model';
import './orbit-review.css';

interface Props {
  project: Project;
  simulation: Simulation;
  run: (target: string, action: string, label: string) => void;
  reset: () => void;
  setInitial: (id: string, value: string) => void;
  openHandoff: () => void;
}

export function OrbitReview({ project, simulation, run, reset, setInitial, openHandoff }: Props) {
  const options = useMemo(() => orbitOptions(project), [project]);
  const [mode, setMode] = useState<OrbitOption['kind']>(project.scenes.length ? 'scene' : 'key');
  const [selection, setSelection] = useState({scene: '', key: ''});
  const [trial, setTrial] = useState<{option: string; source: string | null; sequence: number} | null>(null);
  const choices = options.filter(option => option.kind === mode);
  const selected = choices.find(option => option.id === selection[mode]) ?? choices[0];
  const played = !!trial && !!selected && trial.option === selected.id;
  const model = useMemo(() => selected && orbitModel(project, options, selected, played ? simulation : undefined),
    [project, options, selected, played, simulation]);
  const direct = selected?.kind === 'key' && findCircuit(project, selected.command.target);
  const initialValues = direct && initialStateOptions(direct);
  const needsInitial = direct && ['Włącz / wyłącz', 'Otwórz / zamknij', 'Rozjaśnij', 'Przyciemnij'].includes(selected.command.action);
  const selectMode = (next: OrbitOption['kind']) => { setMode(next); setTrial(null); };
  const selectOption = (id: string) => { setSelection(previous => ({...previous, [mode]: id})); setTrial(null); };

  function launch(sourceId?: string) {
    if (!selected || !model) return;
    const option = sourceId ? options.find(o => o.kind === 'key' && o.id === sourceId) : selected;
    if (!option) return;
    run(option.command.target, option.command.action, option.kind === 'scene' ? `scena ${option.title}` : option.detail);
    setTrial(prev => ({option: selected.id, source: sourceId ?? selected.source?.id ?? null, sequence: (prev?.sequence ?? 0) + 1}));
  }

  return <section className="orbit-workspace" aria-labelledby="orbit-heading">
    <header className="orbit-intro">
      <div><h2 id="orbit-heading">Orbita</h2><p>Wybierz scenę lub klawisz i sprawdź, co wydarzy się w pomieszczeniach.</p></div>
      <button className="quiet" type="button" onClick={openHandoff}><Icon name="FolderOpen" size={16}/>Dokumentacja i przekazanie</button>
    </header>
    <div className="orbit-board">
      <aside className="orbit-chooser" aria-label="Wybór sceny lub klawisza">
        <h3>Wybierz</h3>
        <div className="orbit-kinds" role="group" aria-label="Rodzaj sterowania">
          <button type="button" aria-pressed={mode === 'scene'} onClick={() => selectMode('scene')}>Sceny</button>
          <button type="button" aria-pressed={mode === 'key'} onClick={() => selectMode('key')}>Klawisze</button>
        </div>
        <div className="orbit-choices">{choices.map(option => <button key={option.id} type="button" className="orbit-selection" aria-pressed={selected?.id === option.id} onClick={() => selectOption(option.id)}>
          <Icon name={option.icon} size={19}/><span><strong>{option.title}</strong><small>{option.detail}</small></span>
        </button>)}</div>
      </aside>
      <div className="orbit-content">
        {selected && model ? <>
          <div className="orbit-toolbar"><div><small>{mode === 'scene' ? 'Scena' : 'Klawisz'}</small><h3>{model.title}</h3></div>
            <button type="button" className="orbit-launch" onClick={() => launch()}><Play size={14} aria-hidden="true"/>{mode === 'scene' ? 'Uruchom scenę' : 'Wypróbuj klawisz'}</button>
          </div>
          <OrbitDiagram model={model} activeSource={played ? trial.source : null} runId={played ? trial.sequence : 0} onSource={launch}/>
          <div className="orbit-feedback"><p role="status">{played
            ? simulation.warnings.length ? 'Podgląd wymaga uzupełnienia ustawień.' : `Wypróbowano: ${model.title}.`
            : mode === 'key' ? selected.detail : model.inputs.length ? 'Kliknij przypisany klawisz na schemacie lub uruchom scenę.' : 'Możesz wypróbować tę scenę. W projekcie nie przypisano do niej klawisza.'}</p>
            <button className="quiet" type="button" onClick={() => { reset(); setTrial(null); }}><Icon name="RotateCcw" size={14}/>Resetuj podgląd</button>
          </div>
          {played && simulation.warnings.length > 0 && <ul className="orbit-warnings">{simulation.warnings.map(w => <li key={w}>{w}</li>)}</ul>}
          {needsInitial && initialValues && initialValues.length > 0 && <label className="orbit-initial">Stan początkowy w symulacji · {direct.name}
            <select value={simulation.values[direct.id] ?? ''} onChange={e => { setInitial(direct.id, e.target.value); setTrial(null); }}>
              <option value="" disabled>Wybierz stan</option>{[...new Set([...initialValues, ...(simulation.values[direct.id] ? [simulation.values[direct.id]] : [])])].map(value => <option key={value}>{value}</option>)}
            </select></label>}
        </> : <div className="orbit-empty"><Icon name={mode === 'scene' ? 'Clapperboard' : 'MousePointer2'} size={28}/>
          <h3>{mode === 'scene' ? 'Brak scen w projekcie' : 'Brak przypisanych klawiszy'}</h3>
          <p>{mode === 'scene' ? 'Dodaj scenę w kroku „Funkcje i sceny”.' : 'W kroku „Sterowanie” przypisz do klawisza urządzenie lub scenę.'}</p></div>}
      </div>
    </div>
  </section>;
}
