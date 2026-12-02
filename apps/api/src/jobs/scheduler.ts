import { Cron } from 'croner';
import type { FastifyBaseLogger } from 'fastify';

export interface Job {
  name: string;
  /** Cron pattern; a sixth leading field means seconds ("*\/20 * * * * *"). */
  pattern: string;
  run: () => unknown;
}

/**
 * In-process scheduled jobs (no Redis, no external queue). `protect` skips a run while the
 * previous one is still going; errors are logged and never stop the schedule; timers are
 * unreferenced so they never keep the process alive on shutdown.
 */
export function startJobs(jobs: readonly Job[], log: FastifyBaseLogger): () => void {
  const running = jobs.map(
    (job) =>
      new Cron(
        job.pattern,
        {
          name: job.name,
          protect: true,
          unref: true,
          catch: (error: unknown) => {
            log.error({ err: error, job: job.name }, 'scheduled job failed');
          },
        },
        async () => {
          await job.run();
        },
      ),
  );
  return () => {
    for (const cron of running) cron.stop();
  };
}
