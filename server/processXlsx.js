const JSZip = require('jszip');
const XLSX = require('xlsx');
const fs = require('fs').promises;
const path = require('path');
const { XMLParser } = require('fast-xml-parser');

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

function colRowToA1(col, row) {
  // col and row are zero-based from drawing XML
  const toLetters = (n) => {
    let s = '';
    n += 1; // 1-based
    while (n > 0) {
      const mod = (n - 1) % 26;
      s = String.fromCharCode(65 + mod) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  };
  return `${toLetters(col)}${row + 1}`;
}

async function processXlsxBuffer(buffer, outDir, jobId) {
  await ensureDir(outDir);

  const zip = await JSZip.loadAsync(buffer);

  // 1) Extract raw media files and keep mapping
  const mediaFolder = 'xl/media/';
  const mediaFiles = Object.keys(zip.files).filter(f => f.startsWith(mediaFolder));
  const mediaMap = {}; // basename -> {dataBuffer, filename}
  for (const f of mediaFiles) {
    const file = zip.files[f];
    const data = await file.async('nodebuffer');
    const filename = path.basename(f);
    const outPath = path.join(outDir, filename);
    await fs.writeFile(outPath, data);
    mediaMap[filename] = { filename, outPath };
  }

  // 2) Read workbook sheets using SheetJS
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheets = {};
  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    const json = XLSX.utils.sheet_to_json(ws, { defval: null });
    sheets[sheetName] = json;
  }

  // 3) Parse drawings and map images to sheet/cell
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
  const images = [];

  // find worksheet files and sort by sheet index to align with workbook.SheetNames
  const sheetFiles = Object.keys(zip.files)
    .filter(p => p.startsWith('xl/worksheets/sheet') && p.endsWith('.xml'))
    .sort((a, b) => {
      const ai = parseInt(a.match(/sheet(\d+)\.xml$/i)?.[1] || '0', 10);
      const bi = parseInt(b.match(/sheet(\d+)\.xml$/i)?.[1] || '0', 10);
      return ai - bi;
    });

  for (let i = 0; i < sheetFiles.length; i++) {
    const sheetFile = sheetFiles[i];
    const sheetName = workbook.SheetNames[i] || `Sheet${i+1}`;
    const sheetXml = await zip.files[sheetFile].async('text');

    // check for drawing relationship in sheet rels
    const relsPath = sheetFile.replace('xl/worksheets/', 'xl/worksheets/_rels/') + '.rels';
    if (!zip.files[relsPath]) continue;
    const relsXml = await zip.files[relsPath].async('text');
    const relsObj = parser.parse(relsXml);
    const relationships = relsObj.Relationships && relsObj.Relationships.Relationship ? relsObj.Relationships.Relationship : [];
    const relArray = Array.isArray(relationships) ? relationships : [relationships];
    const drawingRel = relArray.find(r => r['@_Type'] && r['@_Type'].includes('/drawing'));
    if (!drawingRel) continue;

    // resolve drawing file path
    let drawingTarget = drawingRel['@_Target']; // e.g. ../drawings/drawing1.xml
    drawingTarget = drawingTarget.replace(/^\.\.(?:\/|\\)/, ''); // remove ../
    const drawingPath = 'xl/' + drawingTarget; // xl/drawings/drawing1.xml
    if (!zip.files[drawingPath]) continue;

    const drawingXml = await zip.files[drawingPath].async('text');
    const drawingObj = parser.parse(drawingXml);

    // parse drawing relationships to map r:embed -> media filename
    const drawingRelsPath = drawingPath.replace('xl/drawings/', 'xl/drawings/_rels/') + '.rels';
    const drawingRelsObj = zip.files[drawingRelsPath] ? parser.parse(await zip.files[drawingRelsPath].async('text')) : null;
    let drawingRels = [];
    if (drawingRelsObj && drawingRelsObj.Relationships && drawingRelsObj.Relationships.Relationship) {
      drawingRels = Array.isArray(drawingRelsObj.Relationships.Relationship) ? drawingRelsObj.Relationships.Relationship : [drawingRelsObj.Relationships.Relationship];
    }

    // helper to resolve rId -> media filename
    const resolveEmbed = (rId) => {
      const rel = drawingRels.find(rr => rr['@_Id'] === rId);
      if (!rel) return null;
      let tgt = rel['@_Target']; // e.g. ../media/image1.png
      tgt = path.basename(tgt);
      return tgt;
    };

    // anchors can be xdr:twoCellAnchor or xdr:oneCellAnchor
    const wsDr = drawingObj['xdr:wsDr'] || drawingObj['wsDr'] || drawingObj;
    const anchors = [];
    if (wsDr) {
      if (wsDr['xdr:twoCellAnchor']) anchors.push(wsDr['xdr:twoCellAnchor']);
      if (wsDr['xdr:oneCellAnchor']) anchors.push(wsDr['xdr:oneCellAnchor']);
      // flatten if arrays
      const expanded = [];
      for (const a of anchors) {
        if (Array.isArray(a)) expanded.push(...a); else expanded.push(a);
      }

      for (const anchor of expanded) {
        // from can be under xdr:from or from
        const from = anchor['xdr:from'] || anchor['from'];
        let col = null, row = null;
        if (from) {
          const colVal = from['xdr:col'] ?? from['col'];
          const rowVal = from['xdr:row'] ?? from['row'];
          col = parseInt(colVal ?? '0', 10);
          row = parseInt(rowVal ?? '0', 10);
        }

        // find pic -> blip -> @r:embed
        const pic = anchor['xdr:pic'] || (anchor['pic'] && anchor['pic']);
        if (!pic) continue;
        const blipFill = pic['xdr:blipFill'] || pic['blipFill'];
        const aBlip = blipFill && (blipFill['a:blip'] || blipFill['blip']);
        const embed = aBlip && (aBlip['@_r:embed'] || aBlip['@_embed'] || aBlip['@_rId']);
        if (!embed) continue;
        const mediaFilename = resolveEmbed(embed);
        if (!mediaFilename) continue;
        const url = `/uploads/${jobId}/${mediaFilename}`;
        const cell = (col !== null && row !== null) ? colRowToA1(col, row) : null;
        images.push({ filename: mediaFilename, sheet: sheetName, cell, url });
      }
    }
  }

  // fallback: if any media not mapped, add them without sheet/cell
  for (const fname of Object.keys(mediaMap)) {
    if (!images.find(i => i.filename === fname)) {
      images.push({ filename: fname, sheet: null, cell: null, url: `/uploads/${jobId}/${fname}` });
    }
  }

  return { jobId, sheets, images };
}

module.exports = { processXlsxBuffer };
