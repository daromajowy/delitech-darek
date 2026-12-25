// The first command stays in the original slot, so old saves and LS TOUCH page IDs remain valid.
export type KeyCommand = { target: string; action: string; look?: import('./dali').DaliLook };
export type KeyPress = KeyCommand & { extra?: KeyCommand[] };
export const MAX_KEY_TARGETS = 100;

export function commandsOf(press?: KeyPress): KeyCommand[] {
  return press ? [{ target: press.target, action: press.action, ...(press.look && {look: press.look}) }, ...(press.extra ?? [])] : [];
}

export function assignCommands(press: KeyPress, commands: KeyCommand[]) {
  const [first, ...rest] = commands;
  press.target = first?.target ?? '';
  press.action = first?.action ?? 'Do ustalenia';
  if (first?.look) press.look = first.look;
  else delete press.look;
  if (rest.length) press.extra = rest.map(({target,action,look}) => ({target,action,...(look && {look})}));
  else delete press.extra;
}

export function detachCommands(press: KeyPress | undefined, removed: Set<string>) {
  if (!press) return;
  if (!press.extra?.length) {
    if (removed.has(press.target)) { press.target = ''; delete press.look; }
    return;
  }
  const commands = commandsOf(press);
  const kept = commands.filter(c => !removed.has(c.target));
  if (kept.length !== commands.length) assignCommands(press, kept);
}

export function remapCommands(press: KeyPress, ids: Map<string, string>) {
  assignCommands(press, commandsOf(press).map(c => ({...c, target: ids.get(c.target) ?? c.target})));
}

export const keyPressId = (point: string, binding: string, hold: boolean) =>
  `key:${encodeURIComponent(point)}/${encodeURIComponent(binding)}/${hold ? 'hold' : 'press'}`;
