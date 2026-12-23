import { useState, useEffect } from 'react';
import { type Attachment, type Project, uid } from './model';
import { design, mount, phases, type Detail, type Item, type Part, type Task, type Edit } from './architecture';
import { documentBlob } from './documents';
import { isSocketBox } from './box-modules';
import { lsSocketParts } from './architecture-sets';

export type Upload = (file: File) => Promise<Attachment | undefined>;
export function NumberField({
  label,
  value,
  update,
  max = 100000,
  min = 0,
  integer = false,
}: {
  label: string;
  value?: number;
  update: (v: number | undefined) => void;
  max?: number;
  min?: number;
  integer?: boolean;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={integer ? 1 : 0.1}
        value={value ?? ''}
        onChange={(e) => {
          if (!e.target.value) update(undefined);
          else if (e.target.validity.valid) update(Number(e.target.value));
        }}
      />
    </label>
  );
}
export function FileField({
  label,
  upload,
  change,
  p,
  id,
  pdf = false,
}: {
  label: string;
  upload: Upload;
  change: (id?: string) => void;
  p: Project;
  id?: string;
  pdf?: boolean;
}) {
  const [url, set] = useState(''),
    [error, fail] = useState(false);
  useEffect(() => {
    let live = true,
      path = '';
    set('');
    fail(false);
    if (id && !pdf)
      documentBlob(p.id, id).then(
        (blob) => {
          if (live) {
            path = URL.createObjectURL(blob);
            set(path);
          }
        },
        () => fail(true),
      );
    return () => {
      live = false;
      if (path) URL.revokeObjectURL(path);
    };
  }, [p.id, id, pdf]);
  return (
    <div className="arch-files">
      {url && <img src={url} alt={label} />}
      <label className="outline">
        {label}
        <input
          type="file"
          accept={pdf ? 'application/pdf' : 'image/jpeg,image/png'}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            e.target.value = '';
            fail(false);
            if (pdf ? file.type !== 'application/pdf' : !['image/png', 'image/jpeg'].includes(file.type)) {
              fail(true);
              return;
            }
            const att = await upload(file);
            if (att) change(att.id);
            else fail(true);
          }}
        />
      </label>
      {id && (
        <button type="button" className="outline" onClick={() => change()}>
          Odłącz
        </button>
      )}
      {error && <span role="alert">Sprawdź plik i połączenie. Limit 12 MB.</span>}
    </div>
  );
}
type Props = {
  p: Project;
  i: Item;
  edit: Edit;
  upload: Upload;
  ceiling: boolean;
  tasks: boolean;
  showWall: () => void;
  move: () => void;
};
export function PointEditor({ p, i, edit, upload, ceiling, tasks, showWall, move }: Props) {
  const d = i.d,
    a = p.architecture,
    key = i.key;
  const set = (patch: Partial<Detail>) => edit((p) => mount(p, key, patch));
  const [question, ask] = useState('');
  const n = i.node,
    lights = i.room.circuits.filter((c) => c.kind === 'Oświetlenie');
  const current = a?.fixtures.find((f) => f.id === d.fixtureId);
  const parts = d.parts ?? [];
  const savePart = (t: Part, v: Partial<Part>) => set({ parts: parts.map((o) => (o === t ? { ...o, ...v } : o)) });
  const fields = (labels: Partial<Record<keyof Detail, string>>) =>
    Object.entries(labels).map(([field, label]) => (
      <label key={field}>
        {label}
        <input
          value={String(d[field as keyof Detail] ?? '')}
          maxLength={150}
          onChange={(e) => set({ [field]: e.target.value })}
        />
      </label>
    ));
  const updateTask = (id: string, v: Partial<Task>) =>
    edit((p) => Object.assign(design(p).tasks.find((t) => t.id === id)!, v));
  return (
    <>
      <div className="arch-pair">
        <NumberField
          label="H od posadzki (cm)"
          integer
          max={i.pt ? 500 : 10000}
          value={i.height}
          update={(height) => set({ height })}
        />
        <label>
          Stan
          <select
            value={d.phase ?? 'Nowe'}
            onChange={(e) =>
              set({
                phase: e.target.value as Detail['phase'],
                previous: e.target.value === 'Do przeniesienia' ? (d.previous ?? i.pos) : undefined,
              })
            }
          >
            {phases.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="arch-pair">
        <button className="outline" disabled={!i.pos} onClick={move}>
          Przesuń na rzucie
        </button>
        <button className="outline" onClick={showWall}>
          Pokaż na ścianie
        </button>
      </div>
      {d.check && (
        <button className="outline" onClick={() => set({ check: false })}>
          Potwierdź położenie po zmianie
        </button>
      )}
      {n && (
        <section>
          <label>
            Nazwa
            <input
              value={n.name}
              maxLength={100}
              onChange={(e) =>
                edit((p) => {
                  design(p).nodes.find((o) => o.id === key)!.name = e.target.value;
                })
              }
            />
          </label>
          {n.kind.endsWith(' LED') && (
            <label>
              Obwód oświetlenia
              <select
                value={n.target ?? ''}
                onChange={(e) =>
                  edit((p) => {
                    design(p).nodes.find((o) => o.id === key)!.target = e.target.value || undefined;
                  })
                }
              >
                <option value="">Wybierz obwód</option>
                {lights.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(['service', 'who'] as const).map((f) => (
            <label key={f}>
              {f === 'service' ? 'Dostęp serwisowy' : 'Odpowiada'}
              <input
                value={n[f] ?? ''}
                maxLength={150}
                onChange={(e) =>
                  edit((p) => {
                    design(p).nodes.find((o) => o.id === key)![f] = e.target.value;
                  })
                }
              />
            </label>
          ))}
          <button
            className="outline"
            onClick={() => {
              if (confirm('Usunąć punkt koordynacyjny i jego uzgodnienia?'))
                edit((p) => {
                  design(p).nodes = design(p).nodes.filter((o) => o.id !== key);
                });
            }}
          >
            Usuń punkt koordynacyjny
          </button>
        </section>
      )}
      {i.c?.kind === 'Oświetlenie' && (
        <details open={ceiling || undefined}>
          <summary>Oprawa · {current?.symbol || 'wybierz typ'}</summary>
          <label>
            Typ oprawy
            <select value={d.fixtureId ?? ''} onChange={(e) => set({ fixtureId: e.target.value || undefined })}>
              <option value="">Bez typu</option>
              {a?.fixtures.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.symbol} · {f.model}
                </option>
              ))}
            </select>
          </label>
          <button
            className="outline"
            onClick={() => {
              const id = uid();
              edit((p) => {
                const lib = design(p).fixtures;
                lib.push({
                  id,
                  symbol: 'L' + (lib.length + 1),
                  model: '',
                  finish: '',
                  kelvin: '',
                  power: '',
                  method: '',
                });
                mount(p, key, { fixtureId: id });
              });
            }}
          >
            + Nowy typ oprawy
          </button>
          {current && (
            <>
              <NumberField
                label="Kierunek tej oprawy (°)"
                value={d.angle}
                max={360}
                update={(angle) => set({ angle })}
              />
              <p>Wspólny typ · zmiana dotyczy wszystkich przypisanych opraw.</p>
              <div className="arch-pair">
                {(
                  [
                    ['symbol', 'Symbol'],
                    ['model', 'Model'],
                    ['finish', 'Kolor'],
                    ['kelvin', 'Barwa (K)'],
                    ['power', 'Moc (W)'],
                    ['method', 'Sterowanie'],
                  ] as const
                ).map(([f, label]) => (
                  <label key={f}>
                    {label}
                    <input
                      value={current[f]}
                      maxLength={f === 'symbol' ? 10 : 100}
                      onChange={(e) =>
                        edit((p) => {
                          design(p).fixtures.find((o) => o.id === current.id)![f] = e.target.value;
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <FileField
                p={p}
                id={current.photoId}
                upload={upload}
                label="Zdjęcie oprawy"
                change={(photoId) =>
                  edit((p) => {
                    design(p).fixtures.find((o) => o.id === current.id)!.photoId = photoId;
                  })
                }
              />
            </>
          )}
        </details>
      )}
      <details open={tasks || undefined}>
        <summary>Uzgodnienia przy punkcie · {a?.tasks.filter((t) => t.key === key && !t.done).length ?? 0}</summary>
        {a?.tasks
          .filter((t) => t.key === key)
          .map((t) => (
            <article key={t.id}>
              <label>
                Pytanie
                <input
                  maxLength={500}
                  value={t.text}
                  onChange={(e) => updateTask(t.id, { text: e.target.value, done: false })}
                />
              </label>
              <div className="arch-pair">
                <label>
                  Odpowiada
                  <input
                    maxLength={100}
                    value={t.who}
                    onChange={(e) => updateTask(t.id, { who: e.target.value })}
                  />
                </label>
                <label>
                  Termin
                  <input type="date" value={t.due} onChange={(e) => updateTask(t.id, { due: e.target.value })} />
                </label>
              </div>
              <FileField
                label="Zdjęcie z budowy"
                id={t.photoId}
                p={p}
                upload={upload}
                change={(photoId) => updateTask(t.id, { photoId })}
              />
              <div className="arch-pair">
                <label className="arch-check">
                  <input
                    type="checkbox"
                    checked={t.done}
                    onChange={(e) => updateTask(t.id, { done: e.target.checked })}
                  />
                  Uzgodnione
                </label>
                <button
                  className="outline"
                  onClick={() =>
                    edit((p) => {
                      design(p).tasks = design(p).tasks.filter((o) => o.id !== t.id);
                    })
                  }
                >
                  Usuń pytanie
                </button>
              </div>
            </article>
          ))}
        <label>
          Nowe pytanie
          <input value={question} maxLength={500} onChange={(e) => ask(e.target.value)} />
        </label>
        <button
          className="outline"
          disabled={!question.trim()}
          onClick={() => {
            edit((p) =>
              design(p).tasks.push({ id: uid(), key, text: question.trim(), done: false, who: '', due: '' }),
            );
            ask('');
          }}
        >
          + Dodaj pytanie
        </button>
      </details>
      <details>
        <summary>Osprzęt i części · {parts.length}</summary>
        <div className="arch-pair">{fields({ family: 'Seria', finish: 'Kolor i materiał' })}</div>
        {lsSocketParts(i.c) && (
          <button
            className="outline"
            onClick={() => {
              if (!parts.length || confirm('Zastąpić części wybranego punktu?')) set(lsSocketParts(i.c)!);
            }}
          >
            JUNG LS 990 · białe gniazda z bolcem
          </button>
        )}
        {parts.map((t, k) => (
          <article key={k}>
            <div className="arch-pair">
              <label>
                Element
                <select value={t.name} onChange={(e) => savePart(t, { name: e.target.value })}>
                  {['Ramka', 'Mechanizm', 'Klawisz', 'Osłona', 'Akcesorium', 'Sensor', 'Gniazdo z bolcem'].map(
                    (v) => (
                      <option key={v}>{v}</option>
                    ),
                  )}
                </select>
              </label>
              <NumberField
                label="Ilość"
                integer
                min={1}
                max={1000}
                value={t.qty}
                update={(qty) => savePart(t, { qty: qty ?? 1 })}
              />
            </div>
            <label>
              Kod producenta
              <input maxLength={100} value={t.sku} onChange={(e) => savePart(t, { sku: e.target.value })} />
            </label>
            <button className="outline" onClick={() => set({ parts: parts.filter((o) => o !== t) })}>
              Usuń część
            </button>
          </article>
        ))}
        <button
          className="outline"
          disabled={parts.length >= 40}
          onClick={() =>
            set({ parts: [...parts, { name: parts.length ? 'Mechanizm' : 'Ramka', sku: '', qty: 1 }] })
          }
        >
          + Dodaj część
        </button>
        <p>Kody i zgodność zestawu wymagają weryfikacji. Zestawienie obejmuje nowe elementy.</p>
      </details>
      {!isSocketBox(i.c) && [d.xCm,d.yCm,d.floor,d.depth,d.cover,d.opening,d.inserts].some(v=>v!=null && v!=='') && <details>
        <summary>Zapisane wytyczne montażowe</summary>
        <div className="arch-pair">
          <NumberField label="Oś X (cm)" value={d.xCm} update={(xCm) => set({ xCm })} />
          <NumberField label="Oś Y (cm)" value={d.yCm} update={(yCm) => set({ yCm })} />
        </div>
        {fields({ reference: 'Początek osi', floor: 'Rodzaj podłoża' })}
        <NumberField
          label="Głębokość podłogi / grubość blatu (mm)"
          value={d.depth}
          update={(depth) => set({ depth })}
        />
        {fields({
          cover: 'Wykończenie pokrywy',
          opening: 'Otwór i kierunek otwierania',
          inserts: 'Wkłady 230 V / LAN / AV',
        })}
      </details>}
      {fields({ note: 'Uwagi montażowe' })}
    </>
  );
}
