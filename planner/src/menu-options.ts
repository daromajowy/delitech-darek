import { isSocketBox } from './box-modules';
import { items, type Item } from './architecture';
import { integrationPins } from './access-points';
import { canReceiveScene, MAX_SCENE_ACTIONS } from './behavior';
import { isFunctionDetector } from './circuit-plan';
import { homeLayer, visibleCircuit, type Layer } from './installation';
import { homeName, isRoomSensor, mountingRoom } from './home-devices';
import { newScene, uid, type Binding, type Point, type Project, type Room, type Scene } from './model';
import { requestRemoval, type PlanItem } from './plan-removal';
import { deleteHomeDevice, deleteScene, keyStatus, linkKey, linkScene, shortcutActions, type MenuDestination } from './project-shortcuts';
import { sceneChoiceLabels, sceneRoomIds } from './scene-rooms';
import { keyLabel } from './sensor-layout';

export type MenuItem = {
  label:string; icon:string; detail?:string; disabled?:boolean; danger?:boolean;
  run?:()=>void; more?:()=>MenuPage;
};
export type MenuPage = {title:string; detail?:string; options:MenuItem[]};
export type MenuHit = { id:string; pin?:number; binding?:string; wall?:string };
export type MenuActions = {
  project:Project; visible:readonly Layer[]; pending:boolean; step:number; room?:Room;
  edit:(fn:(p:Project)=>void)=>void;
  navigate:(to:MenuDestination)=>void;
  drawing:(tab:string,room:string,wall?:string,item?:string)=>void;
  dimension?:(key:string)=>void;
};

const option=(label:string, icon:string, run:()=>void, detail?:string):MenuItem=>({label,icon,run,detail});
const list=(label:string,icon:string,more:()=>MenuPage):MenuItem=>({label,icon,more});
const trash=(label:string,run:()=>void):MenuItem=>({label,icon:'Trash2',danger:true,run});
const location=(room:Room)=>[room.name,room.floor].filter(Boolean).join(' · ');
const name=(pt:Point)=>[pt.code,pt.name || pt.sensor].filter(Boolean).join(' · ');

function keys(pt:Point, choose:(b:Binding)=>MenuItem):MenuPage {
  return {title:name(pt),detail:'Wybierz klawisz lub pole',options:pt.bindings.map((b,index)=>{
    const row=choose(b);
    return {...row,label:'Klawisz '+keyLabel(pt,index)+(b.label ? ' · '+b.label : '')};
  })};
}

function assignMenu(ctx:MenuActions,target:string,roomId?:string):MenuItem | undefined {
  const {project:p,navigate,edit}=ctx;
  const points=p.points.filter(pt=>!pt.detector && pt.bindings.length)
    .sort((a,b)=>Number(b.roomId===roomId)-Number(a.roomId===roomId));
  if (!points.length) return;
  const actions=shortcutActions(p,target,false);
  if (!actions.length) return;
  return list('Przypisz do klawisza','PanelsTopLeft',()=>({
    title:'Wybierz urządzenie',detail:'Krótkie naciśnięcie',options:points.map(pt=>{
      const room=p.rooms.find(r=>r.id===pt.roomId);
      return {...list(name(pt),'PanelsTopLeft',()=>keys(pt,b=>{
        const open=()=>navigate({step:2,pointId:pt.id,bindingId:b.id});
        const status=keyStatus(b,target);
        if (status) return {...option('','Check',open,status),disabled:status!=='Przypisano'};
        const save=(action:string)=>{
          edit(draft=>linkKey(draft,pt.id,b.id,{target,action}));
          open();
        };
        const row=actions.length===1 ? option('','Plus',()=>save(actions[0]))
          : list('','Plus',()=>({title:'Wybierz działanie',detail:name(pt),
              options:actions.map(action=>option(action,'Plus',()=>save(action)))}));
        return {...row,detail:b.target ? 'Dodaj do istniejących funkcji' : 'Krótkie naciśnięcie'};
      })),detail:room && location(room)};
    }),
  }));
}

