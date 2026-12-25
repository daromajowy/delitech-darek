import { ScreenColor } from './DaliControls';
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Icon, Modal, Tool } from './components';
import type { SimState } from './behavior';
import { roomIcon, type Point, type Project } from './model';
import { smartGroups, smartRows, type SmartRow } from './smart-control';
import './smart-control.css';

type Props = {
  project: Project; point: Point; active?: string; choose: (id: string) => void; simulate: boolean; states?: SimState;
};

function FunctionRow({ row, selected, select, simulate, list, trial, setTrial }: {
  row: SmartRow; selected: boolean; select: () => void; simulate: boolean; list: boolean;
  trial?: number; setTrial: (value: number) => void;
}) {
  const { scale, status, name, icon, number, free, reserved, tap, hold } = row;
  const level = trial ?? scale?.value;
  const value = scale && level !== undefined ? scale.format(level) : status;
  const label = (simulate ? 'Wypróbuj' : 'Edytuj') + ' funkcję ' + number + ' · ' + name;
  const description = [...tap, ...hold.map(text => 'Przytrzymanie · ' + text)].join('\n');
  const disabled = simulate && (free || reserved);
  const lit = row.group === 'Oświetlenie' && (level !== undefined ? level > 0 : ['Włącz', 'Włączone'].includes(status));
  const position = level ?? (scale ? Math.round((scale.min + scale.max) / 2) : 0);
  return <div className="sc5-function" data-selected={selected} data-unassigned={free || reserved} data-lit={lit}>
    <button type="button" className="sc5-target" disabled={disabled} onClick={select}
      aria-label={label} aria-pressed={selected} title={description || label}>
      {(list || free || reserved) && <span className="sc5-index">{number}</span>}
      <span className="sc5-copy">
        <span className="sc5-name">{name}{!!hold.length && !list && <Icon name="Hand" size={11}/>}</span>
        {list ? <>
          {tap.map((text, i) => <span className="sc5-detail" key={i}>{text}</span>)}
          {hold.map((text, i) => <span className="sc5-detail" key={'h' + i}>Przytrzymanie · {text}</span>)}
        </> : !scale && status && <span className="sc5-detail">{status}</span>}
      </span>
      <span className="sc5-icon"><Icon name={icon} size={16}/></span>
    </button>
    {!list && scale && <label className="sc5-slider" data-known={level !== undefined}>
      <span className="sc5-reading" title={value}>
        <span aria-hidden="true">{scale.value === undefined ? status : ''}</span>
        <span>{value}</span>
      </span>
      <input type="range" min={scale.min} max={scale.max} step={1} value={position}
        aria-label={scale.name + ' · ' + name} aria-valuetext={value}
        style={{ '--sc5-level': (position - scale.min) * 100 / (scale.max - scale.min) + '%' } as CSSProperties}
        onChange={event => setTrial(event.currentTarget.valueAsNumber)}
        onPointerUp={event => { if (level === undefined) setTrial(event.currentTarget.valueAsNumber); }}/>
    </label>}
    {!list && row.dali && row.dali.type!=='DT6' && <ScreenColor name={name} d={row.dali} initial={row.look??{}}/>}
  </div>;
}

