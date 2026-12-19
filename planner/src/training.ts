export const lessons = [
  [0,'pdf','Wczytaj rzut parteru','Kliknij „Wczytaj PDF”. Użyjemy przykładowego planu. Ćwiczenie nie zmienia Twoich projektów.'],
  [0,'salon','Wybierz salon','Kliknij Salon w lewym górnym pokoju. Na tym planie obrysy pomieszczeń są już przygotowane.'],
  [0,'next','Przejdź do funkcji','Salon jest wybrany. Kliknij Dalej, żeby dodać pierwszy obwód.'],
  [1,'light','Dodaj światło w salonie','Przeciągnij kafelek Światło do salonu lub kliknij go, żeby wskazać miejsce na rzucie.'],
  [1,'locate','Wybierz sposób dodania','Kliknij „Wskaż na rzucie”. Bez planu możesz użyć przycisku „Dodaj obwód”.'],
  [1,'point','Wskaż miejsce lampy','Kliknij wewnątrz salonu. W tym miejscu pojawi się znacznik kinkietów.'],
  [1,'dim','Ustaw ściemnianie','Wybierz „Ściemnianie”. Dzięki temu w scenie ustawisz jasność kinkietów.'],
  [1,'scenes','Połącz obwód ze sceną','Kliknij Sceny. Wybierzesz, jak mają świecić kinkiety po naciśnięciu klawisza.'],
  [1,'evening','Utwórz scenę „Wieczór”','Kliknij Wieczór. Projektant zaproponuje ustawienia dla oświetlenia w salonie.'],
  [1,'level','Zmień jasność na 30%','Przy kinkietach wybierz 30%. Każdy obwód sceny możesz ustawić osobno.'],
  [1,'next','Przejdź do sterowania','Kliknij Dalej, żeby przypisać scenę do przycisku przy wejściu.'],
  [2,'add','Dodaj przycisk','Na pasku „Przyciski i czujniki” kliknij „Dodaj urządzenie”.'],
  [2,'sensor','Wybierz JUNG F50','Wybierz rysunek z czterema klawiszami. W ćwiczeniu zatwierdzimy ten wybór za Ciebie.'],
  [2,'key','Wybierz klawisz','Kliknij lewy górny klawisz. To klawisz nr 1 przycisku przy wejściu.'],
  [2,'pick','Dodaj funkcję klawisza','Przy krótkim naciśnięciu kliknij „Dodaj kilka”. Tu możesz połączyć kilka obwodów i scen.'],
  [2,'choose','Wskaż scenę','W sekcji Sceny kliknij plus obok „Wieczór”.'],
  [2,'apply','Zatwierdź przypisanie','Kliknij „Zastosuj”. Krótkie naciśnięcie klawisza 1 wywoła scenę „Wieczór”.'],
  [2,'next','Sprawdź połączenie','Kliknij Dalej, żeby przejść do symulacji w „Działaniu domu”.'],
  [3,'run','Wypróbuj klawisz 1','Kliknij „Klawisz 1”. Zobacz, jak sygnał dociera przez scenę do kinkietów w salonie.'],
  [3,'next','Kinkiety świecą na 30%','Scena działa w symulacji. Kliknij Dalej, żeby zobaczyć ją w podsumowaniu.'],
  [4,'export','Otwórz dokumentację','Kliknij Eksport. Zobaczysz dostępne formaty dokumentacji.'],
  [4,'preview','Wybierz format PDF','Kliknij „Pobierz PDF”. W szkoleniu tylko pokazujemy ten krok, bez tworzenia pliku.'],
] as const;
export const chapters = ['Rzut i pokoje','Obwody i sceny','Klawisze','Test sceny','Dokumentacja'];
export const chapterStart = (i: number) => lessons.findIndex(l => l[0] === i);
export const resumeStep = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n > 0 && n < lessons.length ? n : 0;
export const autoStart = (n: unknown) => n === null;
export function practicePosition(x: number,y: number,zoom: boolean) {
  const px = x*(zoom ? 300 : 710), py = y*(zoom ? 267 : 460);
  return px>=15 && px<=293 && py>=15 && py<=264 ? [px/7.1,py/4.6] : null;
}
