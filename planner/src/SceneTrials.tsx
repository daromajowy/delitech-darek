import { useMemo, useState } from 'react';
import { Modal, Icon } from './components';
import type { SimState } from './behavior';
import type { Project, Scene } from './model';
import { recordTrial, sceneSignature, sceneTrial, type TrialLog } from './scene-trials';
import { sceneChoiceLabels } from './scene-rooms';

export function SceneTrials({project,selected,log,openDiagram}: {
  project:Project; selected?:string; log:TrialLog; openDiagram:(id:string)=>void;
}) {
  const [picked,setPicked] = useState('');
  const [initial,setInitial] = useState<SimState>({});
  const [,refresh] = useState(0);
  const signatures = useMemo(() => new Map(project.scenes.map(s => [s.id, sceneSignature(project,s)])),[project]);
  const labels = useMemo(() => sceneChoiceLabels(project),[project]);
  const status = (scene:Scene) => {
    const entry = log.get(scene.id);
    return entry && entry.signature === signatures.get(scene.id) ? entry.ok : undefined;
  };
  const passed = project.scenes.filter(s => status(s) === true).length;
  const scene = project.scenes.find(s => s.id === picked);
  const trial = useMemo(() => scene && sceneTrial(project,scene,initial), [project,scene,initial]);
  const test = (s:Scene, values:SimState = {}) => {
    recordTrial(log, project, s, sceneTrial(project,s,values).ok);
    setInitial(values); setPicked(s.id); refresh(n=>n+1);
  };
  if (!project.scenes.length) return null;
  return <>
    <button className="quiet trial-count" title="Testy scen i oś czasu" onClick={() =>
      test(project.scenes.find(s => s.id === selected) ?? project.scenes.find(s=>!status(s)) ?? project.scenes[0])}>
      <Icon name="ListTree" size={16}/>Testy scen · {passed}/{project.scenes.length}</button>
    {scene && trial && <Modal title="Testy scen" onClose={() => setPicked('')}>
      <div className="row spread trial-head"><span role="status">Bez uwag · {passed} z {project.scenes.length}</span>
        <button type="button" className="primary" onClick={() => {
          for (const s of project.scenes) recordTrial(log,project,s,sceneTrial(project,s).ok);
          test(project.scenes.find(s => status(s) === false) ?? scene);
        }}>Przetestuj wszystkie</button></div>
      <p className="small muted">Każda scena startuje osobno. Wyniki dotyczą symulacji w otwartym projekcie. Test nie wysyła poleceń do instalacji.</p>
      <div className="knx-history">
        <section aria-label="Wyniki scen">{project.scenes.map(s => <button key={s.id} type="button" className="outline"
          aria-pressed={s.id === picked} onClick={() => test(s)}>
          {labels.get(s.id)}<small>{status(s) === true ? '✓ Bez uwag' : status(s) === false ? 'Do sprawdzenia' : 'Bez próby'}</small></button>)}</section>
        <section><h3>{labels.get(scene.id)}</h3>
          {trial.warnings.map(w => <p key={w} className="field-warning">{w}</p>)}
          <div className="row"><button className="outline" type="button" onClick={() => {setPicked('');openDiagram(scene.id);}}>Pokaż na schemacie</button></div>
          {trial.targets.some(t=>t.options.length>0) && <details className="flow-details"><summary>Stan początkowy</summary>
            {trial.targets.filter(t=>t.options.length).map(t=><label className="trial-start" key={t.id}>{t.label}
              <select value={initial[t.id] || ''} onChange={e => test(scene,{...initial,[t.id]:e.target.value})}>
                <option value="">Nieznany</option>{t.options.map(v=><option key={v}>{v}</option>)}
              </select></label>)}
          </details>}
          <h3>Oś czasu</h3>
          {!trial.timeline.length && <p>Brak działań do pokazania.</p>}
          <ol className="trial-timeline">{trial.timeline.map((event,i) => <li key={i}>
            <strong>{event.seconds} s</strong><span>{event.label}<br/>{event.before} → {event.value}</span></li>)}</ol>
        </section>
      </div>
    </Modal>}
  </>;
}
