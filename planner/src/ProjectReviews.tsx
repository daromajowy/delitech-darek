import { useState, useEffect } from 'react';
import { request, ApiError } from './api';
import type { Project } from './model';
type Row = {
  key: string;
  room: string;
  name: string;
  code: string;
  height?: number;
  offsets?: { boundary:number; distance:number }[];
  boundary?: number;
  from?: 'A' | 'B';
  distance?: number;
  x?: number;
  y?: number;
  sheet?: string;
};
type Review = {
  owner: boolean;
  name: string;
  revision: number;
  items: Row[];
  reviews: {
    reviewer: number;
    email: string;
    accepted?: number;
    comments: { key: string; text: string; revision: number; outdated: boolean; date: string }[];
  }[];
};
const label = (i: Row) =>
  [
    i.room,
    i.code,
    i.name,
    i.offsets?.map(m=>'Od granicy '+m.boundary+' · '+m.distance.toLocaleString('pl-PL')+' cm').join(' · '),
    i.boundary && 'Granica ' + i.boundary,
    i.distance != null && i.from && 'od ' + i.from + ' ' + i.distance.toLocaleString('pl-PL') + ' cm',
    i.height != null && 'H ' + i.height + ' cm',
  ]
    .filter(Boolean)
    .join(' · ');
export function Reviews({
  id,
  persist,
  focus,
}: {
  id: string;
  persist?: () => Promise<Project>;
  focus?: (key: string) => void;
}) {
  const [data, set] = useState<Review>(),
    [pending, wait] = useState(false),
    [error, fail] = useState(''),
    [email, invite] = useState(''),
    [comment, write] = useState(''),
    [key, select] = useState(''),
    [copied, mark] = useState(false);
  const link = location.origin + location.pathname + '?review=' + encodeURIComponent(id);
  async function send(action?: string, reviewer?: number) {
    wait(true);
    fail('');
    try {
      const latest = await persist?.();
      const info = await request<Review>(
        (action ? 'review-action' : 'review') + '&project=' + encodeURIComponent(id),
        action ? 'PUT' : 'GET',
        action
          ? {
              action,
              revision: latest?.revision ?? data?.revision,
              reviewer,
              email: email.trim(),
              text: comment.trim(),
              key: chosen?.key,
            }
          : undefined,
      );
      set(info);
      if (action === 'comment') write('');
      if (action === 'grant') invite('');
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) set(undefined);
      fail(
        e instanceof ApiError && e.status === 409
          ? 'Wersja zmieniła się. Odśwież widok przed akceptacją.'
          : e instanceof ApiError && e.status === 422
            ? 'Sprawdź adres i uprawnienia konta.'
            : 'Brak dostępu do uzgodnień lub połączenia.',
      );
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void send();
  }, [id]);
  const chosen = data?.items.find((i) => i.key === key) ?? data?.items[0];
  return (
    <section className="arch-reviews">
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <h3>
            {data.name} · rew. {data.revision}
          </h3>
          {data.owner && persist ? (
            <>
              <p>
                Udostępniasz nazwy i położenie punktów oraz wymiary. Komentarze i akceptacja są osobne dla każdej
                osoby. Bez edycji i bez dostępu do plików.
              </p>
              <label>
                E-mail aktywnego konta Pracowni
                <input type="email" placeholder="E-mail" value={email} onChange={(e) => invite(e.target.value)} />
              </label>
              <button className="primary" disabled={!email.trim() || pending} onClick={() => send('grant')}>
                Dodaj do uzgodnień
              </button>
              {!!data.reviews.length && (
                <>
                  <label>
                    Link dla dodanych osób
                    <input readOnly value={link} onFocus={(e) => e.target.select()} />
                  </label>
                  <button
                    className="outline"
                    onClick={() =>
                      navigator.clipboard.writeText(link).then(
                        () => mark(true),
                        () => fail('Skopiuj zaznaczony link ręcznie.'),
                      )
                    }
                  >
                    {copied ? 'Skopiowano' : 'Kopiuj link'}
                  </button>
                </>
              )}
            </>
          ) : (
            chosen && (
              <>
                <p>
                  Widok do komentowania · schemat rozmieszczenia bez podkładu PDF. Akceptacja dotyczy listy punktów
                  w tej wersji.
                </p>
                {chosen.sheet && (
                  <div className="review-map">
                    {data.items
                      .filter((i) => i.sheet === chosen.sheet && i.room === chosen.room)
                      .map((i) => (
                        <button
                          key={i.key}
                          title={label(i)}
                          aria-pressed={i === chosen}
                          onClick={() => select(i.key)}
                          style={{ left: i.x! * 100 + '%', top: i.y! * 100 + '%' }}
                        >
                          {i.code || '•'}
                        </button>
                      ))}
                  </div>
                )}
                <label>
                  Punkt projektu
                  <select value={chosen.key} onChange={(e) => select(e.target.value)}>
                    {data.items.map((i) => (
                      <option key={i.key} value={i.key}>
                        {label(i)}
                      </option>
                    ))}
                  </select>
                </label>
                <p>{label(chosen)}</p>
                {!data.owner && (
                  <>
                    <label>
                      Uwagi do punktu
                      <textarea maxLength={600} value={comment} onChange={(e) => write(e.target.value)} />
                    </label>
                    <button
                      className="outline"
                      disabled={!comment.trim() || pending}
                      onClick={() => send('comment')}
                    >
                      Dodaj komentarz
                    </button>
                    <button
                      className="primary"
                      disabled={pending || !!comment.trim() || data.reviews[0]?.accepted === data.revision}
                      onClick={() => send('accept')}
                    >
                      Akceptuję listę punktów · rew. {data.revision}
                    </button>
                  </>
                )}
              </>
            )
          )}
          {data.reviews.map((r) => (
            <article key={r.reviewer}>
              <strong>{r.email}</strong>
              <p>
                {r.accepted === data.revision
                  ? 'Zaakceptowano rew. ' + r.accepted
                  : r.accepted
                    ? 'Akceptacja dotyczy wcześniejszej rew. ' + r.accepted
                    : 'Oczekuje na akceptację'}
              </p>
              {r.comments.map((c, index) => (
                <button className="arch-row" key={index} onClick={() => (focus ? focus(c.key) : select(c.key))}>
                  {data.items.find((i) => i.key === c.key)?.name ?? 'Usunięty punkt'} · rew. {c.revision}{' '}
                  {c.outdated ? ' · zmieniono punkt' : ''}
                  <br />
                  {c.text}
                </button>
              ))}
              {data.owner && persist && (
                <button
                  className="outline"
                  disabled={pending}
                  onClick={() => {
                    if (confirm('Cofnąć dostęp i usunąć komentarze oraz akceptację tej osoby?'))
                      send('revoke', r.reviewer);
                  }}
                >
                  Cofnij dostęp
                </button>
              )}
            </article>
          ))}
        </>
      )}
      <button disabled={pending} className="outline" onClick={() => send()}>
        {pending ? 'Wczytywanie…' : 'Odśwież uzgodnienia'}
      </button>
    </section>
  );
}
