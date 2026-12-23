import { MountingFields } from './MountingFields';
import { usePlanLayers } from './LayerContext';

import { BriefFields, UnitFields } from './InstallationFields';
import { canCommand, homeLayer, visibleCircuit } from './installation';
import { IntegrationPinList, type PinTools } from './AccessPoints';
import { isNetwork } from './access-points';
import { useState } from 'react';
import { Icon, Field, Check, Tool } from './components';
import { removeTargets, type Project, type Room, type Scene } from './model';
import { MAX_SCENE_ACTIONS } from './behavior';
import { sceneChoiceLabels } from './scene-rooms';
import { roomFloor } from './floors';
import { RoomSelect } from './DeviceRoomField';
import { accessNames, addHomeDevice, assignMountingRoom, mountingRoom, retainMountingPosition, canRead, canWrite, connectionOptions, defaultRule, homeCatalog,
  measurementFunctions, readingDestination, setupBoost, homeName, homePorts, homeQuestions, isMeter, portInUse, ruleText, zoneName, projectIntegrations, integrationKind,
  tabletFunctions, hasLegacyRooms, projectWide, isIntegration, isRoomSensor, legacyKind, moveIntegrationToProject, readingPorts, setReadingRule, type ReadingPort,
  type HomeDevice, type HomeKind, type HomePort, type ReadingRule, type Access } from './home-devices';
import './home-devices.css';

type Edit = (fn: (p: Project) => void) => void;
type Update = (fn: (device: HomeDevice) => void) => void;

