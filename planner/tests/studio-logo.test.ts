import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { buildXlsx } from '../src/exports';
import { exampleProject, normalizeProject } from '../src/model';
import { logoSize, prepareStudioLogo } from '../src/studio-logo';

const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('a square logo fits the brief header without stretching, unsupported files fail before decoding', async () => {
  assert.deepEqual(logoSize(logo, 55, 14), { width: 14, height: 14 });
  assert.throws(() => logoSize('https://example.org/logo', 55, 14));
  await assert.rejects(prepareStudioLogo(new File(['<svg/>'], 'logo.svg', {type:'image/svg+xml'}), 80000), /PNG/);
  await assert.rejects(prepareStudioLogo(new File([new Uint8Array(5242881)], 'logo.png', {type:'image/png'}), 80000), /5 MB/);
});

test('workbook branding keeps filters, headings and data on every sheet and can be removed', async () => {
  const project = normalizeProject({ ...exampleProject(), studioLogo: logo });
  const withLogo = new ExcelJS.Workbook(), plain = new ExcelJS.Workbook();
  await withLogo.xlsx.load(await (await buildXlsx(project)).arrayBuffer());
  delete project.studioLogo;
  await plain.xlsx.load(await (await buildXlsx(project)).arrayBuffer());
  assert.ok(withLogo.worksheets.length > 1);
  for (const sheet of withLogo.worksheets) {
    const original = plain.getWorksheet(sheet.name)!;
    assert.equal(sheet.getImages().length, 1);
    const { tl, br } = sheet.getImages()[0].range;
    assert.equal(br.nativeColOff - tl.nativeColOff, 46 * 9525);
    assert.equal(br.nativeRowOff - tl.nativeRowOff, 46 * 9525);
    assert.equal(original.getImages().length, 0);
    assert.equal(sheet.getRow(1).height, 48);
    const view = sheet.views[0];
    assert.ok(view.state === 'frozen' && view.ySplit === 2);
    assert.match(String(sheet.autoFilter), /^A2:/);
    assert.deepEqual(sheet.getRow(2).values, original.getRow(1).values);
    assert.deepEqual(sheet.getRow(3).values, original.getRow(2).values);
  }
});
