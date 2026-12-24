import { readFileSync, unlinkSync } from 'node:fs';
import type { Scenario } from 'pi-extcheck';

export default {
  pi: { env: { ORCA_PANE_KEY: 'test-pane' }, extensions: ['lib/bus.ts'] },
  model: () => 'Unexpected prompt',
  async run(t) {
    const log = `${t.project}/observed.json`;
    let previous = '';
    for (const command of ['', '/reload', '/new']) {
      if (command) await t.prompt(command);
      await t.prompt(`/exercise-bus ${command === '/new' ? previous : ''}`.trim());
      const { sessionId, rootOnly, unrelated, background, started, cancelled, retried, pending, idle } =
        JSON.parse(readFileSync(log, 'utf8'));
      unlinkSync(log);
      if (command) t.check((sessionId !== previous) === (command === '/new'), `session after ${command}`);
      previous = sessionId;
      t.check(rootOnly.length === 1 && rootOnly[0].endsWith('/extensions/orca-agent-status.ts'),
        'only the pane status hook is kept out of child loaders');
      t.check(!unrelated.length, 'foreign activity is ignored');
      const workflow = background[0], child = started[0];
      t.check(background.length === 1 && workflow.id && workflow.mode === 'workflow' && workflow.status === 'started',
        'multiple jobs hold one workflow without creating child cards');
      t.check(started.length === 1 && child.id && child.id !== workflow.id && child.mode !== 'workflow' && child.status === 'started',
        'one child survives a repeated start and a foreign completion');
      t.check(cancelled.length === 1 && cancelled[0].id === child.id && cancelled[0].status === 'aborted',
        'cancelling the child retires its card exactly once');
      t.check(retried.length === 2 && retried[0].status === 'started' && retried[0].mode !== 'workflow' &&
        retried[0].id && retried[1].id === retried[0].id && retried[1].status === 'failed',
        'a stale completion cannot retire the resumed child before its own error');
      t.check(!pending.length, 'pending agent delivery keeps the workflow active');
      t.check(idle.length === 1 && idle[0].id === workflow.id && idle[0].status === 'completed',
        'the last idle notification releases the workflow');
    }
  },
} satisfies Scenario;
