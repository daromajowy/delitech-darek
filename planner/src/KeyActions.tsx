import { canCommand, homeLayer, visibleCircuit, type Layer } from './installation';
import { usePlanLayers } from './LayerContext';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { circuitCodes } from './circuit-plan';
import { ActionField } from './ActionField';
import { Icon, Tool } from './components';
import { actionOptions, resolveKeyCommands } from './behavior';
import { canWrite, homeLocation, homeName, homePort, homePorts } from './home-devices';
import { commandsOf, MAX_KEY_TARGETS, type KeyCommand, type KeyPress } from './key-commands';
import { circuitIcon } from './circuit-catalog';
import type { Project } from './model';
import { sceneChoiceLabels } from './scene-rooms';
import './key-actions.css';

const filters = ['Wszystkie', 'Obwody', 'Sceny', 'Urządzenia', 'Wybrane'] as const;
type Filter = typeof filters[number];
type Choice = { id: string; name: string; icon: string; detail: string };
type Group = { id: string; title: string; kind: Filter; rows: Choice[] };

function groupedTargets(project: Project, roomId: string, visible:readonly Layer[], assigned:Set<string>): Group[] {
  const groups: Group[] = [];
  const labels = sceneChoiceLabels(project);
  const codes = circuitCodes(project);
  const sceneGroup: Group = {id: 'scenes', title: 'Sceny', kind: 'Sceny', rows: project.scenes.map(s => ({
    id: s.id, name: labels.get(s.id)!, icon: s.icon, detail: 'Działania · ' + s.actions.length,
  }))};
  const rooms = [...project.rooms].sort((a,b) => Number(b.id === roomId) - Number(a.id === roomId));
  for (const room of rooms) {
    const rows = room.circuits.filter(c=>canCommand(c) && (visibleCircuit(c,visible)||assigned.has(c.id))).map(c => ({ id: c.id, name: c.name, icon: circuitIcon(c), detail: [codes.get(c.id), c.control].filter(Boolean).join(' · ') }));
    groups.push({ id: room.id, title: room.name + ' · ' + room.floor, kind: 'Obwody', rows });
  }
  groups.splice(rooms[0]?.id === roomId ? 1 : 0, 0, sceneGroup);
  const ports = homePorts(project).filter(port=>canWrite(port) && (visible.includes(homeLayer(port.device.kind))||assigned.has(port.id)));
  for (const d of project.homeDevices ?? []) groups.push({
    id: d.id, title: homeName(d), kind: 'Urządzenia',
    rows: ports.filter(port => port.device.id === d.id).map(port => ({
      id: port.id, name: port.field.name, icon: port.icon, detail: homeLocation(project,d) || 'Urządzenie domu',
    })),
  });
  return groups;
}

