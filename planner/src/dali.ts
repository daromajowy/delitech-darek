import type { Circuit, Project, Room } from './model';
import type { KeyCommand } from './key-commands';

export const daliTypes = { DT6: 'Jasność', TW: 'Tunable White', RGB: 'RGB', RGBW: 'RGBW' } as const;
export type DaliType = keyof typeof daliTypes;
export type Fixture = { target: string; pin: number };
export type Dali = {
  type: DaliType; line: number; minK?: number; maxK?: number;
  addresses?: (number | null)[]; members?: Fixture[]; group?: number;
  diagnostics?: boolean; hcl?: boolean; day?: number; night?: number;
};
export type DaliLook = { kelvin?: number; color?: string; white?: number; fade?: number; automatic?: boolean };
export const isDali = (c?: Circuit) => c?.kind === 'Oświetlenie' && c.control === 'DALI';
export const daliSpec = (c: Circuit): Dali => c.dali ?? { type: 'DT6', line: 1 };
export const typeLabel = (t: DaliType) => t === 'DT6' ? t : 'DT8 ' + daliTypes[t];
export const minKelvin = (d: Dali) => d.minK ?? 2700;
export const maxKelvin = (d: Dali) => d.maxK ?? 6500;
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const lampKey = (m: Fixture) => m.target + ':' + m.pin;
export const groupOf = (c?: Circuit) => c?.dali?.members;
export const pinCount = (c: Circuit) => c.placement ? 1 + (c.extraPlacements?.length ?? 0) : 0;
export const fixtureCount = (c: Circuit) => groupOf(c) ? 0 : Math.max(1, pinCount(c), Number(c.details?.fixtures) || 0);
export const membership = (room: Room, target: string, pin: number) =>
  room.circuits.filter(c => groupOf(c)?.some(m => m.target === target && m.pin === pin));
export const isFixture = (c: Circuit) => isDali(c) && !groupOf(c) && c.scope !== 'plan';
export function hclKelvin(d: Dali, hour: number) {
  const start = d.day ?? 6, end = d.night ?? 20;
  const phase = clamp((hour - start) / (end - start), 0, 1);
  return Math.round(minKelvin(d) + (maxKelvin(d) - minKelvin(d)) * Math.sin(Math.PI * phase));
}
export function describeLook(v?: DaliLook) {
  if (!v) return '';
  return [v.automatic ? 'HCL' : v.kelvin ? v.kelvin + ' K' : v.color, v.white != null ? 'W ' + v.white + '%' : '',
    v.fade ? 'przejście ' + v.fade + ' s' : ''].filter(Boolean).join(' · ');
}
export function describeDali(c: Circuit, room?: Room) {
  if (!isDali(c)) return '';
  const d = daliSpec(c);
  const names = d.members?.map(m => {
    const row = room?.circuits.find(x => x.id === m.target);
    return (row?.name ?? 'Oprawa') + ' #' + (m.pin + 1);
  });
  return [typeLabel(d.type), 'linia ' + d.line, d.members && 'grupa ' + d.group,
    d.type === 'TW' && minKelvin(d) + '–' + maxKelvin(d) + ' K',
    d.hcl && 'HCL ' + (d.day ?? 6) + '–' + (d.night ?? 20) + ' h',
    d.diagnostics && 'diagnostyka', names?.join(', ') || (d.members ? 'Brak opraw' : ''),
    d.addresses?.some(a => a != null) && 'Adresy ' + d.addresses.map(a => a ?? '–').join(', ')].filter(Boolean).join(' · ');
}
export function lineCircuits(project: Project, line: number, skip?: string) {
  return project.rooms.flatMap(r => r.circuits).filter(c => c.id !== skip && isDali(c) && daliSpec(c).line === line);
}
export function freeGroup(p: Project, line: number, skip?: string) {
  const used = new Set(lineCircuits(p, line, skip).map(c => c.dali?.group));
  return Array.from({ length: 16 }, (_, n) => n).find(n => !used.has(n));
}
export function freeAddresses(p: Project, c: Circuit) {
  const busy = new Set(lineCircuits(p, daliSpec(c).line, c.id).flatMap(x => x.dali?.addresses ?? []));
  const result = Array.from({ length: fixtureCount(c) }, (_, n) => c.dali?.addresses?.[n] ?? null);
  result.forEach(a => { if (a !== null) busy.add(a); });
  let next = 0;
  return result.map(a => {
    if (a != null) return a;
    while (busy.has(next)) next++;
    return next < 64 ? next++ : null;
  });
}
export function groupConfig(room: Room, members: Fixture[], group: number) {
  const items = members.map(m => room.circuits.find(c => c.id === m.target));
  const first = items[0];
  if (!first || !Number.isInteger(group) || group < 0 || group > 15 || members.length > 64 || new Set(members.map(lampKey)).size !== members.length ||
    items.some((c,i) => !c || !isFixture(c) || !Number.isInteger(members[i].pin) || members[i].pin >= fixtureCount(c) || members[i].pin < 0 ||
      daliSpec(c).line !== daliSpec(first).line)) return;
  const all = items.map(c => daliSpec(c!));
  const d: Dali = { type: all.every(x => x.type === all[0].type) ? all[0].type : 'DT6', line: all[0].line, members, group };
  if (d.type === 'TW') {
    d.minK = Math.max(...all.map(minKelvin));
    d.maxK = Math.min(...all.map(maxKelvin));
    if (d.minK >= d.maxK) {
      // Only brightness is shared when the white ranges have no overlap.
      d.type = 'DT6';
      delete d.minK;
      delete d.maxK;
    }
  }
  return d;
}

