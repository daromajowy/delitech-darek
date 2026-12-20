import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GraduationCap, RotateCcw } from 'lucide-react';
import type { useTraining } from './useTraining';
import { ArrowLeft, ArrowRight, Bug, CheckCircle2, ChevronDown, ChevronRight, Lightbulb, MessageCircleQuestionMark, Search, X } from 'lucide-react';
import { ApiError, isDemo, request } from './api';
import { destinations, helpTopics, steps, suggestion, type Destination } from './assistant';
import { uid, type Project } from './model';

const preference = 'knx-planner-hints';
function hintsEnabled() {
  try { return localStorage.getItem(preference) !== 'off'; } catch { return true; }
}

const forms = {
  planner_bug: { title: 'Zgłoś błąd', label: 'Co poszło nie tak?', hint: 'Co klikasz, co się dzieje i jakiego efektu oczekujesz?', send: 'Wyślij zgłoszenie', Icon: Bug },
  planner_idea: { title: 'Zasugeruj funkcjonalność', label: 'Czego Ci brakuje?', hint: 'Opisz pomysł i napisz, w jakiej sytuacji Ci się przyda.', send: 'Wyślij pomysł', Icon: Lightbulb },
};
type Kind = keyof typeof forms;
type Draft = { id: string; step: string; description: string };
type Props = {
  bar: HTMLDivElement|null; training: ReturnType<typeof useTraining>;
  project: Project | null; step: number; roomId: string; pointId: string;
  busy: boolean; ready: boolean; navigate: (to: Destination) => void;
};

function failureMessage(e: unknown) {
  if (e instanceof ApiError) {
    if ([401, 403, 419].includes(e.status)) return 'Sesja wygasła lub konto jest niedostępne. Skopiuj opis przed ponownym zalogowaniem.';
    if (e.status === 429) return 'Osiągnięto limit zgłoszeń. Opis zostaje w tym oknie. Spróbuj później.';
    if (e.status === 422) return 'Sprawdź, czy opis ma od 5 do 2000 znaków.';
    if (e.status === 409) return 'Ten numer jest już zajęty. Zmień opis i wyślij ponownie.';
  }
  return 'Brak potwierdzenia zapisu. Zachowaliśmy opis w tym oknie. Spróbuj ponownie.';
}

