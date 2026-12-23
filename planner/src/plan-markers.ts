type Pin = {
  x: number; y: number;
  width: number; height: number;
  symbolWidth: number; symbolHeight: number;
};

// Relative to the fitted page, so an A0 sheet and an A4 sheet behave alike.
// Cap the inverse zoom compensation, then stop enlarging at the normal size.
export function markerSize(zoom: number) {
  return Math.min(1, 1.2 * zoom, .45 + .35 * zoom);
}

export function markerLayout(pins: Pin[], zoom: number) {
  const size = markerSize(zoom);
  const layout = pins.map(() => ({ size, compact: size < .72 }));
  const sorted = pins.map((pin, index) => ({ ...pin, index, left: pin.x - pin.width * size / 2 }))
    .sort((a, b) => a.left - b.left);
  const gap = 4;
  // On narrow screens the gap must also shrink, leaving each distinct centre visible.
  const available = (distance: number) => distance - Math.min(gap, distance * .18);
  for (const [i, a] of sorted.entries()) {
    const right = a.x + a.width * size / 2 + gap;
    for (let j = i + 1; j < sorted.length && sorted[j].left < right; j++) {
      const b = sorted[j];
      const dy = Math.abs(b.y - a.y);
      if (dy >= (a.height + b.height) * size / 2 + gap) continue;
      // Remove only the two conflicting captions. Never move a device off its anchor.
      const fitX = available(Math.abs(a.x - b.x)) * 2 / (a.symbolWidth + b.symbolWidth);
      const fitY = available(dy) * 2 / (a.symbolHeight + b.symbolHeight);
      const limit = Math.max(.2, fitX, fitY);
      for (const index of [a.index, b.index]) {
        layout[index].compact = true;
        layout[index].size = Math.min(layout[index].size, limit);
      }
    }
  }
  return layout;
}

export function layoutPlanMarkers(sheet: HTMLElement, scale: number, fit: number) {
  const nodes = Array.from(sheet.querySelectorAll<HTMLElement>('.plan-marker, .circuit-pin'));
  // Measure full captions once per zoom change, independently of the previous zoom.
  for (const node of nodes) node.removeAttribute('data-compact');
  const pins = nodes.map(node => {
    const rect = node.getBoundingClientRect();
    const group = node.querySelector<HTMLElement>('.frame-mini, .socket-symbols');
    const symbolWidth = group ? group.offsetWidth + 12 : 26;
    const symbolHeight = group ? group.offsetHeight + 12 : 26;
    return {
      x: rect.left + rect.width / 2, y: rect.top + rect.height / 2,
      width: Math.max(symbolWidth, node.offsetWidth), height: Math.max(symbolHeight, node.offsetHeight),
      symbolWidth, symbolHeight,
    };
  });
  const layout = markerLayout(pins, scale / fit);
  sheet.style.setProperty('--pin-compensation', String(1 / scale));
  nodes.forEach((node, i) => {
    node.toggleAttribute('data-compact', layout[i].compact);
    node.style.setProperty('--pin-size', String(layout[i].size));
  });
}