function NumberField({ label, value, min, max, change, step = 'any' }: {
  label: string; value: number; min: number; max: number; step?: string; change: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const valid = (v: string) => !!v.trim() && Number.isFinite(Number(v)) && Number(v) >= min && Number(v) <= max && (step === 'any' || Number.isInteger(Number(v)));
  return <Field label={label}><input type="number" step={step} min={min} max={max} value={draft ?? value}
    onChange={e => { const v = e.target.value; setDraft(v); if (valid(v)) change(Number(v)); }}
    onBlur={() => setDraft(undefined)} aria-invalid={draft !== undefined && !valid(draft)}/>
    {draft !== undefined && !valid(draft) && <small className="field-warning">Wpisz wartość od {min} do {max}. Pozostaje {value}.</small>}</Field>;
}

function MeasurementAction({ project, port, rule, change, edit }: {
  project: Project; port: ReadingPort; rule: ReadingRule; change: (next: ReadingRule) => void; edit: Edit;
}) {
  const functions = measurementFunctions(project);
  const fans = project.homeDevices?.filter(d => d.kind === 'ventilation') ?? [];
  const ready = functions.filter(item => item.device?.kind === 'ventilation');
  const boost = rule.command?.action === 'Przewietrzanie';
  const unit=ready.find(v=>v.target===rule.command?.target)?.device;
  const empty = !rule.command && !rule.sceneId;
  const shortcut = fans.length === 0 ? (project.homeDevices?.length ?? 0) < 250
    : fans.length === 1 && fans[0].channels.some(c => c.key === 'mode' && c.access === 'pending');
  const select = (choice: string) => {
    const next = { ...rule };
    delete next.command;
    const [target,action] = choice.split(':');
    next.sceneId = action ? '' : target;
    if (action) next.command = {target,action};
    change(next);
  };
  return <>
    <Field label="Funkcja lub scena">
      <select aria-label={port.field.name + ' · funkcja lub scena'} value={rule.command ? rule.command.target + ':' + rule.command.action : rule.sceneId}
        onChange={e => select(e.target.value)}>
        <option value="">Wybierz reakcję…</option>
        {functions.map(item => <optgroup key={item.target} label={item.title}>
          {item.actions.map(action => <option key={action} value={item.target + ':' + action}>{item.device?.code || item.title} · {action}</option>)}
        </optgroup>)}
        {project.scenes.length > 0 && <optgroup label="Sceny">
          {[...sceneChoiceLabels(project)].map(([id,title]) => <option key={id} value={id}>{title}</option>)}
        </optgroup>}
      </select>
    </Field>
    {empty && ready.length === 1 && <button className="outline full" type="button" onClick={() => select(ready[0].target + ':Przewietrzanie')}>
      <Icon name="Fan" size={16}/>Przewietrzanie · {ready[0].device!.code}
    </button>}
    {empty && shortcut && <button type="button" className="outline full boost-setup" onClick={() => edit(p => setupBoost(p,port,rule))}>
      <Icon name="Fan" size={16}/>{fans.length ? 'Włącz sterowanie rekuperacją i wybierz przewietrzanie' : 'Dodaj rekuperację i wybierz przewietrzanie'}
    </button>}
    {empty && !shortcut && !ready.length && <small>W kroku 02 otwórz integrację z rekuperacją i włącz sterowanie dla „Trybu wentylacji”.</small>}
    {boost && <Field label="Zakres przewietrzania"><select value={rule.command?.scope ?? 'unit'}
      onChange={e => {
        const command = { ...rule.command! };
        if (e.target.value === 'room') command.scope = 'room'; else delete command.scope;
        change({...rule,command});
      }}>
      <option value="unit">Cała centrala</option>
      <option value="room" disabled={unit?.details?.distribution==='Jednostrefowa' || (!!unit?.zones?.length && !unit.zones.some(z=>z.rooms.includes(port.roomId??'')))}>Pomieszczenie czujnika · {port.place}</option>
    </select></Field>}
    {rule.command && <small className="measurement-choice">{readingDestination(project,port)}</small>}
  </>;
}

export function ReadingEditor({ project, port, change, edit }: {
  edit?: Edit;
  project: Project; port: HomePort | ReadingPort; change: (rule?: ReadingRule) => void;
}) {
  const { field, channel } = port;
  const rule = channel.rule;
  const set = (fn: (rule: ReadingRule) => void) => {
    if (!rule) return;
    const next = { ...rule };
    fn(next);
    change(next);
  };
  const binary = field.unit === '0 / 1';
  const [min, max] = field.limit!;
  return <div className="home-condition">
    <Check label={edit ? 'Włącz reakcję na pomiar' : 'Uruchom scenę przy odczycie'} checked={!!rule} onChange={on => change(on ? defaultRule(port, '') : undefined)}/>
    {rule && <>
      {edit && 'measurement' in port ? <MeasurementAction project={project} port={port} rule={rule} change={change} edit={edit}/> : <>
      <Field label="Scena po spełnieniu warunku"><select value={rule.sceneId} onChange={e => set(v => {v.sceneId = e.target.value})}>
        <option value="">Wybierz scenę…</option>
        {[...sceneChoiceLabels(project)].map(([id,title]) => <option key={id} value={id}>{title}</option>)}
      </select></Field>
      {!project.scenes.length && <p className="small muted">Dodaj scenę w zakładce „Sceny”, a następnie przypisz odczyt.</p>}
      </>}
      {binary ? <small>Sygnał aktywny (1) uruchamia scenę, nieaktywny (0) kończy warunek.</small> : <>
        <Field label="Kierunek"><select value={rule.direction} onChange={e => set(v => {v.direction = e.target.value as ReadingRule['direction']})}>
          <option value="above">Co najmniej (≥)</option><option value="below">Co najwyżej (≤)</option>
        </select></Field>
        <div className="home-pair">
          <NumberField label={'Próg · ' + field.unit} min={min} max={max} value={rule.threshold} change={n => set(v => {v.threshold = n})}/>
          <NumberField label={'Histereza · ' + field.unit} min={0} max={max-min} value={rule.hysteresis} change={n => set(v => {v.hysteresis = n})}/>
        </div>
      </>}
      <NumberField label="Czas utrzymania · s" min={0} max={86400} step="1" value={rule.hold} change={n => set(v => {v.hold = n})}/>
      {rule.command?.action !== 'Przewietrzanie' && (!('device' in port) || port.device.kind !== 'leak') && <Check label="Po ustaniu przywróć poprzednie nastawy" checked={rule.clear === 'restore'}
        onChange={on => set(v => {v.clear = on ? 'restore' : 'keep'})}/>}
      <small>{ruleText(port, project)}. Wartości są założeniem projektu.</small>
    </>}
  </div>;
}

type PlaceSensor = (room: Room, device: HomeDevice) => void;

function HomeEditor({ project, device: d, edit, close, place, pinTools }: {
  pinTools: PinTools;
  project: Project; device: HomeDevice; edit: Edit; close: () => void; place: PlaceSensor;
}) {
  const visible=usePlanLayers();
  const spec = homeCatalog[d.kind];
  const ports = homePorts(project);
  const own = ports.filter(port => port.device.id === d.id);
  const others = ports.filter(port => port.device.id !== d.id && isMeter(port));
  const update: Update = fn => edit(p => { const current = p.homeDevices?.find(item => item.id === d.id); if (current) fn(current); });
  const input = (key: 'name'|'manufacturer'|'model'|'gateway'|'notes'|'schedule'|'limits'|'restart', label: string, hint = '') =>
    <Field label={label}><input value={d[key]} placeholder={hint} maxLength={key === 'notes' ? 1000 : 160} onChange={e => update(item => {item[key] = e.target.value})}/></Field>;
  const enable = (port: HomePort, access: Access) => {
    const loseCommand = canWrite(port) && !['write','both'].includes(access);
    const loseRead = canRead(port) && !['read','both'].includes(access);
    const detach = loseCommand && portInUse(project,port.id);
    const clearSource = loseRead && project.homeDevices?.some(item => item.sourceId === port.id);
    if ((detach || clearSource || (loseRead && port.channel.rule)) && !confirm('Ta zmiana odłączy powiązania tej funkcji. Kontynuować?')) return;
    edit(p => {
      if (detach) Object.assign(p, removeTargets(p,[port.id]));
      if (clearSource) p.homeDevices?.forEach(item => { if (item.sourceId === port.id) item.sourceId = ''; });
      const ch = p.homeDevices!.find(item => item.id === d.id)!.channels.find(row => row.id === port.id)!;
      ch.access = access;
      if (loseRead) delete ch.rule;
    });
  };
  const remove = () => {
    const impact = d.cameras?.length ? ' wraz z kamerami na rzutach (' + d.cameras.length + ') i odłączyć powiązane funkcje?' :
      d.accessPoints?.length ? ' wraz z punktami AP na rzutach (' + d.accessPoints.length + ')?' : ' i odłączyć powiązane funkcje?';
    if (!confirm('Usunąć ' + homeName(d) + impact)) return;
    edit(p => {
      Object.assign(p, removeTargets(p,d.channels.map(c => c.id)));
      p.homeDevices = p.homeDevices!.filter(item => item.id !== d.id);
    });
    close();
  };
  const questions = homeQuestions(project,d);
  const installed = mountingRoom(project, d);
  const integration = isIntegration(d);
  const network = isNetwork(d);
  const tablet = d.kind === 'tablet';
  const wide = projectWide(d);
  const legacy = project.integrations.find(i => i.enabled && (i.name === spec.title || legacyKind(i.name) === d.kind));
  const energy = spec.sector === 'Energia i ładowanie';
  const toggle = (ids: string[], id: string, checked: boolean) => checked ? [...new Set([...ids,id])] : ids.filter(value => value !== id);
  return <section className="home-editor">
    <header className="home-title"><Icon name={spec.icon} size={22}/><h3>{d.code} · {spec.title}</h3>
      <Tool icon="Trash2" label={integration ? 'Usuń integrację' : 'Usuń urządzenie domu'} onClick={remove}/><Tool icon="X" label="Zamknij urządzenie" onClick={close}/></header>
    {integration && <div className="home-info">
      <strong>{wide ? 'Cały projekt' : 'Zachowano wcześniejsze strefy'}</strong>
      <p>Zakres obejmuje integrację z KNX. Dostawa urządzeń pozostaje poza zakresem.</p>
      {hasLegacyRooms(d) && <button className="outline" type="button" onClick={() => {
        if (confirm('Odłączyć pomieszczenie montażu i strefy? Zachowamy opis lokalizacji, obwody, sceny i ustawienia.'))
          update(item => moveIntegrationToProject(project, item));
      }}>Przenieś do całego projektu</button>}
    </div>}
    {(network || d.kind === 'monitoring') && <IntegrationPinList project={project} device={d} tools={pinTools} edit={edit}/>}
    {legacy && <p className="home-info">W integracjach jest już wpis „{legacy.name}”{legacy.model ? ' · ' + legacy.model : ''}.
      <button className="quiet" type="button" onClick={() => update(item => {item.model ||= legacy.model; item.notes ||= legacy.notes;})}>Uzupełnij puste pola z integracji</button></p>}
    <div className="home-form">
      {input('name',integration ? 'Nazwa integracji' : 'Nazwa urządzenia')}
      {wide && d.location && <small>Wcześniejsza lokalizacja · {d.location}</small>}
      {!wide && <>
      <RoomSelect project={project} label="Pomieszczenie montażu" value={installed?.id ?? ''} empty="Bez przypisania"
        change={id => {
          if (!retainMountingPosition(project, d, id) && !confirm('Pozycja czujnika nie pasuje do nowego pomieszczenia. Zdjąć znacznik z rzutu i zachować ustawienia oraz strefy?')) return;
          update(item => assignMountingRoom(project, item, id));
        }}/>
      {d.placement && installed && <MountingFields project={project} edit={edit} target={d.id}/>}
      {isRoomSensor(d.kind) && (installed && (installed.planArea || roomFloor(project, installed)?.plan)
        ? <button className="outline" type="button" onClick={() => place(installed, d)}>
          <Icon name="MapPinPlus" size={16}/>{d.placement ? 'Przesuń na rzucie' : 'Wskaż na rzucie'}
        </button>
        : <small>{installed ? 'Dodaj rzut PDF w kroku 01, aby wskazać pozycję.' : 'Wybierz pomieszczenie montażu, aby wskazać czujnik na rzucie.'}</small>)}
      <small className="muted">Miejsce montażu możesz zmienić niezależnie od obsługiwanych stref.</small>
      <Field label={installed ? 'Szczegóły lokalizacji' : 'Lokalizacja'}>
        <input value={installed && !d.locationRoomId ? '' : d.location} placeholder={installed ? 'Np. szafa techniczna' : 'Np. na elewacji'} maxLength={160}
          onChange={event => {
            const text = event.currentTarget.value;
            update(item => { item.locationRoomId = installed?.id ?? null; item.location = text; });
          }}/>
      </Field>
      </>}
      {tablet && <div role="group" aria-label="Funkcje na tablecie">
        <h4>Funkcje na tablecie</h4>
        <div className="home-pair home-choices">
          {tabletFunctions.map(([id,label]) => <Check key={id} label={label} checked={!!d.tabletFunctions?.includes(id)}
            onChange={on => update(item => {item.tabletFunctions=toggle(item.tabletFunctions ?? [],id,on)})}/>)}
        </div>
      </div>}
      <div className="home-pair">{input('manufacturer','Producent')}{input('model','Model')}</div>
      {tablet && <>
        <Field label="Połączenie z siecią"><select value={d.connection} onChange={e => update(item => {item.connection=e.target.value})}>
          {[connectionOptions[0], 'Wi-Fi', 'LAN'].map(c => <option key={c}>{c}</option>)}
        </select></Field>
        {input('gateway','Aplikacja lub serwer wizualizacji','Nazwa rozwiązania, jeśli jest znana')}
      </>}
      {!network && !tablet && <><Field label="Interfejs"><select value={d.connection} onChange={e => update(item => {item.connection=e.target.value})}>{connectionOptions.map(c => <option key={c}>{c}</option>)}</select></Field>
      {input('gateway','Bramka / moduł pośredni','Jeśli jest potrzebna')}</>}
    </div>
    <UnitFields project={project} device={d} update={update}/>
    {!wide && <><details className="flow-details">
      <summary>Strefy · {d.roomIds.length} z {project.rooms.length}<Icon name="ChevronDown" size={15}/></summary>
      <div className="home-choices">
        {!project.rooms.length ? <small>Dodaj pomieszczenia w kroku 01.</small> :
          <button type="button" className="quiet" onClick={() => update(item => {item.roomIds = project.rooms.map(r => r.id)})}>Zaznacz cały dom</button>}
        {project.rooms.map(r => <Check key={r.id} label={zoneName(r)} checked={d.roomIds.includes(r.id)}
          onChange={on => update(item => {item.roomIds = toggle(item.roomIds, r.id, on)})}/>)}
      </div>
    </details>
    <div className="home-zone-summary">{project.rooms.filter(r => d.roomIds.includes(r.id)).map(r => zoneName(r)).join('  ·  ')}</div>
    </>}
    {!network && !tablet && <><h4>{integration ? 'Funkcje integracji' : 'Funkcje urządzenia'}</h4>
    <p className="small muted">Wybierz zakres dla konkretnego modelu i bramki. Do scen i klawiszy trafią tylko funkcje ze sterowaniem.</p>
    {own.map(port => <div className="home-port" key={port.id}>
      <Field label={port.field.name + (port.field.unit ? ' · ' + port.field.unit : '')}>
        <select value={port.channel.access} aria-label={'Dostęp · ' + port.field.name} onChange={e => enable(port,e.target.value as Access)}>
          {(Object.keys(accessNames) as Access[]).filter(key => port.field.commands || !['write','both'].includes(key)).map(key => <option key={key} value={key}>{accessNames[key]}</option>)}
        </select>
      </Field>
      {canWrite(port) && <small>{port.field.commands!.join(' · ')}</small>}
      {canRead(port) && port.field.limit && <ReadingEditor project={project} port={port} change={rule => update(item => {
        const channel = item.channels.find(c => c.id === port.id)!;
        if (rule) channel.rule = rule; else delete channel.rule;
      })}/>}
    </div>)}
    {d.kind === 'ventilation' && <NumberField label="Czas przewietrzania · min" value={d.boostMinutes} min={1} max={1440} step="1" change={n => update(item => {item.boostMinutes=n})}/>}
    {d.kind === 'valve' && input('restart','Zasady ponownego otwarcia','Do uzgodnienia z inwestorem')}
    {energy && <>
      <Field label="Źródło pomiaru energii"><select value={d.sourceId} onChange={e => update(item => {item.sourceId=e.target.value})}>
        <option value="">Bez powiązania</option>{others.map(port => <option key={port.id} value={port.id}>{port.label} · {port.field.unit}</option>)}
      </select></Field>
      <Field label="Priorytet energii"><select value={d.priority} onChange={e => update(item => {item.priority=e.target.value})}><option value="">Do ustalenia</option>
        {['Wysoki','Zwykły','Niski','Tylko nadwyżka'].map(v => <option key={v}>{v}</option>)}</select></Field>
    </>}
    <details className="flow-details">
      <summary>Powiązane obwody · {d.circuitIds.length}<Icon name="ChevronDown" size={15}/></summary>
      <p className="small muted">Powiąż obiegi, jednostki pokojowe lub inne istniejące obwody. Ich działania definiujesz w scenie.</p>
      <div className="home-choices">{project.rooms.flatMap(r => r.circuits.filter(c=>canCommand(c) && (visibleCircuit(c,visible)||d.circuitIds.includes(c.id))).map(c => <Check key={c.id} label={r.name + ' · ' + c.name} checked={d.circuitIds.includes(c.id)}
        onChange={on => update(item => {item.circuitIds=toggle(item.circuitIds,c.id,on)})}/>))}</div>
    </details>
    </>}
    <div className="home-form">
      {!network && !tablet && <>{input('schedule','Harmonogram','Dni i godziny pracy')}
      {input('limits',d.kind === 'weather' ? 'Ochrona osłon i brak pomiaru' : 'Blokady i brak odczytu')}
      </>}
      {input('notes',network ? 'Zakres integracji sieci' : 'Ustalenia i uwagi')}
    </div>
    {!!questions.length && <details className="flow-details"><summary>Do ustalenia · {questions.length}<Icon name="ChevronDown" size={15}/></summary>
      <ul>{questions.map(q => <li key={q}>{q}</li>)}</ul></details>}
    <button className="primary full" type="button" onClick={close}>Gotowe</button>
  </section>;
}

const tileLabels: Partial<Record<HomeKind,string>> = {
  heatPump: 'Pompa ciepła', ventilation: 'Rekuperacja', solar: 'Fotowoltaika', storage: 'Magazyn energii',
  charger: 'Ładowarka EV', circulation: 'Cyrkulacja CWU', alarm: 'Alarm', monitoring: 'Monitoring',
  tablet: 'Sterowanie z tabletu', lan: 'Sieć LAN', wifi: 'Sieć Wi‑Fi', weather: 'Stacja pogodowa', meter: 'Licznik energii', ac: 'Klimatyzacja',
};

export function HomeDevicesPanel({project, room, edit, selected, select, place, pinTools}: {
  pinTools: PinTools;
  project: Project; room?: Room; edit: Edit; selected: string; select: (id:string) => void; place: PlaceSensor;
}) {
  const devices = project.homeDevices ?? [];
  const visible=usePlanLayers();
  const show=(kind:HomeKind)=>visible.includes(homeLayer(kind));
  const listed = devices.filter(d => d.kind !== 'leak' && show(d.kind));
  const count = listed.length;
  const current = devices.find(item => item.id === selected && show(item.kind));
  const add = (kind: HomeKind) => {
    if (devices.length >= 250) return;
    const draft = {...project, homeDevices: [...devices]};
    const device = addHomeDevice(draft,kind,room);
    edit(p => {
      (p.homeDevices ??= []).push(device);
      p.nextHomeNumber = draft.nextHomeNumber;
    });
    select(device.id);
  };
  const tile = (kind: HomeKind) => {
    const spec = homeCatalog[kind];
    const existing = listed.find(d => d.kind === kind);
    const action = existing ? 'W projekcie · Otwórz · ' : 'Dodaj · ';
    return <button type="button" className="home-tile" key={kind} data-kind={kind} data-added={!!existing}
      title={existing ? 'Otwórz · ' + homeName(existing) : spec.title} aria-label={action + spec.title}
      disabled={!existing && devices.length >= 250} onClick={() => existing ? select(existing.id) : add(kind)}>
      <Icon name={spec.icon} size={20}/><span>{tileLabels[kind] ?? spec.title}</span><Icon name={existing ? 'Check' : 'Plus'} size={existing ? 15 : 12}/>
    </button>;
  };
  return <aside className="right-panel flow-context home-devices" aria-label={current?.kind === 'leak' ? 'Czujnik zalania' : 'Urządzenia domu'} key={current?.id || 'devices'}>
    {current ? <>
      <HomeEditor pinTools={pinTools} key={current.id} project={project} device={current} edit={edit} place={place} close={() => select('')}/>
      {integrationKind(current.kind) && devices.length < 250 &&
        <button className="quiet full" type="button" onClick={() => add(current.kind)}>
          <Icon name="Plus" size={15}/>Dodaj kolejną integrację tego typu
        </button>}
    </> : <>
      <header className="home-title"><Icon name="Cpu" size={20}/><h3>Urządzenia domu</h3><span>{count}</span></header>
      {projectIntegrations.some(show) && <>
      <h4>Integracje projektu</h4>
      <p className="small muted">Cały projekt · integracja z KNX bez dostawy urządzeń.</p>
      <div className="home-grid integration-grid">{projectIntegrations.filter(show).map(tile)}</div>
      </>}
      {visible.includes('Elektryka') && <BriefFields project={project} edit={edit} backup/>}
      {devices.length>=250 && <p className="field-warning">W projekcie jest już 250 urządzeń.</p>}
      {!!count && <h4>W projekcie · {count}</h4>}
      <div className="home-list">{listed.map(d => <button key={d.id} type="button" className="quiet" onClick={() => select(d.id)}>
        <Icon name={homeCatalog[d.kind].icon} size={18}/><span>{homeName(d)}<small>{projectWide(d) ? 'Cały projekt' : d.roomIds.length + ' stref'} · {d.kind === 'monitoring' ? 'Kamery · ' + (d.cameras?.length ?? 0) : isNetwork(d) ? (d.accessPoints?.length ?? 0) + ' AP' : d.kind === 'tablet' ? 'Funkcje · ' + (d.tabletFunctions?.length ?? 0) : d.channels.filter(c => !['off','pending'].includes(c.access)).length + ' funkcji'}
        {homeQuestions(project,d).length ? ' · do ustalenia' : ''}</small></span><Icon name="ChevronRight" size={15}/></button>)}
      </div>
    </>}
  </aside>;
}

export function HomeSceneActions({project, scene, edit, open, renderAction}: {
  project: Project; scene: Scene; edit: Edit; open: (id: string) => void; renderAction: (action: Scene['actions'][number]) => React.ReactNode;
}) {
  const visible=usePlanLayers();
  const readings = readingPorts(project).filter(port=>port.channel.rule?.sceneId===scene.id ||
    visible.includes(homeLayer(project.homeDevices?.find(d=>d.id===port.ownerId)?.kind??'')));
  const ports = homePorts(project).filter(port=>visible.includes(homeLayer(port.device.kind)) || scene.actions.some(a=>a.target===port.id));
  if (!ports.length && !readings.length) return null;
  const writes = ports.filter(canWrite);
  const actions = scene.actions.filter(a => writes.some(port => port.id === a.target));
  const available = writes.filter(port => !actions.some(action => action.target === port.id));
  const linked = readings.filter(port => port.channel.rule?.sceneId === scene.id);
  const free = readings.filter(port => !port.channel.rule?.sceneId && !port.channel.rule?.command);
  return <section className="home-scene">
    <h4><Icon name="Cpu" size={16}/>Urządzenia domu</h4>
    <div className="scene-actions">{actions.map(a => renderAction(a))}</div>
    {!!available.length && scene.actions.length < MAX_SCENE_ACTIONS && <Field label="Dodaj polecenie urządzenia">
      <select value="" onChange={e => {
        const target = e.target.value;
        if (target) edit(p => p.scenes.find(s => s.id === scene.id)!.actions.push({id:crypto.randomUUID(), target, action:'Do ustalenia'}));
      }}>
        <option value="">Wybierz funkcję…</option>
        {available.map(port => <option key={port.id} value={port.id}>{port.label}</option>)}
      </select>
    </Field>}
    {!writes.length && <p className="small muted">Aby dodać polecenie, zaznacz sterowanie w karcie urządzenia.</p>}
    {linked.map(port => <button type="button" key={port.id} className="quiet home-rule-link" onClick={() => open(port.ownerId)}>
      <Icon name={port.icon} size={16}/><span>{port.code} · {port.title}<small>{ruleText(port, project)}</small></span><Icon name="Pencil" size={14}/></button>)}
    {!!free.length && <Field label="Uruchom scenę z pomiaru"><select value="" onChange={e => {
      const port=free.find(q => q.id===e.target.value);
      if (!port) return;
      edit(p => setReadingRule(p, port, {...(port.channel.rule ?? defaultRule(port,scene.id)),sceneId:scene.id}));
      open(port.ownerId);
    }}><option value="">Wybierz odczyt…</option>{free.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>}
  </section>;
}
