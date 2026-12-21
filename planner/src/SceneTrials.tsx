import { useMemo, useState } from 'react';
import { Modal, Icon } from './components';
import type { Project } from './model';
import { sceneTrial, trialStatus, type RunTrials } from './scene-trials';
import { sceneChoiceLabels } from './scene-rooms';

export function SceneTrials({project,selected,runTrials,openDiagram}: {
  project:Project; selected?:string; runTrials:RunTrials; openDiagram:(id:string)=>void;
}) {
  const [picked,setPicked] = useState('');
  const labels = useMemo(() => sceneChoiceLabels(project),[project]);
  const current = project.scenes.filter(s=>s.trial && !s.trial.stale);
  const passed = current.filter(s=>s.trial?.ok).length;
  const scene = project.scenes.find(s => s.id === picked);
  const initial = useMemo(() => Object.fromEntries(scene?.trial?.initial ?? []),[scene]);
  const trial = useMemo(() => scene && sceneTrial(project,scene,initial), [project,scene,initial]);
  if (!project.scenes.length) return null;
  return <>
    <button className="quiet trial-count" title="Testy scen i oś czasu · liczba prób bez uwag" onClick={() =>
      setPicked((project.scenes.find(s => s.id === selected) ?? project.scenes.find(s=>!s.trial || s.trial.stale) ?? project.scenes[0]).id)}>
      <Icon name="ListTree" size={16}/>Testy scen · {passed}/{project.scenes.length}</button>
    {scene && trial && <Modal title="Testy scen" onClose={() => setPicked('')}>
      <div className="row spread trial-head"><span role="status">Bez uwag · {passed} z {project.scenes.length}<br/><small>Sprawdzono {current.length} · Z uwagami {current.length-passed}</small></span>
        <button type="button" className="primary" onClick={() => runTrials(project.scenes.map(s=>s.id))}>Przetestuj wszystkie</button></div>
      <p className="small muted">Wyniki symulacji zapisują się w projekcie. Każda scena startuje osobno. Test nie wysyła poleceń do instalacji.</p>
      <div className="knx-history">
        <section aria-label="Wyniki scen">{project.scenes.map(s => <button key={s.id} type="button" className="outline"
          aria-pressed={s.id === picked} onClick={() => setPicked(s.id)}>
          {labels.get(s.id)}<small>{trialStatus(s)}</small></button>)}</section>
        <section><h3>{labels.get(scene.id)}</h3>
          <p className="small" data-trial-status={trialStatus(scene)}>{trialStatus(scene)}
            {scene.trial && ' · ' + new Date(scene.trial.testedAt).toLocaleString('pl-PL')}</p>
          {trial.warnings.map(w => <p key={w} className="field-warning">{w}</p>)}
          <div className="row"><button type="button" className="primary" onClick={()=>runTrials([scene.id],initial)}>Przetestuj scenę</button>
            <button className="outline"  type="button" onClick={() => {setPicked('');openDiagram(scene.id);}}>Pokaż na schemacie</button></div>
          {trial.targets.some(t=>t.options.length>0) && <details className="flow-details"><summary>Stan początkowy</summary>
            {trial.targets.filter(t=>t.options.length).map(t=><label className="trial-start" key={t.id}>{t.label}
              <select value={initial[t.id] || ''} onChange={e => runTrials([scene.id],{...initial,[t.id]:e.target.value})}>
                <option value="">Nieznany</option>{t.options.map(v=><option key={v}>{v}</option>)}
              </select></label>)}
          </details>}
          <h3>{!scene.trial || scene.trial.stale ? 'Podgląd osi czasu' : 'Oś czasu'}</h3>
          {!trial.timeline.length && <p>Brak działań do pokazania.</p>}
          <ol className="trial-timeline">{trial.timeline.map((event,i) => <li key={i}>
            <strong>{event.seconds} s</strong><span>{event.label}<br/>{event.before} → {event.value}</span></li>)}</ol>
        </section>
      </div>
    </Modal>}
  </>;
}
