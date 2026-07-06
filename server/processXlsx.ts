import JSZip from 'jszip';
import XLSX from 'xlsx';
import fs from 'fs/promises';
import path from 'path';
import { XMLParser } from 'fast-xml-parser';

export async function ensureDir(dir: string) { await fs.mkdir(dir, { recursive: true }); }

function colRowToA1(col: number, row: number) {
  const toLetters = (n: number) => {
    let s = '';
    n += 1;
    while (n > 0) {
      const mod = (n - 1) % 26;
      s = String.fromCharCode(65 + mod) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  };
  return `${toLetters(col)}${row + 1}`;
}

export async function processXlsxFile(filePath: string, outDir: string, jobId: string) {
  await ensureDir(outDir);
  const buf = await fs.readFile(filePath);
  const zip = await JSZip.loadAsync(buf as Buffer);

  // extract media
  const mediaFolder = 'xl/media/';
  const mediaFiles = Object.keys(zip.files).filter(f => f.startsWith(mediaFolder));
  const mediaMap: Record<string, { filename: string; outPath: string }> = {};
  for (const f of mediaFiles) {
    const file = zip.files[f];
    const data = await file.async('nodebuffer');
    const filename = path.basename(f);
    const outPath = path.join(outDir, filename);
    await fs.writeFile(outPath, data);
    mediaMap[filename] = { filename, outPath };
  }

  // read sheets
  const workbook = XLSX.read(buf as Buffer, { type: 'buffer' });
  const sheets: Record<string, any[]> = {};
  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    const json = XLSX.utils.sheet_to_json(ws, { defval: null });
    sheets[sheetName] = json;
  }

  // parse drawings
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
  const images: Array<{ filename: string; sheet: string | null; cell: string | null; url?: string }> = [];

  const sheetFiles = Object.keys(zip.files)
    .filter(p => p.startsWith('xl/worksheets/sheet') && p.endsWith('.xml'))
    .sort((a, b) => parseInt(a.match(/sheet(\d+)\.xml$/i)?.[1]||'0') - parseInt(b.match(/sheet(\d+)\.xml$/i)?.[1]||'0'));

  for (let i = 0; i < sheetFiles.length; i++) {
    const sheetFile = sheetFiles[i];
    const sheetName = workbook.SheetNames[i] || `Sheet${i+1}`;
    if (!zip.files[sheetFile]) continue;
    const relsPath = sheetFile.replace('xl/worksheets/', 'xl/worksheets/_rels/') + '.rels';
    if (!zip.files[relsPath]) continue;
    const relsXml = await zip.files[relsPath].async('text');
    const relsObj = parser.parse(relsXml);
    const relationships = relsObj.Relationships && relsObj.Relationships.Relationship ? relsObj.Relationships.Relationship : [];
    const relArray = Array.isArray(relationships) ? relationships : [relationships];
    const drawingRel = relArray.find((r:any) => r['@_Type'] && (r['@_Type'] as string).includes('/drawing'));
    if (!drawingRel) continue;
    let drawingTarget = drawingRel['@_Target'] as string;
    drawingTarget = drawingTarget.replace(/^\.\.(?:\/|\\)/, '');
    const drawingPath = 'xl/' + drawingTarget;
    if (!zip.files[drawingPath]) continue;
    const drawingXml = await zip.files[drawingPath].async('text');
    const drawingObj = parser.parse(drawingXml);
    const drawingRelsPath = drawingPath.replace('xl/drawings/', 'xl/drawings/_rels/') + '.rels';
    const drawingRelsObj = zip.files[drawingRelsPath] ? parser.parse(await zip.files[drawingRelsPath].async('text')) : null;
    let drawingRels: any[] = [];
    if (drawingRelsObj && drawingRelsObj.Relationships && drawingRelsObj.Relationships.Relationship) {
      drawingRels = Array.isArray(drawingRelsObj.Relationships.Relationship) ? drawingRelsObj.Relationships.Relationship : [drawingRelsObj.Relationships.Relationship];
    }
    const resolveEmbed = (rId: string) => {
      const rel = drawingRels.find(rr => rr['@_Id'] === rId);
      if (!rel) return null;
      return path.basename(rel['@_Target']);
    };

    const wsDr = drawingObj['xdr:wsDr'] || drawingObj['wsDr'] || drawingObj;
    const anchorsRaw: any[] = [];
    if (wsDr) {
      if (wsDr['xdr:twoCellAnchor']) anchorsRaw.push(wsDr['xdr:twoCellAnchor']);
      if (wsDr['xdr:oneCellAnchor']) anchorsRaw.push(wsDr['xdr:oneCellAnchor']);
    }
    const anchors: any[] = [];
    for (const a of anchorsRaw) { if (Array.isArray(a)) anchors.push(...a); else anchors.push(a); }
    for (const anchor of anchors) {
      const from = anchor['xdr:from'] || anchor['from'];
      let col: number | null = null, row: number | null = null;
      if (from) {
        const colVal = from['xdr:col'] ?? from['col'];
        const rowVal = from['xdr:row'] ?? from['row'];
        col = parseInt(colVal ?? '0', 10);
        row = parseInt(rowVal ?? '0', 10);
      }
      const pic = anchor['xdr:pic'] || anchor['pic'];
      if (!pic) continue;
      const blipFill = pic['xdr:blipFill'] || pic['blipFill'];
      const aBlip = blipFill && (blipFill['a:blip'] || blipFill['blip']);
      const embed = aBlip && (aBlip['@_r:embed'] || aBlip['@_embed'] || aBlip['@_rId']);
      if (!embed) continue;
      const mediaFilename = resolveEmbed(embed as string);
      if (!mediaFilename) continue;
      const url = `/uploads/${jobId}/${mediaFilename}`;
      const cell = (col !== null && row !== null) ? colRowToA1(col, row) : null;
      images.push({ filename: mediaFilename, sheet: sheetName, cell, url });
    }
  }

  // fallback add unmapped medias
  for (const fname of Object.keys(mediaMap)) {
    if (!images.find(i => i.filename === fname)) images.push({ filename: fname, sheet: null, cell: null, url: `/uploads/${jobId}/${fname}` });
  }

  return { jobId, sheets, images };
}
