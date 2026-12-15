import {
  SQSClient,
  SendMessageCommand,
  ReceiveMessageCommand,
  DeleteMessageCommand,
} from '@aws-sdk/client-sqs';
import { database } from '@aurex/db';
import { assertRuntime } from '@aurex/domain';
import { claimEvents, processEvent } from './jobs.ts';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
assertRuntime(process.env);
const db = database();
const sqs = new SQSClient({ region: process.env.AWS_REGION });
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    stopping = true;
  });
console.log('AUREX worker started.');
let lastMaintenance = 0;
while (!stopping) {
  try {
    for (const event of await claimEvents()) {
      try {
        if (process.env.QUEUE_MODE === 'sqs')
          await sqs.send(
            new SendMessageCommand({
              QueueUrl: process.env.SQS_QUEUE_URL!,
              MessageBody: JSON.stringify(event),
            }),
          );
        else await processEvent(event);
        await db.outboxEvent.update({
          where: { id: event.id },
          data: { processedAt: new Date(), lastError: null },
        });
      } catch {
        await db.outboxEvent.update({
          where: { id: event.id },
          data: {
            availableAt: new Date(Date.now() + Math.min(300_000, 1000 * 2 ** event.attempts)),
            lastError: 'HANDLER_FAILED',
          },
        });
        console.warn(
          JSON.stringify({
            eventId: event.id,
            attempt: event.attempts,
            status: event.attempts >= 5 ? 'dead-letter' : 'retry',
          }),
        );
      }
    }
    if (process.env.QUEUE_MODE === 'sqs') {
      const response = await sqs.send(
        new ReceiveMessageCommand({
          QueueUrl: process.env.SQS_QUEUE_URL!,
          MaxNumberOfMessages: 5,
          WaitTimeSeconds: 2,
          VisibilityTimeout: 60,
        }),
      );
      for (const message of response.Messages ?? []) {
        try {
          await processEvent(JSON.parse(message.Body!));
          await sqs.send(
            new DeleteMessageCommand({
              QueueUrl: process.env.SQS_QUEUE_URL!,
              ReceiptHandle: message.ReceiptHandle!,
            }),
          );
        } catch {
          console.warn(JSON.stringify({ status: 'sqs-retry', messageId: message.MessageId }));
        }
      }
    }
    if (Date.now() - lastMaintenance > 60_000) {
      await db.webSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
      lastMaintenance = Date.now();
    }
    if (process.env.DEPLOYMENT_PROFILE === 'single-node')
      await writeFile(
        resolve(process.env.DATA_DIR!, 'worker-health.json'),
        JSON.stringify({ timestamp: Date.now() }),
      );
  } catch {
    console.error(
      JSON.stringify({ level: 'error', service: 'worker', code: 'WORKER_LOOP_FAILED' }),
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
await db.$disconnect();
