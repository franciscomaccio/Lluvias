// Arma un .xlsx sin librerías: hojas de texto, números y sí/no, en un zip sin comprimir.
(function (raiz) {
  'use strict';
  const utf8 = (t) => new TextEncoder().encode(t);
  const xml = (t) => String(t).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  function crc(b) {
    let c = 0xffffffff;
    for (const x of b) c = TABLA_CRC[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function zip(archivos) {
    const partes = [], indice = [];
    let pos = 0;
    archivos.forEach(([nombre, texto]) => {
      const n = utf8(nombre), datos = utf8(texto);
      const comun = new Uint8Array(26), v = new DataView(comun.buffer);
      v.setUint16(0, 20, true); // versión
      v.setUint16(2, 0x0800, true); // nombres en UTF-8
      v.setUint16(8, 0x21, true); // fecha fija: 1/1/1980
      v.setUint32(10, crc(datos), true);
      v.setUint32(14, datos.length, true);
      v.setUint32(18, datos.length, true);
      v.setUint16(22, n.length, true);
      partes.push(new Uint8Array([0x50, 0x4b, 3, 4]), comun, n, datos);
      const cola = new Uint8Array(14);
      new DataView(cola.buffer).setUint32(10, pos, true);
      indice.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), comun, cola, n);
      pos += 30 + n.length + datos.length;
    });
    const fin = new Uint8Array(22), f = new DataView(fin.buffer);
    fin.set([0x50, 0x4b, 5, 6]);
    f.setUint16(8, archivos.length, true);
    f.setUint16(10, archivos.length, true);
    f.setUint32(12, indice.reduce((a, x) => a + x.length, 0), true);
    f.setUint32(16, pos, true);
    const todo = [...partes, ...indice, fin], bytes = new Uint8Array(todo.reduce((a, x) => a + x.length, 0));
    let i = 0;
    todo.forEach((x) => { bytes.set(x, i); i += x.length; });
    return bytes;
  }
  function columna(n) {
    let t = '';
    for (n += 1; n; n = Math.floor((n - 1) / 26)) t = String.fromCharCode(65 + ((n - 1) % 26)) + t;
    return t;
  }
  function celda(v, ref, estilo = '') {
    if (v == null || v === '') return '';
    if (typeof v === 'number') return `<c r="${ref}"${estilo}><v>${v}</v></c>`;
    if (typeof v === 'boolean') return `<c r="${ref}" t="b"${estilo}><v>${v ? 1 : 0}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${estilo}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  }
  const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const PAQ = 'http://schemas.openxmlformats.org/package/2006';
  // La primera fila es el encabezado: va en negrita y queda fija.
  function hoja({ filas }) {
    const anchos = [];
    filas.forEach((f) => f.forEach((v, i) => { anchos[i] = Math.min(60, Math.max(anchos[i] || 10, String(v ?? '').length + 2)); }));
    return `${CAB}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      + `<cols>${anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>`
      + filas.map((f, r) => `<row r="${r + 1}">${f.map((v, c) => celda(v, columna(c) + (r + 1), r ? '' : ' s="1"')).join('')}</row>`).join('')
      + '</sheetData></worksheet>';
  }
  // hojas: [{ nombre, filas: [[...]] }], cada una con al menos el encabezado
  function crear(hojas) {
    const T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    return zip([
      ['[Content_Types].xml', `${CAB}<Types xmlns="${PAQ}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `${CAB}<Relationships xmlns="${PAQ}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${CAB}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${hojas.map((x, i) => `<sheet name="${xml(x.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${CAB}<Relationships xmlns="${PAQ}/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `${CAB}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ...hojas.map((x, i) => [`xl/worksheets/sheet${i + 1}.xml`, hoja(x)]),
    ]);
  }
  const api = { crear };
  if (typeof module !== 'undefined') module.exports = api; else raiz.Excel = api;
})(typeof window !== 'undefined' ? window : globalThis);
