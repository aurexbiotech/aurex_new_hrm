import { database, lock, Prisma } from '@aurex/db';
import { assertRuntime } from '@aurex/domain';
import { claimEvents, processEvent } from './jobs.ts';

export async function runScheduledJobs() {
  assertRuntime(process.env);
  const db = database();
  const leased = await db.$transaction(
    async (tx) => {
      await lock(tx, 'hostinger:scheduled-jobs');
      const state = await tx.jobState.findUnique({ where: { id: 'scheduler' } });
      if (state?.leaseUntil && state.leaseUntil > new Date()) return false;
      await tx.jobState.upsert({
        where: { id: 'scheduler' },
        create: { id: 'scheduler', leaseUntil: new Date(Date.now() + 60000) },
        update: { leaseUntil: new Date(Date.now() + 60000) },
      });
      return true;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
  if (!leased) return { status: 'already_running', processed: 0, failed: 0 };
  let processed = 0,
    failed = 0;
  try {
    const started = Date.now();
    while (processed + failed < 20 && Date.now() - started < 30000) {
      const [event] = await claimEvents(1);
      if (!event) break;
      try {
        await processEvent(event);
        await db.outboxEvent.update({
          where: { id: event.id },
          data: { processedAt: new Date(), lastError: null },
        });
        processed++;
      } catch {
        await db.outboxEvent.update({
          where: { id: event.id },
          data: {
            lastError: 'HANDLER_FAILED',
            availableAt: new Date(Date.now() + Math.min(300000, 1000 * 2 ** event.attempts)),
          },
        });
        failed++;
      }
    }
    await db.webSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await db.jobState.update({
      where: { id: 'scheduler' },
      data: {
        lastRun: new Date(),
        leaseUntil: null,
        processed: { increment: processed },
        failed: { increment: failed },
      },
    });
    return { status: 'completed', processed, failed };
  } catch {
    await db.jobState
      .update({ where: { id: 'scheduler' }, data: { leaseUntil: null } })
      .catch(() => {});
    throw new Error('Scheduled job execution failed.');
  }
}
