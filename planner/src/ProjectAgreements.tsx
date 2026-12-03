import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from './components';
import { projectAgreements, type AgreementEntry, type AgreementField } from './agreements';
import type { Project } from './model';
import { useSidebarViewport } from './useSidebarViewport';
import './agreements.css';

function Fields({ fields }: { fields: AgreementField[] }) {
  if (!fields.length) return null;
  return <dl className="agreements-fields">{fields.map((field, index) =>
    <div key={index}><dt>{field.label}</dt><dd>{field.value}</dd></div>
  )}</dl>;
}

function EntryBody({ entry }: { entry: AgreementEntry }) {
  return <div className="agreements-entry-body">
    <Fields fields={entry.fields}/>
    {entry.groups.map((group, index) => <section key={index} className="agreements-group">
      <h5>{group.title}</h5>
      <Fields fields={group.fields}/>
    </section>)}
  </div>;
}

export function ProjectAgreements({ project, openHandoff }: { project: Project; openHandoff: () => void }) {
  const sections = useMemo(() => projectAgreements(project), [project]);
  const rooms = sections.find(s => s.id === 'rooms')?.entries ?? [];
  const pendingCount = sections.find(s => s.id === 'pending')?.entries.reduce((sum, e) => sum + e.fields.length, 0) ?? 0;
  const prefix = useId();
  const documentRef = useRef<HTMLDivElement>(null);
  const navRef = useSidebarViewport(781);
  const contextRef = useSidebarViewport(1051);
  const [active, setActive] = useState('investment');
  const [expanded, setExpanded] = useState(false);
  const sectionId = (id: string) => prefix + '-' + id;
  const entryId = (section: string, index: number) => sectionId(section) + '-' + index;

  useEffect(() => {
    const headings = [...(documentRef.current?.querySelectorAll<HTMLElement>('[data-agreement-section]') ?? [])];
    if (!headings.length) return;
    const reverseHeadings = [...headings].reverse();
    const observer = new IntersectionObserver(() => {
      const current = reverseHeadings.find(el => el.getBoundingClientRect().top <= 40) ?? headings[0];
      setActive(current.dataset.agreementSection!);
    }, { rootMargin: '-40px 0px 0px' });
    headings.forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [sections]);

  function navigate(section: string, entry?: number) {
    const element = document.getElementById(entry === undefined ? sectionId(section) : entryId(section, entry));
    if (!element) return;
    setActive(section);
    if (element instanceof HTMLDetailsElement) element.open = true;
    const heading = element.querySelector<HTMLElement>('summary, h3, h4');
    heading?.focus({ preventScroll: true });
    element.scrollIntoView({ block: 'start' });
  }

  function setAllOpen(open: boolean) {
    documentRef.current?.querySelectorAll<HTMLDetailsElement>('details').forEach(item => { item.open = open; });
    setExpanded(open);
  }

  function syncExpansion() {
    const container = documentRef.current;
    setExpanded(!!container?.querySelector('details') && !container.querySelector('details:not([open])'));
  }

  const hasDetails = sections.some(section =>
    ['rooms', 'scenes'].includes(section.id) && section.entries.some(e => e.fields.length || e.groups.length));

  return <section className="project-agreements" aria-labelledby={sectionId('heading')}>
    <header className="agreements-heading">
      <div><p>Spis ustaleń</p><h2 id={sectionId('heading')}>{project.name || 'Projekt KNX'}</h2></div>
    </header>
    <div className="flow-layout agreements-layout">
      <nav ref={navRef} className="agreements-nav" aria-label="Spis treści ustaleń">
        <h3>Spis treści</h3>
        <ul>{sections.map(section => <li key={section.id}>
          <button type="button" onClick={() => navigate(section.id)} aria-controls={sectionId(section.id)} aria-current={active === section.id ? 'location' : undefined}>
            <Icon name={section.icon} size={16}/><span>{section.title}</span>
          </button>
        </li>)}</ul>
      </nav>
      <aside ref={contextRef} className="agreements-context" aria-label="Przegląd projektu">
        <h3>Przegląd projektu</h3>
        <dl className="agreements-counts">
          <div><dt>Pomieszczenia</dt><dd>{project.rooms.length}</dd></div>
          <div><dt>Obwody</dt><dd>{project.rooms.reduce((n, r) => n + r.circuits.length, 0)}</dd></div>
          <div><dt>Punkty sterowania i czujniki</dt><dd>{project.points.length}</dd></div>
          <div><dt>Sceny</dt><dd>{project.scenes.length}</dd></div>
        </dl>
        {rooms.length > 0 && <label className="agreements-jump">Przejdź do pomieszczenia
          <select value="" onChange={event => { if (event.target.value) navigate('rooms', Number(event.target.value)); }}>
            <option value="">Wybierz pomieszczenie</option>
            {rooms.map((room, index) => <option value={index} key={index}>{room.title}{room.meta ? ' · ' + room.meta : ''}</option>)}
          </select>
        </label>}
        {hasDetails && <button className="quiet agreements-expand" type="button" onClick={() => setAllOpen(!expanded)}>
          <Icon name={expanded ? 'ChevronUp' : 'ChevronDown'} size={15}/>{expanded ? 'Zwiń wszystkie' : 'Rozwiń wszystkie'}
        </button>}
        <div className="agreements-actions">
          {pendingCount > 0 && <button type="button" className="quiet" onClick={() => navigate('pending')}><Icon name="TriangleAlert" size={16}/>Do ustalenia ({pendingCount})</button>}
          <button type="button" className="quiet" onClick={openHandoff}><Icon name="FolderOpen" size={16}/>Dokumentacja i eksport</button>
        </div>
      </aside>
      <div ref={documentRef} className="agreements-document">
        {sections.map(section => {
          const foldEntries = section.id === 'rooms' || section.id === 'scenes';
          return <section id={sectionId(section.id)} key={section.id} data-agreement-section={section.id} aria-labelledby={sectionId(section.id + '-title')}>
            <header className="agreements-section-title"><Icon name={section.icon} size={20}/>
              <h3 id={sectionId(section.id + '-title')} tabIndex={-1}>{section.title}</h3>
              {section.id !== 'investment' && section.entries.length > 0 && <span>{section.id === 'pending' ? pendingCount : section.entries.length}</span>}
            </header>
            {!section.entries.length && <p className="agreements-empty">{section.empty}</p>}
            {section.entries.map((entry, index) => {
              const id = entryId(section.id, index);
              const hasBody = Boolean(entry.fields.length || entry.groups.length);
              const title = <><strong>{entry.title}</strong>{entry.meta && <small>{entry.meta}</small>}</>;
              if (foldEntries && hasBody) return <details id={id} key={index} data-agreement-entry="" open={index === 0} onToggle={syncExpansion}>
                <summary><span>{title}</span><Icon name="ChevronDown" size={16}/></summary><EntryBody entry={entry}/>
              </details>;
              return <article id={id} key={index} data-agreement-entry="">
                <h4 tabIndex={-1}>{title}</h4>
                {hasBody && <EntryBody entry={entry}/>}
              </article>;
            })}
          </section>;
        })}
      </div>
    </div>
  </section>;
}
