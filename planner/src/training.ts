import { hasRoomFunction } from './behavior';
import type { Project } from './model';
import { namedRoom, roomChecks, roomFloor, samePlan } from './floors';
import { temperatureControl } from './circuit-catalog';

// Only the user navigates between workspaces. Saved progress belongs to the guide.
export const trainingComplete = 22;
export const resumeStep = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n > 0 && n < trainingComplete ? n : 0;
export const autoStart = (n: unknown) => n === null;

// Saved cue IDs remain compatible with existing accounts. None of them select a workspace.
export const guideChoices = {
  plan:'Bez PDF', more:'Pokaż plus', circuits:'Zostań w pokoju', settings:'Zostaw ustawienie',
  name:'Zostaw nazwę', scene:'Zostaw działanie', sensor:'Zostaw układ', key:'Zostaw klawisz',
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
  skipped: Cue['skip'], completed:boolean, editing:HTMLInputElement|null): Cue|undefined {
  const find = (selector:string) => guideTarget(scope,selector);
  function cue(index:number, selector:string, title:string, text:string, skip?:Cue['skip']) {
    const target = find(selector);
    return target && {index, selector, target, title, text, skip};
  }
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
      cue(15,'.key-search input','Brak wyników','Zmień wyszukiwanie lub filtr. Lista pokazuje obwody i sceny dostępne w projekcie.');
  if (scope instanceof HTMLDialogElement) return;
  const selectedId=roomId || find('.room-strip [data-drop-room][aria-pressed=true]')?.dataset.dropRoom;
  const room = project.rooms.find(r=>r.id===selectedId);
  if (step === 0) {
    const checks=roomChecks(project), pending=checks.find(f=>!f.complete);
    const plan=find('.plan-board');
    const active = checks.find(f=>f.floor.id===roomFloor(project,room)?.id);
    if (skipped!=='plan' && find('.plan-empty button') && (!room || namedRoom(room)))
      return cue(0,'.plan-empty button','Zaimportuj PDF','Kliknij „Wczytaj PDF” i wybierz rzut tej kondygnacji.','plan');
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
        cue(1,'.plan-toolbar > select','Sprawdź rzut','Poczekaj na załadowanie strony albo wybierz poprawny PDF.');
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
    return cue(2,'.room-strip [data-drop-room][aria-pressed=true]','Sprawdź pomieszczenia',
      active ? 'Wybieraj pokoje na dolnym pasku. Sprawdź ich nazwy i obrysy. Plusem po prawej dodasz brakujący pokój.' :
        'Wybierz pokój na pasku, żeby sprawdzić jego nazwę i dane. Plusem po prawej dodasz brakujący pokój.') ??
      cue(2,'[data-guide="add-room"]','Dodaj pomieszczenie','Kliknij plus, żeby dodać pokój na tej kondygnacji.');
  }
  if (step===1) {
    if (find('.inspector-toggle[aria-expanded=false]')) return cue(3,'.inspector-toggle','Pokaż panel','Otwórz obwody, urządzenia domu i sceny.');
    if(find('[data-guide="home"][aria-pressed=true]')) {
      return cue(5,'.home-editor .home-port select','Ustaw zakres integracji',
        'Określ, które dane KNX może odczytywać i którymi funkcjami urządzenia może sterować.') ??
        cue(5,'.home-editor .home-form input','Opisz integrację','Uzupełnij nazwę, producenta i model, jeśli są już znane.') ??
        cue(5,'.integration-grid .home-tile[data-added=false]','Dodaj integrację','Kliknij kafelek wybranej integracji, aby dodać ją do projektu.') ??
        cue(5,'.home-list button','Sprawdź integracje','Wybierz urządzenie z listy, aby zobaczyć jego ustawienia.');
    }
    if (!find('[data-guide="scenes"][aria-pressed=true]')) {
      if (find('.home-editor')) return cue(5,'.home-editor .home-port select','Ustaw odczyt czujnika',
        'Włącz odczyt zalania i ustaw reakcję na sygnał czujnika.');
      if (!room) return cue(3,'.room-strip [data-drop-room]','Wybierz pokój','Kliknij nazwę pomieszczenia na dolnym pasku.') ??
        cue(3,'[data-guide="home"]','Urządzenia domu','Tutaj możesz dodać integracje dla całego projektu, również bez przypisania do pokoju.');
      if (!find('.function-overview')) return cue(3,'[data-guide="functions"]','Pokaż obwody','Wybierz zakładkę „Obwody”, żeby pracować na rzucie.');
      if (find('.circuit-add .circuit-preset')) return cue(4,'.circuit-add .circuit-preset','Dodaj wybraną funkcję',
        'Kliknij kafelek urządzenia lub przeciągnij go na rzut.');
      if (!hasRoomFunction(project,room)) return cue(3,'.function-summary','Dodaj obwody','Wybierz funkcję, np. „Światło”. Następnie wybierz rodzaj sterowania.');
      const control=find('.circuit-row .circuit-preset[aria-pressed=true]');
      const invalidName=!!find('.circuit-heading + .field-warning');
      if (control && (invalidName || editing?.matches('.circuit-heading input') ||
        (skipped!=='settings' && skipped!=='name' && skipped!=='circuits')))
        return cue(6,'.circuit-heading input',control.dataset.control===temperatureControl?'Nazwij strefę':'Nazwij obwód',
          invalidName ? 'Wpisz nazwę, która jest unikalna w tym pomieszczeniu.' : 'Wpisz własną nazwę lub zostaw obecną.',
          invalidName ? undefined : 'name');
      if(find('.place-circuit[aria-pressed=true]'))
        return cue(6,'.plan-canvas .plan-sheet','Wskaż położenie','Kliknij dokładne miejsce na rzucie, w którym chcesz umieścić znacznik.');
      const otherRoom='.room-strip [data-drop-room][data-pending=true]:not([aria-pressed=true])';
      if(skipped!=='circuits' && !project.scenes.length && find(otherRoom))
        return cue(6,otherRoom,'Dodaj pozostałe obwody',
          'Wyróżniony pokój nie ma jeszcze obwodów. Możesz go wybrać lub uzupełnić bieżące pomieszczenie.','circuits');
      return cue(7,'.place-circuit','Położenie na rzucie','Tutaj możesz umieścić lub przesunąć znacznik obwodu na rzucie.') ??
        cue(7,'.circuit-grid .circuit-choice','Obwody pomieszczenia','Kliknij kafelek obwodu, żeby sprawdzić nazwę i rodzaj sterowania.') ??
        cue(7,'.function-summary','Dodaj obwód','Wybierz funkcję i rodzaj urządzenia.');
    }
    if (!find('.scene-editor')) return cue(8,'.scene-prerequisite button','Obwody sceny',
      'Scena potrzebuje przynajmniej jednego obwodu, którym można sterować. Tu sprawdzisz obwody tego pokoju.') ??
      cue(8,'.scene-idea[aria-label*="Wieczór"]','Wybierz scenę','Kliknij np. „Wieczór” lub utwórz własną scenę.') ??
      cue(8,'.scene-step-toggle','Rozwiń propozycje','Otwórz listę dostępnych scen.') ??
      cue(8,'.scene-card-toggle','Zobacz scenę','Rozwiń scenę, aby sprawdzić jej pomieszczenia i działania.') ??
      cue(8,'.scenes-sidebar-content > button','Sceny integracji','Do sceny możesz dołączyć urządzenie domu z funkcją sterowania.');
    const scopeHint = () => cue(10,'.scene-editor .scene-scope summary','Pomieszczenia sceny',
      'Rozwiń listę, by dodać lub odłączyć pokoje. Możesz też wybrać cały dom.') ??
      cue(10,'.scene-editor .scene-room-toggle','Działania w pokoju','Kliknij pokój, aby rozwinąć lub zwinąć jego listę działań.') ??
      cue(10,'.scene-card-toggle[aria-expanded=true]','Sprawdź scenę','Tu możesz zwinąć ustawienia sceny i porównać ją z pozostałymi.');
    if (skipped==='scene') return scopeHint();
    return cue(9,'.scene-editor .action-fields select[aria-label*="działanie"]',
      'Ustal działanie','Wybierz docelową wartość dla obwodu. Możesz dołączyć kolejne pomieszczenia i obwody.','scene') ??
      cue(9,'.scene-editor button[aria-label^="Dodaj działanie"]','Dodaj działanie','Kliknij „Dodaj działanie”, a potem wskaż rodzaj sterowania dla obwodu.') ??
      cue(9,'.scene-editor .scene-room-choices button[aria-pressed=false]','Dodaj pokój do sceny','Wybierz pokoje przyciskiem z plusem. Poniżej ustaw działania dla ich obwodów.','scene') ??
      scopeHint();
  }
  if (step===2) {
    if (!room) return cue(11,'.room-strip [data-drop-room]','Wybierz pomieszczenie','Wybierz pokój na dolnym pasku, żeby zobaczyć jego urządzenia.') ??
      cue(11,'.add-room-shortcut','Pomieszczenie dla urządzeń','Do przypisania urządzenia potrzebny jest pokój. Plusem możesz go dodać.');
    const point=project.points.find(p=>p.id===pointId && p.roomId===room.id) ?? project.points.find(p=>p.roomId===room.id);
    if (find('.device-catalog')) return cue(12,'.device-choices .control-tile','Wybierz urządzenie',
      'Wybierz grupę u góry. Przeciągnij konkretny wariant na rzut lub kliknij go. Ramkę JUNG rozbudujesz przez „Wybierz sensor lub ramkę”.');
    if (!point || !find('.control-editor .point-settings')) return cue(11,'.inspector-toggle[aria-expanded=false]','Pokaż panel','Otwórz ustawienia urządzenia.') ??
      cue(11,'.add-sensor','Dodaj urządzenie','Rozwiń wybór przycisków i czujników w panelu sterowania.');
    if (point.detector) return cue(17,'.detector-rule .action-fields select','Reakcja czujnika',
      'Wybierz obwód lub scenę i określ, co ma się wydarzyć po wykryciu zdarzenia.') ??
      cue(17,'.detector-editor .detector-add button','Dodaj reakcję','Wybierz zdarzenie, na które czujnik ma reagować.') ??
      cue(17,'.detector-editor summary','Ustawienia czujnika','Rozwiń ustawienia wybranego pomiaru lub montażu.');
    const keys='.sensor-key-map button,.touch-tiles button,.key-list button';
    if (skipped!=='key' && find(keys) && !point.bindings.some(b=>b.target || b.reserved))
      return cue(13,keys,'Wybierz klawisz','Kliknij klawisz lub pole na urządzeniu. Możesz też wybrać je z listy.',find('.key-editor')?'key':undefined);
    if (find('.key-editor .reserve-key input:checked')) return cue(13,keys,'Klawisz rezerwowy',
      'Ten klawisz zostanie wolny. Wybierz inny klawisz lub odznacz rezerwę, żeby przypisać działanie.');
    const target = find('.key-actions .action-fields select') as HTMLSelectElement;
    if (!target?.value) return cue(14,'.key-actions-add','Wybierz obwody lub sceny','Użyj plusa, aby dodać kilka celów do krótkiego naciśnięcia.') ??
      cue(13,'.touch-functions summary,.sensor-key-map button','Wybierz funkcję','Otwórz funkcję, której chcesz przypisać sterowanie.');
    if (skipped!=='settings' && find('.key-actions .temperature-actions')) return cue(16,'.key-actions .temperature-actions button[aria-label^="Zwiększ"]','Ustaw zmianę temperatury',
      'Kliknij +1°C lub −1°C dla tego klawisza.','settings');
    if (skipped!=='settings' && find('.key-actions .action-fields select[aria-label*="działanie"]'))
      return cue(16,'.key-actions .action-fields select[aria-label*="działanie"]','Ustaw działanie','Wybierz działanie przy naciśnięciu. Aby przypisać drugą funkcję, rozwiń ustawienia przytrzymania.','settings');
    return cue(17,'.key-actions-add','Kilka działań klawisza','Plusem możesz przypisać do tego samego naciśnięcia kolejny obwód lub scenę.') ??
      cue(17,keys,'Klawisze urządzenia','Wybierz klawisz, aby sprawdzić przypisane działania.');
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
      cue(18,'.orbit-workspace .stage-toolbar > button:first-child','Urządzenia do symulacji',
        'Panel urządzeń pokazuje dostępne klawisze, czujniki i pomiary. Do próby potrzebne jest przypisane działanie lub odczyt.');
    return cue(19,'[data-guide="simulation-results"][aria-expanded=false]','Sprawdź wynik',
      'Kliknij „Wynik”, aby sprawdzić, co zmieniło się po ostatniej próbie.') ??
      cue(19,'.orbit-workspace .view-switch','Porównaj widoki',
        'Przełączaj widok między schematem przepływu a rzutem, aby sprawdzić działanie w pomieszczeniach.');
  }
  return cue(20,'[data-guide="export"]','Otwórz dokumentację','Sprawdź podsumowanie, następnie otwórz „Eksport”.');
}
