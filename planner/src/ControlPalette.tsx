import { useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { Icon, TileText } from './components';
import { choiceLabel, groups, type ControlChoice } from './control-palette';
import { detectorKinds, pointIcon } from './detector-config';
import { type Point, type Room } from './model';
import { LayoutIcon } from './SensorPicker';
import { panelArtwork } from './panel-artwork';
import { ff, isJung, isScreen, moduleName, sensorLabel } from './sensor-layout';
import './control-palette.css';

function thumbnail(value:ControlChoice) {
  return 'kind' in value ? <Icon name={detectorKinds[value.kind].icon} size={27}/> : <LayoutIcon layout={value.layout}/>;
}

function shortTitle(value:ControlChoice) {
  if ('kind' in value) return value.kind==='window' ? 'Okno' : value.kind==='door' ? 'Drzwi' : detectorKinds[value.kind].label;
  const {sensor,keys,rockers}=value.layout;
  if (isJung(sensor)) return moduleName(sensor)+' · '+keys;
  if (sensor===ff) return rockers==='square' ? '4 kwadratowe' : rockers==='horizontal' ? '4 poziome' : '2 pionowe';
  return isScreen(value.layout) ? sensor.slice(5) : 'Inny model';
}

function ControlTile({value, create, disabled}: {value:ControlChoice; create:(choice:ControlChoice)=>void; disabled:boolean}) {
  const title=choiceLabel(value);
  const drag=useDraggable({id:'new-control-'+title, data:{newControl:value}, disabled});
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners} className="control-tile"
    disabled={disabled} title={title+' · Dodaj lub przeciągnij na rzut'} aria-label={'Dodaj '+title}
    onClick={()=>create(value)}>{thumbnail(value)}<span><TileText text={shortTitle(value)}/></span></button>;
}

function RoomPointTile({point, current, choose}:{point:Point;current:boolean;choose:()=>void}) {
  const drag=useDraggable({id:'point-'+point.id,data:{pointId:point.id}});
  const title=[point.code,point.name,sensorLabel(point),point.placement ? 'Na rzucie' : 'Bez pozycji'].join(' · ');
  const src=point.detector ? null : panelArtwork(point);
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners} className="point-tile" data-menu-id={point.id}
    title={title+' · Przeciągnij na rzut'} aria-label={title} aria-pressed={current} onClick={choose}>
    {src ? <img alt="" src={src}/> : <Icon name={point.detector ? pointIcon(point) : 'PanelTop'} size={24}/>}
    <span>{point.code}<Icon name={point.placement ? 'MapPinCheck' : 'MapPin'} size={12}/></span>
    <small><TileText text={point.name}/></small>
  </button>;
}

export function ControlPalette({room,points,selected,choose,disabled,open,toggle,create}:{
  room:Room;points:Point[];selected?:string;choose:(id:string)=>void;disabled:boolean;open:boolean;toggle:()=>void;
  create:(choice:ControlChoice)=>void;
}) {
  const [group,setGroup]=useState(0);
  return <section className="control-library" aria-label={'Przyciski i czujniki w '+room.name}>
    <div className="control-library-head">
      <h3 title={room.name}>{room.name}</h3>
      <button className="outline add-sensor" type="button" aria-expanded={open} aria-label={'Dodaj urządzenie w '+room.name}
        onClick={toggle} disabled={disabled && !open}><Icon name={open ? 'ChevronUp':'Plus'} size={15}/>Dodaj urządzenie</button>
    </div>
    {open && <div className="device-catalog">
      <div className="device-grid device-groups" role="group" aria-label="Rodzaj urządzenia">
        {groups.map((item,i)=><button type="button" key={item.title} onClick={()=>setGroup(i)}
          aria-pressed={i===group}>{thumbnail(item.choices[0])}<span>{item.title}</span></button>)}
      </div>
      <div className="device-choices">
        <p>{group===0 ? 'JUNG · model i liczba klawiszy' : group===1 ? 'Ekinex FF · układ klawiszy' : group===2 ? 'Panele i własne modele' : 'Czujki obecności i kontaktrony'}</p>
        <div className="device-grid" role="group" aria-label={'Warianty · '+groups[group].title}>
          {groups[group].choices.map(value=><ControlTile key={choiceLabel(value)} {...{value,disabled,create}}/>)}
        </div>
        <small>{disabled ? 'Dodawanie urządzeń jest teraz niedostępne.' : 'Przeciągnij wariant na rzut lub kliknij, aby dodać go do pokoju.'}</small>
      </div>
    </div>}
    {!!points.length && <div className="device-grid assigned-devices" role="group" aria-label="Urządzenia wybranego pomieszczenia">
      {points.map(pt=><RoomPointTile key={pt.id} point={pt} current={!open && pt.id===selected} choose={()=>choose(pt.id)}/>)}
    </div>}
  </section>;
}
