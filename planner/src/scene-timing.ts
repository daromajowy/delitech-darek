import { fadeValue, describeLook, type DaliLook } from './dali';
import type { Circuit } from './model';

export type LightTiming = { delaySeconds?: number; offAfterSeconds?: number };
export type SceneSettings = LightTiming & { slatAngle?: number; look?: DaliLook };
export const tiltOnly = 'Tylko lamele';
export const hasShadePosition = (c?: Circuit) => c?.kind === 'Osłony' &&
  ['Rolety', 'Żaluzje z lamelami', 'Zasłony', 'Markiza','Pergola · osłona boczna','Pergola · dach','Okiennice','Moskitiery'].includes(c.control);
export const maxSeconds = 86400;
export const isBlind = (c?: Circuit) => c?.kind === 'Osłony' && c.control === 'Żaluzje z lamelami';
export const blindPosition = (action: string) => /^Zamknij na (100|[1-9]?\d)%$/.exec(action)?.[1];
export const awningPosition = (action: string) => /^Wysuń na (100|[1-9]?\d)%$/.exec(action)?.[1];
export function shadePosition(action: string, awning: boolean) {
  if (action === 'Zamknij') return awning ? 0 : 100;
  if (action === 'Otwórz') return awning ? 100 : 0;
  const percent = awning ? awningPosition(action) : blindPosition(action);
  return percent === undefined ? undefined : Number(percent);
}
export function positionCommand(n: number, awning: boolean) {
  if (n === 0) return awning ? 'Zamknij' : 'Otwórz';
  if (n === 100) return awning ? 'Otwórz' : 'Zamknij';
  return (awning ? 'Wysuń na ' : 'Zamknij na ') + n + '%';
}
export const allowsSlats = (action: string) => action === tiltOnly || (shadePosition(action, false) ?? 0) > 0;
export const lightsOn = (action: string) => action === 'Włącz' || /^(100|[1-9]\d?)%$/.test(action);
export const lightsOff = (action: string) => action === 'Wyłącz' || action === '0%';
export function actionDescription(cmd: SceneSettings & {action: string}) {
  const { action, delaySeconds, offAfterSeconds } = cmd;
  if (cmd.slatAngle !== undefined) {
    const tilt = 'Lamele ' + cmd.slatAngle + '°';
    return action === tiltOnly ? tilt + ' · bez zmiany wysokości' : action + ' · ' + tilt;
  }
  const light = describeLook(cmd.look);
  return action + (light ? ' · ' + light : '') + (delaySeconds ? ` po ${delaySeconds} s` : '') +
    (offAfterSeconds ? ` · wyłącz po ${offAfterSeconds} s świecenia` : '');
}

type Transition = { target: string; seconds: number; value: string; fade?: number; from?: string };
export type LightQueue = { scheduled?: Transition[] };

// Each new command supersedes only that light's remaining transitions.
export function cancelLight(state: LightQueue, id: string) {
  if (!state.scheduled) return;
  state.scheduled = state.scheduled.filter(item => item.target !== id);
  if (!state.scheduled.length) delete state.scheduled;
}

export function scheduleLight(state: LightQueue, target: string, value: string, timing: LightTiming & {look?:DaliLook}, from?:string) {
  cancelLight(state, target);
  const fade = timing.look?.fade ?? 0;
  const start = (timing.delaySeconds ?? 0) + fade;
  if (start) (state.scheduled ??= []).push({target, seconds: start, value, ...(fade && {fade,from})});
  if (timing.offAfterSeconds)
    (state.scheduled ??= []).push({target, seconds: start + timing.offAfterSeconds, value: 'Wyłączone'});
  state.scheduled?.sort((a,b) => a.seconds - b.seconds);
}

export function advanceLights<T extends LightQueue & {values: Record<string,string>; changed: string[]}>(state: T, seconds: number): T {
  if (!state.scheduled?.length || seconds <= 0 || !Number.isFinite(seconds)) return state;
  const next = { ...state, values: { ...state.values }, changed: [...state.changed] };
  next.scheduled = state.scheduled.flatMap(item => {
    if (item.seconds > seconds) {
      const remaining=item.seconds - seconds;
      if (item.fade && item.from && remaining < item.fade) {
        const value=fadeValue(item.from,item.value,1-remaining/item.fade);
        if (value) {
          next.values[item.target]=value;
          if (!next.changed.includes(item.target)) next.changed.push(item.target);
        }
      }
      return [{...item, seconds:remaining}];
    }
    next.values[item.target] = item.value;
    if (!next.changed.includes(item.target)) next.changed.push(item.target);
    return [];
  });
  if (!next.scheduled.length) delete next.scheduled;
  return next;
}

export function pendingLight(state: LightQueue, target: string) {
  const next = state.scheduled?.find(item => item.target === target);
  return next && `${next.value} za ${next.seconds} s`;
}
