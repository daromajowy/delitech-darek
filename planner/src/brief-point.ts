import type { Point, Project } from './model';
import { detectorConnections } from './detector-config';
import { pointReadings } from './home-devices';
import { sensorLabel } from './sensor-layout';

export function briefPoint(p: Project, pt: Point) {
  const detector = pt.detector;
  const readings = detector ? pointReadings(p, pt) : [];
  const model = sensorLabel(pt);
  const name = pt.name?.trim() || model || '';
  const details = [pt.deviceType || 'Sensor KNX'];
  if (model && model.trim().toLowerCase() !== name.toLowerCase()) details.push(model);
  const pending: string[] = [];
  if (!pt.finish || pt.finish === 'Do ustalenia') pending.push('wykończenie');
  else details.push('Wykończenie: ' + pt.finish);
  if (pt.height == null) pending.push('wysokość montażu');
  else details.push('Montaż: ' + pt.height + ' cm');
  if (detector) {
    if (detector.connection === 'undecided') pending.push('podłączenie');
    else details.push('Podłączenie: ' + detectorConnections[detector.connection]);
    if (!detector.rules.length && !readings.some(port => port.channel.rule)) pending.push('reakcje');
    details.push('Ręczne pierwszeństwo: ' + (detector.manualOverride ? 'tak' : 'nie'));
  }
  const placement = pt.placement;
  const plan = placement && p.attachments.find(a => a.id === placement.documentId);
  if (placement && plan) details.push('Rzut: ' + plan.name + ' · strona ' + placement.page);
  else pending.push('pozycja na rzucie');

  const measurements = readings.filter(port => !port.channel.rule)
    .map(port => port.field.name + ' (' + port.field.unit + ')');
  if (measurements.length) details.push('Odczyt: ' + measurements.join(', '));
  return { name, details, pending, rules: readings.filter(port => port.channel.rule) };
}