export function SmartControl({ project, point, active, choose, simulate, states }: Props) {
  const [group, setGroup] = useState('');
  const [list, setList] = useState(false);
  const [trials, setTrials] = useState<Record<string, number>>({});
  const [reset, setReset]=useState(0);
  const [expanded, setExpanded] = useState(false);
  useLayoutEffect(() => { setTrials({}); }, [states, point.bindings]);
  const body = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => smartRows(project, point, states), [project, point, states]);
  const activeGroup = rows.find(row => row.id === active)?.group;
  useLayoutEffect(() => {
    // An external selection (e.g. the diagram) can be outside the current filter.
    setGroup(current => current === activeGroup ? current : '');
  }, [active, activeGroup]);
  const room = project.rooms.find(r => r.id === point.roomId)?.name || 'Dom';
  const tabs = Object.entries(smartGroups).filter(([name]) => rows.some(r => r.group === name));
  const filter = tabs.some(([name]) => name === group) ? group : '';
  const next = rows.find(row => row.free && row.id === active) ?? rows.find(row => row.free);
  const empty = rows.every(row => row.free || row.reserved);
  const title = list ? 'Przypisania' : filter || room;

  // Scroll inside the glass only. Selecting a function must not move the whole sidebar.
  useLayoutEffect(() => {
    const box = body.current;
    const item = box?.querySelector<HTMLElement>('.sc5-entry:not([hidden]) [data-selected="true"]');
    if (!box || !item) return;
    const bounds = box.getBoundingClientRect(), rect = item.getBoundingClientRect();
    if (rect.top < bounds.top) box.scrollTop += rect.top - bounds.top;
    else if (rect.bottom > bounds.bottom) box.scrollTop += rect.bottom - bounds.bottom;
  }, [active, activeGroup, filter, list, expanded, point.bindings.length]);

  function show(category: string, assignments = false) {
    setGroup(category);
    setList(assignments);
    if (body.current) body.current.scrollTop = 0;
  }
  const panel = <div className="sc5-preview">
    <div className="sc5-unit" style={{ backgroundImage: 'url("media/jung-smart-control-5.webp")' }}>
      <div className="sc5-screen" role="group" aria-label="Smart Control 5 · podgląd funkcji">
        <div className="sc5-bar"><Icon name={roomIcon(room)} size={13}/>SV-Home<span>{rows.length}</span></div>
        <div className="sc5-tabs" role="group" aria-label="Filtry funkcji">
          <button type="button" title="Wszystkie funkcje" aria-label="Wszystkie funkcje" aria-pressed={!list && !filter}
            onClick={() => show('')}><Icon name="House" size={18}/></button>
          {tabs.map(([name, icon]) => <button type="button" key={name} onClick={() => show(name)}
            title={name} aria-label={'Pokaż na ekranie · ' + name} aria-pressed={filter === name}><Icon name={icon} size={18}/></button>)}
        </div>
        <div className="sc5-heading" title={title}>{title}</div>
        <div className="sc5-body" ref={body} data-list={list}>
          {rows.map(row => {
            const visible = list || (filter ? filter === row.group : empty || !row.free || (!simulate && row === next));
            return <div className="sc5-entry" key={row.id} hidden={!visible} data-binding-id={row.id} data-menu-id={point.id}>
              <FunctionRow key={row.dali ? JSON.stringify([row.dali.type,row.look,reset,row.status]) : row.id} row={row} trial={trials[row.id]} setTrial={value => setTrials(prev => ({ ...prev, [row.id]: value }))}
                list={list} simulate={simulate} selected={active === row.id} select={() => {
                  if (list) show('');
                  if (!simulate) setExpanded(false);
                  choose(row.id);
                }}/>
            </div>;
          })}
        </div>
        <div className="sc5-tools">
          <button type="button" aria-pressed={!list} onClick={() => show('')}><Icon name="LayoutGrid" size={15}/>Panel</button>
          <button type="button" aria-pressed={list} onClick={() => show('', true)}><Icon name="ListTree" size={15}/>Przypisania</button>
          <button type="button" aria-label="Przywróć wartości podglądu" title="Przywróć wartości podglądu"
            onClick={() => {setTrials({}); setReset(n=>n+1);}}><Icon name="RotateCcw" size={15}/>Przywróć</button>
        </div>
      </div>
    </div>
    <small>{simulate ? 'Dotknij nazwy, aby sprawdzić działanie.' : 'Dotknij nazwy, aby edytować funkcję.'} Suwaki służą tylko do podglądu.</small>
  </div>;
  return <div className="sc5-container">
    <Tool icon="Maximize2" label="Powiększ Smart Control 5" onClick={() => setExpanded(true)}/>
    {expanded ? <Modal title="Smart Control 5" onClose={() => setExpanded(false)}>{panel}</Modal> : panel}
  </div>;
}
