"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const bullmq_1 = require("bullmq");
const ioredis_1 = __importDefault(require("ioredis"));
const path_1 = __importDefault(require("path"));
const promises_1 = __importDefault(require("fs/promises"));
const dotenv_1 = __importDefault(require("dotenv"));
const processXlsx_1 = require("./processXlsx");
const s3_1 = require("./s3");
dotenv_1.default.config();
const connection = new ioredis_1.default(process.env.REDIS_URL || 'redis://127.0.0.1:6379');
const uploadsRoot = path_1.default.join(__dirname, '..', 'public', 'uploads');
const worker = new bullmq_1.Worker('xlsx-jobs', async (job) => {
    const { filePath, jobId } = job.data;
    const outDir = path_1.default.join(uploadsRoot, 'extracted', jobId);
    await promises_1.default.mkdir(outDir, { recursive: true });
    const result = await (0, processXlsx_1.processXlsxFile)(filePath, outDir, jobId);
    // if S3 enabled, upload extracted images and replace urls
    if ((0, s3_1.isS3Enabled)()) {
        for (const img of result.images) {
            try {
                const localPath = path_1.default.join(outDir, img.filename);
                const s3key = `xlsx/${jobId}/${img.filename}`;
                await (0, s3_1.uploadFileToS3)(localPath, s3key);
                img.url = `https://${process.env.AWS_S3_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${s3key}`;
            }
            catch (e) {
                console.warn('S3 upload failed', e);
            }
        }
    }
    // save result json
    const resultPath = path_1.default.join(uploadsRoot, 'results', `${jobId}.json`);
    await promises_1.default.writeFile(resultPath, JSON.stringify(result, null, 2));
    // optionally: clean incoming file to save disk
    try {
        await promises_1.default.unlink(filePath);
    }
    catch (e) { }
    return result;
}, { connection });
worker.on('completed', job => console.log('Job completed', job.id));
worker.on('failed', (job, err) => console.error('Job failed', job?.id, err));
console.log('Worker started');
