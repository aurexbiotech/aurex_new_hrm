export function runScheduledJobs(): Promise<{status: string; processed: number; failed: number}>;
