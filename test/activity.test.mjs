import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setImmediate } from 'node:timers/promises';
import orca from '../index.ts';

// Model the public Pi bus, not Orca internals. Real terminal behavior is
// checked separately with the official hook in an isolated server.
function pane(t, mode = 'tui', sessionId = t.name) {
  const bus = new EventEmitter();
  const events = {
    on(k, f) { bus.on(k, f); return () => bus.off(k, f); },
    emit(k, v) { bus.emit(k, v); },
  };
  const pi = new EventEmitter();
  const out = [];
  const busy = { agents: false, jobs: false, running: false };
  events.on('task:subagent:lifecycle', e => out.push(e));
  events.on('bitter-pi:agents:status', f => f({ busy: busy.agents, running: busy.running }));
  events.on('bitter-pi:jobs:status', r => r.respond({ sessionId, busy: busy.jobs, running: busy.jobs }));
  orca(Object.assign(pi, { events }));
  pi.emit('session_start', {}, { mode, sessionManager: { getSessionId: () => sessionId } });
  pi.emit('resources_discover');
  function agent(phase, state, invocation = 1, id = 'a') {
    events.emit('bitter-pi:agents:' + phase, { sessionId, state, invocation, id, description: 'PRIVATE' });
  }
  function jobs(active) {
    busy.jobs = active;
    events.emit('bitter-pi:jobs:changed', { sessionId, busy: active, visibleCount: 0 });
  }
  function workflow(phase, id, owner = sessionId) {
    events.emit('bitter-pi:workflow:' + phase, { sessionId: owner, id });
  }
  return { pi, out, events, jobs, agent, workflow, busy, bus, phases: () => out.map(e => e.status) };
}
process.env.ORCA_PANE_KEY = 'test';
delete process.env.ORCA_STRUCTURED_SESSION;

test('no integration outside an Orca Pi terminal', t => {
  delete process.env.ORCA_PANE_KEY;
  const plain = pane(t);
  process.env.ORCA_PANE_KEY = 'test';
  process.env.ORCA_STRUCTURED_SESSION = '1';
  const chat = pane(t);
  delete process.env.ORCA_STRUCTURED_SESSION;
  for (const p of [plain, chat, pane(t, 'rpc'), pane(t, 'print')]) {
    p.workflow('start', 'x'); p.jobs(true); p.agent('start','running'); assert.deepEqual(p.out, []);
  }
});

test('one row per invocation; ignored repeats, late ends and foreign sessions', t => {
  const p = pane(t);
  p.events.emit('bitter-pi:jobs:changed', { sessionId: 'foreign', busy: true });
  p.agent('start','queued'); p.agent('start','running'); p.agent('end','error');
  p.agent('start','running',2); p.agent('end','completed',1); p.agent('end','stopped',2);
  assert.deepEqual(p.phases(), ['started','failed','started','aborted']);
  assert.equal(p.out[0].id,p.out[1].id); assert.notEqual(p.out[0].id,p.out[2].id);
  assert.doesNotMatch(JSON.stringify(p.out),/PRIVATE/);
});

test('job batches, notifications, and child overlap cannot end each other', t => {
  const p = pane(t);
  p.jobs(true); p.jobs(true); p.agent('start','running');
  p.busy.agents = true; p.jobs(false); p.agent('end','completed');
  assert.deepEqual(p.phases(), ['started','started','completed']);
  assert.equal(p.out[0].mode,'workflow'); assert.equal(p.out[1].id,p.out[2].id);
  p.busy.agents = false; p.events.emit('bitter-pi:agents:idle', {sessionId:t.name});
  assert.equal(p.out[3].id,p.out[0].id); assert.equal(p.out[3].status,'completed');
  p.pi.emit('agent_settled'); assert.equal(p.out.length,4);
});

test('acquire delivery hold before retiring last agent, release on settlement', t => {
  const p = pane(t);
  p.agent('start','running'); p.busy.agents = true; p.agent('end','completed');
  assert.deepEqual(p.phases(), ['started','started','completed']);
  assert.equal(p.out[1].mode,'workflow');
  p.busy.agents = false; p.pi.emit('agent_settled');
  assert.equal(p.out.at(-1).id,p.out[1].id); assert.equal(p.out.at(-1).status,'completed');
});

