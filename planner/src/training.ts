import type { Project } from './model';
import { namedRoom, roomChecks, roomFloor, samePlan } from './floors';
import { temperatureControl } from './circuit-catalog';

// Values already saved on accounts map to these five chapters. 22 means finished.
const chapterStarts = [0,3,11,18,20];
export const trainingComplete = 22;
export const resumeStep = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n > 0 && n < trainingComplete ? n : 0;
export const autoStart = (n: unknown) => n === null;
export const chapterOf = (n:number) => chapterStarts.filter(i=>i<=resumeStep(n)).length-1;

export type Cue = {
  index:number; target:HTMLElement; title:string; text:string;
  show?:'open'|'rectangle'|'polygon'|'draw'|'focus'; skip?:'plan'|'settings'|'scene'|'sensor'|'key';
};

export function liveCue(scope: ParentNode, project: Project|null, step:number, roomId:string, pointId:string,
  skipped: Cue['skip'], completed:boolean): Cue|undefined {
  const find = (selector:string) => Array.from(scope.querySelectorAll<HTMLElement>(selector))
    .find(el=>el.getClientRects().length && !el.matches(':disabled') && !el.closest('[hidden]'));
  function cue(index:number, selector:string, title:string, text:string, show?:Cue['show'], skip?:Cue['skip']) {
    const target = find(selector);
    return target && {index, target, title, text, show, skip};
  }
  const next = (i:number,title:string,text:string) => cue(i,'[data-guide="next"]',title,text,'open');
  if (find('.project-actions') || !project && find('.empty-start')) {
    return cue(0,'.project-actions .primary,.empty-start .primary','Zacznij od projektu',
      'Kliknij „Nowy projekt” lub otwórz inwestycję z listy.','open');
  }
  if (find('.project-setup')) {
    const name=find('[data-guide="project-name"]') as HTMLInputElement;
    return name && !name.value.trim()
      ? cue(0,'[data-guide="project-name"]','Nazwij projekt','Wpisz nazwę inwestycji. Pozostałe dane możesz uzupełnić później.','focus')
      : cue(0,'.project-setup [type="submit"]','Utwórz projekt','Kliknij „Utwórz projekt”, żeby otworzyć pierwszą kondygnację.') ??
        cue(0,'.project-setup-actions button.primary:not([type=submit])','Wróć do projektu','Po sprawdzeniu danych kliknij „Gotowe”.');
  }
  if (!project) return;
  if (find('.floor-editor')) {
    const name = find('.floor-editor input:not([type=file])') as HTMLInputElement;
    if (!name?.value.trim()) return cue(0,'.floor-editor input','Nazwij kondygnację','Wpisz np. „Piętro”. Dla każdej kondygnacji wybierz właściwy plik i stronę.','focus');
    const pdf=find('.floor-editor select') as HTMLSelectElement;
    if(pdf?.value || skipped==='plan') return cue(0,'.floor-editor button[type=submit]','Zapisz kondygnację',
      pdf?.value ? 'Sprawdź numer strony rzutu i zatwierdź kondygnację.' : 'Zatwierdź kondygnację. Rzut możesz dodać później.');
    return pdf && pdf.options.length>1
      ? cue(0,'.floor-editor select','Wybierz rzut','Wybierz PDF z listy lub wczytaj osobny plik.','focus','plan')
      : cue(0,'.floor-editor > button.outline','Przypisz rzut','Kliknij „Wczytaj osobny PDF” i wybierz plik.',undefined,'plan');
  }
  if (find('.brief-layout')) return cue(21,'[data-guide="export-pdf"]',completed ? 'Dokumentacja gotowa':'Pobierz dokumentację',
    completed ? 'Plik został przygotowany. Możesz zamknąć przewodnik i wrócić do pracy.' : 'Ten przycisk pobierze rzeczywisty PDF projektu. Plik pobierzesz samodzielnie.');
  if (find('.sensor-picker')) {
    const selected = find('.sensor-catalog button[aria-pressed=true]');
    if (!selected || skipped!=='sensor') return cue(12,selected ? '.sensor-catalog button[aria-pressed=true]' : '.sensor-catalog button',
      'Wybierz sensor','Kliknij układ klawiszy. Kolejny moduł JUNG dołączysz przez „Dodaj do ramki”.',undefined,selected?'sensor':undefined);
    return cue(12,'.sensor-picker footer .primary','Zatwierdź układ','Po sprawdzeniu ramki zatwierdź wybór. W następnym kroku wybierzesz klawisz.');
  }
  const options=find('.key-options');
  if (options) return Number(options.dataset.picked)>0
    ? cue(16,'footer .primary','Zapisz wybór','Możesz zaznaczyć więcej pozycji. Na koniec kliknij „Zastosuj”.')
    : cue(15,'.key-option','Wybierz obwody lub sceny','Kliknij plus przy każdym obwodzie lub scenie dla tego klawisza.') ??
      cue(15,'.key-search input','Brak wyników','Zmień wyszukiwanie lub filtr. Obwody i sceny dodasz w kroku 02.','focus');
  if (scope instanceof HTMLDialogElement) return;
  const room = project.rooms.find(r=>r.id===roomId);
  if (step === 0) {
    const checks=roomChecks(project), pending=checks.find(f=>!f.complete);
    const plan=find('.plan-board');
    const active = checks.find(f=>f.floor.id===roomFloor(project,room)?.id);
    if (!pending && !checks.length && !project.rooms.length && skipped!=='plan')
      return cue(0,'.plan-empty button','Wczytaj rzut kondygnacji','Kliknij „Wczytaj PDF” i wybierz rzut pierwszej kondygnacji.',undefined,'plan');
    if (room && !namedRoom(room)) return cue(1,'[data-guide="room-name"]','Nazwij pomieszczenie',
      'Zastąp nazwę roboczą nazwą z rzutu, np. „Salon”.','focus') ??
      cue(1,'.inspector-toggle','Otwórz dane pokoju','Wpisz nazwę tego pomieszczenia.','open');
    if (active && room && !samePlan(active.floor.plan, room.planArea)) {
      const mode=plan?.dataset.mode, corners=Number(plan?.dataset.corners);
      if (mode==='polygon' && corners>=3) return cue(1,'.plan-drawing-actions .finish-outline','Zamknij obrys',
        'Wskaż kolejne narożniki lub zamknij obrys. Możesz też kliknąć pierwszy punkt.');
      if ((mode==='room'||mode==='polygon') && plan?.dataset.ready==='true') return cue(1,'.plan-canvas .plan-sheet',
        mode==='polygon' ? 'Wskaż narożnik nr '+(corners+1) : corners ? 'Wskaż przeciwległy narożnik' : 'Wskaż pierwszy narożnik',
        mode==='polygon' ? 'Klikaj kolejne narożniki obrysu na rzucie.' :
        corners ? 'Kliknij drugi narożnik pokoju po przekątnej.' : 'Kliknij róg pokoju na rzucie. Przy nieregularnym kształcie wybierz „Wielokąt”.',
        mode==='polygon'?'polygon':corners?'draw':'rectangle');
      return cue(1,'.plan-room-tools button','Wybierz kształt','Wybierz prostokąt lub wielokąt, żeby zaznaczyć pomieszczenie na PDF.','open') ??
        cue(1,'.plan-toolbar select','Sprawdź rzut','Poczekaj na załadowanie strony albo wybierz poprawny PDF.');
    }
    if (pending) return cue(1,'[data-guide="missing-room"]','Uzupełnij pomieszczenie','Wybierz wskazany pokój. Nadaj mu nazwę i oznacz jego obrys na właściwym rzucie.','open') ??
      cue(1,'[data-guide="confirm-rooms"]','Sprawdź całą kondygnację','Dodaj kolejne pomieszczenia. Dopiero gdy zaznaczysz wszystkie, potwierdź kompletność tej kondygnacji.') ??
      cue(1,'[data-guide="next-floor"]','Kolejna kondygnacja','Pozostały pokoje do oznaczenia na innym rzucie.','open') ??
      cue(1,'[data-guide="add-room"]','Dodaj pomieszczenie','Kliknij górny plus, żeby dodać pokój na tej kondygnacji.');
    if (!project.rooms.length) return cue(1,'.add-room-shortcut','Dodaj pierwsze pomieszczenie','Kliknij górny plus na pasku pomieszczeń.');
    return next(2,'Przejdź do funkcji','Linie na dole grupują pokoje według pięter. Jeśli brakuje piętra, kliknij dolny plus po prawej. Gdy lista jest kompletna, kliknij „Dalej”.');
  }
  if (step===1) {
    if (!find('[data-guide="scenes"][aria-pressed=true]')) {
      if (!room) return cue(3,'.add-room-shortcut','Dodaj pokój','Aby dodawać obwody, utwórz pokój lub wybierz go z listy. Integracje całego domu możesz dodać bez pokoju.') ??
        cue(3,'.room-strip [data-drop-room]','Wybierz pokój','Kliknij nazwę pomieszczenia na dolnym pasku.');
      if (!find('.function-overview')) return cue(3,'[data-guide="functions"]','Pokaż obwody','Wybierz zakładkę „Obwody”, żeby pracować na rzucie.','open');
      if (find('.circuit-add .circuit-preset')) return cue(4,'.circuit-add .circuit-preset','Dodaj wybraną funkcję',
        'Kliknij kafelek urządzenia lub przeciągnij go na rzut.');
      if (!room.circuits.length) return cue(3,'.function-summary','Wybierz funkcję','Kliknij np. „Światło”, żeby zobaczyć dostępne rodzaje sterowania.','open');
      const control=find('.circuit-row .circuit-preset[aria-pressed=true]');
      if (control && skipped!=='settings') return cue(6,'.circuit-heading input',control.dataset.control===temperatureControl?'Nazwij strefę':'Nazwij obwód',
        'Wpisz własną nazwę lub zostaw obecną i kliknij „Dalej” w dymku.','focus','settings');
      return cue(7,'[data-guide="scenes"]','Utwórz scenę','Po dodaniu obwodów wybierz „Sceny”. Tutaj połączysz kilka działań.','open');
    }
    if (!find('.scene-editor')) return cue(8,'.scene-idea[aria-label*="Wieczór"],.scene-prerequisite button','Wybierz scenę',
      'Kliknij np. „Wieczór” lub utwórz własną scenę. Jeśli brakuje obwodów, uzupełnij je w tym pokoju.') ??
      cue(8,'.scene-step-toggle','Rozwiń propozycje','Otwórz listę dostępnych scen.','open');
    if (skipped!=='scene') return cue(9,'.scene-editor .action-fields select[aria-label*="działanie"]',
      'Ustal działanie','Wybierz docelową wartość dla obwodu. Możesz dołączyć kolejne pomieszczenia i obwody.', 'focus','scene') ??
      cue(9,'.scene-editor button[aria-label^="Dodaj działanie"]','Dodaj działanie','Kliknij „Dodaj działanie”, a potem wskaż rodzaj sterowania dla obwodu.') ??
      cue(9,'.scene-editor .scene-room-picker select','Dodaj pokój do sceny','Wybierz pomieszczenie z listy. Po dodaniu pokoju ustaw działania dla jego obwodów.', 'focus','scene') ??
      next(10,'Przejdź do sterowania','Po sprawdzeniu działań kliknij „Dalej”.');
    return next(10,'Przypisz sterowanie','Przejdź do klawiszy, paneli i czujników.');
  }
  if (step===2) {
    const point=project.points.find(p=>p.id===pointId && p.roomId===roomId) ?? project.points.find(p=>p.roomId===roomId);
    if (!room) return cue(11,'.add-room-shortcut','Wybierz pomieszczenie','Wybierz pokój na pasku lub dodaj go plusem.');
    if (find('.device-catalog')) return cue(12,'.device-choices .control-tile','Wybierz urządzenie',
      'Wybierz grupę u góry. Przeciągnij konkretny wariant na rzut lub kliknij go. Ramkę JUNG rozbudujesz przez „Wybierz sensor lub ramkę”.');
    if (!point || !find('.control-editor .point-settings')) return cue(11,'.inspector-toggle[aria-expanded=false]','Pokaż panel','Otwórz ustawienia urządzenia.','open') ??
      cue(11,'.add-sensor','Dodaj urządzenie','Rozwiń wybór przycisków i czujników w panelu sterowania.','open');
    if (point.detector) return next(17,'Sprawdź czujnik','Ustaw reakcje czujnika i przejdź do symulacji.');
    if (skipped!=='key' && find('.sensor-key-map') && !point.bindings.some(b=>b.target))
      return cue(13,'.sensor-key-map button','Wybierz klawisz','Kliknij klawisz na wizerunku urządzenia. W ramce wybierz najpierw odpowiedni moduł.','open','key');
    const target = find('.key-actions .action-fields select') as HTMLSelectElement;
    if (!target?.value) return cue(14,'.key-actions-add','Wybierz obwody lub sceny','Użyj plusa, aby dodać kilka celów do krótkiego naciśnięcia.','open') ??
      cue(13,'.touch-functions summary,.sensor-key-map button','Wybierz funkcję','Otwórz funkcję, której chcesz przypisać sterowanie.','open');
    if (skipped!=='settings' && find('.key-actions .temperature-actions')) return cue(16,'.key-actions .temperature-actions button[aria-label^="Zwiększ"]','Ustaw zmianę temperatury',
      'Kliknij +1°C lub −1°C dla tego klawisza.',undefined,'settings');
    if (skipped!=='settings' && find('.key-actions .action-fields select[aria-label*="działanie"]'))
      return cue(16,'.key-actions .action-fields select[aria-label*="działanie"]','Ustaw działanie','Wybierz działanie przy naciśnięciu. Aby przypisać drugą funkcję, rozwiń ustawienia przytrzymania.', 'focus','settings');
    return next(17,'Wypróbuj klawisz','Kliknij „Dalej”, żeby sprawdzić przypisania w symulacji.');
  }
  if (step===3) {
    if (find('.orbit-workspace[data-needs-initial=true]')) {
      const missing='.key-initials[open] select[data-unset=true]';
      if (find(missing)) return cue(18,missing,'Ustaw wartość do próby','Wybierz stan i ponownie naciśnij klawisz na schemacie.','focus');
      if (find('.orbit-workspace[data-played=true]')) return cue(18,'.key-initials summary','Rozwiń stany początkowe',
        'Tutaj ustawisz stan urządzenia przed kolejną próbą.','open') ??
        cue(18,'[data-guide="simulation-results"]','Sprawdź działanie na schemacie',
          'Aby zobaczyć zmianę, otwórz „Wynik” i rozwiń „Stany początkowe”.','open');
    }
    if (!find('.orbit-workspace[data-played=true]')) return cue(18,'.home-trial button','Sprawdź odczyt','Ustaw wartość pomiaru i kliknij „Sprawdź odczyt”.') ??
      cue(18,'.orbit-selection[aria-pressed=true]','Sprawdź działanie','Kliknij wybrany klawisz, czujnik lub scenę. To symulacja.') ??
      cue(18,'.orbit-selection[data-point-id],.simulation-strip .orbit-selection','Sprawdź działanie','Kliknij klawisz, czujnik lub scenę.') ??
      cue(18,'.orbit-selection','Wybierz pomiar','Kliknij pomiar, żeby wprowadzić odczyt.') ??
      next(19,'Sprawdź ustalenia','Po przetestowaniu sterowania przejdź do podsumowania.');
    return next(19,'Sprawdź wynik','Zobacz, co zmieniło się na schemacie. Kliknij „Dalej”, aby przejrzeć dokumentację.');
  }
  return cue(20,'[data-guide="export"]','Otwórz dokumentację','Sprawdź podsumowanie, następnie otwórz „Eksport”.','open');
}
