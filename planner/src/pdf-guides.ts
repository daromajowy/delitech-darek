import type { PDFPageProxy } from 'pdfjs-dist';
import { pdfLines } from './pdf-lines';
import { scanFinder } from './scan-lines';
import { LineIndex, type FindLines } from './snap-lines';

const cache = new WeakMap<PDFPageProxy, Promise<ReturnType<typeof pdfLines>>>();
function read(page: PDFPageProxy) {
  let job = cache.get(page);
  if (!job) {
    job = Promise.all([page.getOperatorList(),import('./pdf')])
      .then(([list,{OPS}]) => pdfLines(page.getViewport({scale:1}),list,OPS))
      .catch(() => ({index:new LineIndex(),image:true}));
    cache.set(page,job);
  }
  return job;
}

// Keep just the geometry and scan samples. The drawing tools can release
// their PDF.js document as soon as the sheet is rendered.
export async function sheetGuides(page: PDFPageProxy, canvas: HTMLCanvasElement): Promise<FindLines> {
  const {index,image} = await read(page);
  if (!image && index.count) return index.near;
  try {
    const scan = scanFinder(canvas);
    if (scan) return (...args) => index.near(...args).concat(scan(...args));
  } catch { /* Continue with available vector geometry. */ }
  return index.near;
}
