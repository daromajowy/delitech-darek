import type { Project } from './model';
import { namedRoom, roomChecks, roomFloor, samePlan } from './floors';
import { temperatureControl } from './circuit-catalog';

// Only the user navigates between workspaces. Saved progress belongs to the guide.
export const trainingComplete = 22;
export const resumeStep = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n > 0 && n < trainingComplete ? n : 0;
export const autoStart = (n: unknown) => n === null;

// The UI has five workspaces. The guide separates import, rooms, circuits and
// scenes without changing the progress numbers already stored on accounts.
export const guideTopics = [
  {from:0, label:'Rzut PDF'}, {from:1, label:'Pomieszczenia'}, {from:2, label:'Obwody'},
  {from:7, label:'Sceny'}, {from:10, label:'Sterowanie'}, {from:17, label:'Działanie domu'},
  {from:19, label:'Dokumentacja'},
];
export const topicOf = (index:number) => guideTopics.filter(topic=>topic.from<=index).length-1;

export const guideChoices = {
  plan:'Bez PDF', more:'Pokaż plus', circuits:'Do scen', settings:'Zostaw ustawienie',
  name:'Zostaw nazwę', scene:'Zostaw działanie', sensor:'Zostaw układ', key:'Zostaw klawisz', here:'Zostań tutaj',
};
export type Hint = {index:number; selector:string; title:string; text:string};
export type Cue = Hint & {target:HTMLElement; skip?:keyof typeof guideChoices};

// Store individual instructions (several share the same saved number), never
// references to old DOM trees, project data, or functions that perform actions.
export function rememberHint(history:Hint[], {index,selector,title,text}:Hint) {
  const last=history.at(-1);
  if(last && last.index===index && last.selector===selector && last.title===title && last.text===text) return history;
  return [...history.slice(-99), {index,selector,title,text}];
}

export function guideTarget(scope:ParentNode, selector:string, reviewing=false) {
  return Array.from(scope.querySelectorAll<HTMLElement>(selector))
    .find(el=>el.getClientRects().length && (reviewing || !el.matches(':disabled')) && !el.closest('[hidden]'));
}