export function PlannerAssistant({ project, step, roomId, pointId, busy, ready, navigate, bar, training }: Props) {
  const panelId = useId();
  const panel = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const assistant = useRef<HTMLButtonElement>(null);
  const [enabled, setEnabled] = useState(hintsEnabled);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<Kind | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<Kind, Draft>>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const draft = kind && drafts[kind];
  const form = kind && forms[kind];
  const currentStep = project ? steps[step] : 'Start';
  const tip = useMemo(() => enabled ? suggestion(project, step, roomId, pointId) : null,
    [enabled, project, step, roomId, pointId]);
  const topics = enabled ? helpTopics(project ? step : 0, query) : [];

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === preference || event.key === null) setEnabled(hintsEnabled());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function toggle() {
    setEnabled(!enabled);
    setQuery('');
    try { localStorage.setItem(preference, enabled ? 'off' : 'on'); } catch { /* Tab-only setting. */ }
  }

  function close() {
    panel.current?.hidePopover();
    trigger.current?.focus({ preventScroll: true });
  }

  function action(to?: Destination) {
    if (!project || !to) return null;
    return <button type="button" className="help-action" disabled={busy} onClick={() => { close(); navigate(to); }}>
      {typeof to === 'string' ? destinations[to] : 'Przejdź do ustawienia'} <ArrowRight size={15}/>
    </button>;
  }

  function show(next: Kind | null) {
    if (sending) return;
    if (next && !drafts[next]?.description.trim()) {
      setDrafts(previous => ({ ...previous, [next]: { step: currentStep, description: '', id: '' } }));
    }
    setError('');
    setReference('');
    setKind(next);
    if (!next) setQuery('');
    requestAnimationFrame(() => {
      const node = panel.current;
      if (!node?.matches(':popover-open')) return;
      node.scrollTop = 0;
      node.querySelector<HTMLElement>(next ? 'textarea' : '.help-switch')?.focus({ preventScroll: true });
    });
  }

  async function send() {
    if (sending || !kind || !draft || !ready || isDemo) return;
    const description = draft.description.trim();
    if (description.length < 5 || description.length > 2000) return;
    setSending(true);
    setError('');
    try {
      const id = draft.id || uid();
      if (!draft.id) setDrafts({ ...drafts, [kind]: { ...draft, id } });
      const result = await request<{ reference: string }>('feedback', 'POST', { kind, id, step: draft.step, description });
      if (!/^KNX-[A-F0-9]{16}$/.test(result.reference)) throw new Error();
      setReference(result.reference);
      setDrafts(previous => ({ ...previous, [kind]: undefined }));
      setKind(null);
    } catch (e) {
      setError(failureMessage(e));
    } finally { setSending(false); }
  }

  const title = reference ? 'Zapisano zgłoszenie' : form ? form.title : 'Pomoc';
  const Emblem = reference ? CheckCircle2 : form ? form.Icon : MessageCircleQuestionMark;
  const guiding = training.start !== null;
  function train(reset=false) {
    panel.current?.hidePopover();
    assistant.current?.focus({preventScroll:true});
    if(reset && project) navigate('rooms');
    training.launch(reset);
  }
  return <>
    {bar && ready && tip && !guiding && createPortal(<aside className="help-strip" aria-label="Podpowiedź do bieżącego kroku">
      <button type="button" className="strip-tip" popoverTarget={panelId} title={tip.text}>
        <Lightbulb size={17}/><strong>{tip.title}</strong><span>{tip.text}</span>
      </button>
      <button type="button" aria-label="Wyłącz podpowiedzi" title="Wyłącz podpowiedzi" onClick={toggle}><X size={16}/></button>
    </aside>,bar)}
    <button type="button" className="assistant-trigger" ref={assistant} disabled={!ready}
      aria-label="Asystent" aria-pressed={guiding}
      title={guiding ? 'Wyłącz asystenta' : training.progress ? 'Asystent · Wznów szkolenie' : 'Asystent · Prowadź mnie krok po kroku'}
      onClick={()=>guiding ? training.exit(training.progress) : train()}>
      <GraduationCap aria-hidden size={21}/><span>Asystent</span>
    </button>
    <button type="button" className="help-trigger" data-enabled={enabled} ref={trigger} popoverTarget={panelId}
      aria-haspopup="dialog" aria-label="Pomoc" title={tip ? 'Pomoc i zgłoszenia · ' + tip.short : 'Pomoc i zgłoszenia · podpowiedzi wyłączone'}>
      <MessageCircleQuestionMark aria-hidden size={21}/><span>Pomoc</span>
    </button>
    <section ref={panel} id={panelId} popover="auto" role="dialog" aria-label="Pomoc i zgłoszenia"
      className="help-panel" onKeyDown={e => e.stopPropagation()}
      onToggle={e => { if (e.newState === 'closed') setQuery(''); }}>
      <div className="help-heading">
        <Emblem size={22} aria-hidden/><h2>{title}</h2>
        <button type="button" onClick={close} aria-label="Zamknij pomoc"><X size={19}/></button>
      </div>
      {reference ? <div className="help-confirmation" role="status">
        <p>Administrator otrzymał Twoje zgłoszenie.</p>
        <small>Numer zgłoszenia</small><strong>{reference}</strong>
        <button type="button" className="outline" onClick={() => show(null)}>Wróć do pomocy</button>
      </div> : kind && form && draft ? <form onSubmit={e => { e.preventDefault(); void send(); }}>
        <div className="help-stage">Etap · {draft.step}</div>
        <label>{form.label}
          <textarea maxLength={2000} minLength={5} rows={5} required disabled={sending} value={draft.description}
            aria-describedby={panelId + '-limit'} placeholder={form.hint} onChange={e => {
              const description = e.target.value;
              setError('');
              setDrafts({ ...drafts, [kind]: { ...draft, description, id: '' } });
            }}/>
        </label>
        <small id={panelId + '-limit'}>Minimum 5 znaków · {draft.description.length} / 2000</small>
        <p>Administrator zobaczy opis, etap i numer Twojego konta. Nie dołączamy projektu ani rzutu. Pomiń dane klientów i hasła.</p>
        {isDemo ? <p role="status">Wysyłka jest dostępna po zalogowaniu w Projektancie.</p> :
          !ready ? <p role="status">Do wysłania potrzebne jest aktywne konto.</p> :
          error && <p role="alert">{error}</p>}
        <div className="help-buttons">
          <button type="button" className="help-back" disabled={sending} onClick={() => show(null)}><ArrowLeft size={15}/>Wróć</button>
          <button type="submit" className="primary" disabled={sending || draft.description.trim().length < 5 || !ready || isDemo}>
            {sending ? 'Wysyłanie…' : form.send}
          </button>
        </div>
      </form> : <>
        <div className="help-training">
          <button type="button" onClick={()=>train()}><GraduationCap size={20}/><span>Asystent<small>{guiding ? 'Wróć do szkolenia' : training.progress ? 'Wznów w projekcie' : 'Prowadź mnie w projekcie'}</small></span><ChevronRight size={16}/></button>
          {!!training.progress && <button type="button" onClick={()=>train(true)}><RotateCcw size={15}/>Od początku</button>}
        </div>
        {training.warning && <p role="status">Nie udało się potwierdzić zapisu postępu szkolenia na koncie.</p>}
        <button type="button" role="switch" aria-checked={enabled} aria-label="Podpowiedzi" className="help-switch" onClick={toggle}>
          Podpowiedzi <small>{enabled ? 'Włączone' : 'Wyłączone'}</small><i aria-hidden/>
        </button>
        {tip && <>
          {!query.trim() && <div className="help-tip">
            <div className="help-stage">{currentStep}</div>
            <h3>{tip.title}</h3><p>{tip.text}</p>
            {action(tip.to)}
          </div>}
          <div className="help-search">
            <Search size={16} aria-hidden/>
            <input type="search" value={query} onChange={e => setQuery(e.target.value)}
              placeholder="Szukaj w pomocy" aria-label="Szukaj w pomocy"/>
          </div>
          <div className="help-topics">
            {topics.map(topic => <details key={topic.question}>
              <summary>{topic.question}<ChevronDown size={16}/></summary>
              <p>{topic.answer}</p>{action(topic.to)}
            </details>)}
            {!topics.length && <p>Brak wyników. Spróbuj słów „rzut”, „klawisz” lub „scena”.</p>}
          </div>
        </>}
        <div className="help-feedback">
          {(Object.keys(forms) as Kind[]).map(key => {
            const { Icon, title } = forms[key];
            return <button type="button" key={key} onClick={() => show(key)}>
              <Icon size={17} aria-hidden/>{title}{drafts[key]?.description.trim() && <small>Szkic</small>}<ChevronRight size={16}/>
            </button>;
          })}
        </div>
      </>}
    </section>
  </>;
}
