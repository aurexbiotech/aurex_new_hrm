import {
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  Headers,
  Inject,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import type {} from 'multer';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { resolve, basename } from 'node:path';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { database } from '@aurex/db';
import { z } from 'zod';
import { Permit } from './auth.ts';
import { Mutations, parse, type AuthRequest } from './core.ts';
const allowed = ['application/pdf', 'image/png', 'image/jpeg'];
function detectedMime(data: Buffer) {
  if (data.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  if (data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return 'image/png';
  if (data[0] === 255 && data[1] === 216 && data[2] === 255) return 'image/jpeg';
  return null;
}
@Controller('documents')
export class DocumentsController {
  constructor(@Inject(Mutations) private mutations: Mutations) {}
  @Get() @Permit('documents.read') list(@Req() req: AuthRequest) {
    return database().document.findMany({
      where: { orgId: req.actor.orgId, ownerId: req.actor.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        filename: true,
        size: true,
        status: true,
        createdAt: true,
        scanError: true,
      },
    });
  }
  @Post()
  @Permit('documents.write')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } }),
  )
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Headers('idempotency-key') key: string,
    @Req() req: AuthRequest,
  ) {
    if (process.env.UPLOADS_ENABLED === 'false')
      throw new ConflictException(
        'Document uploads are unavailable until file scanning is configured.',
      );
    if (!file || !allowed.includes(file.mimetype) || detectedMime(file.buffer) !== file.mimetype)
      throw new BadRequestException('Upload a valid PDF, PNG or JPEG, at most 5 MB.');
    const objectKey = randomUUID();
    const filename = basename(file.originalname)
      .replace(/[\r\n\x00]/g, '')
      .slice(0, 180);
    const local = process.env.STORAGE_MODE !== 's3';
    const path = resolve(process.env.DATA_DIR ?? '.data', 'quarantine', objectKey);
    const s3 = new S3Client({ region: process.env.AWS_REGION });
    if (local) {
      await mkdir(resolve(path, '..'), { recursive: true });
      await writeFile(path, file.buffer, { flag: 'wx' });
    } else
      await s3.send(
        new PutObjectCommand({
          Bucket: process.env.S3_QUARANTINE_BUCKET!,
          Key: objectKey,
          Body: file.buffer,
          ContentType: file.mimetype,
          ServerSideEncryption: 'aws:kms',
        }),
      );
    try {
      const result = (await this.mutations.run(
        req.actor,
        key,
        'documents.uploaded',
        {
          filename,
          mime: file.mimetype,
          size: file.size,
          hash: await import('node:crypto').then((x) =>
            x.createHash('sha256').update(file.buffer).digest('hex'),
          ),
        },
        req.requestId,
        async (tx) => {
          const d = await tx.document.create({
            data: {
              orgId: req.actor.orgId,
              ownerId: req.actor.id,
              entityType: 'user',
              entityId: req.actor.id,
              filename,
              mime: file.mimetype,
              size: file.size,
              objectKey,
            },
          });
          return {
            response: { id: d.id, filename: d.filename, status: d.status, objectKey: d.objectKey },
            entityId: d.id,
            event: 'document.scan',
          };
        },
      )) as { objectKey?: string };
      // A successful idempotent replay must not leave its temporary object behind.
      if (result.objectKey !== objectKey) {
        if (local) await unlink(path);
        else
          await s3.send(
            new DeleteObjectCommand({ Bucket: process.env.S3_QUARANTINE_BUCKET!, Key: objectKey }),
          );
      }
      const { objectKey: _, ...publicResult } = result;
      return publicResult;
    } catch (error) {
      if (local) await unlink(path).catch(() => {});
      else
        await s3
          .send(
            new DeleteObjectCommand({ Bucket: process.env.S3_QUARANTINE_BUCKET!, Key: objectKey }),
          )
          .catch(() => {});
      throw error;
    }
  }
  @Get(':id/download') @Permit('documents.read') async download(
    @Param('id') id: string,
    @Req() req: AuthRequest,
    @Res() res: Response,
  ) {
    parse(z.uuid(), id);
    const file = await database().document.findFirst({
      where: { id, orgId: req.actor.orgId, ownerId: req.actor.id, status: 'CLEAN' },
    });
    if (!file) throw new NotFoundException('File is unavailable or has not passed scanning.');
    if (process.env.STORAGE_MODE === 's3') {
      const url = await getSignedUrl(
        new S3Client({ region: process.env.AWS_REGION }),
        new GetObjectCommand({
          Bucket: process.env.S3_CLEAN_BUCKET!,
          Key: file.objectKey,
          ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
        }),
        { expiresIn: 60 },
      );
      res.redirect(url);
      return;
    }
    res.setHeader('Content-Type', file.mime);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(await readFile(resolve(process.env.DATA_DIR ?? '.data', 'clean', file.objectKey)));
  }
}
