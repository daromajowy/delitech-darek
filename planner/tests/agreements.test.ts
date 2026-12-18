import test from 'node:test';
import assert from 'node:assert/strict';
import { projectAgreements, sceneLaunchLabels } from '../src/agreements';
import { addControlPoint, emptyRoom, newCircuit, newPoint, newProject, newScene, normalizeProject } from '../src/model';

test('agreements describe the whole saved brief including other rooms, panel pages, sensor rules and source gestures', () => {
  const project = newProject();
  Object.assign(project, { city: 'Poznań', date: '2027-03', notes: 'Sterowanie przy łóżku', area: 85.5 });
  project.attachments.push({ id: 'secret-file-id', name: 'Rzut projektowy.pdf', mime: 'application/pdf', size: 2048 });
  const plan = { documentId: 'secret-file-id', page: 2 };
  project.floors = [{ id: 'a', name: 'Parter', plan }, { id: 'b', name: 'Piętro' }];
  const salon = emptyRoom('Salon', 'Parter'), upper = emptyRoom('Salon', 'Piętro');
  Object.assign(salon, { floorId: 'a', area: 0, notes: 'Okno na zachód' });
  upper.floorId = 'b';
  project.rooms = [salon, upper];
  const led = {...newCircuit('Oświetlenie'), name: 'Wnęka', control: 'DALI', spec: 'Zasilacz w szafie', priority: 'Opcjonalne' as const };
  upper.circuits.push(led);
  const cinema = newScene(['Kino', 'Clapperboard', 'Dom']);
  cinema.roomId = salon.id;
  cinema.actions.push({ id: 'scene-command-id', target: led.id, action: '30%' });
  cinema.notes = 'Zostawić światło na schodach';
  project.scenes.push(cinema);
  const touch = newPoint(salon.id);
  Object.assign(touch, { code: 'P07', name: 'Panel przy wejściu', sensor: 'JUNG LS TOUCH',
    placement: {...plan, x: 0.25, y: 0.6}, notes: 'Na osi drzwi' });
  touch.bindings = [{ id: 'secret-binding-id', label: 'Światło', notes: 'Symbol lampy', target: led.id, action: 'Włącz', hold: {target:cinema.id,action:'Uruchom scenę'} }];
  touch.panelPages = [{id:'screen-id',name:'Wieczór',bindingIds:[touch.bindings[0].id]}];
  project.points.push(touch);
  const sensor = addControlPoint(project,salon.id,undefined,'motion');
  sensor.name = 'Czujka przy wejściu';
  sensor.detector!.rules = [{id:'rule-id',event:'detected',condition:'dark',luxThreshold:75,delaySeconds:12,
    actions:[{id:'detector-command-id', target:cinema.id,action:'Uruchom scenę'}]}];
  project.integrations[0] = {...project.integrations[0], enabled:true,model:'Mostek KNX',notes:'Sceny głosowe'};
  project.submissions.push({id:'receipt-id',revision:4,createdAt:'2026-12-03T08:30:00Z'});
  const before=structuredClone(project);
  const sections=projectAgreements(project);
  const section=(id:string)=>sections.find(s=>s.id===id)!;
  const text=(id:string)=>JSON.stringify(section(id).entries);
  assert.deepEqual(sections.map(s=>s.id),['investment','floors','rooms','scenes','integrations','documents','pending']);
  assert.match(text('investment'),/marzec 2027/);
  assert.match(text('investment'),/85,5 m²/);
  assert.match(text('floors'),/Rzut projektowy.pdf · str. 2/);
  assert.match(text('rooms'),/Parter · 0 m²/);
  for (const phrase of ['Zasilacz w szafie','Opcjonalne','Czujka przy wejściu','< 75 lx','po 12 s','Na osi drzwi','Symbol lampy','Strona 1 · Wieczór','Pole 1','25% od lewej','60% od góry']) {
    assert.ok(text('rooms').includes(phrase),phrase);
  }
  assert.match(text('scenes'),/Salon · Parter, Salon · Piętro/);
  assert.match(text('scenes'),/Salon · Piętro · Wnęka · 30%/);
  assert.match(text('scenes'),/Przytrzymanie/);
  const launches = sceneLaunchLabels(project).get(cinema.id)!;
  assert.match(launches, /P07 · Funkcja 1 · Światło · Przytrzymanie/);
  assert.match(launches, /< 75 lx/);
  assert.doesNotMatch(launches, /secret-|rule-id/);
  assert.match(text('scenes'),/Czujka przy wejściu/);
  assert.equal(section('integrations').entries.length,1);
  assert.match(text('integrations'),/Sceny głosowe/);
  assert.match(text('documents'),/Wersja 4/);
  assert.doesNotMatch(JSON.stringify(sections),/secret-|scene-command-id|screen-id|receipt-id|rule-id/);
  assert.deepEqual(project,before);
});

test('the register keeps unassigned legacy points, dangling links and explicit out-of-scope notes readable', () => {
  const project=normalizeProject(newProject());
  project.floors=undefined;
  const room=emptyRoom('Kuchnia','Antresola');
  room.planArea={documentId:'lost-file-id',page:1,x:0,y:0,width:0.2,height:0.2};
  project.rooms=[room];
  const point=newPoint('lost-room-id');
  Object.assign(point,{code:'P01', name:'Panel archiwalny',sensor:'JUNG LS TOUCH'});
  point.bindings=[{id:'left',target:'lost-target-id',action:'Włącz',label:'Lampa'}];
  project.points=[point];
  const scene=newScene();
  scene.roomIds=['lost-room-id'];
  scene.actions=[{id:'entry',target:scene.id,action:'Uruchom scenę'}];
  project.scenes=[scene];
  project.integrations[0].notes='Odłożone do drugiego etapu';
  const register=projectAgreements(project);
  const text=JSON.stringify(register);
  for(const phrase of ['Antresola','Brak przypisanego pliku','Punkty bez przypisanego pomieszczenia','Brak wskazanego odbiornika','Brak wskazanego pomieszczenia','Pole 1','zapętlenie scen','Poza zakresem']) {
    assert.ok(text.includes(phrase),phrase);
  }
  assert.doesNotMatch(text,/lost-(file|room|target)-id/);
});

test('scene documentation combines declared triggers with real key assignments and leaves empty scenes unresolved', () => {
  const p = newProject();
  const salon = emptyRoom('Salon', 'Parter');
  p.rooms.push(salon);
  const scene = newScene(['Wieczór', 'Sunset', 'Dom']);
  const other = newScene(['Poranek', 'Sunrise', 'Dom']);
  p.scenes.push(scene, other);
  const point = newPoint(salon.id);
  point.code = 'P01';
  point.bindings[0].target = scene.id;
  point.bindings[0].action = 'Uruchom scenę';
  point.bindings[1].target = other.id;
  point.bindings[1].action = 'Do ustalenia';
  p.points.push(point);
  const label = 'P01 · Klawisz 1 · Naciśnięcie';
  assert.equal(sceneLaunchLabels(p).get(scene.id), label);
  assert.equal(sceneLaunchLabels(p).get(other.id), '');
  const rows = projectAgreements(p).find(s => s.id === 'scenes')!.entries;
  assert.equal(rows[1].fields.find(f => f.label === 'Uruchamianie')?.value, 'Do ustalenia');
  scene.triggers.push('Harmonogram');
  assert.equal(sceneLaunchLabels(p).get(scene.id), 'Harmonogram\n' + label);
  point.bindings[0].target = '';
  assert.equal(sceneLaunchLabels(p).get(scene.id), 'Harmonogram');
});
