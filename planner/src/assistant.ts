import { reviewItems, type ReviewItem } from './behavior';
import { namedRoom, roomChecks, roomFloor, samePlan } from './floors';
import { canWrite, homePorts } from './home-devices';
import type { Project } from './model';

export const steps = ['Przestrzeń', 'Funkcje i sceny', 'Sterowanie', 'Działanie domu', 'Podsumowanie'];
export type Destination = 'rooms' | 'circuits' | 'scenes' | 'home' | 'controls' | 'simulation' | 'summary' | 'documents' | ReviewItem;

export const destinations: Record<Exclude<Destination, ReviewItem>, string> = {
  rooms: 'Pokaż pomieszczenia', circuits: 'Otwórz obwody', scenes: 'Otwórz sceny', home: 'Pokaż urządzenia domu',
  controls: 'Przejdź do sterowania', simulation: 'Sprawdź działanie domu', summary: 'Przejdź do podsumowania',
  documents: 'Otwórz dokumentację',
};

type Topic = { step: number; question: string; answer: string; to?: Destination };
const topics: Topic[] = [
  { step: 0, question: 'Jak potwierdzić komplet pomieszczeń na każdym piętrze?', to: 'rooms',
    answer: 'Dla każdej kondygnacji z PDF dodaj pokoje, nadaj im nazwy i zaznacz obrysy. Porównaj je z rzutem, a potem wybierz „To wszystkie pomieszczenia”. Nowy pokój otworzy listę do ponownego potwierdzenia.' },
  { step: 0, question: 'Jak dodać rzut PDF?', to: 'rooms',
    answer: 'W kroku „01 Przestrzeń” kliknij „Wczytaj PDF” i wskaż stronę z planem. Kolejną kondygnację dodasz dolnym plusem na pasku pomieszczeń.' },
  { step: 0, question: 'Jak zaznaczyć pokój o nietypowym kształcie?', to: 'rooms',
    answer: 'Wybierz pomieszczenie i narzędzie „Wielokąt”. Klikaj kolejne narożniki na rzucie, a na końcu „Zamknij obrys”. Backspace cofa ostatni punkt.' },
  { step: 1, question: 'Jak umieścić obwód na rzucie?', to: 'circuits',
    answer: 'Wybierz pokój i funkcję. Przeciągnij kafelek z plusem na rzut, aby dodać obwód. Istniejący obwód przeciągnij z listy „Obwody i urządzenia”.' },
  { step: 1, question: 'Jak zbudować scenę?', to: 'scenes',
    answer: 'W „Scenach” wybierz scenę i dodaj pomieszczenia. Rozwiń każdy pokój, wybierz obwody i ustaw ich działania.' },
  { step: 1, question: 'Jak dodać kontaktron lub czujkę obecności?', to: 'circuits',
    answer: 'W „Obwodach” przeciągnij na rzut kafelek „Kontaktron” albo „Czujka obecności”. Dla kontaktronu wybierz „Okno” lub „Drzwi”. W „Ustawieniach i regułach” czujki dodaj reakcję na obecność lub jej brak. Rozwiń temperaturę albo wilgotność, włącz reakcję na pomiar, ustaw próg i wybierz funkcję lub scenę.' },
  { step: 1, question: 'Jak dodać czujkę obecności/klimatu?', to: 'circuits',
    answer: 'W „Obwodach” przeciągnij kafelek „Czujka obecności/klimatu” na rzut. Ten czujnik 3 w 1 wystarczy dodać raz. W „Sterowaniu” ustaw reakcje na obecność oraz progi wilgotności i temperatury.' },
  { step: 1, question: 'Jak dodać czujnik zalania?', to: 'circuits',
    answer: 'W „Obwodach” kliknij „Czujnik zalania” lub przeciągnij go na rzut. Otwórz „Ustawienia i reguły”, aby ustawić reakcję na wykrycie zalania.' },
  { step: 1, question: 'Jak dodać pompę ciepła lub rekuperację?', to: 'home',
    answer: 'W „Urządzeniach domu” wybierz integrację projektu. Określ funkcje i interfejs. Możesz to zrobić bez pomieszczeń.' },
  { step: 1, question: 'Jak dodać kamery i ustawić kąt widzenia?', to: 'home',
    answer: 'W „Urządzeniach domu” wybierz integrację z monitoringiem. Przeciągnij „Dodaj kamerę” na rzut. Obróć strzałkę na rzucie lub ustaw kierunek i kąt widzenia w karcie kamery. Długość sektora jest umowna.' },
  { step: 0, question: 'Jak udostępnić projekt Delitech lub cofnąć dostęp?',
    answer: 'Kliknij ołówek przy nazwie projektu. W ustawieniach projektu właściciel może udostępnić projekt administratorom Delitech i cofnąć dostęp. Przekazanie briefu nie zmienia uprawnień.' },
  { step: 1, question: 'Jak rozmieścić punkty dostępowe Wi-Fi?', to: 'home',
    answer: 'Wybierz integrację LAN lub Wi-Fi. Przeciągnij „Dodaj punkt dostępowy” na rzut. Strzałkami dopasuj położenie AP.' },
  { step: 2, question: 'Jak zmieniać temperaturę klawiszami o 1°C?', to: 'controls',
    answer: 'W kroku 02 wybierz Klimat, a potem Sterowanie temperaturą. W kroku 03 przypisz +1°C i −1°C do dwóch klawiszy lub do naciśnięcia i przytrzymania. W symulacji wybierz klawisz, otwórz „Wynik” i ustaw temperaturę w „Stanach początkowych”.' },
  { step: 2, question: 'Jak przypisać kilka obwodów do klawisza?', to: 'controls',
    answer: 'Wybierz przycisk i klawisz. Przy krótkim naciśnięciu lub przytrzymaniu użyj plusa „Dodaj kilka”, zaznacz obwody lub sceny i ustaw działanie dla każdego wyboru.' },
  { step: 2, question: 'Jak włączyć przewietrzanie po wzroście wilgotności?', to: 'controls',
    answer: 'Wybierz czujkę obecności/klimatu. Rozwiń „Wilgotność względna”, włącz reakcję na pomiar i wybierz „Przewietrzanie”. Ustaw próg i czas. Pomieszczenie czujki wybierz tylko dla instalacji strefowej. Podobnie ustawisz temperaturę.' },
  { step: 2, question: 'Jak ustawić reakcję na obecność?', to: 'controls',
    answer: 'Wybierz czujkę obecności/klimatu w pokoju. Ustaw sposób podłączenia, wybierz zdarzenie, warunek i działanie. Pamiętaj też o reakcji po ustaniu ruchu.' },
  { step: 3, question: 'Jak sprawdzić scenę lub przycisk?',
    answer: 'Wybierz klawisz z panelu „Urządzenia” lub scenę z dolnego paska. Prześledź efekt na schemacie. Jeśli stan urządzenia jest nieznany, wybierz „Wynik” → „Stany początkowe” i powtórz próbę.' },
  { step: 3, question: 'Czy symulacja steruje domem?',
    answer: 'Symulacja pokazuje przewidywany efekt w projekcie. Możesz zmienić warunki początkowe i powtórzyć próbę bez wysyłania poleceń do instalacji KNX.' },
  { step: 4, question: 'Jak wrócić do brakujących ustawień?',
    answer: 'W podsumowaniu wybierz otwarte ustalenie. Pracownia KNX przeniesie Cię do odpowiedniego miejsca. Po zmianie wróć do kroku 05.' },
  { step: 4, question: 'Jak pobrać PDF lub Excel?', to: 'documents',
    answer: 'Otwórz „Dokumentację”. PDF zawiera ustalenia i sceny, a XLSX zestawienie pomieszczeń i obwodów. Pobranie pliku nie wysyła briefu.' },
  { step: 4, question: 'Jak dodać logo pracowni?', to: 'documents',
    answer: 'W „Projektach zespołu” wybierz „Logo konta”. W profilu dodaj PNG, JPG lub WebP do 5 MB. Logo pojawi się w nowych projektach. W „Podsumowaniu” możesz dodać, zmienić lub usunąć znak tylko dla bieżącego projektu.' },
];
const simplify = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ł', 'l');

