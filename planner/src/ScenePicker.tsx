import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './components';
import { canWrite, homePorts, projectWide } from './home-devices';
import { MAX_SCENE_ACTIONS, canReceiveScene, sceneIdeaName, sceneIdeas, suggestedScene } from './behavior';
import { addSceneRoom, affectedRoomIds, sceneChoiceLabels, sceneHeading, sceneRoomIds } from './scene-rooms';
import { newScene, sceneTemplates, type Project, type Room, type Scene } from './model';

type Transfer = { target?:string; id: string; name: string; icon: string; fresh: boolean; origin?: DOMRect; sequence: number };

function SceneTileContent({ icon, name, ordinal, scene }: {
  icon: string; name: string; ordinal?: string; scene?: Scene;
}) {
  return <>
    <Icon name={icon} size={21}/>
    <span><bdi>{name}</bdi>{ordinal && <> {ordinal}</>}</span>
    <small className="scene-tile-state" aria-hidden="true">
      {scene ? scene.actions.length : <Icon name="Plus" size={12}/>}
    </small>
  </>;
}

function showCard(card: HTMLElement, align = true) {
  // Narrow layouts scroll the outer panel instead of the inner list.
  const list = card.closest<HTMLElement>('.scenes-sidebar-content');
  const viewport = list && getComputedStyle(list).overflowY !== 'visible'
    ? list : card.closest<HTMLElement>('.functions-scenes');
  const smooth = align && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const behavior = smooth ? 'smooth' : 'instant';
  if (viewport && ['auto', 'scroll'].includes(getComputedStyle(viewport).overflowY)) {
    const box = viewport.getBoundingClientRect(), item = card.getBoundingClientRect();
    if (align || item.top < box.top || item.bottom > box.bottom) {
      viewport.scrollBy({top: item.top - box.top - 8, behavior});
    }
  } else card.scrollIntoView({ block: align ? 'start' : 'nearest', behavior });
}

