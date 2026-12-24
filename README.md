# pi-orca

Keep an Orca **terminal** working while Bitter Pi has work in progress. This
is a small Pi extension, not a second status server. Orca's own extension still
owns status delivery and notifications. It does nothing in Rex, standalone Pi,
RPC, and Orca structured chat.

## Runtime contract

Tested with Pi 1.11.0 and Orca 1.4.321. Use a Bitter Pi build that publishes
`agents:start`, `agents:end`, `agents:idle`, `jobs:changed` and reports
`running` separately from `busy` on both status queries, and supports the
`children:root-only` query (not 1.5.2). All input
channels have the `bitter-pi:` prefix. Older status replies are ignored: they
cannot tell the mapper when work ends. The extension requires no runtime
install besides Pi. For a controlled trial, add `-e /absolute/path/to/pi-orca/index.ts`
to a **new** Orca Pi terminal with the compatible extensions loaded. Remove
that argument and start a fresh terminal to undo. CLI-only flags can disappear
on restart. For a persistent trial, register this package once in the private
pilot profile and load exactly one compatible copy of Bitter Pi. Do not layer
a second checkout over the installed version. Don't reload an active
session to install it: Bitter Pi may cancel its work on reload or switch.

- One `task:subagent:lifecycle` row per actual child invocation, including
  nested and queued children. The mapper sends IDs and phases, never tasks,
  prompts, shell commands, output, or transcripts.
- Orca lacks a generic background-job channel. A batch of real work uses its
  hidden `mode: workflow` lifecycle, not an imaginary agent card. This is a
  version-specific compatibility convention; re-run the terminal tests after
  Orca updates. Use `/jobs` for individual details.
- All jobs count, even silent ones. A server left running as a job keeps
  **Working** on; use a separate shell for always-on services.
- When a completion will wake Pi, the hold spans delivery. A draft, a stopped
  turn or a notice parked on another branch must not suppress all later Done
  states. Pending mail alone gets at most two seconds per hold, not a polling
  loop. A substantially delayed wake can appear as a later turn.
- A switch or reload can leave child IDs in Orca's parked roster. The mapper
  retires only its own previous IDs after Pi has restored the destination.
  This is status cleanup, not job persistence or a conversation lock.

### Known hook behavior

A child loading the stock Orca status extension in the same Node process can
reset an in-flight status queue. In a zero-latency model test this hid some
child cards until a later event even though the pane stayed **Working**.
The mapper answers Bitter Pi's synchronous `children:root-only` query with
the absolute path to the user-level `orca-agent-status.ts`. This keeps just
that hook out of child discovery before its factory runs. The root still
loads it normally, including on self-restart. No managed code, persistent
filter, environment flag or periodic status update is needed.

## Checks

Use Node 24, `npm ci --ignore-scripts`, `npm run typecheck`, `npm test` and
`pi-extcheck . --scenario lifecycle --prove`. Run `pi-extcheck .` for the
standard interactive regression suite too. The scenario and its bus fixture
live here, not in the Extcheck framework. Unit tests cover pending-mail timeouts
and compatibility; the scenario checks the public event contract under real
Pi startup, reload and session changes. Neither alone proves delivery to a phone.

Run the [real terminal matrix](test/orca/README.md) to check the stock managed hook, actual workers and Orca server verdicts in a disposable profile.
