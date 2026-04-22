import { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { pipeline } from 'stream/promises';
import { createWriteStream, createReadStream, mkdirSync, unlinkSync, existsSync, readFileSync } from 'fs';
import { resolve, extname, dirname } from 'path';
import { randomUUID } from 'crypto';
import { db } from '../db/index.js';
import { media } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { config } from '../config.js';
import { authGuard } from '../middleware/auth.js';
import { watermarkImage, watermarkVideo } from '../services/watermark.js';

const IMAGE_TYPES = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const VIDEO_TYPES = ['.mp4', '.mov', '.avi', '.mkv', '.webm'];

export async function mediaRoutes(app: FastifyInstance) {
  await app.register(multipart, { limits: { fileSize: 500 * 1024 * 1024 } }); // 500MB

  app.addHook('onRequest', authGuard);

  app.post('/api/media/upload', async (request, reply) => {
    const file = await request.file();
    if (!file) {
      return reply.status(400).send({ error: 'No file provided' });
    }

    const ext = extname(file.filename).toLowerCase();
    const isImage = IMAGE_TYPES.includes(ext);
    const isVideo = VIDEO_TYPES.includes(ext);

    if (!isImage && !isVideo) {
      return reply.status(400).send({ error: 'Unsupported file type' });
    }

    const id = randomUUID();
    const originalDir = resolve(config.paths.uploads, 'original');
    const watermarkedDir = resolve(config.paths.uploads, 'watermarked');
    mkdirSync(originalDir, { recursive: true });
    mkdirSync(watermarkedDir, { recursive: true });

    const originalPath = resolve(originalDir, `${id}${ext}`);
    const watermarkedPath = resolve(watermarkedDir, `${id}${ext}`);

    // Save original file
    await pipeline(file.file, createWriteStream(originalPath));

    // Insert media record
    const record = await db.insert(media).values({
      originalPath,
      watermarkedPath,
      mediaType: isImage ? 'image' : 'video',
      mimeType: file.mimetype,
      processingStatus: 'processing',
    }).returning().get();

    // Process watermark async
    processWatermark(record.id, originalPath, watermarkedPath, isImage);

    return {
      id: record.id,
      mediaType: isImage ? 'image' : 'video',
      processingStatus: 'processing',
    };
  });

  app.get('/api/media/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const record = await db.select().from(media).where(eq(media.id, parseInt(id))).get();
    if (!record) return reply.status(404).send({ error: 'Media not found' });
    return record;
  });

  app.get('/api/media/:id/file/:type', async (request, reply) => {
    const { id, type } = request.params as { id: string; type: 'original' | 'watermarked' };
    const record = await db.select().from(media).where(eq(media.id, parseInt(id))).get();
    if (!record) return reply.status(404).send({ error: 'Media not found' });

    const filePath = type === 'watermarked' && record.watermarkedPath
      ? record.watermarkedPath
      : record.originalPath;

    if (!existsSync(filePath)) {
      return reply.status(404).send({ error: 'File not found' });
    }

    return reply.type(record.mimeType).send(createReadStream(filePath));
  });

  app.delete('/api/media/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const record = await db.select().from(media).where(eq(media.id, parseInt(id))).get();
    if (!record) return reply.status(404).send({ error: 'Media not found' });

    try { if (existsSync(record.originalPath)) unlinkSync(record.originalPath); } catch {}
    try { if (record.watermarkedPath && existsSync(record.watermarkedPath)) unlinkSync(record.watermarkedPath); } catch {}

    await db.delete(media).where(eq(media.id, parseInt(id))).run();
    return { success: true };
  });

  // GET /api/settings/logo - returns current logo info
  app.get('/api/settings/logo', async (request, reply) => {
    const logoPath = config.paths.watermark;
    if (!existsSync(logoPath)) {
      return { hasLogo: false };
    }
    return { hasLogo: true };
  });

  // GET /api/settings/logo/file - serve the logo file
  app.get('/api/settings/logo/file', async (request, reply) => {
    const logoPath = config.paths.watermark;
    if (!existsSync(logoPath)) {
      return reply.status(404).send({ error: 'No logo uploaded' });
    }
    return reply.type('image/png').send(createReadStream(logoPath));
  });

  // POST /api/settings/logo - upload new logo
  app.post('/api/settings/logo', async (request, reply) => {
    const file = await request.file();
    if (!file) {
      return reply.status(400).send({ error: 'No file provided' });
    }

    const ext = extname(file.filename).toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      return reply.status(400).send({ error: 'Logo must be an image (PNG, JPG, WEBP)' });
    }

    // Save as logo.png in watermark dir
    const logoDir = dirname(config.paths.watermark);
    mkdirSync(logoDir, { recursive: true });

    // Convert to PNG and save
    const chunks: Buffer[] = [];
    for await (const chunk of file.file) {
      chunks.push(chunk);
    }
    const buffer = Buffer.concat(chunks);

    // Use sharp to convert to PNG
    const sharp = (await import('sharp')).default;
    await sharp(buffer).png().toFile(config.paths.watermark);

    return { success: true, message: 'Logo updated' };
  });

  // DELETE /api/settings/logo - remove logo
  app.delete('/api/settings/logo', async (request, reply) => {
    const logoPath = config.paths.watermark;
    if (existsSync(logoPath)) {
      unlinkSync(logoPath);
    }
    return { success: true };
  });
}

async function processWatermark(mediaId: number, originalPath: string, watermarkedPath: string, isImage: boolean) {
  try {
    if (isImage) {
      await watermarkImage(originalPath, watermarkedPath);
    } else {
      await watermarkVideo(originalPath, watermarkedPath);
    }
    await db.update(media).set({ processingStatus: 'done' }).where(eq(media.id, mediaId)).run();
  } catch (err) {
    console.error('Watermark processing failed:', err);
    await db.update(media).set({ processingStatus: 'failed' }).where(eq(media.id, mediaId)).run();
  }
}