test('unload removes listeners; on returning retire work Orca may have parked', async t => {
  const p = pane(t); p.agent('start','running'); p.jobs(true);
  p.pi.emit('session_shutdown', {reason:'resume'});
  assert.deepEqual(p.phases(),['started','started']);
  assert.equal(p.bus.listenerCount('bitter-pi:agents:start'),0);
  p.jobs(false); assert.equal(p.out.length,2);
  const other = pane(t,'tui','other'); await setImmediate(); assert.deepEqual(other.out,[]);
  const returned = pane(t); await setImmediate();
  assert.deepEqual(returned.phases(),['aborted','aborted']);
  assert.deepEqual(returned.out.map(x => x.id),p.out.slice(0,2).map(x => x.id));
});

test('blocked delivery cannot hold the pane indefinitely or release a new job', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = pane(t); p.jobs(true); p.busy.agents = true; p.jobs(false);
  t.mock.timers.tick(1000); p.pi.emit('agent_settled');
  assert.deepEqual(p.phases(),['started']);
  t.mock.timers.tick(1000);
  assert.deepEqual(p.phases(),['started','completed']);
  p.jobs(true); p.jobs(false); t.mock.timers.tick(1000); p.jobs(true);
  t.mock.timers.tick(3000); assert.deepEqual(p.phases(),['started','completed','started']);
  p.busy.agents = false; p.jobs(false); assert.equal(p.out.at(-1).status,'completed');
});

test('old agents status cannot strand a newer job', t => {
  const p = pane(t); p.busy.agents = true; delete p.busy.running;
  p.jobs(true); p.jobs(false); assert.deepEqual(p.phases(),['started','completed']);
});

test('only the managed status file stays in the root, never after shutdown', t => {
  const p = pane(t); const found = [];
  const query = () => p.events.emit('bitter-pi:children:root-only', file => found.push(file));
  query(); p.pi.emit('session_shutdown', { reason: 'quit' }); query();
  assert.equal(found.length, 1);
  assert.match(found[0], /\/extensions\/orca-agent-status\.ts$/);
});

test('workflows outlive settlement and the job delivery timeout', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = pane(t);
  p.jobs(true); p.busy.agents = true; p.jobs(false);
  p.workflow('start', 'a');
  assert.deepEqual(p.phases(), ['started', 'started']);
  p.pi.emit('agent_end'); p.pi.emit('agent_settled');
  t.mock.timers.tick(90_000);
  assert.deepEqual(p.phases(), ['started', 'started', 'completed']);
  assert.equal(p.out[2].id, p.out[0].id);
  p.pi.emit('agent_start'); p.workflow('end', 'a');
  assert.deepEqual(p.out[3], { ...p.out[1], status: 'completed' });
  assert.ok(p.out.every(e => e.mode === 'workflow'));
});

test('overlapping workflows ignore foreign, malformed, repeated and unmatched events', t => {
  const p = pane(t);
  for (const id of ['', undefined, 12]) p.workflow('start', id);
  p.workflow('start', 'a', 'other'); p.workflow('end', 'missing');
  assert.deepEqual(p.out, []);
  p.workflow('start', 'a'); p.workflow('start', 'a'); p.workflow('start', 'b');
  p.workflow('end', 'a', 'other'); p.workflow('end', 'b'); p.workflow('end', 'b');
  p.workflow('end', 'a'); // Cancellation needs no further agent event.
  assert.deepEqual(p.phases(), ['started', 'started', 'completed', 'completed']);
  assert.notEqual(p.out[0].id, p.out[1].id);
  assert.equal(p.out[1].id, p.out[2].id);
  assert.equal(p.out[0].id, p.out[3].id);
});

test('a workflow cannot release an agent with the same identifier', t => {
  const p = pane(t);
  p.agent('start', 'running'); p.workflow('start', 'a'); p.workflow('end', 'a');
  p.agent('end', 'completed');
  assert.deepEqual(p.out.map(e => e.mode), [undefined, 'workflow', 'workflow', undefined]);
  assert.equal(p.out[0].id, p.out[3].id);
});

test('switching away retires a parked workflow only on return', t => {
  const p = pane(t);
  p.workflow('start', 'x');
  p.pi.emit('session_shutdown', { reason: 'resume' });
  p.workflow('end', 'x');
  for (const phase of ['start', 'end']) assert.equal(p.bus.listenerCount('bitter-pi:workflow:' + phase), 0);
  assert.deepEqual(p.phases(), ['started']);
  assert.deepEqual(pane(t, 'tui', 'destination').out, []);
  const restored = pane(t);
  assert.deepEqual(restored.out, [{ ...p.out[0], status: 'aborted' }]);
});
