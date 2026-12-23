import { wallRows } from './wall-set';
import { areaName, cabinetNames, cabinetRows, cameraFields, circuitInfo, inAutomation, installations, layersOf,
  lightingRows, parties, pinCode, pins, projectInfo, responsibilityRows, scopeNames, scopeOf } from './installation';
import { briefPoint, briefPointGroups } from './brief-point';
import { roomLabels } from './floors';
import { keyLabel, sensorLabel, isScreen } from './sensor-layout';
import { actionDescription } from './scene-timing';
import { commandsOf } from './key-commands';
import { accessPointLocation } from './access-points';
import { integrationScope, tabletScope, isIntegration, legacyLabel, measurementText, pointReadings, homeCatalog, homeDetails, homeFunctionDescription, homeName, homePorts } from './home-devices';
import { detectorConnections, detectorRuleLabel, pointIcon } from './detector-config';
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { iconMap } from "./icons";
import { issues, sensors, summary, targets, type Project } from "./model";
import { circuitCodes } from './circuit-plan';
import { pointPhoto } from "./documents";
import { isLsTouch, touchPages, touchBindingLabel } from "./touch-pages";
import { sceneLaunchLabels } from './agreements';
import { sceneRoomsLabel } from './scene-rooms';
import { logoSize } from './studio-logo';

// The embedded font can omit inequality signs. Keep the threshold unambiguous in print.
function pdfCondition(value: string) {
  return value.replaceAll('≥', 'co najmniej').replaceAll('≤', 'co najwyżej').replaceAll(' → ', ' · Reakcja – ');
}

