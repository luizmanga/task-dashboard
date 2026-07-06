"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.uploadFileToS3 = uploadFileToS3;
exports.isS3Enabled = isS3Enabled;
const client_s3_1 = require("@aws-sdk/client-s3");
const promises_1 = __importDefault(require("fs/promises"));
const REGION = process.env.AWS_REGION;
const BUCKET = process.env.AWS_S3_BUCKET;
let s3Client = null;
if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && REGION && BUCKET) {
    s3Client = new client_s3_1.S3Client({ region: REGION });
}
async function uploadFileToS3(localPath, key) {
    if (!s3Client)
        throw new Error('S3 not configured');
    const body = await promises_1.default.readFile(localPath);
    const cmd = new client_s3_1.PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body });
    await s3Client.send(cmd);
    return `s3://${BUCKET}/${key}`;
}
function isS3Enabled() { return !!s3Client; }