export function helpTopics(step: number, query: string) {
  const words = simplify(query.trim()).split(/\s+/);
  return topics.filter(t => !query.trim() ? t.step === step
    : words.every(w => simplify(t.question + ' ' + t.answer).includes(w)));
}

type Suggestion = { short: string; title: string; text: string; to?: Destination };
export function suggestion(p: Project | null, step: number, roomId: string, pointId: string): Suggestion {
  if (!p) return { short: 'Zacznij tutaj', title: 'Wybierz projekt', text: 'Kliknij „Nowy projekt” lub otwórz istniejący przez ikonę folderu w górnym pasku.' };
  const room = p.rooms.find(r => r.id === roomId) ?? (roomId || step >= 3 ? p.rooms[0] : undefined);
  const plan = roomFloor(p,room)?.plan;
  const hasPlan = !!plan;
  if (step===0 && !p.rooms.length && !p.floors?.some(f=>f.plan))
    return { short:'Zaimportuj PDF', title:'Zaimportuj PDF', text:'Kliknij „Wczytaj PDF”, a potem oznacz i nazwij wszystkie pomieszczenia na rzucie.', to:'rooms' };
  if (step === 1 && !room) return { short: 'Integracje', title: 'Zacznij od integracji projektu',
    text: 'Dodaj system alarmowy, sieć lub inne integracje. Do ich konfiguracji nie potrzebujesz jeszcze pomieszczeń.', to: 'home' };
  if (step === 2 && !room) return { short:'Pomieszczenie', title:'Wybierz pomieszczenie',
    text:'Pasek na dole pokazuje pokoje. Wybierz pokój, aby zobaczyć przypisane do niego urządzenia.', to:'controls' };
  if (!room && step === 0) return { short: 'Dodaj pokój', title: 'Oznacz i nazwij wszystkie pomieszczenia',
    text: 'Kliknij górny plus, wpisz nazwę i zaznacz obrys pokoju. Powtórz dla każdego pomieszczenia na rzucie.', to: 'rooms' };
  if (step === 0 && room) {
    if (!namedRoom(room)) return {short:'Nazwij pokój', title:'Nazwij pomieszczenie', text:'Wpisz nazwę pokoju w jego ustawieniach.',to:'rooms'};
    if (hasPlan && !samePlan(plan,room.planArea)) return { short: 'Oznacz pokój', title: `Zaznacz obrys · ${room.name}`,
      text: 'Wybierz „Prostokąt” i kliknij dwa przeciwległe narożniki. Przy nieregularnym kształcie użyj narzędzia „Wielokąt”.' };
    const pending = roomChecks(p).find(row=>!row.complete);
    if (pending) return { short: 'Sprawdź pokoje', title: pending.floor.name + ' · obrysy ' + pending.marked + '/' + pending.rooms.length,
      text: 'Dodaj i oznacz wszystkie pokoje na rzucie, następnie potwierdź komplet pomieszczeń na tej kondygnacji.',to:'rooms' };
    return { short: 'Sprawdź pokoje', title: 'Sprawdź pomieszczenia',
      text: hasPlan ? 'Wybieraj pokoje na dolnym pasku i sprawdź ich obrysy. Plusem po prawej dodasz kolejny pokój.'
        : 'Wybierz pokój na pasku. Jeśli masz PDF, możesz go wczytać i oznaczyć obrysy pomieszczeń.', to:'rooms' };
  }
  if (step === 1 && p.homeDevices?.length && homePorts(p).some(canWrite) && !p.scenes.length)
    return { short: 'Ułóż scenę', title: 'Przygotuj scenę integracji', text: 'Wybierz funkcję sterowania w sekcji urządzeń domu. Pokoje możesz dodać później.', to: 'scenes' };
  if (step === 1 && room && !room.circuits.length && !p.homeDevices?.some(d => d.roomIds.includes(room.id)))
    return { short: 'Dodaj obwód', title: `Pierwszy obwód · ${room.name}`,
      text: hasPlan ? 'Przeciągnij kafelek „Światło” na rzut. Nadaj obwodowi nazwę, po której rozpoznasz go przy układaniu scen.'
        : 'Wybierz kafelek „Światło” i dodaj pierwszy obwód. Nadaj mu nazwę, po której rozpoznasz go przy układaniu scen.', to: 'circuits' };
  if (step === 1) {
    const targets = p.rooms.some(r => r.circuits.length) || homePorts(p).some(canWrite);
    if (!targets && !p.scenes.length && !p.points.length) return { short: 'Zacznij od funkcji', title: 'Co ma robić dom?',
      text: 'Dodaj obwód lub wybierz urządzenie domu. Wtedy będzie można przypisać działanie do klawisza lub sceny.', to: room ? 'circuits' : 'rooms' };
  }
  if (step === 1) return !p.scenes.length
    ? { short: 'Ułóż scenę', title: 'Połącz obwody w scenę', text: 'Na przykład w scenie „Wyjście” zgaś światła i opuść rolety. Wybierz pokoje i ustaw osobne działanie dla każdego obwodu.', to: 'scenes' }
    : { short: 'Sprawdź scenę', title: 'Działania w scenie', text: 'Wybierz scenę, rozwiń pomieszczenie i sprawdź ustawienia obwodów.', to: 'scenes' };
  if (step === 2 && room) {
    const point = p.points.find(pt => pt.id === pointId) ?? p.points.find(pt => pt.roomId === room.id);
    if (!point) return { short: 'Dodaj przycisk', title: 'Wybierz punkt sterowania',
      text: 'Wybierz pokój na dole. W panelu sterowania rozwiń „Dodaj urządzenie” i przeciągnij wariant na rzut lub kliknij jego kafelek.', to: 'controls' };
    if (point.detector) return { short: 'Reakcje czujnika', title: `${point.name} · reakcje`,
      text: 'Sprawdź, co uruchamia czujnik i po jakim czasie. Możesz określić osobne reakcje dla każdego zdarzenia.', to: 'controls' };
    return { short: 'Funkcje klawisza', title: 'Jeden klawisz, kilka działań',
      text: 'Przy funkcji klawisza kliknij „Dodaj kilka” i zaznacz kilka obwodów lub scen. Przytrzymaniu możesz przypisać inne działania.', to: 'controls' };
  }
  if (step === 3) return !p.points.length && !p.scenes.length && !p.homeDevices?.length
    ? { short: 'Pierwsza próba', title: 'Symulacja działania domu', text: 'Tutaj sprawdzisz reakcje na wybrane zdarzenia. W tym projekcie nie ma jeszcze urządzeń ani scen do wypróbowania.' }
    : { short: 'Przetestuj dom', title: 'Sprawdź efekt na rzucie', text: 'W panelu „Urządzenia” wybierz zdarzenie. Prześledź połączenia na schemacie i porównaj je z widokiem „Rzut”.', to: 'simulation' };
  const first = reviewItems(p)[0];
  return first
    ? { short: 'Do ustalenia', title: 'Wróć do otwartej kwestii', text: first.label, to: first }
    : { short: 'Pobierz pliki', title: 'Przygotuj dokumentację', text: 'Pobierz uzgodnienia w PDF lub zestawienie obwodów w Excelu. Możesz też zachować kopię projektu w JSON.', to: 'documents' };
}
