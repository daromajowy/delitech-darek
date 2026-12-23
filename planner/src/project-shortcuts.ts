import { actionOptions, actionProblem, canReceiveScene, MAX_SCENE_ACTIONS, type ReviewItem } from './behavior';
import { assignCommands, commandsOf, MAX_KEY_TARGETS, type KeyCommand } from './key-commands';
import { addSceneRoom } from './scene-rooms';
import { removeTargets, type Binding, type Project, type Scene } from './model';
import { homeName, type HomeDevice } from './home-devices';

export type MenuDestination = Omit<ReviewItem,'label'> & {
  bindingId?: string; target?: string; pinId?: string; pin?: number; detectorId?: string;
};
type Edit = (fn:(p:Project)=>void)=>void;

export function shortcutActions(p:Project, target:string, scene:boolean) {
  return actionOptions(p,target,scene).filter(action=>!actionProblem(p,{target,action},false,scene));
}

export function linkScene(p:Project, roomId:string, sceneId:string, command:KeyCommand & {id:string}, fresh?:Scene) {
  const c=p.rooms.find(r=>r.id===roomId)?.circuits.find(c=>c.id===command.target);
  const scene=p.scenes.find(s=>s.id===sceneId);
  if (!c || !canReceiveScene(c) || !shortcutActions(p,c.id,true).includes(command.action)) return false;
  if (fresh && (fresh.id!==sceneId || scene || p.scenes.length>=100)) return false;
  const to=scene ?? (fresh && structuredClone(fresh));
  if (!to || to.actions.length>=MAX_SCENE_ACTIONS || to.actions.some(a=>a.target===c.id)) return false;
  addSceneRoom(p,to,roomId);
  to.actions.push({...command});
  if (fresh) p.scenes.push(to);
  return true;
}

export function keyStatus(binding:Binding, target:string) {
  if (binding.reserved) return 'Rezerwa';
  const actions=commandsOf(binding).filter(a=>a.target);
  if (actions.some(a=>a.target===target)) return 'Przypisano';
  if (actions.length>=MAX_KEY_TARGETS) return 'Limit funkcji';
  return '';
}

// Append to the short press only. Keep the existing primary command, long
// press, labels, frame order and touch-screen pages intact.
export function linkKey(p:Project, point:string, id:string, command:KeyCommand) {
  const pt=p.points.find(pt=>pt.id===point);
  const key=pt?.bindings.find(b=>b.id===id);
  if (!pt || pt.detector || !key || keyStatus(key,command.target) ||
      !shortcutActions(p,command.target,false).includes(command.action)) return false;
  assignCommands(key,[...commandsOf(key).filter(c=>c.target),command]);
  return true;
}

export function deleteScene(scene:Scene, edit:Edit) {
  if (!confirm('Usunąć scenę „'+scene.name+'”? Powiązane klawisze będą wymagały uzupełnienia.')) return;
  edit(p=>{
    const next=removeTargets(p,[scene.id]);
    next.scenes=next.scenes.filter(s=>s.id!==scene.id);
    Object.assign(p,next);
  });
}

export function deleteHomeDevice(d:HomeDevice, edit:Edit) {
  const impact = d.cameras?.length ? ' wraz z kamerami na rzutach (' + d.cameras.length + ') i odłączyć powiązane funkcje?' :
    d.accessPoints?.length ? ' wraz z punktami AP na rzutach (' + d.accessPoints.length + ')?' : ' i odłączyć powiązane funkcje?';
  if (!confirm('Usunąć ' + homeName(d) + impact)) return false;
  edit(p=>{
    Object.assign(p,removeTargets(p,d.channels.map(c=>c.id)));
    p.homeDevices=p.homeDevices!.filter(item=>item.id!==d.id);
  });
  return true;
}
