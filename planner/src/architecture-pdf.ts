import { sheetGuides } from './pdf-guides';
import type { FloorPlan } from './model';
import { documentBlob } from './documents';
export async function renderSheet(id: string, ref: FloorPlan, withGuides = false) {
  const [blob, { openPdf }] = await Promise.all([documentBlob(id, ref.documentId), import('./pdf')]);
  const task = openPdf(await blob.arrayBuffer());
  try {
    const doc = await task.promise,
      page = await doc.getPage(ref.page);
    const { width, height } = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: Math.min(6, Math.sqrt(10000000 / (width * height)), 5200 / Math.max(width, height)),
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const guides = withGuides ? await sheetGuides(page,canvas) : undefined;
    return { canvas, guides, sheet: { documentId: ref.documentId, page: ref.page, width, height }, pages: doc.numPages };
  } finally {
    await task.destroy();
  }
}
