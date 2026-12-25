import { jsPDF } from 'jspdf';
import { base64 } from './exports';
import { logoSize } from './studio-logo';
import { targets, type FloorPlan, type Project } from './model';
import { roomFloor, samePlan } from './floors';
import { installationDocuments, items, noteFor, type Item } from './architecture';
import { renderSheet } from './architecture-pdf';
import { measure } from './architecture-geometry';
import { commandsOf } from './key-commands';

export function include(i: Item, role: string, changes: boolean) {
  if (changes && i.d.phase === 'Pozostaje') return false;
  if (role === 'Stolarz')
    return !!(
      i.d.wall ||
      i.d.opening ||
      i.c?.wallSet ||
      i.node ||
      i.d.floor ||
      /mebl|led|gniazd|floorbox|blat/i.test(i.name)
    );
  if (role === 'Integrator')
    return !!(i.pt || i.layers.includes('KNX') || i.node?.target || i.scope === 'Integracja');
  if (role === 'Sufit')
    return !!(
      i.c?.kind === 'Oświetlenie' ||
      i.c?.kind === 'Klimat' ||
      i.pt?.detector ||
      (i.node && ['Nawiewnik', 'Wywiewnik', 'Rewizja', 'Profil LED'].includes(i.node.kind))
    );
  return true;
}
export function roomCard(p: Project, id: string, role: string, changes: boolean) {
  return roomCards(p, [id], role, changes);
}

export async function roomCards(p: Project, ids: string[], role = 'Elektryk', changes = false) {
  p=installationDocuments(p);
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true, putOnlyUsedFonts: true });
  for (const [file, style] of [
    ['NotoSans-Regular.ttf', 'normal'],
    ['NotoSans-Bold.ttf', 'bold'],
  ]) {
    doc.addFileToVFS(file, await base64('media/' + file));
    doc.addFont(file, 'Noto', style);
  }
  // Reuse fonts and at most one floor plan across consecutive room cards.
  let sheet: Awaited<ReturnType<typeof renderSheet>> | undefined;
  const getSheet = async (ref: FloorPlan) => {
    if (!sheet || !samePlan(sheet.sheet, ref)) sheet = await renderSheet(p.id, ref);
    return sheet;
  };
  const allItems = items(p);
  for (const [index, id] of ids.entries()) {
    if (index) doc.addPage();
    await drawRoom(doc, p, id, role, changes, allItems, getSheet);
  }
  return doc.output('blob');
}

