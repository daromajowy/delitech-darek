import { useState } from 'react';
import { type Project } from './model';
import { type Item, type Sheet } from './architecture';
import { captureKit, shopping, type Kit } from './architecture-sets';

export function Kits({
  p,
  user,
  sheet,
  rows,
  insert,
}: {
  p: Project;
  user?: number;
  sheet?: Sheet;
  rows: Item[];
  insert: (kit: Kit, mirror: boolean) => void;
}) {
  const key = 'knx-kits-v1:' + user;
  const [picked, pick] = useState<string[]>([]),
    [name, rename] = useState(''),
    [mirror, flip] = useState(false),
    [error, fail] = useState(false);
  const [list, set] = useState<Kit[]>(() => {
    try {
      return user ? JSON.parse(localStorage.getItem(key) ?? '[]') : [];
    } catch {
      return [];
    }
  });
  const allowed = rows.filter((i) => i.pt || (i.c && !i.index && !i.c.offPlan));
  function save(kits: Kit[]) {
    try {
      if (user) localStorage.setItem(key, JSON.stringify(kits));
      set(kits);
      fail(false);
    } catch {
      fail(true);
    }
  }
  return (
    <>
      <h3>Zestawy pracowni</h3>
      <p>
        {user ? 'Zapis w tej przeglądarce dla Twojego konta.' : 'Zestawy dostępne do zamknięcia panelu.'} Po
        wstawieniu przypisz lokalne obwody w Sterowaniu. Bez skali pozycje są orientacyjne.
      </p>
      {error && <p role="alert">Brak miejsca na zestawy w przeglądarce.</p>}
      <label className="arch-check">
        <input type="checkbox" checked={mirror} onChange={(e) => flip(e.target.checked)} />
        Odbicie lewo / prawo
      </label>
      {list.map((t) => (
        <div key={t.id} className="arch-record">
          <button disabled={!sheet} onClick={() => insert(t, mirror)}>
            + {t.name} · {t.entries.length}
          </button>
          <button aria-label="Usuń zestaw" onClick={() => save(list.filter((o) => o !== t))}>
            ×
          </button>
        </div>
      ))}
      <label>
        Nazwa zestawu
        <input maxLength={70} value={name} onChange={(e) => rename(e.target.value)} />
      </label>
      <button
        className="primary"
        disabled={!sheet || !name.trim() || !picked.length}
        onClick={() => {
          save([
            ...list,
            captureKit(
              name.trim(),
              allowed.filter((i) => picked.includes(i.key)),
              sheet!,
              p,
            ),
          ]);
          pick([]);
          rename('');
        }}
      >
        Zapisz zestaw
      </button>
      {allowed.map((i) => (
        <label key={i.key} className="arch-check">
          <input
            type="checkbox"
            checked={picked.includes(i.key)}
            onChange={(e) => pick(e.target.checked ? [...picked, i.key] : picked.filter((k) => k !== i.key))}
          />
          {i.code} · {i.name}
        </label>
      ))}
    </>
  );
}
export function Shopping({ p }: { p: Project }) {
  const parts = shopping(p);
  return (
    <>
      <h3>Części do weryfikacji · {parts.rows.length}</h3>
      {parts.rows.map((r, k) => (
        <article key={k}>
          <strong>
            {r.qty} × {r.sku}
          </strong>
          <p>
            {r.name} · {r.finish}
          </p>
          <small>{r.places.join(', ')}</small>
        </article>
      ))}
      <h3>Niepełne zestawy · {parts.missing.length}</h3>
      {parts.missing.map((s, k) => (
        <p key={k}>{s}</p>
      ))}
    </>
  );
}
