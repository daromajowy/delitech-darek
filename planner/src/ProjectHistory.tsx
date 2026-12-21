import { useEffect, useRef, useState } from 'react';
import { request } from './api';
import { Modal } from './components';
import { compareProjects } from './history';
import type { Project } from './model';

type Revision = {revision:number; created_at:string; author:string};
const date = (value:string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('pl-PL') : 'Brak daty';
export function ProjectHistory({project, close, restored, download}: {
  project:Project; close:()=>void; restored:(p:Project)=>void; download:(p:Project)=>void;
}) {
  const [versions,setVersions] = useState<Revision[]>([]);
  const [selected,setSelected] = useState('');
  const [snapshot,setSnapshot] = useState<Project>();
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);
  const [loading,setLoading] = useState(true);
  const sequence = useRef(0);
  const scope = '&project=' + encodeURIComponent(project.id);
  useEffect(() => {
    let active = true;
    request<{revisions:Revision[]}>('revisions'+scope)
      .then(data => { if (active) setVersions(data.revisions); })
      .catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  },[scope]);
  async function select(key:string) {
    const id = ++sequence.current;
    setError(''); setSelected(key); setSnapshot(undefined); setLoading(true);
    try {
      const result = await request<{project:Project}>(key+scope);
      if (sequence.current === id) setSnapshot(result.project);
    } catch (e) {
      if (sequence.current === id) setError(e instanceof Error ? e.message : 'Błąd odczytu wersji.');
    } finally { if (sequence.current === id) setLoading(false); }
  }
  async function restore() {
    if (saving || !snapshot || !window.confirm('Przywrócić wersję ' + snapshot.revision + ' jako nową? Bieżące załączniki, przekazane briefy i dostęp pozostaną bez zmian.')) return;
    setSaving(true); setError('');
    try {
      const result = await request<{project:Project}>('restore','POST',{project:project.id,revision:project.revision,version:snapshot.revision});
      restored(result.project);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nie udało się przywrócić wersji.'); setSaving(false);
    }
  }
  const changes = snapshot ? compareProjects(snapshot,project) : [];
  const missing = snapshot?.attachments.filter(a => !project.attachments.some(b => b.id === a.id)) ?? [];
  return <Modal title="Historia projektu" onClose={() => { if (!saving) close(); }}>
    <div className="knx-history">
      <section><h3>Ostatnie wersje · do 30</h3>
        {versions.map(v => <button key={v.revision} className="outline" type="button" disabled={saving}
          aria-pressed={selected === 'revision&revision='+v.revision} onClick={() => select('revision&revision='+v.revision)}>
          <span>Wersja {v.revision}{v.revision === project.revision && ' · bieżąca'}</span>
          <small>{v.author} · {date(v.created_at)}</small></button>)}
        {!!project.submissions.length && <h3>Przekazane briefy</h3>}
        {[...project.submissions].reverse().map(s => <button key={s.id} className="outline" type="button" disabled={saving}
          aria-pressed={selected === 'submission&id='+s.id} onClick={() => select('submission&id='+s.id)}>
          Brief · wersja {s.revision}<small>{date(s.createdAt)}</small></button>)}
      </section>
      <section>
        {error && <p className="field-warning" role="alert">{error}</p>}
        {loading ? <p role="status">Pobieranie historii…</p> : !snapshot ? <p>Wybierz zapis lub przekazany brief, aby porównać go z bieżącą wersją {project.revision}.</p> : <>
          <h3>Zmiany od wersji {snapshot.revision} do {project.revision} · {changes.length}</h3>
          {!changes.length && <p>Brak zmian w porównywanych danych.</p>}
          <div className="row"><button className="outline" onClick={() => download(snapshot)}>Pobierz kopię JSON</button>
            {selected.startsWith('revision') && snapshot.revision < project.revision && <button className="primary"
              disabled={saving || missing.length > 0} onClick={restore}>{saving ? 'Przywracanie…' : 'Przywróć jako nową wersję'}</button>}</div>
          {!!missing.length && <p className="field-warning">Brak załączników w projekcie · {missing.map(a=>a.name).join(', ')}</p>}
          <ul>{changes.map((change,i) => <li key={i}>{change}</li>)}</ul>
        </>}
      </section>
    </div>
  </Modal>;
}