import { items as designItems, noteFor } from './architecture';
import { concerns, shopping } from './architecture-sets';
export { roomCard } from './architecture-card';
export async function base64(url: string) {
  const r = await fetch(url);
  if (!r.ok)
    throw new Error("Nie można pobrać zasobów PDF. Zaloguj się ponownie.");
  const a = new Uint8Array(await r.arrayBuffer());
  let out = "";
  for (let i = 0; i < a.length; i += 8192)
    out += String.fromCharCode(...a.subarray(i, i + 8192));
  return btoa(out);
}
async function raster(url: string): Promise<string> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 600;
  canvas.height = 600;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 600, 600);
  const scale = Math.min(560 / image.width, 560 / image.height);
  ctx.drawImage(
    image,
    (600 - image.width * scale) / 2,
    (600 - image.height * scale) / 2,
    image.width * scale,
    image.height * scale,
  );
  return canvas.toDataURL("image/png");
}
async function sceneIcon(name: string) {
  const icon = iconMap[name as keyof typeof iconMap] ?? iconMap.Sparkles;
  const svg = renderToStaticMarkup(
    createElement(icon, { size: 64, color: "#07869b", strokeWidth: 1.6 }),
  );
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    return await raster(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function buildPdf(p: Project): Promise<Blob> {
  const doc = new jsPDF({
    unit: "mm",
    format: "a4",
    compress: true,
    putOnlyUsedFonts: true,
  });
  for (const [file, style] of [
    ["NotoSans-Regular.ttf", "normal"],
    ["NotoSans-Bold.ttf", "bold"],
  ]) {
    doc.addFileToVFS(file, await base64(`media/${file}`));
    doc.addFont(file, "Noto", style);
  }
  doc.setFont("Noto");
  doc.setProperties({
    title: `Brief KNX - ${p.name}`,
    subject: "Założenia funkcjonalne automatyki",
    author: "Delitech Automatyka",
    creator: "Pracownia KNX",
  });
  const logo = `data:image/png;base64,${await base64("brand/delitech-automatyka.png")}`;
  let y = 20;
  const header = () => {
    doc.addImage(logo, "PNG", 18, 7, 48, (48 * 270) / 1239, "delitech-automatyka", "FAST");
    if (p.studioLogo) {
      const { width, height } = logoSize(p.studioLogo, 55, 14);
      doc.addImage(p.studioLogo, 'PNG', 105 - width / 2, 12 - height / 2, width, height, 'studio', 'FAST');
    }
    doc.setFont("Noto", "normal");
    doc.setFontSize(7);
    doc.setTextColor("#71818a");
    doc.text(`PRACOWNIA KNX · WERSJA ${p.revision}`, 192, 16, {
      align: "right",
    });
    doc.setDrawColor("#dce4e9");
    doc.line(18, 21, 192, 21);
    y = 31;
  };
  const page = () => {
    doc.addPage();
    header();
  };
  const ensure = (height: number) => {
    if (y + height > 267) page();
  };
  const text = (value: string, size = 9, bold = false, color = "#344b56") => {
    doc.setFont("Noto", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(color);
    const lines = doc.splitTextToSize(value || "—", 174) as string[];
    for (const line of lines) {
      ensure(size * 0.44 + 2);
      doc.setFont("Noto", bold ? "bold" : "normal");
      doc.setFontSize(size);
      doc.setTextColor(color);
      doc.text(line, 18, y);
      y += size * 0.44 + 1;
    }
    y += 3;
  };
  const title = (value: string) => {
    ensure(34);
    y += 5;
    text(value, 13, true, "#20333d");
  };
  const table = (
    head: string[],
    body: (string | number)[][],
    compact = false,
  ) => {
    if (!body.length) {
      text("Nie określono.", 8);
      return;
    }
    ensure(20);
    autoTable(doc, {
      head: [head],
      body,
      startY: y,
      margin: { left: 18, right: 18, top: 30, bottom: 30 },
      styles: {
        font: "Noto",
        fontSize: 7.7,
        cellPadding: compact ? 1.25 : 2.25,
        textColor: "#344b56",
        overflow: "linebreak",
      },
      headStyles: {
        fillColor: "#eaf3f5",
        textColor: "#1d6070",
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: "#f8fafb" },
      rowPageBreak: "avoid",
      didDrawPage: (data) => {
        if (data.pageNumber > 1) {
          const hold = y;
          header();
          y = hold;
        }
      },
    });
    y =
      (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable
        .finalY + 6;
  };
  header();
  text("ZAŁOŻENIA AUTOMATYKI BUDYNKU", 8, true, "#07869b");
  y += 2;
  text(p.name, 24, true, "#20333d");
  text(
    `${p.studio || "Pracownia do uzupełnienia"} · ${p.city || "Lokalizacja do ustalenia"}`,
    10,
  );
  y += 3;
  const s = summary(p);
  const cabinets=cabinetNames(p);
  const scope=responsibilityRows(p);
  const lighting=lightingRows(p);
  const outside=installations(p).filter(({c})=>!inAutomation(c));
  const codes = circuitCodes(p);
  table(
    ["Pomieszczenia", "Obwody", "Punkty sterowania", "Sceny"],
    [[s.rooms, s.circuits, s.points, s.scenes]],
  );
  table(
    ["Inwestycja", "Ustalenia"],
    [
      ["Typ / powierzchnia", `${p.type} · ${p.area == null ? "Do ustalenia" : p.area + " m²"}`],
      ["Etap / uruchomienie", `${p.stage} · ${p.date || "Do ustalenia"}`],
      [
        "Kontakt",
        `${p.contact || "Do uzupełnienia"} · ${p.email || "Do uzupełnienia"}`,
      ],
      ["Budżet / priorytet", `${p.budget} · ${p.priority}`],
      ["Zakres", p.scope.join(", ") || "Do ustalenia"],
      ...projectInfo(p),
      ...(outside.length ? [['Poza KNX · punkty instalacyjne',outside.length]] : []),
      ["Aktory", "JUNG; dobór po weryfikacji obwodów"],
    ],
  );
  if (p.notes) {
    title("Założenia inwestora");
    text(p.notes);
  }
  title("Pomieszczenia");
  table(
    ["Pomieszczenie", "Kondygnacja", "m²", "Obwody", "Punkty"],
    p.rooms.map((r) => [
      r.name,
      r.floor,
      r.area ?? "—",
      r.circuits.filter(inAutomation).length,
      p.points.filter((pt) => pt.roomId === r.id).length,
    ]),
  );
  if(scope.length) {
    title('Zakres do wyceny i odpowiedzialność');
    table(['Część',...parties],scope,true);
  }
  if(lighting.length) {
    title('Oświetlenie');
    table(['Pomieszczenie','Zakres','Obwody sterowane','Oprawy'],lighting,true);
  }
  page();
  title("Przyciski, czujniki i punkty sterowania");
  const launches = sceneLaunchLabels(p);
  const lookup = new Map(targets(p).map((t) => [t.id, t.label]));
  let lastFloor = '', groupPage = 0;
  for (const group of briefPointGroups(p)) for (const pt of group.points) {
    const targetLabel = (id: string) => group.localTargets.get(id) || lookup.get(id) || 'Do ustalenia';
    const detector = pt.detector;
    const { name, details, pending, rules } = briefPoint(p, pt);
    const photo = detector ? undefined : await pointPhoto(p, pt);
    const art = detector ? await sceneIcon(pointIcon(pt)) : photo ? await raster(photo.url).finally(photo.release) : undefined;
    const size = detector ? 11.5 : pt.frame?.length ? 26 : 18;
    const imageColumn = Math.max(19, size);
    const x = art ? 18 + imageColumn + 4 : 18;
    const width = 192 - x;
    const wrap = (value: string, fontSize: number, bold = false, max = width): string[] => {
      doc.setFont('Noto', bold ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      return doc.splitTextToSize(value, max);
    };
    const status = wrap(pt.status, 8, false, 32);
    const heading = wrap([pt.code, name].filter(Boolean).join(' · '), 10.5, true, width - 36);

    // Keep short fields together and wrap long model and file names within the text column.
    const lines: string[] = [];
    for (const field of details) {
      const last = lines.at(-1);
      const joined = last && last + '  ·  ' + field;
      if (joined && wrap(joined, 8.3).length === 1) lines[lines.length - 1] = joined;
      else lines.push(...wrap(field, 8.3));
    }
    if (pending.length) lines.push(...wrap('Do ustalenia: ' + pending.join(', '), 8.3));
    const titleHeight = Math.max(heading.length * 5, status.length * 4) + 0.8;
    const contentHeight = titleHeight + lines.length * 4.1;
    const height = Math.max(art ? size : 0, contentHeight);
    const rows = pt.bindings.reduce((n, b) => n + commandsOf(b).length + commandsOf(b.hold).length + Math.ceil((b.notes?.length ?? 0) / 95), 0);
    const following = detector ? (detector.rules.length ? 21 : rules.length || pt.notes ? 8 : 0)
      : Math.min(115, 10 + Math.max(1, rows) * 9);
    const padding = 2.75;
    // Reserve both headings together with the first point and the start of its table.
    const first = pt === group.points[0];
    const newPage = groupPage !== doc.getNumberOfPages();
    const floorGap = !newPage && lastFloor !== group.floor ? 3 : 0;
    const floorLines = wrap(group.floor.toLocaleUpperCase('pl'), 9, true, 174);
    const roomLines = wrap(group.room, 10.5, true, 140);
    const floorHeight = 4 * floorLines.length + 3;
    const roomHeight = 5 * roomLines.length + 4;
    const reserved = (newPage || lastFloor !== group.floor ? floorHeight + floorGap : 0)
      + (first || newPage ? roomHeight : 0);
    ensure(reserved + height + 2 * padding + following);
    const pageStart = groupPage !== doc.getNumberOfPages();
    if (pageStart || lastFloor !== group.floor) {
      if (!pageStart) y += floorGap;
      doc.setFont('Noto', 'bold'); doc.setFontSize(9); doc.setTextColor('#08768a');
      doc.text(floorLines, 18, y + 3, {lineHeightFactor: 1.25});
      y += floorHeight;
      lastFloor = group.floor;
    }
    if (first || pageStart) {
      doc.setFillColor('#eaf3f5');
      doc.roundedRect(18, y, 174, roomHeight, 1, 1, 'F');
      doc.setFont('Noto', 'bold'); doc.setFontSize(10.5); doc.setTextColor('#20333d');
      doc.text(roomLines, 21, y + 5.7, {lineHeightFactor: 1.32});
      doc.setFont('Noto', 'normal'); doc.setFontSize(8); doc.setTextColor('#1d6070');
      doc.text(first ? 'Punkty: ' + group.points.length : 'ciąg dalszy', 189, y + 5.7, {align: 'right'});
      y += roomHeight;
      groupPage = doc.getNumberOfPages();
    } else {
      doc.setDrawColor('#dce4e9');
      doc.line(18, y, 192, y);
    }
    const top = y + padding;
    if (art) doc.addImage(art, 'PNG', 18 + (imageColumn - size) / 2, top + (height - size) / 2, size, size);
    const baseline = top + (height - contentHeight) / 2 + 3.4;
    doc.setFont('Noto', 'bold'); doc.setFontSize(10.5); doc.setTextColor('#20333d');
    doc.text(heading, x, baseline, {lineHeightFactor: 1.32});
    doc.setFont('Noto', 'normal'); doc.setFontSize(8); doc.setTextColor('#08768a');
    doc.text(status, 192, baseline, {align: 'right', lineHeightFactor: 1.4});
    doc.setFontSize(8.3); doc.setTextColor('#455f6b');
    doc.text(lines, x, baseline + titleHeight, {lineHeightFactor: 1.4});
    y = top + height + padding;
    if (pt.detector) {
      if (pt.detector.rules.length) table(['Zdarzenie i warunek', 'Obwód / scena', 'Reakcja'], pt.detector.rules.flatMap(rule =>
        (rule.actions.length ? rule.actions : [{ target: '', action: 'Do ustalenia' }]).map(action =>
          [detectorRuleLabel(rule), targetLabel(action.target), action.action])), true);
      for (const port of rules) text(pdfCondition(measurementText(p, port)), 8);
      if (pt.notes) text(pt.notes, 8);
      continue;
    }
    if (isLsTouch(pt)) {
      text('Podstrony ulubionych LS TOUCH · układ do uzgodnienia w ETS', 8, true);
      table(['Podstrona', 'Pole na ekranie', 'Funkcja / opis'], touchPages(pt).flatMap((page, index) => page.bindingIds.map((id, slot) => {
        const binding = pt.bindings.find(b => b.id === id)!;
        return [`${index + 1}. ${page.name || 'Bez nazwy'}`, slot + 1, `${pt.bindings.indexOf(binding) + 1} · ${touchBindingLabel(p, binding)}`];
      })), true);
    }
    table([`${pt.code} · ${isScreen(pt) ? 'Funkcja' : 'Klawisz'} / opis`, "Naciśnięcie", "Obwód / scena i działanie"], pt.bindings.flatMap((binding, index) => {
      const name = `${keyLabel(pt,index)}${binding.label ? ` · ${binding.label}` : ""}`;
      if (binding.reserved) return [[name, '—', 'Rezerwa']];
      return [binding, binding.hold].flatMap((press, gesture) => {
        const commands = commandsOf(press);
        return commands.map((cmd, i) => [
          name,
          (gesture ? 'Długie' : 'Krótkie') + (commands.length > 1 ? ' · ' + (i + 1) + '/' + commands.length : ''),
          targetLabel(cmd.target) + '\n' + cmd.action + (!gesture && !i && binding.notes ? '\n' + binding.notes : ''),
        ]);
      });
    }), true);
    if (pt.notes) text(pt.notes, 8);
  }
  if (!p.points.length) text("Punkty sterowania do ustalenia.");
  // A small points section can share the page with the room summary.
  ensure(140);
  title("Zestawienie funkcji pomieszczeń");
  for (const r of p.rooms.filter((r) => r.circuits.some(inAutomation) || r.notes)) {
    title(`${r.name} · ${r.floor}`);
    table(
      ["Obwód", "Zakres / sterowanie", "Priorytet", "Parametry"],
      r.circuits.filter(inAutomation).map((c) => [
        codes.has(c.id) ? `${codes.get(c.id)} · ${c.name}` : c.name,
        `${scopeNames[scopeOf(c)]} · ${c.kind}\n${c.control}`,
        c.priority,
        [c.spec, circuitInfo(c,cabinets), c.offPlan && 'Poza rzutem'].filter(Boolean).join(' · '),
      ]),
    );
    if (r.notes) text(r.notes, 8);
  }
  if(outside.length) {
    title('Poza KNX · punkty instalacyjne');
    text('Punkty instalacyjne poza automatyką. Nie wchodzą do scen ani do doboru aktorów KNX.',8);
    table(['Kondygnacja / pokój','Punkt','Rodzaj','Ustalenia'],outside.map(({room,c})=>[
      room.floor+' · '+room.name,[codes.get(c.id),c.name].filter(Boolean).join(' · '),c.control,
      [circuitInfo(c,cabinets),c.spec,c.offPlan && 'Poza rzutem'].filter(Boolean).join(' · ') || 'Do ustalenia',
    ]),true);
  }
  const fittings=wallRows(p,codes);
  if (fittings.length) {
    ensure(145);
    title('Poza KNX · ramki i włączniki analogowe');
    text('Pola liczymy od lewej lub od góry. Przerywany obrys (I-) oznacza punkt poza KNX. O- oznacza obwód KNX lub integrację.',8);
    text('Symbole w ramkach odpowiadają kolejnym polom tabeli. Puste pole na rzucie oznacza ukrytą warstwę.',8);
    table(['Pomieszczenie','Punkt','Ramka','Pole','Mechanizm','Opis / sterowanie'],fittings,true);
  }
  if(cabinets.size) {
    title('Rozdzielnice i szafy RACK');
    table(['Szafa','Połączenie / zakres'],cabinetRows(p,cabinets),true);
  }
  page();
  title("Sceny i scenariusze");
  for (let row = 0; row < Math.ceil(p.scenes.length / 5); row++) {
    ensure(27);
    for (let col = 0; col < 5; col++) {
      const scene = p.scenes[row * 5 + col];
      if (!scene) break;
      const x = 18 + col * 35;
      doc.addImage(await sceneIcon(scene.icon), "PNG", x + 10, y, 10, 10);
      doc.setFont("Noto", "normal");
      doc.setFontSize(6.5);
      doc.setTextColor("#536d78");
      doc.text(doc.splitTextToSize(scene.name, 32), x + 15, y + 15, {
        align: "center",
      });
    }
    y += 27;
  }
  table(
    ["Scena / uruchamianie", "Działania, warunki i wyjątki"],
    p.scenes.map((s) => [
      `${s.name} · ${s.area}\nPomieszczenia: ${sceneRoomsLabel(p, s)}\n${s.priority}\n${launches.get(s.id) || "Wyzwalanie do ustalenia"}`,
      [
        s.actions.length
          ? s.actions
              .map(
                (b) => `${lookup.get(b.target) ?? "Do ustalenia"}: ${actionDescription(b)}`,
              )
              .join("\n")
          : "Działania do ustalenia",
        s.exception ? "Ręczne sterowanie ma pierwszeństwo." : "",
        s.notes,
      ]
        .filter(Boolean)
        .join("\n"),
    ]),
  );
  if (p.homeDevices?.length) {
    const ports = homePorts(p);
    for (const integration of [false, true]) {
      const group = p.homeDevices.filter(d => isIntegration(d) === integration);
      if (!group.length) continue;
      title(integration ? "Integracje projektu" : "Urządzenia domu");
      for (const d of group) {
      title(homeName(d));
      table(["Parametr", "Ustalenia projektowe"], [
        ["Rodzaj", homeCatalog[d.kind].title],
        ...homeDetails(p, d).map(field => [field.label, pdfCondition(field.value)]),
        ...ports.filter(port => port.device.id === d.id && port.channel.access !== 'off')
          .map(port => [port.field.name, pdfCondition(homeFunctionDescription(p, port))]),
      ]);
      }
    }
  }
  if (p.integrations.some(i => i.enabled)) {
  title("Pozostałe integracje");
  table(
    ["System", "Model / interfejs", "Oczekiwane działanie"],
    p.integrations
      .filter((i) => i.enabled)
      .map((i) => [
        legacyLabel(i.name),
        i.model || "Do ustalenia",
        i.notes || "Do ustalenia",
      ]),
  );
  }
  title("Otwarte ustalenia");
  table(
    ["Lp.", "Do uzgodnienia"],
    issues(p).map((v, i) => [i + 1, v]),
    true,
  );
  if (p.attachments.length) {
    title("Załączniki");
    table(
      ["Dokument", "Rozmiar"],
      p.attachments.map((a) => [
        a.name,
        `${(a.size / 1024 / 1024).toFixed(1)} MB`,
      ]),
    );
  }
  for (let n = 1; n <= doc.getNumberOfPages(); n++) {
    doc.setPage(n);
    doc.setFont("Noto", "normal");
    doc.setFontSize(6.3);
    doc.setTextColor("#7a8991");
    doc.text(
      "Brief do konsultacji i wyceny. Nie zastępuje projektu wykonawczego. Dobór urządzeń wymaga potwierdzenia.",
      18,
      277,
    );
    doc.setDrawColor("#dce4e9");
    doc.line(18, 282, 192, 282);
    doc.setFontSize(7);
    doc.text(
      `Delitech Automatyka · ${new Date().toLocaleDateString("pl-PL")}`,
      18,
      288,
    );
    doc.text(`Brief ${n} / ${doc.getNumberOfPages()}`, 192, 288, { align: "right" });
  }
  const { appendPlans } = await import('./plan-export');
  if (p.architecture && (p.architecture.details.length || p.architecture.nodes.length || p.architecture.tasks.length)) {
    page();
    text("Koordynacja montażu", 15, true);
    text("H w cm od gotowej posadzki. Pozycje poza KNX nie wchodzą w zakres automatyki.");
    const positions = designItems(p);
    for(const r of p.rooms){
      const rows = positions.filter(i=>i.room===r && (i.node || Object.keys(i.d).length>1 || p.architecture?.tasks.some(t=>t.key===i.key)));
      if(!rows.length)continue;
      ensure(19);
      text(r.floor+'  /  '+r.name,11,true);
      for(const row of rows){
        ensure(12);
        text(row.code+' · '+row.name+' · '+row.scope,9,true);
        text(noteFor(p,row),8);
        for(const t of p.architecture.tasks.filter(t=>!t.done && t.key===row.key))
          text(['Do ustalenia',t.text,t.who,t.due].filter(Boolean).join(' · '),8);
      }
      for(const issue of concerns(p,r.id))text(issue.text,8);
    }
  }
  return appendPlans(doc.output("blob"), p);
}
export async function buildXlsx(p: Project): Promise<Blob> {
  const cabinets=cabinetNames(p);
  const work=responsibilityRows(p);
  const lighting=lightingRows(p);
  const all=installations(p);
  const outside=all.filter(({c})=>!inAutomation(c));
  const codes = circuitCodes(p);
  const labels = roomLabels(p);
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = "Pracownia KNX | Delitech Automatyka";
  book.created = new Date();
  const studio = p.studioLogo ? {
    id: book.addImage({ base64: p.studioLogo, extension: 'png' }),
    size: logoSize(p.studioLogo, 154, 46),
  } : null;
  const headerRow = studio ? 2 : 1;
  const launches = sceneLaunchLabels(p);
  const lookup = new Map(targets(p).map((t) => [t.id, t.label]));
  const sheet = (
    name: string,
    head: string[],
    rows: (string | number | null)[][],
  ) => {
    const s = book.addWorksheet(name, {
      views: [{ state: "frozen", ySplit: headerRow }],
    });
    if (studio) {
      s.addRow([]).height = 48;
      // ExcelJS puts editAs on oneCellAnchor, which some readers reject. Use
      // twoCellAnchor with offsets in EMUs inside A1 (48 pt = 64 px at 96 dpi).
      const anchor = (x: number, y: number) => ({
        nativeCol: 0, nativeRow: 0, nativeColOff: Math.round(x * 9525), nativeRowOff: Math.round(y * 9525),
      } as import('exceljs').Anchor);
      const { width, height } = studio.size;
      s.addImage(studio.id, { tl: anchor(8, 32 - height / 2), br: anchor(8 + width, 32 + height / 2), editAs: 'oneCell' });
    }
    s.addRow(head);
    rows.forEach((r) => s.addRow(r));
    s.getRow(headerRow).font = { bold: true, color: { argb: "FFFFFFFF" } };
    s.getRow(headerRow).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF07869B" },
    };
    s.getRow(headerRow).height = 25;
    s.columns.forEach((c, i) => {
      c.width = i === 0 ? 27 : 38;
      c.alignment = { vertical: "top", wrapText: true };
    });
    s.autoFilter = {
      from: { row: headerRow, column: 1 },
      to: { row: rows.length + headerRow, column: head.length },
    };
  };
  sheet(
    "Inwestycja",
    ["Pole", "Wartość"],
    [
      ["Projekt", p.name],
      ...projectInfo(p),
      ["Pracownia", p.studio],
      ["Kontakt", p.contact],
      ["E-mail", p.email],
      ["Miejscowość", p.city],
      ["Typ", p.type],
      ["Powierzchnia m²", p.area],
      ["Etap", p.stage],
      ["Uruchomienie", p.date || "Do ustalenia"],
      ["Budżet", p.budget],
      ["Priorytet", p.priority],
      ["Zakres", p.scope.join(", ")],
      ["Aktory", "JUNG - dobór do potwierdzenia"],
      ["Uwagi", p.notes],
      ["Wersja", p.revision],
    ],
  );
  sheet(
    "Pomieszczenia",
    ["Pomieszczenie", "Kondygnacja", "Powierzchnia m²", "Uwagi"],
    p.rooms.map((r) => [r.name, r.floor, r.area, r.notes]),
  );
  sheet(
    "Obwody",
    [
      "Pomieszczenie",
      "Nazwa",
      "Kategoria",
      "Sterowanie",
      "Priorytet",
      "Parametry",
      ...(codes.size ? ['Kod na rzucie', 'Rzut PDF', 'Strona'] : []),
      "Zakres", "Część wyceny", "Parametry instalacji",
    ],
    p.rooms.flatMap((r) =>
      r.circuits.filter(inAutomation).map((c) => [
        labels.get(r.id) ?? r.name,
        c.name,
        c.kind,
        c.control,
        c.priority,
        [c.spec || 'Do ustalenia', c.offPlan && 'Poza rzutem'].filter(Boolean).join(' · '),
        ...(codes.size ? [codes.get(c.id) ?? '', p.attachments.find(a => a.id === c.placement?.documentId)?.name ?? '', c.placement?.page ?? ''] : []),
        scopeNames[scopeOf(c)],c.details?.area||areaName(c),circuitInfo(c,cabinets),
      ]),
    ),
  );
  if(outside.length) sheet('Poza KNX',['Pomieszczenie','Nazwa','Rodzaj','Warstwa','Kod','Parametry','Uwagi','Część wyceny'],outside.map(({room,c})=>
    [labels.get(room.id)??room.name,c.name,c.control,layersOf(c).join(' / '),codes.get(c.id)??'',circuitInfo(c,cabinets),c.spec,c.details?.area||areaName(c)]));
  const fittings=wallRows(p,codes);
  if (fittings.length) sheet('Osprzęt poza KNX',['Pomieszczenie','Punkt','Ramka','Pole','Mechanizm','Opis / sterowanie'],fittings);
  if (work.length) sheet('Odpowiedzialność',['Część',...parties],work);
  if (lighting.length) sheet('Oświetlenie',['Pomieszczenie','Zakres','Obwody sterowane','Oprawy'],lighting);
  if (cabinets.size) sheet('Szafy',['Szafa','Połączenie / zakres'],cabinetRows(p,cabinets));
  if (codes.size) sheet('Znaczniki obwodów',['Kod','Nazwa','Zakres','Pomieszczenie','Warstwa','Plik','Strona','X','Y'],
    all.flatMap(({room,c})=>pins(c).map((pos,i)=>[pinCode(codes.get(c.id)!,i),c.name,scopeNames[scopeOf(c)],labels.get(room.id)??room.name,
      layersOf(c).join(' / '),p.attachments.find(a=>a.id===pos.documentId)?.name??'',pos.page,pos.x,pos.y])));
  sheet(
    "Sterowanie",
    [
      "Pomieszczenie",
      "Punkt",
      "Sensor",
      "Wykończenie",
      "Wysokość cm",
      "Status",
      "Pole",
      "Element",
      "Funkcja",
      "Uwagi",
    ],
    p.points.flatMap((pt) =>
      pt.bindings.flatMap((b, i) => [b, b.hold].flatMap((press, gesture) => {
        const commands = commandsOf(press);
        const title = gesture ? 'Długie naciśnięcie' : 'Krótkie naciśnięcie';
        const label = commands.length === 1 ? (gesture ? title : b.label || title)
          : [b.label, title].filter(Boolean).join(' · ');
        return commands.map((cmd, j) => [
          labels.get(pt.roomId) ?? '', pt.code + ' · ' + pt.name,
          sensorLabel(pt), pt.finish, pt.height, pt.status,
          keyLabel(pt,i) + ' · ' + label + (commands.length > 1 ? ' · ' + (j + 1) + '/' + commands.length : ''),
          b.reserved ? 'Rezerwa' : lookup.get(cmd.target) ?? 'Do ustalenia', b.reserved ? '' : cmd.action,
          gesture || j ? b.notes || '' : [pt.notes, b.notes || "", pt.placement ? `Rzut: ${p.attachments.find(a => a.id === pt.placement!.documentId)?.name}, str. ${pt.placement.page}, x=${pt.placement.x.toFixed(4)}, y=${pt.placement.y.toFixed(4)}` : "Bez pozycji na rzucie"].join("\n"),
        ]);
      })),
    ),
  );
  if (p.points.some(pt => pt.detector)) sheet('Czujniki i reakcje',
    ['Pomieszczenie', 'Punkt', 'Typ', 'Model', 'Podłączenie', 'Wysokość cm', 'Status', 'Zdarzenie / warunek / czas', 'Obwód / scena', 'Reakcja', 'Ręczne pierwszeństwo', 'Rzut i uwagi'],
    p.points.filter(pt => pt.detector).flatMap(pt => {
      const detector = pt.detector!;
      const reactions = detector.rules.flatMap(rule => (rule.actions.length ? rule.actions : [{ target: '', action: 'Do ustalenia' }]).map(action =>
        [detectorRuleLabel(rule), lookup.get(action.target) ?? 'Do ustalenia', action.action]));
      for (const port of pointReadings(p, pt)) reactions.push([port.field.name, '', measurementText(p, port)]);
      return (reactions.length ? reactions : [['Do ustalenia', '', '']]).map(row => [
        labels.get(pt.roomId) ?? '', `${pt.code} · ${pt.name}`, pt.sensor, pt.model ?? '',
        detectorConnections[detector.connection], pt.height, pt.status, ...row, detector.manualOverride ? 'Tak' : 'Nie',
        [pt.placement ? `${p.attachments.find(a => a.id === pt.placement!.documentId)?.name} · str. ${pt.placement.page} · x=${pt.placement.x.toFixed(4)}, y=${pt.placement.y.toFixed(4)}` : 'Bez pozycji na rzucie', pt.notes].join('\n'),
      ]);
    }));
  if (p.points.some(isLsTouch)) sheet('Podstrony LS TOUCH', ['Punkt', 'Podstrona', 'Pole na ekranie', 'Numer funkcji', 'Opis', 'Obwód / scena', 'Działanie'],
    p.points.filter(isLsTouch).flatMap(pt => touchPages(pt).flatMap((page, pageIndex) => page.bindingIds.flatMap((id, slot) => {
      const binding = pt.bindings.find(b => b.id === id)!;
      return commandsOf(binding).map(cmd => [`${pt.code} · ${pt.name}`, `${pageIndex + 1}. ${page.name || 'Bez nazwy'}`, slot + 1, pt.bindings.indexOf(binding) + 1, touchBindingLabel(p, binding), binding.reserved ? 'Rezerwa' : lookup.get(cmd.target) ?? 'Do ustalenia', binding.reserved ? '' : cmd.action]);
    }))));
  sheet(
    "Sceny",
    [
      "Scena",
      "Obszar",
      "Priorytet",
      "Uruchamianie",
      "Element",
      "Działanie",
      "Ręczne pierwszeństwo",
      "Warunki / uwagi",
      "Pomieszczenia",
    ],
    p.scenes.flatMap((s) =>
      (s.actions.length
        ? s.actions
        : [{ target: "", action: "Do ustalenia" }]
      ).map((b) => [
        s.name,
        s.area,
        s.priority,
        launches.get(s.id) || "Do ustalenia",
        lookup.get(b.target) ?? "Do ustalenia",
        actionDescription(b),
        s.exception ? "Tak" : "Nie",
        s.notes,
        sceneRoomsLabel(p, s),
      ]),
    ),
  );
  if (p.homeDevices?.length) {
    sheet("Urządzenia domu", ["Urządzenie", "Rodzaj", "Parametr", "Ustalenia projektowe"],
      p.homeDevices.flatMap(d => homeDetails(p, d).map(field => [homeName(d), homeCatalog[d.kind].title, field.label, field.value])));
    sheet("Funkcje urządzeń", ["Urządzenie", "Funkcja", "Dostęp, polecenia i warunki"],
      homePorts(p).filter(port => port.channel.access !== 'off')
        .map(port => [homeName(port.device), port.field.name, homeFunctionDescription(p, port)]));
  }
  sheet("Integracje", ["System", "Model / interfejs", "Zakres"], [
    ...(p.homeDevices ?? []).filter(isIntegration).map(d => [homeName(d), [d.manufacturer, d.model, d.connection, d.gateway].filter(Boolean).join(' · '),
      [integrationScope, d.kind === 'tablet' && tabletScope(d), d.notes].filter(Boolean).join(' · ')]),
    ...p.integrations.filter(i => i.enabled).map(i => [legacyLabel(i.name), i.model || "Do ustalenia", i.notes]),
  ]);
  const aps = (p.homeDevices ?? []).flatMap(d => (d.accessPoints ?? []).map(ap =>
    [ap.code, ap.name, homeName(d), accessPointLocation(p, ap), ap.model, ap.notes,
      ap.placement?.x ?? '', ap.placement?.y ?? '']));
  const cameras = (p.homeDevices ?? []).flatMap(d => (d.cameras ?? []).map(camera =>
    [camera.code, camera.name, homeName(d), accessPointLocation(p, camera), camera.model, camera.notes,
     camera.direction, camera.fov, camera.placement?.x ?? '', camera.placement?.y ?? '', ...cameraFields.map(([key])=>camera.details?.[key]??'')]));
  if (cameras.length) sheet('Kamery', ['Numer', 'Nazwa', 'Integracja', 'Lokalizacja', 'Model', 'Montaż i zasilanie',
    'Kierunek (° od góry, zgodnie z ruchem wskazówek zegara)', 'Kąt widzenia (°)', 'X', 'Y', ...cameraFields.map(([,label])=>label)], cameras);
  if (aps.length) sheet('Punkty dostępowe', ['Numer', 'Nazwa', 'Sieć', 'Lokalizacja', 'Model', 'Montaż i zasilanie', 'X', 'Y'], aps);
  sheet(
    "Do ustalenia",
    ["Lp.", "Kwestia"],
    issues(p).map((s, i) => [i + 1, s]),
  );
  sheet(
    "Dokumenty",
    ["Nazwa", "Typ", "Rozmiar bajty"],
    p.attachments.map((a) => [a.name, a.mime, a.size]),
  );
  if(p.architecture){
    const rows=designItems(p), parts=shopping(p);
    sheet('Montaż',['Kondygnacja','Pomieszczenie','Kod','Nazwa','Zakres','Stan','Wytyczne'],rows.map(i=>[i.room.floor,i.room.name,i.code,i.name,i.scope,i.d.phase??'Nowe',noteFor(p,i)]));
    sheet('Części do weryfikacji',['Seria i element','Kod','Wykończenie','Ilość','Lokalizacje'],parts.rows.map(r=>[r.name,r.sku,r.finish,r.qty,r.places.join(', ')]));
    sheet('Niepełne zestawy',['Lokalizacja'],parts.missing.map(place=>[place]));
    sheet('Oprawy na rzucie',['Symbol','Model','Wykończenie','Barwa','Moc','Sterowanie','Liczba','Pozycje'],p.architecture.fixtures.map(f=>{
      const assigned=rows.filter(i=>i.d.fixtureId===f.id&&i.pos);
      return [f.symbol,f.model,f.finish,f.kelvin,f.power,f.method,assigned.length,assigned.map(i=>i.code).join(', ')];
    }));
    sheet('Uzgodnienia',['Punkt','Pytanie','Odpowiada','Termin','Stan'],p.architecture.tasks.map(t=>[rows.find(i=>i.key===t.key)?.code??'',t.text,t.who,t.due,t.done?'Uzgodnione':'Otwarte']));
  }
  return new Blob([(await book.xlsx.writeBuffer()) as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