function scenesMenu(ctx:MenuActions, room:Room, target:string):MenuItem {
  const {project:p,edit,navigate}=ctx;
  return list('Dodaj do sceny','Clapperboard',()=>{
    const names=sceneChoiceLabels(p);
    const open=(sceneId:string)=>navigate({step:1,roomId:room.id,sceneId,target});
    const choose=(scene?:Scene):MenuItem=>{
      const label=scene ? names.get(scene.id)! : 'Nowa scena';
      if (scene?.actions.some(a=>a.target===target))
        return option(label,'Check',()=>open(scene.id),'Już w scenie · edytuj działanie');
      if (scene && scene.actions.length>=MAX_SCENE_ACTIONS)
        return {label,icon:'Clapperboard',detail:'Limit działań',disabled:true};
      return list(label,scene ? 'Clapperboard' : 'Plus',()=>({
        title:label,detail:'Wybierz działanie w scenie',
        options:shortcutActions(p,target,true).map(action=>option(action,'Plus',()=>{
          const fresh=scene ? undefined : newScene(['Nowa scena','Sparkles','Dom']);
          const id=scene?.id ?? fresh!.id;
          const command={target,action,id:uid()};
          edit(draft=>linkScene(draft,room.id,id,command,fresh));
          open(id);
        })),
      }));
    };
    return {title:'Wybierz scenę',detail:location(room),options:[
      ...(p.scenes.length<100 ? [choose()] : []),...p.scenes.map(choose),
    ]};
  });
}

function roomMenu(ctx:MenuActions,room:Room,wall?:string):MenuPage {
  const {navigate,drawing,visible,pending}=ctx;
  const roomId=room.id;
  const options=[option('Ustawienia pomieszczenia','Pencil',()=>navigate({step:0,roomId}))];
  if (!pending) {
    options.push(option('Obwody','Settings2',()=>navigate({step:1,roomId})));
    if (visible.includes('KNX')) options.push(
      option('Sceny','Clapperboard',()=>navigate({step:1,openScenes:true,roomId})),
      option('Sterowanie','PanelsTopLeft',()=>navigate({step:2,roomId})));
  }
  options.push(option('Wymiary','Ruler',()=>drawing('Wymiary',roomId)),
    option(wall?'Pokaż rozwinięcie':'Ściany','PanelsTopLeft',()=>drawing('Ściany',roomId,wall)),
    option('Karta pokoju','FileText',()=>drawing('Karta pokoju',roomId)));
  return {title:room.name,detail:room.floor,options};
}

