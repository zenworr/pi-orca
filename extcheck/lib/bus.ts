import { writeFileSync } from 'node:fs';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

// Stand in for Bitter Pi and record only the public lifecycle seen by Orca.
export default function bus(pi: ExtensionAPI) {
  let agents = false, jobs = false;
  const events: unknown[] = [];
  pi.events.on('task:subagent:lifecycle', event => events.push(event));
  pi.events.on('bitter-pi:agents:status', reply => {
    if (typeof reply === 'function') reply({ busy: agents, running: false });
  });
  pi.events.on('bitter-pi:jobs:status', request => {
    const { sessionId, respond } = request as { sessionId: string; respond: (status: object) => void };
    respond({ sessionId, running: jobs, busy: jobs, visibleCount: jobs ? 3 : 0 });
  });

  pi.registerCommand('exercise-bus', {
    async handler(previous, ctx) {
      const sessionId = ctx.sessionManager.getSessionId();
      const rootOnly: string[] = [];
      pi.events.emit('bitter-pi:children:root-only', (file: string) => rootOnly.push(file));
      const child = { sessionId, parentId: sessionId, id: 'worker', invocation: 1 };
      const foreign = { ...child, sessionId: previous || 'another-session' };
      const emit = (name: string, data: object) => pi.events.emit(`bitter-pi:${name}`, data);
      const changes = () => events.splice(0);
      emit('agents:start', { ...foreign, state: 'running' });
      emit('jobs:changed', { sessionId: foreign.sessionId, busy: true, visibleCount: 1 });
      const unrelated = changes();

      jobs = true;
      emit('jobs:changed', { sessionId, busy: jobs, visibleCount: 3 });
      emit('jobs:changed', { sessionId, busy: jobs, visibleCount: 2 });
      const background = changes();
      agents = true;
      emit('agents:start', { ...child, state: 'queued' });
      emit('agents:start', { ...child, state: 'running' });
      emit('agents:end', { ...foreign, state: 'completed' });
      const started = changes();
      emit('agents:end', { ...child, state: 'stopped' });
      emit('agents:end', { ...child, state: 'stopped' });
      const cancelled = changes();

      const resumed = { ...child, invocation: 2 };
      emit('agents:start', { ...resumed, state: 'running' });
      emit('agents:end', { ...child, state: 'completed' });
      emit('agents:end', { ...resumed, state: 'error' });
      const retried = changes();

      // Jobs finish first. Pending agent delivery still holds the pane busy.
      jobs = false;
      emit('jobs:changed', { sessionId, busy: jobs, visibleCount: 0 });
      const pending = changes();
      agents = false;
      emit('agents:idle', { sessionId });
      const idle = changes();
      writeFileSync('observed.json', JSON.stringify({ sessionId, rootOnly, unrelated, background, started, cancelled, retried, pending, idle }));
    },
  });
}