export function forgetFixture(p: Project, c: Circuit, pin: number) {
  if (!isDali(c)) return;
  c.dali?.addresses?.splice(pin, 1);
  if (c.details?.fixtures && Number(c.details.fixtures) > 1) c.details.fixtures = String(Number(c.details.fixtures) - 1);
  for (const room of p.rooms) for (const item of room.circuits) {
    const d = item.dali;
    if (d?.members) d.members = d.members.filter(m => m.target !== c.id || m.pin !== pin).map(m =>
      m.target === c.id && m.pin > pin ? { ...m, pin: m.pin - 1 } : m);
  }
}
export function fitLook(v: DaliLook | undefined, c?: Circuit): DaliLook | undefined {
  if (!v || !c || !isDali(c)) return;
  const d = daliSpec(c);
  const copy: DaliLook = {};
  if (v.fade) copy.fade = v.fade;
  if (d.type === 'TW') {
    if (v.automatic && d.hcl) copy.automatic = true;
    else if (v.kelvin) copy.kelvin = clamp(v.kelvin, minKelvin(d), maxKelvin(d));
  }
  if ((d.type === 'RGB' || d.type === 'RGBW') && v.color) {
    copy.color = v.color;
    if (d.type === 'RGBW' && v.white != null) copy.white = v.white;
  }
  return Object.keys(copy).length ? copy : undefined;
}

// A group is another controllable target. It owns no positions and never steals the source's bindings.
export function reconcileDali(p: Project) {
  const targets = new Map<string,Circuit>();
  for (const room of p.rooms) {
    const lamps = new Map(room.circuits.filter(isFixture).map(c => [c.id, c]));
    for (const c of room.circuits) {
      if (!isDali(c)) { delete c.dali; continue; }
      targets.set(c.id, c);
      const d = c.dali;
      if (!d) continue;
      if (d.type !== 'TW') { delete d.hcl; delete d.day; delete d.night; delete d.minK; delete d.maxK; }
      if (d.addresses) d.addresses = d.addresses.slice(0, fixtureCount(c));
      if (!d.members) continue;
      d.members = d.members.filter(m => {
        const lamp = lamps.get(m.target);
        return lamp && m.pin < fixtureCount(lamp) && daliSpec(lamp).line === d.line;
      });
      const fresh = groupConfig(room, d.members, d.group!);
      if (fresh) {
        d.type = fresh.type;
        d.minK = fresh.minK;
        d.maxK = fresh.maxK;
        if (d.type !== 'TW') { delete d.hcl; delete d.day; delete d.night; }
      }
    }
  }
  const clean = (cmd: KeyCommand) => {
    if (!cmd.look) return;
    const updated = fitLook(cmd.look, targets.get(cmd.target));
    if (updated) cmd.look = updated;
    else delete cmd.look;
  };
  for (const s of p.scenes) s.actions.forEach(clean);
  for (const pt of p.points) for (const b of [...pt.bindings, ...(pt.detector?.rules.flatMap(r => r.actions) ?? [])]) {
    clean(b); b.extra?.forEach(clean);
    if (b.hold) { clean(b.hold); b.hold.extra?.forEach(clean); }
  }
}

export function readLook(value:string):DaliLook {
  const kelvin=Number(/\b(\d+) K\b/.exec(value)?.[1]);
  const color=/#[\da-f]{6}/i.exec(value)?.[0];
  const white=/W (\d+)%/.exec(value)?.[1];
  return {kelvin:kelvin||undefined,color,white:white==null?undefined:+white,automatic:value.includes('HCL')||undefined};
}

export function lightState(c:Circuit, value:string, look?:DaliLook, previous='') {
  if (!isDali(c)) return value;
  const d=daliSpec(c);
  const old=readLook(previous);
  const chosen=look?.automatic || look?.kelvin || look?.color ? look :
    old.kelvin || old.color ? old : d.hcl ? {automatic:true} : undefined;
  const applied=fitLook(chosen,c);
  if (!applied) return value;
  const suffix=applied.automatic ? 'HCL · '+hclKelvin(d,new Date().getHours())+' K' : describeLook({...applied,fade:undefined});
  return suffix ? value+' · '+suffix : value;
}

function brightness(value:string) {
  const n=/^(\d+)%/.exec(value);
  return n ? +n[1] : value.startsWith('Wyłączone') ? 0 : undefined;
}
export function fadeValue(before:string, after:string, part:number) {
  const a=brightness(before), b=brightness(after), left=readLook(before), right=readLook(after);
  if (a==null||b==null) return;
  const mix=(x:number,y:number)=>Math.round(x+(y-x)*part);
  const values=[mix(a,b)+'%'];
  if (left.kelvin && right.kelvin) values.push(mix(left.kelvin,right.kelvin)+' K');
  if (left.color && right.color) values.push('#'+[1,3,5].map(i=>mix(parseInt(left.color!.slice(i,i+2),16),
    parseInt(right.color!.slice(i,i+2),16)).toString(16).padStart(2,'0')).join(''));
  if (left.white!=null && right.white!=null) values.push('W '+mix(left.white,right.white)+'%');
  return values.join(' · ');
}

export function daliWarnings(p:Project) {
  const counts=new Map<number,number>();
  const issues:{roomId:string;circuitId:string;label:string}[]=[];
  for(const room of p.rooms) for(const c of room.circuits) if(isDali(c)){
    const d=daliSpec(c);
    const count=(counts.get(d.line)??0)+fixtureCount(c);
    if((counts.get(d.line)??0)<=64 && count>64) issues.push({roomId:room.id,circuitId:c.id,label:'DALI · linia '+d.line+' przekracza 64 oprawy. Podziel na linie.'});
    counts.set(d.line,count);
    if(d.members && !d.members.length) issues.push({roomId:room.id,circuitId:c.id,label:c.name+' · przypisz oprawy DALI'});
  }
  return issues;
}
