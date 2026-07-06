"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const multer_1 = __importDefault(require("multer"));
const cors_1 = __importDefault(require("cors"));
const uuid_1 = require("uuid");
const path_1 = __importDefault(require("path"));
const promises_1 = __importDefault(require("fs/promises"));
const bullmq_1 = require("bullmq");
const ioredis_1 = __importDefault(require("ioredis"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const app = (0, express_1.default)();
app.use((0, cors_1.default)());
app.use(express_1.default.json({ limit: '10mb' }));
const uploadsRoot = path_1.default.join(__dirname, '..', 'public', 'uploads');
await promises_1.default.mkdir(path_1.default.join(uploadsRoot, 'incoming'), { recursive: true }).catch(() => { });
await promises_1.default.mkdir(path_1.default.join(uploadsRoot, 'results'), { recursive: true }).catch(() => { });
await promises_1.default.mkdir(path_1.default.join(uploadsRoot, 'extracted'), { recursive: true }).catch(() => { });
app.use('/uploads', express_1.default.static(uploadsRoot));
const storage = multer_1.default.memoryStorage();
const upload = (0, multer_1.default)({ storage, limits: { fileSize: 500 * 1024 * 1024 } });
// BullMQ queue setup
const connection = new ioredis_1.default(process.env.REDIS_URL || 'redis://127.0.0.1:6379');
const queue = new bullmq_1.Queue('xlsx-jobs', { connection });
app.post('/api/upload-xlsx', upload.single('file'), async (req, res) => {
    try {
        if (!req.file)
            return res.status(400).json({ error: 'Arquivo não enviado' });
        const jobId = (0, uuid_1.v4)();
        const incomingPath = path_1.default.join(uploadsRoot, 'incoming', `${jobId}.xlsx`);
        await promises_1.default.writeFile(incomingPath, req.file.buffer);
        await queue.add('process', { filePath: incomingPath, jobId }, { removeOnComplete: true, removeOnFail: false });
        return res.json({ jobId, statusUrl: `/api/job/${jobId}` });
    }
    catch (err) {
        console.error(err);
        return res.status(500).json({ error: err.message || 'Erro interno' });
    }
});
// job status endpoint (reads results file when ready)
app.get('/api/job/:id', async (req, res) => {
    const id = req.params.id;
    const resultPath = path_1.default.join(uploadsRoot, 'results', `${id}.json`);
    try {
        const data = await promises_1.default.readFile(resultPath, 'utf-8');
        return res.json(JSON.parse(data));
    }
    catch (e) {
        return res.status(202).json({ status: 'processing' });
    }
});
app.get('/health', (req, res) => res.json({ ok: true }));
const port = process.env.PORT || 4000;
const server = app.listen(port, () => console.log(`Dev server listening on ${port}`));
server.setTimeout(10 * 60 * 1000);
