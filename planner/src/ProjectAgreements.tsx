import { RoomDocuments, type CardActions } from './RoomDocuments';
import { Responsibility } from './InstallationFields';
import { inAutomation } from './installation';
import { reviewItems, type ReviewItem } from './behavior';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from './components';
import { projectAgreements, type AgreementEntry, type AgreementField } from './agreements';
import { categoryIcon, roomIcon, type Project } from './model';
import { useSidebarViewport } from './useSidebarViewport';
import { AgreementCover, AgreementEquipment } from './AgreementVisuals';
import { roomColorStyle } from './room-colors';
import './agreements.css';

function Fields({ fields, resolve }: { fields: AgreementField[]; resolve?: (index: number) => void }) {
  if (!fields.length) return null;
  return <dl className="agreements-fields">{fields.map((field, index) =>
    <div key={index} data-menu-id={field.menuId}><dt>{field.label}</dt><dd>{field.issueIndex !== undefined && resolve
      ? <button className="agreement-correction" type="button" onClick={() => resolve(field.issueIndex!)}>{field.value}<Icon name="ArrowRight" size={14}/></button>
      : field.value}</dd></div>
  )}</dl>;
}

function EntryBody({ entry, resolve }: { entry: AgreementEntry; resolve: (index: number) => void }) {
  return <div className="agreements-entry-body">
    <Fields fields={entry.fields} resolve={resolve}/>
    {entry.groups.map((group, index) => <section key={index} className="agreements-group" data-menu-id={group.menuId} data-outside={group.title.startsWith('Poza KNX') || undefined}>
      <h5>{group.icon && <Icon name={group.icon} size={15}/>} {group.title}</h5>
      <Fields fields={group.fields}/>
    </section>)}
  </div>;
}