async function drawRoom(doc: jsPDF, p: Project, id: string, role: string, changes: boolean,
  allItems: Item[], getSheet: (ref: FloorPlan) => ReturnType<typeof renderSheet>) {
  const room = p.rooms.find((r) => r.id === id)!;
  const rows = allItems.filter((i) => i.room.id === id && include(i, role, changes));
  const a = p.architecture;
  const ink = '#192e36',
    accent = '#006a73';
  let y = 0;
  function font(n: number, bold = false) {
    doc
      .setFont('Noto', bold ? 'bold' : 'normal')
      .setFontSize(n)
      .setTextColor(bold ? ink : '#44585e');
  }
  function page() {
    if (y) doc.addPage();
    font(8);
    doc.text(
      [
        role,
        changes ? 'Zmiany' : 'Karta pomieszczenia',
        'Rew. ' + p.revision,
        new Date().toLocaleDateString('pl-PL'),
        'str. ' + doc.getNumberOfPages(),
      ].join('   /   '),
      15,
      14,
    );
    if (p.studioLogo) {
      const { width, height } = logoSize(p.studioLogo, 42, 13);
      doc.addImage(p.studioLogo, 'PNG', 195 - width, 7, width, height);
    }
    font(15, true);
    const heading = doc.splitTextToSize(room.floor + '   /   ' + room.name, 177);
    doc.text(heading, 15, 28);
    y = 31 + (heading.length - 1) * 6.3;
    doc.setDrawColor('#b2c7ca').line(15, y, 195, y);
    y += 6;
  }
  function ensure(h: number) {
    if (y + h > 282) page();
  }
  function line(text: string, size = 9, bold = false, x = 15) {
    font(size, bold);
    const list = doc.splitTextToSize(text, 195 - x);
    for (const l of list) {
      ensure(size * 0.46);
      font(size, bold);
      doc.text(l, x, y);
      y += size * 0.46;
    }
    y += 1;
  }
  page();
  line([p.studio, p.name].filter(Boolean).join('   /   '));
  line(
    'Wymiary w cm. H od gotowej posadzki. Rysunki poglądowe. ' +
      (changes ? 'Pominięto elementy pozostające na miejscu.' : ''),
    8,
  );
  const marker = (x: number, top: number, label: string) => {
    font(7, true);
    const w = Math.max(9, doc.getTextWidth(label) + 3);
    const left = Math.max(11, Math.min(199 - w, x - w / 2));
    doc.setFillColor(ink).roundedRect(left, top - 2.6, w, 5.2, 1.3, 1.3, 'F');
    doc.setTextColor('#ffffff').text(label, left + w / 2, top + 0.9, { align: 'center' });
  };
  const pageRef = room.planArea ?? roomFloor(p, room)?.plan ?? rows.find((i) => i.pos)?.pos;
  const pages: FloorPlan[] = [];
  for (const candidate of [pageRef, ...rows.map((i) => i.pos)])
    if (candidate && !pages.some((o) => samePlan(o, candidate))) pages.push(candidate);
  for (const ref of pages) {
    const sheet = await getSheet(ref);
    const marked = rows.filter((i) => i.pos && samePlan(i.pos, ref));
    const measures = a?.measurements.filter((m) => m.roomId === id && samePlan(m, ref)) ?? [];
    const area = samePlan(room.planArea, ref) ? room.planArea : undefined;
    const all = [
      ...marked.flatMap((i) => (i.node?.end ? [i.pos!, i.node.end] : [i.pos!])),
      ...measures.flatMap((m) => [m.a, m.b]),
    ];
    if (area) all.push(area, { x: area.x + area.width, y: area.y + area.height });
    const x0 = area ? Math.max(0, Math.min(...all.map((i) => i.x)) - 0.025) : 0;
    const y0 = area ? Math.max(0, Math.min(...all.map((i) => i.y)) - 0.025) : 0;
    const w = area ? Math.min(1, Math.max(...all.map((i) => i.x)) + 0.025) - x0 : 1;
    const h = area ? Math.min(1, Math.max(...all.map((i) => i.y)) + 0.025) - y0 : 1;
    const canvas = document.createElement('canvas'),
      src = sheet.canvas;
    canvas.width = Math.ceil(src.width * w);
    canvas.height = Math.ceil(src.height * h);
    canvas.getContext('2d')!.drawImage(src, -src.width * x0, -src.height * y0);
    // Leave room for the elevation and its device list on the same A4 sheet.
    const planHeight = 96;
    const ratio = Math.min(175 / canvas.width, planHeight / canvas.height),
      width = canvas.width * ratio,
      height = canvas.height * ratio;
    ensure(height + 15);
    const left = 105 - width / 2,
      top = y + 2;
    const x = (v: number) => left + (width * (v - x0)) / w,
      yy = (v: number) => top + (height * (v - y0)) / h;
    doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', left, top, width, height);
    doc.setDrawColor(accent).setLineWidth(0.4);
    for (const m of measures) {
      doc.line(x(m.a.x), yy(m.a.y), x(m.b.x), yy(m.b.y));
      marker(x((m.a.x + m.b.x) / 2), yy((m.a.y + m.b.y) / 2), measure(p, m));
    }
    for (const i of marked) {
      const v = i.pos!,
        end = i.node?.end;
      if (end) doc.line(x(v.x), yy(v.y), x(end.x), yy(end.y));
      marker(x(v.x), yy(v.y), i.code);
    }
    y += height + 8;
    line((p.attachments.find((f) => f.id === ref.documentId)?.name ?? 'Rzut') + ' · str. ' + ref.page, 8);
    for (const m of measures) line([m.label, measure(p, m)].filter(Boolean).join(' · '), 8);
  }
  const labels = new Map(targets(p).map((t) => [t.id, t.label]));
  for (const i of rows) {
    ensure(22);
    const slots = i.c?.wallSet?.slots;
    const units = slots?.map((s, k) => String(k + 1)) ?? i.pt?.frame?.map((m, k) => String(k + 1));
    const horizontal = i.c?.wallSet?.direction === 'horizontal';
    let start = y;
    const dx = units?.length ? (horizontal ? Math.max(15, units.length * 9 + 4) : 16) : 0;
    if (units?.length) {
      ensure(12 + (horizontal ? 0 : units.length * 9));
      start = y;
      font(8, true);
      doc.setDrawColor(accent);
      units.forEach((v, k) => {
        const xx = 15 + (horizontal ? k * 9 : 0),
          yt = y - 3 + (horizontal ? 0 : k * 9);
        doc.rect(xx, yt, 9, 9);
        doc.text(v, xx + 4.5, yt + 5.6, { align: 'center' });
      });
    }
    line(i.code + '   ' + i.name, 10, true, 15 + dx);
    line(i.scope + ' · ' + noteFor(p, i), 8, false, 15 + dx);
    if (slots) line(slots.map((s, k) => k + 1 + '. ' + s.type).join('   /   '), 8, false, 15 + dx);
    if (i.pt?.frame)
      line(i.pt.frame.map((m, k) => k + 1 + '. ' + m.sensor + ' × ' + m.keys).join('   /   '), 8, false, 15 + dx);
    if (units && !horizontal && y > start) y = Math.max(y, start + units.length * 9 + 2);
    for (const [k, b] of (i.pt?.bindings ?? []).entries()) {
      const commands = [
        ...commandsOf(b).map((c) => ({ ...c, hold: false })),
        ...commandsOf(b.hold).map((c) => ({ ...c, hold: true })),
      ].filter((c) => c.target);
      line(
        'Klawisz ' +
          (k + 1) +
          ' · ' +
          (commands
            .map(
              (c) =>
                (c.hold ? 'Przytrzymanie · ' : '') + (labels.get(c.target) ?? 'Do ustalenia') + ' · ' + c.action,
            )
            .join(' / ') || 'Wolny'),
        8,
      );
    }
    y += 2;
  }
  if (!rows.length) line('Brak punktów w wybranym zakresie.');
}
