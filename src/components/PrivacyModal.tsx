import React from 'react';
import { X, ShieldCheck, Lock, FileCheck } from 'lucide-react';
import { contactEmail, plannerDocumentUrl } from '../site';

interface PrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTab?: 'privacy' | 'cookies' | 'rodo';
}

export const PrivacyModal: React.FC<PrivacyModalProps> = ({
  isOpen,
  onClose,
  defaultTab = 'privacy',
}) => {
  const [activeTab, setActiveTab] = React.useState<'privacy' | 'cookies' | 'rodo'>(defaultTab);
  const dialog = React.useRef<HTMLDialogElement>(null);

  React.useEffect(() => {
    const element = dialog.current;
    if (!isOpen || !element) return;
    element.showModal();
    return () => element.close();
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="privacy-modal-title"
      className="m-auto w-full max-w-3xl bg-transparent p-4 backdrop:bg-black/60 backdrop:backdrop-blur-sm sm:p-6">
      <div
        className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-ink/15 overflow-hidden"
      >
        {/* Header */}
        <div className="p-6 border-b border-ink/10 flex items-center justify-between bg-surface">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-ink text-accent flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 id="privacy-modal-title" className="text-lg font-bold font-display text-ink">{"Informacje Prawne i Ochrona Danych"}</h2>
              <p className="text-xs text-ink/75">{"Delitech Smart Spaces · Warszawa"}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-ink/75 hover:text-ink hover:bg-black/5 transition-colors"
            aria-label={"Zamknij okno"}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switcher */}
        <div className="flex border-b border-ink/10 px-6 bg-surface/50 gap-2">
          <button
            onClick={() => setActiveTab('privacy')}
            className={`py-3 px-3 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'privacy'
                ? 'border-ink text-ink'
                : 'border-transparent text-ink/75 hover:text-ink'
            }`}
          >{"Polityka Prywatności"}</button>
          <button
            onClick={() => setActiveTab('rodo')}
            className={`py-3 px-3 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'rodo'
                ? 'border-ink text-ink'
                : 'border-transparent text-ink/75 hover:text-ink'
            }`}
          >{"Klauzula Informacyjna RODO"}</button>
          <button
            onClick={() => setActiveTab('cookies')}
            className={`py-3 px-3 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'cookies'
                ? 'border-ink text-ink'
                : 'border-transparent text-ink/75 hover:text-ink'
            }`}
          >{"Polityka Cookies"}</button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto text-sm text-ink/80 space-y-4 leading-relaxed">
          {activeTab === 'privacy' && (
            <div className="space-y-3">
              <h3 className="font-bold text-ink text-base">{"1. Administrator Danych Osobowych"}</h3>
              <p>
                Administratorem danych osobowych zbieranych za pośrednictwem portalu jest Delitech Jasek spółka jawna z siedzibą w Warszawie, ul. Myśliborska 85A/8, 03-185 Warszawa, NIP: 1132919580, e-mail:{' '}
                <a className="underline" href={'mailto:' + contactEmail}>{contactEmail}</a>, tel: +48 505 260 715.
              </p>

              <h3 className="font-bold text-ink text-base pt-2">{"2. Zakres i Cel Zbierania Danych"}</h3>
              <p>{"Przetwarzamy dane osobowe (imię, nazwisko, adres e-mail, numer telefonu, nazwa i opis pracowni, NIP, dokumentacja rzutów architektonicznych i instalacyjnych) wyłącznie w celach:"}</p>
              <ul className="list-disc pl-5 space-y-1 text-xs">
                <li>rozpatrzenia wniosku pracowni o dostęp do Pracowni KNX i przekazania decyzji,</li>
                <li>{"przygotowania analizy technicznej, audytu rzutów oraz oferty cenowo-funkcjonalnej automatyki KNX (art. 6 ust. 1 lit. b RODO),"}</li>
                <li>{"kontaktu telefonicznego i mailowego w sprawie przesłanego zapytania (art. 6 ust. 1 lit. f RODO — prawnie uzasadniony interes administratora),"}</li>
                <li>{"realizacji umów wdrożeniowych, programistycznych i serwisowych."}</li>
              </ul>

              <p><a className="underline" href={plannerDocumentUrl('polityka-prywatnosci')}>Polityka prywatności Pracowni KNX</a> opisuje wnioski o dostęp, konta partnerów i pracę z projektami.</p>
              <h3 className="font-bold text-ink text-base pt-2">{"3. Formularz i dokumentacja projektowa"}</h3>
              <p className="text-xs bg-surface p-3 rounded-lg border border-ink/10">{"Formularz konsultacji na stronie służy do przekazania danych kontaktowych i opisu sprawy. Nie umożliwia dodawania załączników. Dokumentację potrzebną do współpracy omawiamy indywidualnie; dodawanie rzutu PDF pozostaje dostępne w Pracowni KNX."}</p>
            </div>
          )}

          {activeTab === 'rodo' && (
            <div className="space-y-3">
              <h3 className="font-bold text-ink text-base">{"Prawa Osób, Których Dane Dotyczą"}</h3>
              <p>{"Zgodnie z Rozporządzeniem Parlamentu Europejskiego i Rady (UE) 2016/679 (RODO), każdemu użytkownikowi przysługuje prawo do:"}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 bg-surface rounded-lg border border-ink/10">
                  <span className="font-semibold text-ink block">{"Prawo dostępu do danych"}</span>{"Możliwość uzyskania informacji o przetwarzanych danych i ich kopii."}</div>
                <div className="p-2.5 bg-surface rounded-lg border border-ink/10">
                  <span className="font-semibold text-ink block">{"Prawo do sprostowania"}</span>{"Możliwość poprawienia nieprawidłowych lub nieaktualnych informacji."}</div>
                <div className="p-2.5 bg-surface rounded-lg border border-ink/10">
                  <span className="font-semibold text-ink block">{"Prawo do usunięcia danych"}</span>{"Prawo do bycia zapomnianym po zakończeniu procesu ofertowania/realizacji."}</div>
                <div className="p-2.5 bg-surface rounded-lg border border-ink/10">
                  <span className="font-semibold text-ink block">{"Prawo do sprzeciwu"}</span>{"Prawo do wniesienia sprzeciwu wobec przetwarzania na podstawie art. 6 ust. 1 lit. f RODO."}</div>
              </div>
              <p className="text-xs pt-2">{"W celu realizacji powyższych praw prosimy o kontakt pod adresem: "}<a className="font-mono text-ink font-semibold underline break-words" href={'mailto:' + contactEmail}>{contactEmail}</a>.
              </p>
            </div>
          )}

          {activeTab === 'cookies' && (
            <div className="space-y-3">
              <h3 className="font-bold text-ink text-base">{"Zasady Wykorzystywania Plików Cookies"}</h3>
              <p>{"Nasz portal wykorzystuje niezbędne pliki cookies służące do prawidłowego działania sesji, zapamiętywania preferencji nawigacji oraz anonimowych pomiarów wydajnościowych."}</p>
              <div className="space-y-2 text-xs">
                <div className="p-3 bg-surface rounded-lg border border-ink/10">
                  <span className="font-semibold text-ink">{"Cookies techniczne (niezbędne):"}</span>
                  <p className="text-ink/70 mt-0.5">{"Umożliwiają poprawne renderowanie podstron, zapamiętanie statusu formularza oraz polityki cookies."}</p>
                </div>
                <div className="p-3 bg-surface rounded-lg border border-ink/10">
                  <span className="font-semibold text-ink">{"Brak inwazyjnego śledzenia reklamowego:"}</span>
                  <p className="text-ink/70 mt-0.5">{"Nie profilujemy użytkowników komercyjnie ani nie przekazujemy danych brokerom behawioralnym."}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-surface border-t border-ink/10 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-ink text-white text-xs font-semibold uppercase tracking-wider rounded-lg hover:bg-ink-hover transition-colors"
          >{"Zamknij"}</button>
        </div>
      </div>
    </dialog>
  );
};
