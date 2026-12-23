import type { Project } from './model';

const fields = {
  name:'Inwestycja', studio:'Pracownia', contact:'Kontakt', email:'E-mail', type:'Typ', city:'Miejscowość',
  area:'Powierzchnia', stage:'Etap', date:'Uruchomienie', budget:'Budżet', priority:'Priorytet', scope:'Zakres',
  notes:'Uwagi', studioLogo:'Logo pracowni',
} as const;
const sections = {floors:'Kondygnacja',rooms:'Pokój',points:'Sterowanie',scenes:'Scena',
  integrations:'Integracja',homeDevices:'Urządzenie',attachments:'Plik'} as const;
const names: Record<string,string> = {
  ...fields, name:'nazwa', area:'obszar', actions:'działania', bindings:'klawisze', detector:'reakcje czujnika',
  placement:'pozycja', planArea:'obrys', plan:'rzut', roomIds:'pokoje', roomId:'pokój', triggers:'wyzwalanie',
  height:'wysokość', control:'sterowanie', spec:'parametry', channels:'funkcje', frame:'ramka', finish:'wykończenie',
  offPlan:'poza rzutem', roomsConfirmed:'potwierdzenie pomieszczeń', floor:'kondygnacja', floorId:'kondygnacja',
};
type Item = {id:string; name?:string; code?:string; kind?:string};
const same = (a:unknown,b:unknown) => JSON.stringify(a) === JSON.stringify(b);
export function compareProjects(previous: Project, current: Project) {
  const changes: string[] = [];
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    if (same(previous[key], current[key])) continue;
    changes.push(fields[key] + (key === 'studioLogo' ? ' · zmieniono' :
      ' · ' + (String(previous[key] ?? '') || '—') + ' → ' + (String(current[key] ?? '') || '—')));
  }
  function compare(title:string, before:Item[], after:Item[]) {
    const old = new Map(before.map(i => [i.id,i]));
    const now = new Map(after.map(i => [i.id,i]));
    for (const id of new Set([...old.keys(), ...now.keys()])) {
      const a = old.get(id), b = now.get(id);
      if (same(a,b)) continue;
      const item = b ?? a!;
      const label = [title, item.code, item.name || item.kind || id].filter(Boolean).join(' · ');
      if (!a || !b) { changes.push(label + (b ? ' · dodano' : ' · usunięto')); continue; }
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      const diff = [...keys].filter(k => k !== 'circuits' && k !== 'trial' && !same(Reflect.get(a,k), Reflect.get(b,k)));
      if (diff.length) changes.push(label + ' · ' + [...new Set(diff.map(k => names[k] || k))].join(', '));
      if (keys.has('circuits')) compare(label + ' · obwód', Reflect.get(a,'circuits') ?? [], Reflect.get(b,'circuits') ?? []);
    }
    if (before.length === after.length && before.every(i => now.has(i.id)) && before.some((i,n) => i.id !== after[n].id))
      changes.push(title + ' · zmiana kolejności');
  }
  for (const key of Object.keys(sections) as (keyof typeof sections)[]) compare(sections[key], previous[key] ?? [], current[key] ?? []);
  if (!same(previous.architecture,current.architecture)) changes.push('Rysunki, montaż lub uzgodnienia · zmieniono');
  return changes;
}