export function ProjectAgreements({ cards, project, edit, logoControl, openHandoff, jump, openPlan, showScene }: {
  cards: CardActions;
  edit:(fn:(p:Project)=>void)=>void;
  logoControl: React.ReactNode;
  project: Project; openHandoff: () => void; jump: (item: ReviewItem) => void; openPlan: () => void; showScene: (id: string) => void;
}) {
  const issues = useMemo(() => reviewItems(project), [project]);
  const sections = useMemo(() => projectAgreements(project, issues), [project, issues]);
  const resolve = (index: number) => jump(issues[index]);
  const rooms = sections.find(s => s.id === 'rooms')?.entries ?? [];
  const pendingCount = sections.find(s => s.id === 'pending')?.entries.reduce((sum, e) => sum + e.fields.length, 0) ?? 0;
  const prefix = useId();
  const documentRef = useRef<HTMLDivElement>(null);
  const navRef = useSidebarViewport(781);
  const contextRef = useSidebarViewport(1051);
  const toolsRef = useRef<HTMLDetailsElement>(null);
  const [active, setActive] = useState('investment');
  const [expanded, setExpanded] = useState(false);
  const sectionId = (id: string) => prefix + '-' + id;
  const entryId = (section: string, index: number) => sectionId(section) + '-' + index;

  useEffect(() => {
    const wide = window.matchMedia('(min-width: 781px)');
    const adapt = () => { if (toolsRef.current) toolsRef.current.open = wide.matches; };
    adapt();
    wide.addEventListener('change', adapt);
    return () => wide.removeEventListener('change', adapt);
  }, []);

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

  const foldable = ['rooms', 'scenes', 'pending'];
  const hasDetails = sections.some(section =>
    foldable.includes(section.id) && section.entries.some(e => e.fields.length || e.groups.length));
  const outsideCount=project.rooms.reduce((n,r)=>n+r.circuits.filter(c=>!inAutomation(c)).length,0);
  const counts = [
    { label: 'Pomieszczenia', icon: 'DoorOpen', value: project.rooms.length },
    { label: 'Obwody', icon: 'Lightbulb', value: project.rooms.reduce((n, r) => n + r.circuits.filter(inAutomation).length, 0) },
    ...(outsideCount ? [{label:'Poza KNX',icon:'Layers',value:outsideCount}] : []),
    { label: 'Punkty i czujniki', icon: 'PanelTop', value: project.points.length },
    { label: 'Sceny', icon: 'Clapperboard', value: project.scenes.length },
  ];

  return <section className="project-agreements" aria-labelledby={sectionId('heading')}>
    <header className="agreements-heading">
      <div className="agreement-cover-copy"><p>Spis ustaleń</p><h2 id={sectionId('heading')}>{project.name || 'Projekt KNX'}</h2>
        <dl className="agreements-counts">{counts.map(item => <div key={item.label}>
          <dt><Icon name={item.icon} size={16}/>{item.label}</dt><dd>{item.value}</dd>
        </div>)}</dl>
      </div>
      <AgreementCover key={project.id} project={project}/>
      <div className="stage-toolbar">
        <button className="quiet" onClick={openPlan}><Icon name="Map" size={16}/>Otwórz rzut</button>
        {logoControl}
        <button className="quiet" data-guide="export" onClick={openHandoff}><Icon name="FolderOpen" size={16}/>Eksport</button>
      </div>
    </header>
    {project.rooms.length > 0 && <RoomDocuments project={project} {...cards}/>}
    <Responsibility project={project} edit={edit}/>
    <div className="project-overview">
      <section><h3><Icon name="Clapperboard"/>Sceny</h3>
        {project.scenes.slice(0, 3).map(scene => <button key={scene.id} data-menu-id={scene.id} onClick={() => showScene(scene.id)}>
          <Icon name={scene.icon}/><span>{scene.name}<small>Liczba działań · {scene.actions.length}</small></span><Icon name="ArrowRight" size={15}/>
        </button>)}
        {!project.scenes.length && <button onClick={() => jump({ step: 1, label: 'Sceny', openScenes: true })}>Dodaj pierwszą scenę</button>}
        {project.scenes.length > 3 && <button onClick={() => navigate('scenes')}>Wszystkie sceny ({project.scenes.length})</button>}
      </section>
      <section><h3><Icon name="TriangleAlert"/>Do ustalenia</h3>
        {issues.slice(0, 3).map((item, index) => <button key={index} data-menu-id={item.pointId ?? item.circuitId ?? item.homeId ?? item.sceneId ?? item.roomId} onClick={() => jump(item)}>
          <Icon name={['Layers', 'Settings2', 'PanelTop'][item.step]}/><span>{item.label}<small>{['Przestrzeń', 'Funkcje i sceny', 'Sterowanie'][item.step]}</small></span><Icon name="ArrowRight" size={15}/>
        </button>)}
        {!issues.length && <p className="muted">Brak otwartych ustaleń.</p>}
        {issues.length > 3 && <button onClick={() => navigate('pending')}>Zobacz wszystkie ({pendingCount})</button>}
      </section>
    </div>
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
        <AgreementEquipment key={project.id} project={project}/>
        <details ref={toolsRef} className="agreements-tools">
          <summary><Icon name="Settings2" size={15}/>Narzędzia podsumowania<Icon name="ChevronDown" size={14}/></summary>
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
        </details>
      </aside>
      <div ref={documentRef} className="agreements-document">
        {sections.map(section => {
          const foldEntries = foldable.includes(section.id);
          return <section id={sectionId(section.id)} key={section.id} data-agreement-section={section.id} aria-labelledby={sectionId(section.id + '-title')}>
            <header className="agreements-section-title"><Icon name={section.icon} size={20}/>
              <h3 id={sectionId(section.id + '-title')} tabIndex={-1}>{section.title}</h3>
              {section.id !== 'investment' && section.entries.length > 0 && <span>{section.id === 'pending' ? pendingCount : section.entries.length}</span>}
            </header>
            {!section.entries.length && <p className="agreements-empty">{section.empty}</p>}
            <div className="agreements-entries">{section.entries.map((entry, index) => {
              const id = entryId(section.id, index);
              const hasBody = Boolean(entry.fields.length || entry.groups.length);
              const room = section.id === 'rooms' ? project.rooms[index] : undefined;
              const scene = section.id === 'scenes' ? project.scenes[index] : undefined;
              const icon = room ? roomIcon(room.name) : scene?.icon || section.icon;
              const kinds = room ? [...new Set(room.circuits.map(c => c.kind))] : [];
              const title = <>{section.id !== 'investment' && <span className="agreement-entry-icon" style={room && roomColorStyle(room)}><Icon name={icon} size={17}/></span>}
                <span className="agreement-entry-copy"><strong>{entry.title}</strong>{entry.meta && <small>{entry.meta}</small>}</span>
                {kinds.length > 0 && <span className="agreement-functions" role="img" aria-label={kinds.join(', ')} title={kinds.join(', ')}>
                  {kinds.slice(0, 3).map(kind => <Icon key={kind} name={categoryIcon[kind]} size={13}/>)}{kinds.length > 3 && <span>+{kinds.length - 3}</span>}
                </span>}
                {scene && <small className="agreement-action-count" title="Liczba działań">{scene.actions.length}<Icon name="ListTree" size={13}/></small>}</>;
              if (foldEntries && hasBody) return <details id={id} key={index} data-menu-id={entry.menuId ?? room?.id ?? scene?.id} data-agreement-entry="" onToggle={syncExpansion}>
                <summary>{title}<Icon name="ChevronDown" size={15}/></summary><EntryBody entry={entry} resolve={resolve}/>
              </details>;
              return <article id={id} key={index} data-menu-id={entry.menuId ?? room?.id ?? scene?.id} data-agreement-entry="">
                <h4 tabIndex={-1}>{title}</h4>
                {hasBody && <EntryBody entry={entry} resolve={resolve}/>}
              </article>;
            })}</div>
          </section>;
        })}
      </div>
    </div>
  </section>;
}