export function ScenePicker({ focus, project, room, configureRoom, sceneId, select, edit, renderEditor }: {
  focus?: {sceneId?:string; target?:string};
  configureRoom: (roomId: string) => void;
  project: Project; room?: Room; sceneId: string; select: (id: string) => void;
  edit: (fn: (project: Project) => void) => void; renderEditor: (scene: Scene) => ReactNode;
}) {
  const id = useId();
  const [pickerOpen, setPickerOpen] = useState(!project.scenes.length);
  const [expanded, setExpanded] = useState<string | null>(sceneId || null);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [arriving, setArriving] = useState<string | null>(null);
  const [landed, setLanded] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [limit, setLimit] = useState('');
  const labels = sceneChoiceLabels(project);
  const writes = homePorts(project).filter(canWrite);
  const ready = room && (room.circuits.some(canReceiveScene) || writes.some(c => c.device.roomIds.includes(room.id)));
  const global = writes.some(c => projectWide(c.device));
  useLayoutEffect(() => { setLimit(''); }, [room?.id]);
  useLayoutEffect(() => {
    if (!sceneId) setPickerOpen(true);
    if (expanded && !project.scenes.some(s => s.id === expanded)) setExpanded(sceneId || null);
  }, [sceneId, expanded, project.scenes]);
  const cards = useRef(new Map<string, HTMLButtonElement>());
  const pending = useRef(new Map<string, Scene>());
  const sequence = useRef(0);
  const ghost = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { pending.current.clear(); }, [project.scenes]);

  const activate = (scene: Scene, fresh: boolean, source?: HTMLElement) => {
    setLimit('');
    select(scene.id);
    setLanded(null);
    setArriving(fresh ? scene.id : null);
    setExpanded(fresh ? null : scene.id);
    setTransfer({ id: scene.id, name: scene.name, icon: scene.icon, fresh, origin: source?.getBoundingClientRect(), sequence: ++sequence.current });
  };
  useLayoutEffect(()=>{
    const scene=project.scenes.find(s=>s.id===focus?.sceneId);
    if (!scene) return;
    setPickerOpen(false);
    setExpanded(scene.id);
    setTransfer({id:scene.id,name:scene.name,icon:scene.icon,fresh:false,sequence:++sequence.current,target:focus?.target});
  },[focus]);
  const add = (name: string, icon: string, source?: HTMLElement, custom = false) => {
    if (!room || !ready) return;
    const key = `${room.id}:${custom ? 'custom' : sceneIdeaName(name)}`;
    const existing = (!custom && project.scenes.find(s => sceneIdeaName(s.name) === sceneIdeaName(name) && sceneRoomIds(project, s).includes(room.id))) || pending.current.get(key);
    if (existing) { activate(existing, false); return; }
    if (project.scenes.length >= 100) return;
    const scene = custom ? newScene(['Nowa scena', 'Sparkles', 'Dom']) : ['Prysznic', 'Wyjazd'].includes(name) ? newScene([name, icon, 'Dom']) : suggestedScene(room, name, icon);
    if (scene.actions.length > MAX_SCENE_ACTIONS) {
      setLimit(`Szablon „${name}” wymaga ${scene.actions.length} działań. Limit wynosi ${MAX_SCENE_ACTIONS}. Wybierz „Własna” i wskaż potrzebne obwody.`);
      return;
    }
    if (!custom && name === 'Prysznic') scene.triggers = ['Czujnik'];
    if (custom || ['Prysznic', 'Wyjazd'].includes(name)) addSceneRoom(project, scene, room.id);
    pending.current.set(key, scene);
    edit(p => p.scenes.push(scene));
    activate(scene, true, source);
  };

  useLayoutEffect(() => {
    if (!transfer) return;
    const card = cards.current.get(transfer.id);
    if (!card) return;
    let cancelled = false, animation: Animation | undefined, focusFrame = 0;
    const finish = () => {
      if (cancelled) return;
      setArriving(null); setExpanded(transfer.id); setLanded(transfer.id);
      setAnnouncement(`${transfer.fresh ? 'Dodano scenę' : 'Otwarto scenę'} ${transfer.name}. Jej funkcje są poniżej.`);
      focusFrame = requestAnimationFrame(() => {
        if (cancelled) return;
        const row=transfer.target && Array.from(card.closest('.scene-card')?.querySelectorAll<HTMLElement>('[data-action-target]') ?? [])
          .find(el=>el.dataset.actionTarget===transfer.target && el.offsetHeight>0);
        const focus=row || card;
        focus.focus({preventScroll:true});
        showCard(focus);
      });
    };
    const frame = requestAnimationFrame(() => {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const moving = ghost.current;
      if (!transfer.fresh || !transfer.origin || reduced || !moving?.animate) { finish(); return; }
      showCard(card, false);
      const target = card.getBoundingClientRect(), origin = transfer.origin;
      const x = target.left + 12 - origin.left, y = target.top + 6 - origin.top;
      animation = moving.animate([
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        { transform: `translate(${x}px, ${y}px) scale(.72)`, opacity: 1, offset: .82 },
        { transform: `translate(${x}px, ${y}px) scale(.65)`, opacity: 0 },
      ], { duration: 460, easing: 'cubic-bezier(.22,.7,.25,1)', fill: 'forwards' });
      animation.finished.then(finish, () => {});
    });
    return () => { cancelled = true; cancelAnimationFrame(frame); cancelAnimationFrame(focusFrame); animation?.cancel(); };
  }, [transfer]);

  return <>
    {(project.scenes.length > 0 || ready) && <div className="scene-shortcuts" role="group" aria-label="Sceny projektu">
      {project.scenes.map(scene => {
        const label = labels.get(scene.id)?.trim() || 'Bez nazwy';
        // Keep the number visible even if a long scene name needs to be clipped.
        const ordinal = sceneHeading(project, scene).slice(scene.name.length).trim();
        return <button key={scene.id} type="button" className="scene-tile" data-menu-id={scene.id} aria-pressed={scene.id === expanded}
          aria-description={`Liczba działań · ${scene.actions.length}`}
          aria-controls={`${id}-${scene.id}`} aria-label={label} title={label} onClick={() => activate(scene, false)}>
          <SceneTileContent scene={scene} icon={scene.icon} name={scene.name.trim() || 'Bez nazwy'} ordinal={ordinal}/>
        </button>;
      })}
      {ready && <button type="button" className="scene-step-toggle" id={`${id}-choices-button`}
        aria-expanded={pickerOpen} aria-controls={`${id}-choices`} title={`Dodaj scenę · ${room.name}`}
        onClick={() => setPickerOpen(v => !v)}>
        <Icon name="Plus" size={20}/>
        <span>Dodaj scenę<small>Dla pomieszczenia: {room.name}</small></span>
        <Icon name={pickerOpen ? 'ChevronUp' : 'ChevronDown'} size={16}/>
      </button>}
    </div>}
    {ready && <section className="scene-accordion-step scene-suggestions" hidden={!pickerOpen}>
      <div id={`${id}-choices`} className="scene-step-body" role="region" aria-labelledby={`${id}-choices-button`}>
        <p className="scene-guide">Wybierz propozycję dla pomieszczenia „{room.name}” lub utwórz własną scenę.</p>
        {limit && <p className="field-warning" role="alert">{limit}</p>}
        {room && <>
          <div className="scene-ideas">{sceneIdeas.map(idea => {
            const existing = project.scenes.find(s => sceneIdeaName(s.name) === idea.name && sceneRoomIds(project, s).includes(room.id));
            return <button type="button" key={idea.name} className={`scene-idea scene-tile ${existing ? 'has-scene' : ''}`}
              aria-label={`${existing ? 'Otwórz' : 'Dodaj'} scenę ${idea.name}`}
              aria-description={existing ? `Liczba działań · ${existing.actions.length}` : idea.description}
              title={existing ? 'Scena już dodana — otwórz jej funkcje' : idea.description}
              disabled={!existing && project.scenes.length >= 100}
              onClick={e => existing ? activate(existing, false) : add(idea.name, idea.icon, e.currentTarget)}>
              <SceneTileContent scene={existing} icon={idea.icon} name={idea.name}/>
            </button>;
          })}
            <button type="button" className="scene-idea scene-tile" aria-label="Dodaj własną scenę"
              disabled={project.scenes.length >= 100} onClick={e => add('Nowa scena', 'Sparkles', e.currentTarget, true)}>
              <SceneTileContent icon="Pencil" name="Własna"/>
            </button>
          </div>
          <div className="row scene-add"><select aria-label="Więcej scen" value="" disabled={project.scenes.length >= 100} onChange={e => { const template = sceneTemplates[Number(e.target.value)]; if (e.target.value && template) add(template[0], template[1], e.currentTarget); }}><option value="">Więcej scen…</option>{sceneTemplates.map((t, i) => <option key={t[0]} value={i}>{t[0]}</option>)}</select></div>
        </>}
      </div>
    </section>}
    {global && <button type="button" className="outline full" disabled={project.scenes.length >= 100} onClick={e => {
      const scene = newScene(['Nowa scena', 'Sparkles', 'Dom']);
      edit(p => p.scenes.push(scene));
      activate(scene, true, e.currentTarget);
    }}><Icon name="Plus" size={16}/>Dodaj scenę integracji</button>}
    {room && !ready && !global && <div className="scene-prerequisite">
      <p>{room.circuits.length ? 'Aby dodać scenę, ustaw obwód, którym można sterować.' : 'Najpierw dodaj obwód w pomieszczeniu „' + room.name + '”.'}</p>
      <button className="outline full" type="button" onClick={() => configureRoom(room.id)}><Icon name="ArrowLeft" size={15}/>Przejdź do obwodów</button>
    </div>}
    <section className="scene-collection" aria-label="Twoje sceny">
      {!expanded && <div className="scene-collection-heading"><h3>Twoje sceny <small>({project.scenes.length})</small></h3></div>}
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
      {!project.scenes.length && <div className="scene-collection-empty"><Icon name="Layers" size={24}/><p>Tutaj pojawią się dodane sceny.</p></div>}
      {[...project.scenes].reverse().sort((a, b) => Number(b.id === expanded) - Number(a.id === expanded)).map(scene => {
        const roomIds = affectedRoomIds(project, scene);
        const scope = roomIds.length === 1 ? project.rooms.find(r => r.id === roomIds[0])?.name : roomIds.length ? `Pomieszczenia: ${roomIds.length}` : global ? 'Integracje projektu' : 'Wybierz pomieszczenia';
        const open = expanded === scene.id;
        return <section className={`scene-card ${open ? 'is-open' : ''} ${arriving === scene.id ? 'is-arriving' : ''} ${landed === scene.id ? 'is-arrived' : ''}`} key={scene.id} data-scene-id={scene.id}>
          <h3><button type="button" ref={node => { if (node) cards.current.set(scene.id, node); else cards.current.delete(scene.id); }} className="scene-card-toggle" id={`${id}-${scene.id}-button`} aria-label={`Funkcje sceny ${scene.name}`} aria-expanded={open} aria-controls={`${id}-${scene.id}`} onClick={() => open ? setExpanded(null) : activate(scene, false)}><span className="scene-symbol"><Icon name={scene.icon} size={20}/></span><span><strong>{scene.name}</strong><small>{scope}</small></span>{landed === scene.id && transfer?.fresh && <span className="scene-added-label">Dodano</span>}<Icon name={open ? 'ChevronUp' : 'ChevronDown'} size={16}/></button></h3>
          <div id={`${id}-${scene.id}`} className="scene-card-content" role="region" aria-labelledby={`${id}-${scene.id}-button`} hidden={!open}>{open && renderEditor(scene)}</div>
        </section>;
      })}
    </section>
    {transfer?.fresh && arriving === transfer.id && transfer.origin && createPortal(<div key={transfer.sequence} ref={ghost} className="scene-transfer-ghost" aria-hidden="true" style={{ left: transfer.origin.left, top: transfer.origin.top, width: transfer.origin.width, height: transfer.origin.height }}><Icon name={transfer.icon} size={23}/><strong>{transfer.name}</strong></div>, document.body)}
  </>;
}
