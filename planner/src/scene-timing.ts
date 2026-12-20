import type { Circuit } from './model';

export type LightTiming = { delaySeconds?: number; offAfterSeconds?: number };
export const maxSeconds = 86400;
export const isBlind = (c?: Circuit) => c?.kind === 'Osłony' && c.control === 'Żaluzje z lamelami';
export const blindPosition = (action: string) => /^Zamknij na (100|[1-9]?\d)%$/.exec(action)?.[1];
export const lightsOn = (action: string) => action === 'Włącz' || /^(100|[1-9]\d?)%$/.test(action);
export const lightsOff = (action: string) => action === 'Wyłącz' || action === '0%';
export function actionDescription(cmd: LightTiming & {action: string}) {
  const { action, delaySeconds, offAfterSeconds } = cmd;
  return action + (delaySeconds ? ` po ${delaySeconds} s` : '') +
    (offAfterSeconds ? ` · wyłącz po ${offAfterSeconds} s świecenia` : '');
}

type Transition = { target: string; seconds: number; value: string };
export type LightQueue = { scheduled?: Transition[] };

// Each new command supersedes only that light's remaining transitions.
export function cancelLight(state: LightQueue, id: string) {
  if (!state.scheduled) return;
  state.scheduled = state.scheduled.filter(item => item.target !== id);
  if (!state.scheduled.length) delete state.scheduled;
}

export function scheduleLight(state: LightQueue, target: string, value: string, timing: LightTiming) {
  cancelLight(state, target);
  const start = timing.delaySeconds ?? 0;
  if (start) (state.scheduled ??= []).push({target, seconds: start, value});
  if (timing.offAfterSeconds)
    (state.scheduled ??= []).push({target, seconds: start + timing.offAfterSeconds, value: 'Wyłączone'});
  state.scheduled?.sort((a,b) => a.seconds - b.seconds);
}

export function advanceLights<T extends LightQueue & {values: Record<string,string>; changed: string[]}>(state: T, seconds: number): T {
  if (!state.scheduled?.length || seconds <= 0 || !Number.isFinite(seconds)) return state;
  const next = { ...state, values: { ...state.values }, changed: [...state.changed] };
  next.scheduled = state.scheduled.flatMap(item => {
    if (item.seconds > seconds) return [{...item, seconds: item.seconds - seconds}];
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
