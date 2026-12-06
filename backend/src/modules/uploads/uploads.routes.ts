import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { BadRequestError } from '../../errors/AppError.js';
import { authenticate } from '../../middleware/auth.js';
import { createUploadLimiter } from '../../middleware/rateLimit.js';
import { saveMediaFile, type UploadFolder } from './storage.service.js';

export const uploadsRouter = Router();
uploadsRouter.use(authenticate, createUploadLimiter(60));

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const IMAGE_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const VECTOR_OR_RASTER_MIME_EXT: Record<string, string> = {
  'image/svg+xml': '.svg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES },
});

function sanitizeSvg(svgContent: string): string {
  return svgContent
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

function createUploadHandler(
  folder: UploadFolder,
  mimeMap: Record<string, string>,
  invalidMessage: string,
) {
  return async (req: Request, res: Response) => {
    const file = req.file;
    if (!file) {
      throw new BadRequestError('No file uploaded');
    }
    const ext = mimeMap[file.mimetype];
    if (!ext) {
      throw new BadRequestError(invalidMessage);
    }
    const buffer =
      ext === '.svg'
        ? Buffer.from(sanitizeSvg(file.buffer.toString('utf8')), 'utf8')
        : file.buffer;

    const saved = await saveMediaFile({
      folder,
      ext,
      contentType: file.mimetype,
      buffer,
    });
    res.status(201).json(saved);
  };
}

uploadsRouter.post(
  '/image',
  memoryUpload.single('file'),
  createUploadHandler(
    'images',
    IMAGE_MIME_EXT,
    'Only jpg, png, and webp images are allowed (max 5 MB)',
  ),
);

uploadsRouter.post(
  '/logo',
  memoryUpload.single('file'),
  createUploadHandler(
    'logos',
    VECTOR_OR_RASTER_MIME_EXT,
    'Only svg, png, and webp logos are allowed (max 5 MB)',
  ),
);

uploadsRouter.post(
  '/flag',
  memoryUpload.single('file'),
  createUploadHandler(
    'flags',
    VECTOR_OR_RASTER_MIME_EXT,
    'Only svg, png, and webp flags are allowed (max 5 MB)',
  ),
);

uploadsRouter.post(
  '/user-pic',
  memoryUpload.single('file'),
  createUploadHandler(
    'users',
    IMAGE_MIME_EXT,
    'Only jpg, png, and webp user pictures are allowed (max 5 MB)',
  ),
);
