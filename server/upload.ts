import express from 'express';
import multer from 'multer';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import fs from 'fs/promises';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const uploadsRoot = path.join(__dirname, '..', 'public', 'uploads');
await fs.mkdir(path.join(uploadsRoot, 'incoming'), { recursive: true }).catch(()=>{});
await fs.mkdir(path.join(uploadsRoot, 'results'), { recursive: true }).catch(()=>{});
await fs.mkdir(path.join(uploadsRoot, 'extracted'), { recursive: true }).catch(()=>{});
app.use('/uploads', express.static(uploadsRoot));

const storage = multer.memoryStorage();
const upload = multer({ storage, limits: { fileSize: 500 * 1024 * 1024 } });

// BullMQ queue setup
const connection = new IORedis(process.env.REDIS_URL || 'redis://127.0.0.1:6379');
const queue = new Queue('xlsx-jobs', { connection });

app.post('/api/upload-xlsx', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Arquivo não enviado' });
    const jobId = uuidv4();
    const incomingPath = path.join(uploadsRoot, 'incoming', `${jobId}.xlsx`);
    await fs.writeFile(incomingPath, req.file.buffer);

    await queue.add('process', { filePath: incomingPath, jobId }, { removeOnComplete: true, removeOnFail: false });

    return res.json({ jobId, statusUrl: `/api/job/${jobId}` });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ error: err.message || 'Erro interno' });
  }
});

// job status endpoint (reads results file when ready)
app.get('/api/job/:id', async (req, res) => {
  const id = req.params.id;
  const resultPath = path.join(uploadsRoot, 'results', `${id}.json`);
  try {
    const data = await fs.readFile(resultPath, 'utf-8');
    return res.json(JSON.parse(data));
  } catch (e) {
    return res.status(202).json({ status: 'processing' });
  }
});

app.get('/health', (req, res) => res.json({ ok: true }));

const port = process.env.PORT || 4000;
const server = app.listen(port, () => console.log(`Dev server listening on ${port}`));
server.setTimeout(10 * 60 * 1000);
