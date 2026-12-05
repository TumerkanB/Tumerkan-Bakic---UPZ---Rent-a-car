import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env } from '../../config/env.js';

export type UploadFolder = 'images' | 'logos' | 'flags' | 'users';

let cachedR2Client: S3Client | null = null;

function getR2Client(): S3Client {
  if (!cachedR2Client) {
    cachedR2Client = new S3Client({
      region: 'auto',
      endpoint: env.storage.r2.endpoint,
      credentials: {
        accessKeyId: env.storage.r2.accessKeyId,
        secretAccessKey: env.storage.r2.secretAccessKey,
      },
    });
  }
  return cachedR2Client;
}

export async function saveMediaFile(params: {
  folder: UploadFolder;
  ext: string;
  contentType: string;
  buffer: Buffer;
}): Promise<{ storage: 'local' | 'r2'; key: string; path: string; url: string }> {
  const filename = `${crypto.randomUUID()}${params.ext}`;
  const key = `${params.folder}/${filename}`;

  if (env.storage.driver === 'r2') {
    const client = getR2Client();
    await client.send(
      new PutObjectCommand({
        Bucket: env.storage.r2.bucket,
        Key: key,
        Body: params.buffer,
        ContentType: params.contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );

    return {
      storage: 'r2',
      key,
      path: key,
      url: `${env.storage.r2.publicUrl}/${key}`,
    };
  }

  const targetDir = path.resolve(env.uploadDir, params.folder);
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, filename), params.buffer);
  const relativePath = `/uploads/${key}`;

  return {
    storage: 'local',
    key,
    path: relativePath,
    url: `${env.publicBaseUrl}${relativePath}`,
  };
}
