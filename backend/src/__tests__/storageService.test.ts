import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { env } from '../config/env.js';
import { saveMediaFile } from '../modules/uploads/storage.service.js';

test('saveMediaFile generates valid UUID path and stores content on active driver', async () => {
  const sample = Buffer.from('test-payload-bytes');
  if (env.storage.driver === 'local') {
    const saved = await saveMediaFile({
      folder: 'images',
      ext: '.png',
      contentType: 'image/png',
      buffer: sample,
    });
    assert.equal(saved.storage, 'local');
    assert.match(saved.key, /^images\/[0-9a-f-]+\.png$/);
    const fullPath = path.resolve(env.uploadDir, saved.key);
    const disk = await fs.readFile(fullPath);
    assert.deepEqual(disk, sample);
    await fs.unlink(fullPath);
  } else {
    assert.equal(env.storage.driver, 'r2');
    assert.ok(env.storage.r2.publicUrl.startsWith('https://'));
  }
});
