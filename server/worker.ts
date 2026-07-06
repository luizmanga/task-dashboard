import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import path from 'path';
import fs from 'fs/promises';
import dotenv from 'dotenv';
import { processXlsxFile } from './processXlsx';
import { isS3Enabled, uploadFileToS3 } from './s3';

dotenv.config();
const connection = new IORedis(process.env.REDIS_URL || 'redis://127.0.0.1:6379');
const uploadsRoot = path.join(__dirname, '..', 'public', 'uploads');

const worker = new Worker('xlsx-jobs', async job => {
  const { filePath, jobId } = job.data as { filePath: string; jobId: string };
  const outDir = path.join(uploadsRoot, 'extracted', jobId);
  await fs.mkdir(outDir, { recursive: true });

  const result = await processXlsxFile(filePath, outDir, jobId);

  // if S3 enabled, upload extracted images and replace urls
  if (isS3Enabled()) {
    for (const img of result.images) {
      try {
        const localPath = path.join(outDir, img.filename);
        const s3key = `xlsx/${jobId}/${img.filename}`;
        await uploadFileToS3(localPath, s3key);
        img.url = `https://${process.env.AWS_S3_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${s3key}`;
      } catch (e) { console.warn('S3 upload failed', e); }
    }
  }

  // save result json
  const resultPath = path.join(uploadsRoot, 'results', `${jobId}.json`);
  await fs.writeFile(resultPath, JSON.stringify(result, null, 2));

  // optionally: clean incoming file to save disk
  try { await fs.unlink(filePath); } catch(e) {}
  return result;
}, { connection });

worker.on('completed', job => console.log('Job completed', job.id));
worker.on('failed', (job, err) => console.error('Job failed', job?.id, err));

console.log('Worker started');
