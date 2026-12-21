import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, CheckCircle2 } from 'lucide-react';
import { InquiryValidationError, plannerDocumentUrl, plannerUrl, siteConfig, submitInquiry } from '../site';

const fieldClass = 'mt-2 block w-full min-w-0 rounded border border-ink/30 bg-surface px-3 py-3 text-base font-normal text-ink placeholder:text-ink/60 focus:outline-2 focus:outline-offset-2 focus:outline-ink aria-invalid:border-red-700';
const messages: Record<string, string> = {
  name: 'Wpisz nazwę pracowni.',
  nip: 'Sprawdź NIP pracowni. Podaj prawidłowy 10-cyfrowy numer.',
  description: 'Opisz krótko działalność pracowni.',
  phone: 'Wpisz numer telefonu zawierający od 7 do 15 cyfr.',
  email: 'Wpisz poprawny adres e-mail.',
  consent: 'Potwierdź prośbę o kontakt w sprawie wniosku.',
};

export function PlannerAccessForm({ onOpenPrivacy }: { onOpenPrivacy: () => void }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState('');
  const [error, setError] = useState<{ field?: string; text: string }>();
  const form = useRef<HTMLFormElement>(null);
  const result = useRef<HTMLDivElement>(null);

  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (reference) result.current?.focus();
    if (error?.field) {
      const field = form.current?.elements.namedItem(error.field);
      if (field instanceof HTMLElement) field.focus();
    }
  }, [reference, error]);

  function fieldProps(name: string) {
    const invalid = error?.field === name;
    return {
      id: 'access-' + name, name, required: true,
      onInput: () => { if (invalid) setError(undefined); },
      'aria-invalid': invalid || undefined,
      'aria-describedby': invalid ? 'access-error' : undefined,
    };
  }

  function fieldError(name: string) {
    return error?.field === name && <span id="access-error" role="alert" className="mt-1 block text-red-800">{error.text}</span>;
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const nip = String(data.get('nip')).trim().replace(/^PL|[\s-]+/gi, '');
    const check = [6, 5, 7, 2, 3, 4, 5, 6, 7].reduce((sum, weight, i) => sum + weight * Number(nip[i]), 0);
    const invalid = [
      !String(data.get('name')).trim() && 'name',
      (!/^\d{10}$/.test(nip) || nip === '0000000000' || check % 11 !== Number(nip[9])) && 'nip',
      !String(data.get('description')).trim() && 'description',
      !/^\+?\d{7,15}$/.test(String(data.get('phone')).replace(/[ ()-]/g, '')) && 'phone',
    ].find(Boolean);
    if (invalid) {
      setError({ field: invalid, text: messages[invalid] });
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      setReference(await submitInquiry({
        kind: 'planner_access', name: data.get('name'), nip,
        description: data.get('description'), phone: data.get('phone'), email: data.get('email'),
        consent: data.has('consent'),
      }));
    } catch (reason) {
      const field = reason instanceof InquiryValidationError
        ? Object.keys(messages).find(key => reason.fields.includes(key)) : undefined;
      if (field) setError({ field, text: messages[field] });
      else setError({ text: reason instanceof Error && !(reason instanceof TypeError) && !(reason instanceof DOMException)
        ? reason.message : 'Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="wniosek" tabIndex={-1} aria-labelledby="access-title"
      className="architects-content-width grid items-start gap-8 lg:grid-cols-[.85fr_1.15fr] lg:gap-[6vw]">
      <div>
        <p className="architects-eyebrow">Dla pracowni projektowych</p>
        <h2 id="access-title" className="text-balance">Wniosek o dostęp do Pracowni KNX</h2>
        <p className="architects-section-lead mt-5">Administrator Delitech Automatyka sprawdzi dane pracowni. Decyzję o przyznaniu dostępu przekażemy na podany adres e-mail.</p>
        <a href={plannerUrl()} className="architects-text-button">
          Masz już konto? Zaloguj się <ArrowUpRight size={18} aria-hidden="true" />
        </a>
      </div>
      {reference ? (
        <div ref={result} role="status" tabIndex={-1} className="scroll-mt-32 border-l-4 border-accent bg-surface p-6 sm:p-8">
          <CheckCircle2 size={32} className="text-[#556c12]" aria-hidden="true" />
          <h3 className="mt-4 text-2xl font-bold">Wniosek został zapisany</h3>
          <p className="mt-3">Numer wniosku <strong className="break-all">{reference}</strong></p>
          <p className="mt-2 text-ink/80">Zachowaj numer do kontaktu z nami. Poczekaj na decyzję administratora przed pierwszym logowaniem.</p>
        </div>
      ) : (
        <form ref={form} method="post" onSubmit={submit} aria-labelledby="access-title" aria-busy={busy}>
          <fieldset disabled={!ready || busy} className="grid min-w-0 gap-5 text-sm font-semibold sm:grid-cols-2">
            <legend className="mb-4 font-normal text-ink/75">Wszystkie pola są wymagane.</legend>
            <label>Nazwa pracowni
              <input {...fieldProps('name')} className={fieldClass} autoComplete="organization" maxLength={200} />
              {fieldError('name')}
            </label>
            <label>NIP
              <input {...fieldProps('nip')} className={fieldClass} inputMode="numeric" maxLength={20} placeholder="10 cyfr" />
              {fieldError('nip')}
            </label>
            <label className="sm:col-span-2">Opis pracowni
              <textarea {...fieldProps('description')} className={fieldClass} rows={3} maxLength={2000}
                placeholder="Jakie wnętrza lub budynki projektujecie?" />
              {fieldError('description')}
            </label>
            <label>Telefon
              <input {...fieldProps('phone')} type="tel" className={fieldClass} autoComplete="tel" maxLength={30} placeholder="+48 000 000 000" />
              {fieldError('phone')}
            </label>
            <label>Adres e-mail
              <input {...fieldProps('email')} type="email" className={fieldClass} autoComplete="email" maxLength={254} />
              {fieldError('email')}
            </label>
            <div className="flex items-start gap-3 text-sm font-normal leading-relaxed sm:col-span-2">
              <input {...fieldProps('consent')} className="mt-1 size-5 shrink-0 accent-ink focus-visible:outline-2 focus-visible:outline-offset-2" type="checkbox" />
              <div>
                <label htmlFor="access-consent">Proszę o kontakt w sprawie mojego wniosku.</label>{' '}
                <p className="mt-2">Delitech Jasek sp.j. wykorzysta dane do weryfikacji pracowni i przekazania decyzji.{' '}
                  <a className="font-semibold underline underline-offset-4" target="_blank" rel="noopener" href={plannerDocumentUrl('polityka-prywatnosci')}>Polityka prywatności Pracowni KNX</a>
                </p>
                <p className="mt-2"><a className="font-semibold underline underline-offset-4" target="_blank" rel="noopener" href={plannerDocumentUrl('regulamin')}>Regulamin Pracowni KNX</a> zaakceptujesz po pierwszym zalogowaniu.</p>
                <button type="button" className="mt-2 underline underline-offset-4" onClick={onOpenPrivacy}>Prywatność na stronie Delitech</button>
                {fieldError('consent')}
              </div>
            </div>
            {error && !error.field && <p role="alert" className="text-red-800 sm:col-span-2">{error.text}</p>}
            <button type="submit" className="architects-button justify-self-start disabled:opacity-70 sm:col-span-2" disabled={siteConfig()?.preview}>
              {busy ? 'Wysyłanie…' : 'Wyślij wniosek'} <ArrowRight size={19} aria-hidden="true" />
            </button>
          </fieldset>
          <noscript>Włącz JavaScript, aby wysłać wniosek.</noscript>
        </form>
      )}
    </section>
  );
}
