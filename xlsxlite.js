/* xlsxlite.js — Lector mínimo de XLSX usando APIs nativas del navegador.
   Lee solo lo necesario: hojas, celdas, shared strings.
   No depende de librerías externas. Funciona offline. */
(function (global) {
  'use strict';

  function colFromRef(ref) {
    let n = 0;
    for (let i = 0; i < ref.length; i++) {
      const ch = ref.charCodeAt(i);
      if (ch < 65 || ch > 90) break;
      n = n * 26 + (ch - 64);
    }
    return n - 1;
  }

  async function inflateRaw(u8) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([u8]).stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }

  async function readZip(arrayBuffer) {
    const data = new Uint8Array(arrayBuffer);
    const dv = new DataView(arrayBuffer);
    let eocdOffset = -1;
    const minStart = Math.max(0, data.length - 65557);
    for (let i = data.length - 22; i >= minStart; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocdOffset = i; break; }
    }
    if (eocdOffset < 0) throw new Error('ZIP: no se encontró EOCD');
    const totalEntries = dv.getUint16(eocdOffset + 10, true);
    const cdOffset = dv.getUint32(eocdOffset + 16, true);

    const entries = new Map();
    let p = cdOffset;
    for (let i = 0; i < totalEntries; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP: CD inválido');
      const method = dv.getUint16(p + 10, true);
      const compSize = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true);
      const extraLen = dv.getUint16(p + 30, true);
      const commentLen = dv.getUint16(p + 32, true);
      const localOffset = dv.getUint32(p + 42, true);
      const name = new TextDecoder('utf-8').decode(data.subarray(p + 46, p + 46 + nameLen));
      entries.set(name, { method, compSize, localOffset });
      p += 46 + nameLen + extraLen + commentLen;
    }

    async function extract(name) {
      const e = entries.get(name);
      if (!e) throw new Error('ZIP: entrada no encontrada: ' + name);
      const lo = e.localOffset;
      if (dv.getUint32(lo, true) !== 0x04034b50) throw new Error('ZIP: encabezado local inválido');
      const lNameLen = dv.getUint16(lo + 26, true);
      const lExtraLen = dv.getUint16(lo + 28, true);
      const dataStart = lo + 30 + lNameLen + lExtraLen;
      const compressed = data.subarray(dataStart, dataStart + e.compSize);
      if (e.method === 0) return compressed.slice();
      if (e.method === 8) return await inflateRaw(compressed);
      throw new Error('ZIP: método de compresión no soportado: ' + e.method);
    }

    return { entries, extract };
  }

  function textOf(node) {
    let s = '';
    if (!node) return s;
    const ts = node.getElementsByTagName('t');
    for (let i = 0; i < ts.length; i++) s += ts[i].textContent;
    return s;
  }

  async function parseXlsx(arrayBuffer) {
    const zip = await readZip(arrayBuffer);
    const dec = new TextDecoder('utf-8');
    const parser = new DOMParser();

    const wbXml = parser.parseFromString(dec.decode(await zip.extract('xl/workbook.xml')), 'application/xml');
    const sheetEls = Array.from(wbXml.getElementsByTagName('sheet'));

    const wbRelsXml = parser.parseFromString(dec.decode(await zip.extract('xl/_rels/workbook.xml.rels')), 'application/xml');
    const relsMap = new Map();
    const rels = wbRelsXml.getElementsByTagName('Relationship');
    for (let i = 0; i < rels.length; i++) {
      const r = rels[i];
      relsMap.set(r.getAttribute('Id'), r.getAttribute('Target'));
    }

    // shared strings
    const shared = [];
    if (zip.entries.has('xl/sharedStrings.xml')) {
      const ssXml = parser.parseFromString(dec.decode(await zip.extract('xl/sharedStrings.xml')), 'application/xml');
      const sis = ssXml.getElementsByTagName('si');
      for (let i = 0; i < sis.length; i++) shared.push(textOf(sis[i]));
    }

    const RID_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const sheets = {};
    const sheetOrder = [];

    for (const sheetEl of sheetEls) {
      const name = sheetEl.getAttribute('name');
      const rid = sheetEl.getAttributeNS(RID_NS, 'id') || sheetEl.getAttribute('r:id');
      let target = relsMap.get(rid);
      if (!target) continue;
      if (target.startsWith('/')) target = target.slice(1);
      else target = 'xl/' + target;

      const xmlText = dec.decode(await zip.extract(target));
      const sheetXml = parser.parseFromString(xmlText, 'application/xml');
      const rowEls = sheetXml.getElementsByTagName('row');
      const rows = [];
      let maxCol = -1;

      for (let ri = 0; ri < rowEls.length; ri++) {
        const row = rowEls[ri];
        const rIdx = parseInt(row.getAttribute('r'), 10) - 1;
        const cellEls = row.getElementsByTagName('c');
        const cells = [];
        for (let ci = 0; ci < cellEls.length; ci++) {
          const c = cellEls[ci];
          const ref = c.getAttribute('r');
          if (!ref) continue;
          const col = colFromRef(ref);
          if (col > maxCol) maxCol = col;
          const t = c.getAttribute('t');
          let val = null;
          if (t === 'inlineStr') {
            val = textOf(c);
          } else {
            const vEls = c.getElementsByTagName('v');
            if (vEls.length) {
              const raw = vEls[0].textContent;
              if (t === 's') val = shared[parseInt(raw, 10)] || '';
              else if (t === 'b') val = raw === '1';
              else if (t === 'e') val = null;
              else if (t === 'str') val = raw;
              else {
                const num = +raw;
                val = isFinite(num) ? num : raw;
              }
            }
          }
          cells[col] = val;
        }
        rows[rIdx] = cells;
      }

      const normalized = [];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i] || [];
        const arr = new Array(maxCol + 1).fill(null);
        for (let j = 0; j <= maxCol; j++) arr[j] = r[j] == null ? null : r[j];
        normalized.push(arr);
      }
      sheets[name] = normalized;
      sheetOrder.push(name);
    }
    return { sheets, sheetOrder };
  }

  global.XLSXLite = { parseXlsx, readZip };
})(window);
