"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureDir = ensureDir;
exports.processXlsxFile = processXlsxFile;
const jszip_1 = __importDefault(require("jszip"));
const xlsx_1 = __importDefault(require("xlsx"));
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
const fast_xml_parser_1 = require("fast-xml-parser");
async function ensureDir(dir) { await promises_1.default.mkdir(dir, { recursive: true }); }
function colRowToA1(col, row) {
    const toLetters = (n) => {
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
async function processXlsxFile(filePath, outDir, jobId) {
    await ensureDir(outDir);
    const buf = await promises_1.default.readFile(filePath);
    const zip = await jszip_1.default.loadAsync(buf);
    // extract media
    const mediaFolder = 'xl/media/';
    const mediaFiles = Object.keys(zip.files).filter(f => f.startsWith(mediaFolder));
    const mediaMap = {};
    for (const f of mediaFiles) {
        const file = zip.files[f];
        const data = await file.async('nodebuffer');
        const filename = path_1.default.basename(f);
        const outPath = path_1.default.join(outDir, filename);
        await promises_1.default.writeFile(outPath, data);
        mediaMap[filename] = { filename, outPath };
    }
    // read sheets
    const workbook = xlsx_1.default.read(buf, { type: 'buffer' });
    const sheets = {};
    for (const sheetName of workbook.SheetNames) {
        const ws = workbook.Sheets[sheetName];
        const json = xlsx_1.default.utils.sheet_to_json(ws, { defval: null });
        sheets[sheetName] = json;
    }
    // parse drawings
    const parser = new fast_xml_parser_1.XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
    const images = [];
    const sheetFiles = Object.keys(zip.files)
        .filter(p => p.startsWith('xl/worksheets/sheet') && p.endsWith('.xml'))
        .sort((a, b) => parseInt(a.match(/sheet(\d+)\.xml$/i)?.[1] || '0') - parseInt(b.match(/sheet(\d+)\.xml$/i)?.[1] || '0'));
    for (let i = 0; i < sheetFiles.length; i++) {
        const sheetFile = sheetFiles[i];
        const sheetName = workbook.SheetNames[i] || `Sheet${i + 1}`;
        if (!zip.files[sheetFile])
            continue;
        const relsPath = sheetFile.replace('xl/worksheets/', 'xl/worksheets/_rels/') + '.rels';
        if (!zip.files[relsPath])
            continue;
        const relsXml = await zip.files[relsPath].async('text');
        const relsObj = parser.parse(relsXml);
        const relationships = relsObj.Relationships && relsObj.Relationships.Relationship ? relsObj.Relationships.Relationship : [];
        const relArray = Array.isArray(relationships) ? relationships : [relationships];
        const drawingRel = relArray.find((r) => r['@_Type'] && r['@_Type'].includes('/drawing'));
        if (!drawingRel)
            continue;
        let drawingTarget = drawingRel['@_Target'];
        drawingTarget = drawingTarget.replace(/^\.\.(?:\/|\\)/, '');
        const drawingPath = 'xl/' + drawingTarget;
        if (!zip.files[drawingPath])
            continue;
        const drawingXml = await zip.files[drawingPath].async('text');
        const drawingObj = parser.parse(drawingXml);
        const drawingRelsPath = drawingPath.replace('xl/drawings/', 'xl/drawings/_rels/') + '.rels';
        const drawingRelsObj = zip.files[drawingRelsPath] ? parser.parse(await zip.files[drawingRelsPath].async('text')) : null;
        let drawingRels = [];
        if (drawingRelsObj && drawingRelsObj.Relationships && drawingRelsObj.Relationships.Relationship) {
            drawingRels = Array.isArray(drawingRelsObj.Relationships.Relationship) ? drawingRelsObj.Relationships.Relationship : [drawingRelsObj.Relationships.Relationship];
        }
        const resolveEmbed = (rId) => {
            const rel = drawingRels.find(rr => rr['@_Id'] === rId);
            if (!rel)
                return null;
            return path_1.default.basename(rel['@_Target']);
        };
        const wsDr = drawingObj['xdr:wsDr'] || drawingObj['wsDr'] || drawingObj;
        const anchorsRaw = [];
        if (wsDr) {
            if (wsDr['xdr:twoCellAnchor'])
                anchorsRaw.push(wsDr['xdr:twoCellAnchor']);
            if (wsDr['xdr:oneCellAnchor'])
                anchorsRaw.push(wsDr['xdr:oneCellAnchor']);
        }
        const anchors = [];
        for (const a of anchorsRaw) {
            if (Array.isArray(a))
                anchors.push(...a);
            else
                anchors.push(a);
        }
        for (const anchor of anchors) {
            const from = anchor['xdr:from'] || anchor['from'];
            let col = null, row = null;
            if (from) {
                const colVal = from['xdr:col'] ?? from['col'];
                const rowVal = from['xdr:row'] ?? from['row'];
                col = parseInt(colVal ?? '0', 10);
                row = parseInt(rowVal ?? '0', 10);
            }
            const pic = anchor['xdr:pic'] || anchor['pic'];
            if (!pic)
                continue;
            const blipFill = pic['xdr:blipFill'] || pic['blipFill'];
            const aBlip = blipFill && (blipFill['a:blip'] || blipFill['blip']);
            const embed = aBlip && (aBlip['@_r:embed'] || aBlip['@_embed'] || aBlip['@_rId']);
            if (!embed)
                continue;
            const mediaFilename = resolveEmbed(embed);
            if (!mediaFilename)
                continue;
            const url = `/uploads/${jobId}/${mediaFilename}`;
            const cell = (col !== null && row !== null) ? colRowToA1(col, row) : null;
            images.push({ filename: mediaFilename, sheet: sheetName, cell, url });
        }
    }
    // fallback add unmapped medias
    for (const fname of Object.keys(mediaMap)) {
        if (!images.find(i => i.filename === fname))
            images.push({ filename: fname, sheet: null, cell: null, url: `/uploads/${jobId}/${fname}` });
    }
    return { jobId, sheets, images };
}
