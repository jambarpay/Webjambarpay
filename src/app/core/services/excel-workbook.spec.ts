import { excelWorkbook } from './excel-workbook';

describe('Excel workbook export', () => {
  it('creates readable XML entries with Unicode, exact dates and literal formula-like values', async () => {
    const workbook = excelWorkbook(['Restaurant', 'Activation', 'Commerciale'], [
      ['Marché <Yoff>', '2026-12-28T10:00:00Z', '=UNTRUSTED()'], ['Boutique', null, '+221770001122'],
    ]);
    const bytes = new Uint8Array(await workbook.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const decoder = new TextDecoder();
    const files: Record<string, string> = {};
    let offset = 0;
    while (view.getUint32(offset, true) === 0x04034b50) {
      const size = view.getUint32(offset + 18, true);
      const nameLength = view.getUint16(offset + 26, true);
      const extraLength = view.getUint16(offset + 28, true);
      const name = decoder.decode(bytes.slice(offset + 30, offset + 30 + nameLength));
      const start = offset + 30 + nameLength + extraLength;
      files[name] = decoder.decode(bytes.slice(start, start + size));
      offset = start + size;
    }
    expect(Object.keys(files).length).toBe(5);
    expect(view.getUint32(offset, true)).toBe(0x02014b50);
    const document = new DOMParser().parseFromString(files['xl/worksheets/sheet1.xml'], 'application/xml');
    expect(document.querySelector('parsererror')).toBeNull();
    expect(document.querySelector('c[r="A2"] t')?.textContent).toBe('Marché <Yoff>');
    expect(document.querySelector('c[r="B2"] t')?.textContent).toBe('2026-12-28T10:00:00Z');
    expect(document.querySelector('c[r="C2"]')?.getAttribute('t')).toBe('inlineStr');
    expect(document.querySelector('f')).toBeNull();
    expect(document.querySelector('autoFilter')?.getAttribute('ref')).toBe('A1:C3');
  });
});