export function liveCue(scope: ParentNode, project: Project|null, step:number, roomId:string, pointId:string,
  skipped: Cue['skip'], completed:boolean, editing:HTMLInputElement|null, restart:boolean): Cue|undefined {
  const find = (selector:string) => guideTarget(scope,selector);
  function cue(index:number, selector:string, title:string, text:string, skip?:Cue['skip']) {
    const target = find(selector);
    return target && {index, selector, target, title, text, skip};
  }
  const stage = (i:number,number:number,title:string,text:string) =>
    cue(i,`[data-guide-step="${number}"]`,title,text);
  if (find('.project-actions') || !project && find('.empty-start')) {
    return cue(0,'.project-actions .primary,.empty-start .primary','Zacznij od projektu',
      'Kliknij „Nowy projekt” lub otwórz inwestycję z listy.');
  }
  if (find('.project-setup')) {
    const name=find('[data-guide="project-name"]') as HTMLInputElement;
    return name && (editing===name || !name.value.trim())
      ? cue(0,'[data-guide="project-name"]','Nazwij projekt','Wpisz nazwę inwestycji. Pozostałe dane możesz uzupełnić później.')
      : cue(0,'.project-setup [type="submit"]','Utwórz projekt','Kliknij „Utwórz projekt”, żeby otworzyć pierwszą kondygnację.') ??
        cue(0,'.project-setup-actions button.primary:not([type=submit])','Wróć do projektu','Po sprawdzeniu danych kliknij „Gotowe”.');
  }
  if (!project) return;
  if (find('.floor-editor')) {
    const name = find('.floor-editor input:not([type=file])') as HTMLInputElement;
    if (editing===name || !name?.value.trim()) return cue(0,'.floor-editor input','Nazwij kondygnację','Wpisz np. „Piętro”. Dla każdej kondygnacji wybierz właściwy plik i stronę.');
    const pdf=find('.floor-editor select') as HTMLSelectElement;
    if(pdf?.value || skipped==='plan') return cue(0,'.floor-editor button[type=submit]','Zapisz kondygnację',
      pdf?.value ? 'Sprawdź numer strony rzutu i zatwierdź kondygnację.' : 'Zatwierdź kondygnację. Rzut możesz dodać później.');
    return pdf && pdf.options.length>1
      ? cue(0,'.floor-editor select','Wybierz rzut','Wybierz PDF z listy lub wczytaj osobny plik.','plan')
      : cue(0,'.floor-editor > button.outline','Przypisz rzut','Kliknij „Wczytaj osobny PDF” i wybierz plik.','plan');
  }
  if (find('.brief-layout')) return cue(21,'[data-guide="export-pdf"]',completed ? 'Dokumentacja gotowa':'Pobierz dokumentację',
    completed ? 'Plik został przygotowany. Możesz zamknąć asystenta i wrócić do pracy.' : 'Ten przycisk pobierze rzeczywisty PDF projektu. Plik pobierzesz samodzielnie.');
  if (find('.sensor-picker')) {
    const selected = find('.sensor-catalog button[aria-pressed=true]');
    if (!selected || skipped!=='sensor') return cue(12,selected ? '.sensor-catalog button[aria-pressed=true]' : '.sensor-catalog button',
      'Wybierz sensor','Kliknij układ klawiszy. Kolejny moduł JUNG dołączysz przez „Dodaj do ramki”.',selected?'sensor':undefined);
    return cue(12,'.sensor-picker footer .primary','Zatwierdź układ','Po sprawdzeniu ramki zatwierdź wybór. W następnym kroku wybierzesz klawisz.');
  }
  const options=find('.key-options');
  if (options) return Number(options.dataset.picked)>0
    ? cue(16,'footer .primary','Zapisz wybór','Możesz zaznaczyć więcej pozycji. Na koniec kliknij „Zastosuj”.')
    : cue(15,'.key-option','Wybierz obwody lub sceny','Kliknij plus przy każdym obwodzie lub scenie dla tego klawisza.') ??
      cue(15,'.key-search input','Brak wyników','Zmień wyszukiwanie lub filtr. Obwody i sceny dodasz w kroku 02.');
  if (scope instanceof HTMLDialogElement) return;
  if(restart && step!==0 && skipped!=='here')
    return cue(0,'[data-guide-step="1"]','Zacznij od przestrzeni','Kliknij „01 Przestrzeń”, aby przejść do rzutu i pomieszczeń.','here');
  const selectedId=roomId || find('.room-strip [data-drop-room][aria-pressed=true]')?.dataset.dropRoom;
  const room = project.rooms.find(r=>r.id===selectedId);
  if(step>0 && !room && !project.rooms.length && !project.points.length && !project.homeDevices?.length && !project.scenes.length)
    return stage(0,1,'Zacznij od rzutu PDF','Kliknij „01 Przestrzeń”, żeby wczytać rzut i dodać pomieszczenia.');
  if (step === 0) {
    const checks=roomChecks(project), pending=checks.find(f=>!f.complete);
    const plan=find('.plan-board');
    const active = checks.find(f=>f.floor.id===roomFloor(project,room)?.id);
    if (!checks.length && !project.rooms.length && skipped!=='plan')
      return cue(0,'.plan-empty button','Zaimportuj PDF','Kliknij „Wczytaj PDF” i wybierz rzut pierwszej kondygnacji.','plan');
    if (room && (!namedRoom(room) || editing?.matches('[data-guide="room-name"]'))) return cue(1,'[data-guide="room-name"]','Nazwij pomieszczenie',
      'Zastąp nazwę roboczą nazwą z rzutu, np. „Salon”.') ??
      cue(1,'.inspector-toggle','Otwórz dane pokoju','Wpisz nazwę tego pomieszczenia.');
    if (active && room && !samePlan(active.floor.plan, room.planArea)) {
      const mode=plan?.dataset.mode, corners=Number(plan?.dataset.corners);
      if (mode==='polygon' && corners>=3) return cue(1,'.plan-drawing-actions .finish-outline','Zamknij obrys',
        'Wskaż kolejne narożniki lub zamknij obrys. Możesz też kliknąć pierwszy punkt.');
      if ((mode==='room'||mode==='polygon') && plan?.dataset.ready==='true') return cue(1,'.plan-canvas .plan-sheet',
        mode==='polygon' ? 'Wskaż narożnik nr '+(corners+1) : corners ? 'Wskaż przeciwległy narożnik' : 'Wskaż pierwszy narożnik',
        mode==='polygon' ? 'Klikaj kolejne narożniki obrysu na rzucie.' :
        corners ? 'Kliknij drugi narożnik pokoju po przekątnej.' : 'Kliknij róg pokoju na rzucie. Przy nieregularnym kształcie wybierz „Wielokąt”.');
      return cue(1,'.plan-room-tools button','Wybierz kształt','Wybierz prostokąt lub wielokąt, żeby zaznaczyć pomieszczenie na PDF.') ??
        cue(1,'.plan-toolbar select','Sprawdź rzut','Poczekaj na załadowanie strony albo wybierz poprawny PDF.');
    }
    if (pending) {
      const add='[data-guide="add-room"]';
      const confirm='[data-guide="confirm-rooms"]';
      if (skipped==='more' && find(confirm) && find(add))
        return cue(1,add,'Dodaj kolejne pomieszczenie','Kliknij plus, wpisz nazwę i zaznacz obrys kolejnego pokoju.');
      return cue(1,'[data-guide="missing-room"]','Uzupełnij pomieszczenie','Kliknij wskazany pokój i uzupełnij brakującą nazwę lub obrys.') ??
        cue(1,confirm,'Czy to wszystkie pomieszczenia?',
          'Porównaj pokoje z rzutem. Brakujące dodaj plusem. Gdy oznaczysz i nazwiesz wszystkie, potwierdź tę kondygnację.',find(add)?'more':undefined) ??
        cue(1,'[data-guide="next-floor"]','Przejdź do kolejnej kondygnacji','Na kolejnym rzucie też oznacz i nazwij wszystkie pomieszczenia.') ??
        cue(1,add,'Oznacz i nazwij wszystkie pomieszczenia','Kliknij górny plus, wpisz nazwę i zaznacz obrys pokoju. Powtórz dla każdego pomieszczenia.');
    }
    if (!project.rooms.length) return cue(1,'.add-room-shortcut','Dodaj pierwsze pomieszczenie','Kliknij górny plus na pasku pomieszczeń.');
    return stage(2,2,'Dodaj obwody','Kliknij „02 Funkcje i sceny”. Wybierz pokój na dolnym pasku i dodaj jego obwody.');
  }
  if (step===1) {
    if (!find('[data-guide="scenes"][aria-pressed=true]')) {
      if (!room) return cue(3,'.add-room-shortcut','Dodaj pokój','Aby dodawać obwody, utwórz pokój lub wybierz go z listy. Integracje całego domu możesz dodać bez pokoju.') ??
        cue(3,'.room-strip [data-drop-room]','Wybierz pokój','Kliknij nazwę pomieszczenia na dolnym pasku.');
      if (!find('.function-overview')) return cue(3,'[data-guide="functions"]','Pokaż obwody','Wybierz zakładkę „Obwody”, żeby pracować na rzucie.');
      if (find('.circuit-add .circuit-preset')) return cue(4,'.circuit-add .circuit-preset','Dodaj wybraną funkcję',
        'Kliknij kafelek urządzenia lub przeciągnij go na rzut.');
      if (!room.circuits.length) return cue(3,'.function-summary','Dodaj obwody','Wybierz funkcję, np. „Światło”. Następnie wybierz rodzaj sterowania.');
      const control=find('.circuit-row .circuit-preset[aria-pressed=true]');
      const invalidName=!!find('.circuit-heading + .field-warning');
      if (control && (invalidName || editing?.matches('.circuit-heading input') ||
        (skipped!=='settings' && skipped!=='name' && skipped!=='circuits')))
        return cue(6,'.circuit-heading input',control.dataset.control===temperatureControl?'Nazwij strefę':'Nazwij obwód',
          invalidName ? 'Wpisz nazwę, która jest unikalna w tym pomieszczeniu.' : 'Wpisz własną nazwę lub zostaw obecną.',
          invalidName ? undefined : 'name');
      const otherRoom='.room-strip [data-drop-room][data-pending=true]:not([aria-pressed=true])';
      if(skipped!=='circuits' && !project.scenes.length && find(otherRoom))
        return cue(6,otherRoom,'Dodaj pozostałe obwody',
          'Wybierz kolejny pokój lub dodaj więcej obwodów tutaj. Jeśli to komplet, wybierz „Do scen”.','circuits');
      return cue(7,'[data-guide="scenes"]','Utwórz scenę','Po dodaniu obwodów wybierz „Sceny”. Tutaj połączysz kilka działań.');
    }
    if (!find('.scene-editor')) return cue(8,'.scene-prerequisite button','Uzupełnij obwody',
      'Kliknij „Przejdź do obwodów” i dodaj obwód, którym będzie sterować scena.') ??
      cue(8,'.scene-idea[aria-label*="Wieczór"]','Wybierz scenę','Kliknij np. „Wieczór” lub utwórz własną scenę.') ??
      cue(8,'.scene-step-toggle','Rozwiń propozycje','Otwórz listę dostępnych scen.');
    const controls = () => stage(10,3,'Przypisz sterowanie','Kliknij „03 Sterowanie”, żeby dodać przyciski i czujniki.');
    if (skipped==='scene') return controls();
    return cue(9,'.scene-editor .action-fields select[aria-label*="działanie"]',
      'Ustal działanie','Wybierz docelową wartość dla obwodu. Możesz dołączyć kolejne pomieszczenia i obwody.','scene') ??
      cue(9,'.scene-editor button[aria-label^="Dodaj działanie"]','Dodaj działanie','Kliknij „Dodaj działanie”, a potem wskaż rodzaj sterowania dla obwodu.') ??
      cue(9,'.scene-editor .scene-room-picker select','Dodaj pokój do sceny','Wybierz pomieszczenie z listy. Po dodaniu pokoju ustaw działania dla jego obwodów.','scene') ??
      controls();
  }
  if (step===2) {
    if (!room) return cue(11,'.add-room-shortcut','Wybierz pomieszczenie','Wybierz pokój na pasku lub dodaj go plusem.');
    const point=project.points.find(p=>p.id===pointId && p.roomId===room.id) ?? project.points.find(p=>p.roomId===room.id);
    if (find('.device-catalog')) return cue(12,'.device-choices .control-tile','Wybierz urządzenie',
      'Wybierz grupę u góry. Przeciągnij konkretny wariant na rzut lub kliknij go. Ramkę JUNG rozbudujesz przez „Wybierz sensor lub ramkę”.');
    if (!point || !find('.control-editor .point-settings')) return cue(11,'.inspector-toggle[aria-expanded=false]','Pokaż panel','Otwórz ustawienia urządzenia.') ??
      cue(11,'.add-sensor','Dodaj urządzenie','Rozwiń wybór przycisków i czujników w panelu sterowania.');
    if (point.detector) return stage(17,4,'Sprawdź czujnik','Po ustawieniu reakcji kliknij „04 Działanie domu”.');
    const keys='.sensor-key-map button,.touch-tiles button,.key-list button';
    if (skipped!=='key' && find(keys) && !point.bindings.some(b=>b.target))
      return cue(13,keys,'Wybierz klawisz','Kliknij klawisz lub pole na urządzeniu. Możesz też wybrać je z listy.',find('.key-editor')?'key':undefined);
    const target = find('.key-actions .action-fields select') as HTMLSelectElement;
    if (!target?.value) return cue(14,'.key-actions-add','Wybierz obwody lub sceny','Użyj plusa, aby dodać kilka celów do krótkiego naciśnięcia.') ??
      cue(13,'.touch-functions summary,.sensor-key-map button','Wybierz funkcję','Otwórz funkcję, której chcesz przypisać sterowanie.');
    if (skipped!=='settings' && find('.key-actions .temperature-actions')) return cue(16,'.key-actions .temperature-actions button[aria-label^="Zwiększ"]','Ustaw zmianę temperatury',
      'Kliknij +1°C lub −1°C dla tego klawisza.','settings');
    if (skipped!=='settings' && find('.key-actions .action-fields select[aria-label*="działanie"]'))
      return cue(16,'.key-actions .action-fields select[aria-label*="działanie"]','Ustaw działanie','Wybierz działanie przy naciśnięciu. Aby przypisać drugą funkcję, rozwiń ustawienia przytrzymania.','settings');
    return stage(17,4,'Wypróbuj klawisz','Kliknij „04 Działanie domu”, żeby sprawdzić przypisania w symulacji.');
  }
  if (step===3) {
    if (find('.orbit-workspace[data-needs-initial=true]')) {
      const missing='.key-initials[open] select[data-unset=true]';
      if (find(missing)) return cue(18,missing,'Ustaw wartość do próby','Wybierz stan i ponownie naciśnij klawisz na schemacie.');
      if (find('.orbit-workspace[data-played=true]')) return cue(18,'.key-initials summary','Rozwiń stany początkowe',
        'Tutaj ustawisz stan urządzenia przed kolejną próbą.') ??
        cue(18,'[data-guide="simulation-results"]','Sprawdź działanie na schemacie',
          'Aby zobaczyć zmianę, otwórz „Wynik” i rozwiń „Stany początkowe”.');
    }
    if (!find('.orbit-workspace[data-played=true]')) return cue(18,'.home-trial button','Sprawdź odczyt','Ustaw wartość pomiaru i kliknij „Sprawdź odczyt”.') ??
      cue(18,'.orbit-selection[aria-pressed=true]','Sprawdź działanie','Kliknij wybrany klawisz, czujnik lub scenę. To symulacja.') ??
      cue(18,'.trial-actions .primary','Sprawdź działanie','Kliknij „Wypróbuj”, aby uruchomić symulację.') ??
      cue(18,'.orbit-selection[data-point-id],.simulation-strip .orbit-selection','Sprawdź działanie','Kliknij klawisz, czujnik lub scenę.') ??
      cue(18,'.orbit-selection','Wybierz pomiar','Kliknij pomiar, żeby wprowadzić odczyt.') ??
      stage(19,5,'Sprawdź ustalenia','Kliknij „05 Podsumowanie”, żeby przejrzeć dokumentację.');
    return stage(19,5,'Sprawdź wynik','Sprawdź zmiany na schemacie, a następnie kliknij „05 Podsumowanie”.');
  }
  return cue(20,'[data-guide="export"]','Otwórz dokumentację','Sprawdź podsumowanie, następnie otwórz „Eksport”.');
}