function KeyPicker({project, roomId, label, commands, close, save}: {
  project: Project; roomId: string; label: string; commands: KeyCommand[];
  close: () => void; save: (commands: KeyCommand[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const title = useId();
  const [picked, setPicked] = useState(() => commands.map(c => c.target).filter(Boolean));
  const [filter, setFilter] = useState<Filter>('Wszystkie');
  const [query, setQuery] = useState('');
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    if (window.matchMedia('(pointer: fine)').matches) search.current?.focus();
    return () => el.close();
  }, []);
  useLayoutEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [filter,query]);
  const chosen = new Set(picked);
  const words = query.toLocaleLowerCase('pl').trim().split(/\s+/);
  const visible=usePlanLayers();
  const groups = groupedTargets(project, roomId, visible, chosen)
    .filter(group => filter === 'Wszystkie' || filter === 'Wybrane' || group.kind === filter)
    .map(group => ({...group, rows: group.rows.filter(row => {
      if (filter === 'Wybrane' && !chosen.has(row.id)) return false;
      const text = [group.title,row.name,row.detail].join(' ').toLocaleLowerCase('pl');
      return words.every(w => text.includes(w));
    })})).filter(group => group.rows.length);
  const apply = () => {
    const previous = new Map(commands.map(c => [c.target,c]));
    save(picked.map(target => previous.get(target) ?? {
      target, action: homePort(project,target) ? 'Do ustalenia' : actionOptions(project,target)[0],
    }));
    close();
  };
  return <dialog ref={dialog} className="key-picker" aria-labelledby={title}
    onCancel={e => { e.preventDefault(); close(); }} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); } }}>
    <header>
      <div className="row spread"><div><span className="small">{label}</span>
        <h3 id={title}>Wybierz obwody i sceny</h3></div><Tool icon="X" label="Zamknij wybór" onClick={close}/></div>
      <label className="key-search"><Search size={16} aria-hidden="true"/>
        <input ref={search} type="search" value={query} aria-label="Szukaj celów"
          placeholder="Szukaj po nazwie lub pomieszczeniu" onChange={e => setQuery(e.target.value)}/></label>
      <div className="key-filters" role="group" aria-label="Pokaż cele">
        {filters.map(name => <button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)}>
          {name}{name === 'Wybrane' && ' (' + picked.length + ')'}</button>)}
      </div>
    </header>
    <div className="key-options" ref={scroller} data-picked={picked.length}>
      {groups.map(group => {
        const ids = group.rows.map(row => row.id);
        const remaining = ids.filter(id => !chosen.has(id));
        return <section key={group.id} aria-label={group.title}>
          <div className="row spread"><h4>{group.title}</h4>
            {ids.length > 1 && <button className="quiet" type="button" disabled={picked.length + remaining.length > MAX_KEY_TARGETS}
              onClick={() => setPicked(remaining.length ? [...picked,...remaining] : picked.filter(id => !ids.includes(id)))}>
              <Icon name={remaining.length ? 'Plus' : 'Minus'} size={14}/>{remaining.length ? 'Dodaj wszystkie' : 'Odznacz grupę'}
            </button>}</div>
          <div className="key-option-grid">{group.rows.map(row => {
            const on = chosen.has(row.id);
            return <button key={row.id} type="button" className="key-option" aria-pressed={on}
              aria-label={group.title + ' · ' + row.name} disabled={!on && picked.length >= MAX_KEY_TARGETS}
              onClick={() => setPicked(on ? picked.filter(id => id !== row.id) : [...picked,row.id])}>
              <Icon name={row.icon} size={19}/><span>{row.name}<small>{row.detail}</small></span>
              <i><Icon name={on ? 'Check' : 'Plus'} size={15}/></i>
            </button>;
          })}</div>
        </section>;
      })}
      {!groups.length && <p className="small muted" role="status">{filter === 'Wybrane' && !picked.length
        ? 'Jeszcze nic nie zaznaczono.' : 'Brak pasujących pozycji. Zmień filtr lub dodaj obwody i sceny w kroku 02.'}</p>}
    </div>
    <footer><span aria-live="polite">{picked.length === MAX_KEY_TARGETS ? 'Limit ' : 'Wybrano '}{picked.length}</span>
      <button className="quiet" type="button" onClick={close}>Anuluj</button>
      <button className="primary" type="button" onClick={apply}>{picked.length ? 'Zastosuj' : 'Wyczyść wybór'}</button>
    </footer>
  </dialog>;
}

export function KeyActions({project, roomId, press, label, change, preview}: {
  project: Project; roomId: string; press: KeyPress; label: string;
  change: (commands: KeyCommand[]) => void; preview: () => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const commands = commandsOf(press);
  const multi = commands.length > 1;
  const conflicts = multi ? resolveKeyCommands(project,commands).conflicts : [];
  const remove = (index: number) => change(commands.filter((_,i) => i !== index));
  return <section className="key-actions" aria-label={label}>
    <div className="key-actions-bar">
      <strong>{label}{multi && ' · ' + commands.length}</strong>
      <button ref={trigger} type="button" className="key-actions-add" aria-label={label + ' · wybierz obwody i sceny'}
        aria-haspopup="dialog" onClick={() => setOpen(true)}><Icon name="Plus" size={16}/> {multi ? 'Dodaj lub zmień' : 'Dodaj kilka'}</button>
    </div>
    {!!conflicts.length && <div role="alert" className="key-conflicts">
      {conflicts.map(message => <p key={message} className="field-warning">{message}</p>)}
    </div>}
    {commands.map((cmd,i) => <div className={'key-action-row' + (multi ? ' is-multi' : '')} key={i}>
      <ActionField compact={multi} project={project} value={cmd} label={i ? label + ' ' + (i + 1) : label}
        usedTargets={new Set(commands.filter((_,j) => j !== i).map(c => c.target))}
        change={next => {
          if (!next.target && multi) remove(i);
          else change(commands.map((item,j) => i === j ? next : item));
        }}/>
      {multi && <Tool icon="Minus" label={label + ' · usuń działanie ' + (i + 1)} onClick={() => remove(i)}/>}
    </div>)}
    {multi && <button type="button" className="outline full" onClick={preview}>
      <Icon name="Network" size={15}/>Sprawdź razem ({commands.length})</button>}
    {open && <KeyPicker project={project} roomId={roomId} label={label} commands={commands}
      close={() => { setOpen(false); requestAnimationFrame(() => trigger.current?.focus({preventScroll:true})); }} save={change}/>}
  </section>;
}
