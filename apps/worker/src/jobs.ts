import { connect } from 'node:net';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { database, lock, Prisma } from '@aurex/db';

export async function scanBuffer(bytes: Buffer): Promise<'CLEAN' | 'REJECTED'> {
  return new Promise((resolveScan, reject) => {
    const socket = connect({
      host: process.env.CLAMAV_HOST ?? '127.0.0.1',
      port: Number(process.env.CLAMAV_PORT ?? 3310),
    });
    let response = '';
    let completed = false;
    socket.setTimeout(15_000, () => socket.destroy(new Error('SCANNER_TIMEOUT')));
    socket.on('error', () => reject(new Error('SCANNER_UNAVAILABLE')));
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      for (let offset = 0; offset < bytes.length; offset += 65536) {
        const chunk = bytes.subarray(offset, offset + 65536);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(chunk.length);
        socket.write(size);
        socket.write(chunk);
      }
      socket.write(Buffer.alloc(4));
    });
    socket.on('data', (chunk) => {
      response += chunk.toString();
      if (response.length > 4096) socket.destroy(new Error('SCANNER_PROTOCOL_ERROR'));
      if (response.includes('\0') || response.includes('\n')) {
        completed = true;
        socket.end();
        if (response.includes(' FOUND')) resolveScan('REJECTED');
        else if (response.includes(': OK')) resolveScan('CLEAN');
        else reject(new Error('SCANNER_ERROR'));
      }
    });
    socket.on('end', () => {
      if (!completed) reject(new Error('SCANNER_INCOMPLETE_RESPONSE'));
    });
  });
}
export async function processEvent(
  event: { id: string; orgId: string; type: string; payload: Prisma.JsonValue },
  scanner = scanBuffer,
) {
  const db = database();
  if (await db.processedEvent.findUnique({ where: { id: event.id } })) return;
  const payload = event.payload as { entityId?: string; action?: string };
  if (event.type === 'document.scan') {
    const file = await db.document.findFirst({
      where: { id: payload.entityId, orgId: event.orgId },
    });
    if (!file) throw new Error('DOCUMENT_MISSING');
    if (file.status !== 'CLEAN' && file.status !== 'REJECTED') {
      const local = process.env.STORAGE_MODE !== 's3';
      const s3 = new S3Client({ region: process.env.AWS_REGION });
      const object = local
        ? undefined
        : await s3.send(
            new GetObjectCommand({
              Bucket: process.env.S3_QUARANTINE_BUCKET!,
              Key: file.objectKey,
            }),
          );
      const bytes = local
        ? await readFile(resolve(process.env.DATA_DIR ?? '.data', 'quarantine', file.objectKey))
        : Buffer.from(await object!.Body!.transformToByteArray());
      let status: 'CLEAN' | 'REJECTED';
      try {
        status = await scanner(bytes);
      } catch (error) {
        await db.document.update({
          where: { id: file.id },
          data: {
            status: 'SCAN_FAILED',
            scanError: 'File scanning is unavailable. Download remains blocked.',
          },
        });
        throw error;
      }
      if (status === 'CLEAN') {
        if (local) {
          const directory = resolve(process.env.DATA_DIR ?? '.data', 'clean');
          await mkdir(directory, { recursive: true });
          await writeFile(resolve(directory, file.objectKey), bytes);
        } else
          await s3.send(
            new PutObjectCommand({
              Bucket: process.env.S3_CLEAN_BUCKET!,
              Key: file.objectKey,
              Body: bytes,
              ContentType: file.mime,
              ServerSideEncryption: 'aws:kms',
            }),
          );
      }
      await db.document.update({
        where: { id: file.id },
        data: {
          status,
          scanError: status === 'REJECTED' ? 'File rejected by malware scanner.' : null,
        },
      });
      if (local)
        await unlink(resolve(process.env.DATA_DIR ?? '.data', 'quarantine', file.objectKey)).catch(
          () => {},
        );
      else
        await s3.send(
          new DeleteObjectCommand({
            Bucket: process.env.S3_QUARANTINE_BUCKET!,
            Key: file.objectKey,
          }),
        );
    }
  }
  await db.$transaction(async (tx) => {
    await lock(tx, event.id);
    if (await tx.processedEvent.findUnique({ where: { id: event.id } })) return;
    await tx.notification.create({
      data: {
        orgId: event.orgId,
        eventId: event.id,
        message:
          event.type === 'document.scan'
            ? 'A document scan has finished.'
            : `Activity recorded: ${payload.action ?? event.type}`,
      },
    });
    await tx.processedEvent.create({ data: { id: event.id } });
  });
}
export async function claimEvents(limit = 5) {
  return database().$transaction(
    async (tx) => {
      const events = await tx.$queryRaw<
        { id: string; orgId: string; type: string; payload: Prisma.JsonValue; attempts: number }[]
      >`
    SELECT id,orgId,type,payload,attempts FROM OutboxEvent
    WHERE processedAt IS NULL AND availableAt<=NOW(3) AND attempts<5
    ORDER BY createdAt LIMIT ${limit} FOR UPDATE SKIP LOCKED`;
      if (events.length)
        await tx.outboxEvent.updateMany({
          where: { id: { in: events.map((event) => event.id) } },
          data: {
            attempts: { increment: 1 },
            availableAt: new Date(Date.now() + 300000),
          },
        });
      return events.map((event) => ({
        ...event,
        attempts: event.attempts + 1,
        payload: typeof event.payload === 'string' ? JSON.parse(event.payload) : event.payload,
      }));
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
}
