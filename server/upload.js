const express = require('express');
const multer = require('multer');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs').promises;
const { processXlsxBuffer } = require('./processXlsx');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// servir uploads e public estáticos
const publicRoot = path.join(__dirname, '..', 'public');
const uploadsRoot = path.join(publicRoot, 'uploads');
const documentsRoot = path.join(publicRoot, 'documents');

// Criar pastas se não existirem
(async () => {
  try {
    await fs.mkdir(uploadsRoot, { recursive: true });
    await fs.mkdir(documentsRoot, { recursive: true });
  } catch (e) {
    console.warn('Erro ao criar pastas:', e.message);
  }
})();

app.use(express.static(publicRoot));
app.use('/uploads', express.static(uploadsRoot));
app.use('/documents', express.static(documentsRoot));

const storage = multer.memoryStorage();
const upload = multer({ storage, limits: { fileSize: 500 * 1024 * 1024 } }); // 500MB cap

app.post('/api/upload-xlsx', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Arquivo não enviado' });
    const jobId = uuidv4();
    const outDir = path.join(uploadsRoot, jobId);
    const result = await processXlsxBuffer(req.file.buffer, outDir, jobId);

    // Salvar XLSX em /documents para OnlyOffice visualizar
    const docName = req.file.originalname || `document-${Date.now()}.xlsx`;
    const docPath = path.join(documentsRoot, `${jobId}-${docName}`);
    await fs.writeFile(docPath, req.file.buffer);
    result.documentUrl = `/documents/${path.basename(docPath)}`;

    // opcional: incluir imagens inline no JSON se ?inline=true
    const inline = (req.query.inline === 'true' || req.query.inline === '1');
    if (inline) {
      // attach dataUrl to each image entry when possible
      for (const img of result.images) {
        try {
          const filePath = path.join(outDir, img.filename);
          const data = await fs.readFile(filePath);
          const ext = path.extname(img.filename).toLowerCase();
          const mime = ext === '.png' ? 'image/png' : (ext === '.jpg' || ext === '.jpeg') ? 'image/jpeg' : (ext === '.gif' ? 'image/gif' : 'application/octet-stream');
          img.dataUrl = `data:${mime};base64,${data.toString('base64')}`;
        } catch (e) {
          // ignore read errors
        }
      }
    }

    return res.json(result);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message || 'Erro interno' });
  }
});

// health
app.get('/health', (req, res) => res.json({ ok: true }));

const port = process.env.PORT || 4000;
const server = app.listen(port, () => console.log(`Server listening on ${port}`));
// aumentar timeout para uploads/processamento pesado (10 min)
server.setTimeout(10 * 60 * 1000);
