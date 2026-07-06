import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import fs from 'fs/promises';
import path from 'path';

const REGION = process.env.AWS_REGION;
const BUCKET = process.env.AWS_S3_BUCKET;

let s3Client: S3Client | null = null;
if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && REGION && BUCKET) {
  s3Client = new S3Client({ region: REGION });
}

export async function uploadFileToS3(localPath: string, key: string) {
  if (!s3Client) throw new Error('S3 not configured');
  const body = await fs.readFile(localPath);
  const cmd = new PutObjectCommand({ Bucket: BUCKET!, Key: key, Body: body });
  await s3Client.send(cmd);
  return `s3://${BUCKET}/${key}`;
}

export function isS3Enabled() { return !!s3Client; }