export function menuFor(ctx:MenuActions,hit:MenuHit):MenuPage | undefined {
  const {project:p,navigate,drawing,visible,edit,pending}=ctx;
  const {id,pin}=hit;
  const knx=visible.includes('KNX');
  const room=p.rooms.find(r=>r.id===id);
  if (room) return roomMenu(ctx,room,hit.wall);
  const scene=p.scenes.find(s=>s.id===id);
  const options:MenuItem[]=[];
  if (scene && !pending && knx) {
    const rooms=sceneRoomIds(p,scene);
    const roomId=rooms.find(id=>id===ctx.room?.id) ?? rooms[0] ?? ctx.room?.id;
    options.push(option('Edytuj scenę','Clapperboard',()=>navigate({step:1,sceneId:id,roomId})));
    const assignment=assignMenu(ctx,id,roomId);
    if (assignment) options.push(assignment);
    if (ctx.step!==3) options.push(option('Pokaż działanie domu','Network',()=>navigate({step:3,sceneId:id})));
    options.push(trash('Usuń scenę',()=>deleteScene(scene,edit)));
    return {title:sceneChoiceLabels(p).get(id)!,detail:'Działania · '+scene.actions.length,options};
  }

  const rows=items(p);
  const item=rows.find(i=>i.c ? i.c.id===id && i.index===(pin??0) : i.key===id);
  const remove=(label:string,target:PlanItem)=>trash(label,()=>requestRemoval(p,target,edit));
  function finish(title:string,row:Item,del:MenuItem[]):MenuPage {
    const owner=row.room;
    if (owner && (!row.layers.length || row.layers.some(l=>visible.includes(l)))) {
      if (ctx.dimension && row.pos && !row.node) options.push(option(row.d.dimension?'Edytuj wymiar':'Wymiar od ściany','Ruler',()=>ctx.dimension?.(row.key)));
      if (!isSocketBox(row.c)) options.push(option('Montaż na ścianie','Ruler',()=>drawing('Ściany',owner.id,row.d.wall,row.key)));
      options.push(list('Pomieszczenie','DoorOpen',()=>roomMenu(ctx,owner)));
    }
    options.push(...del);
    return {title,detail:location(owner),options};
  }
  if (item?.c && visibleCircuit(item.c,visible)) {
    const c=item.c, roomId=item.room.id;
    if (!pending) {
      options.push(option(isSocketBox(c)?'Konfiguruj gniazda':'Ustawienia obwodu','Settings2',()=>navigate({step:1,circuitId:id,roomId,pin})));
      if (knx && canReceiveScene(c)) options.push(scenesMenu(ctx,item.room,id));
      const assignment=knx && assignMenu(ctx,id,roomId);
      if (assignment) options.push(assignment);
    }
    const del:MenuItem[]=[];
    if (pin!==undefined && c.extraPlacements?.length)
      del.push(remove('Usuń tylko ten znacznik',{kind:'circuit',roomId,id,pin}));
    del.push(remove(c.extraPlacements?.length ? 'Usuń cały obwód' : 'Usuń obwód',{kind:'circuit',roomId,id}));
    return finish([item.code!=='—' && item.code,item.name].filter(Boolean).join(' · '),item,del);
  }
  if (item?.pt && knx) {
    const pt=item.pt;
    if (!pending) {
      const open=(bindingId?:string)=>navigate({step:2,pointId:id,bindingId});
      if (pt.detector && isFunctionDetector(pt.detector.kind))
        options.push(option('Ustawienia czujki','Settings2',()=>navigate({step:1,roomId:pt.roomId,detectorId:id})));
      options.push(option(pt.detector?'Reguły czujki':'Funkcje punktu','SlidersHorizontal',()=>open(hit.binding)));
      if (!pt.detector && pt.bindings.length) {
        options.push(list('Zaprogramuj klawisz','PanelsTopLeft',()=>keys(pt,b=>
          option('','Pencil',()=>open(b.id),b.reserved?'Rezerwa':b.target?b.action:'Bez przypisania'))));
        if (p.scenes.length) options.push(list('Połącz ze sceną','Clapperboard',()=>keys(pt,b=>{
          if (b.reserved) return {icon:'LockKeyhole',label:'',disabled:true,detail:'Rezerwa'};
          return list('','Clapperboard',()=>{
            const names=sceneChoiceLabels(p);
            return {title:'Wybierz scenę',detail:'Krótkie naciśnięcie',options:p.scenes.map(s=>{
              const status=keyStatus(b,s.id);
              return {...option(names.get(s.id)!,status?'Check':'Plus',()=>{
                if (!status) edit(draft=>linkKey(draft,id,b.id,{target:s.id,action:'Uruchom scenę'}));
                open(b.id);
              },status),disabled:!!status && status!=='Przypisano'};
            })};
          });
        })));
      }
    }
    return finish(name(pt),item,[remove('Usuń punkt',{kind:'point',id})]);
  }
  const device=p.homeDevices?.find(d=>d.id===id || integrationPins(d).some(a=>a.id===id));
  if (device && visible.includes(homeLayer(device.kind))) {
    const pin=integrationPins(device).find(pin=>pin.id===id);
    const camera=device.kind==='monitoring';
    const owner=item?.room ?? mountingRoom(p,device);
    if (!pending) options.push(option(pin ? camera?'Ustawienia kamery':'Ustawienia punktu AP'
      : isRoomSensor(device.kind)?'Ustawienia i reguły':'Ustawienia integracji','Settings2',
      ()=>navigate({step:1,homeId:device.id,pinId:pin?.id,roomId:owner?.id})));
    const del=pin ? remove(camera?'Usuń kamerę':'Usuń punkt AP',{kind:camera?'camera':'ap',id,deviceId:device.id})
      : isRoomSensor(device.kind) ? remove('Usuń czujnik',{kind:'sensor',id})
      : trash('Usuń integrację',()=>deleteHomeDevice(device,edit));
    const title=pin ? pin.code+' · '+pin.name : homeName(device);
    if (item) return finish(title,item,[del]);
    return {title,options:[...options,del]};
  }
  if (item?.node) {
    options.push(option('Ustawienia punktu','Settings2',()=>drawing('Koordynacja',item.room.id,undefined,id)));
    return finish(item.name,item,[trash('Usuń punkt',()=>{
      if (confirm('Usunąć punkt koordynacyjny i jego uzgodnienia?'))
        edit(draft=>{if(draft.architecture) draft.architecture.nodes=draft.architecture.nodes.filter(n=>n.id!==id);});
    })]);
  }
}
