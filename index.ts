import { join } from 'node:path';
import { getAgentDir, type ExtensionAPI } from '@earendil-works/pi-coding-agent';

const channel = 'task:subagent:lifecycle';
type Phase = 'started' | 'completed' | 'failed' | 'aborted';
type Activity = { sessionId: string; busy?: boolean; running?: boolean; id?: string; invocation?: number; state?: string };

// Orca parks a pane's roster on /resume. A shutdown handler running after
// Orca cannot retire those entries until the file is opened again.
const retiredKey = Symbol.for('pi-orca:retired');

export default function orca(pi: ExtensionAPI) {
  if (!process.env.ORCA_PANE_KEY || process.env.ORCA_STRUCTURED_SESSION) return;
  let restore: (() => void) | undefined;
  let release: (() => void) | undefined;
  let refresh: (() => void) | undefined;
  let checkContinuation: (() => void) | undefined;
  pi.on('session_start', (_, ctx) => {
    if (ctx.mode !== 'tui') return;
    const sessionId = ctx.sessionManager.getSessionId();
    const retired: Map<string, string[]> = Reflect.get(process, retiredKey) ?? new Map();
    Reflect.set(process, retiredKey, retired);
    const live = new Set<string>();
    const workflow = `bitter:${sessionId}`;
    const compact = `${workflow}:compact`;
    function emit(id: string, status: Phase) {
      const hidden = id === workflow || id === compact;
      pi.events.emit(channel, { id, status, ...(hidden ? { mode: 'workflow' } : { agent: 'Bitter Pi' }) });
    }
    function start(id: string) {
      if (live.has(id)) return;
      live.add(id);
      emit(id, 'started');
    }
    function finish(id: string, status: Phase) {
      if (live.delete(id)) emit(id, status);
    }
    // A real batch of background jobs or pending delivery is one workflow,
    // not a row per shell command. No prompts, commands or results cross the bus.
    let delivery: NodeJS.Timeout | undefined;
    function reconcile() {
      let running = false, pending = false;
      function observe(s: Activity) {
        // Pre-lifecycle Agents answered busy but never announced completion.
        if (typeof s.running !== 'boolean') return;
        running ||= s.running;
        pending ||= !!s.busy;
      }
      pi.events.emit('bitter-pi:jobs:status', { sessionId, respond: (s: Activity) => {
        if (s.sessionId === sessionId) observe(s);
      }});
      pi.events.emit('bitter-pi:agents:status', observe);
      if (!running && pending) {
        // A completion can wake Pi on the next event-loop turn, or be
        // parked indefinitely behind a draft or on another branch.
        start(workflow);
        delivery ??= setTimeout(() => {
          delivery = undefined;
          finish(workflow, 'completed');
        }, 2000).unref();
        return;
      }
      clearTimeout(delivery);
      delivery = undefined;
      if (running) start(workflow);
      else finish(workflow, 'completed');
    }
    function listen(name: string, handle: (s: Activity) => void) {
      return pi.events.on(`bitter-pi:${name}`, data => {
        const s = data as Activity;
        if (s?.sessionId === sessionId) handle(s);
      });
    }
    function agent(s: Activity, phase: Phase) {
      if (typeof s.id !== 'string' || !s.id || !Number.isSafeInteger(s.invocation)) return;
      const id = `bitter:${s.id}:${s.invocation}`;
      if (phase === 'started') start(id);
      else if (live.has(id)) {
        reconcile(); // Hold pending delivery before retiring the last child.
        finish(id, phase);
      }
    }
    // The compact tool ends one run before Bitter Pi starts the next. Keep this
    // separate from job delivery: a summary can take much longer than two seconds.
    function syncContinuation() {
      let pending = false;
      pi.events.emit('bitter-pi:session:status', {
        sessionId,
        respond: (s: { sessionId: string; continuing: boolean }) => {
          if (s.sessionId === sessionId && s.continuing === true) pending = true;
        },
      });
      if (pending) start(compact);
      else finish(compact, 'completed');
    }
    const off = [
      // Its factory resets a process-wide delivery queue. A child must not
      // load it, even if the hook later rejects the child's session events.
      pi.events.on('bitter-pi:children:root-only', exclude => {
        if (typeof exclude === 'function') exclude(join(getAgentDir(), 'extensions', 'orca-agent-status.ts'));
      }),
      listen('agents:start', s => agent(s, 'started')),
      listen('agents:end', s => agent(s, s.state === 'completed' ? 'completed' : s.state === 'error' ? 'failed' : 'aborted')),
      listen('agents:idle', () => refresh?.()),
      listen('jobs:changed', reconcile),
      listen('session:continuation', syncContinuation),
    ];
    checkContinuation = syncContinuation;
    refresh = () => {
      if (live.has(compact)) syncContinuation();
      if (live.has(workflow)) reconcile();
    };
    restore = () => {
      for (const id of retired.get(sessionId) ?? []) if (!live.has(id)) emit(id, 'aborted');
      retired.delete(sessionId);
    };
    release = () => {
      clearTimeout(delivery);
      for (const unsubscribe of off) unsubscribe();
      if (live.size) retired.set(sessionId, [...live]);
    };
  });
  pi.on('resources_discover', () => restore?.());
  // Orca may post Done in its agent_settled handler before ours runs.
  pi.on('agent_end', () => checkContinuation?.());
  pi.on('agent_settled', () => refresh?.());
  pi.on('session_shutdown', () => {
    release?.();
    release = refresh = restore = checkContinuation = undefined;
  });
}
