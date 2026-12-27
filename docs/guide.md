# Setup and troubleshooting

- Use Node.js 24+, Git and Pi 1.11+.
- Install [Bitter Pi](https://github.com/zenworr/bitter-pi) 1.6 or later for its [lifecycle events](https://github.com/zenworr/bitter-pi/blob/main/docs/events.md). The [2.0.0 release](https://github.com/zenworr/bitter-pi/releases/tag/v2.0.0) is a tested version.
- Use `pi config` to select **Agents**, **Jobs** or **Session**. Each works independently. Leave Orca's own Pi status hook enabled.
- This is for the interactive terminal, not Orca's native chat. Outside an Orca pane, in structured chat, or in RPC/print mode, the integration stays inactive.

## If the status looks wrong

| Symptom | Check |
| --- | --- |
| No status at all | Check Orca's agent hooks with `orca-ide agent hooks status` on the host. Launch Pi from an Orca terminal, not a standalone shell. |
| Done too early | Run `pi list` in the same profile. Check `pi config` for the relevant Bitter Pi extension and pi-orca. Avoid duplicate installs, including old local copies or `-e` flags. |
| Working after a reply | Check `/jobs` and `/agents` for ongoing work. Pending delivery alone gets a two-second grace period. A later wake can start a new turn. |
| No phone alert | Orca owns notifications. Correct pane status does not guarantee delivery to a device. |

To remove just the bridge, run `pi remove git:github.com/zenworr/pi-orca` and open a fresh terminal. Bitter Pi and Orca's managed files are unchanged.

Run long-lived services in a separate shell if you don’t want them to keep the pane working.

## How it works

The extension listens on Pi's event bus and maps Bitter Pi activity to Orca's `task:subagent:lifecycle` events. It emits IDs, phases and fixed labels, not prompts, commands, results or transcripts. It makes no network requests and starts no polling loop. Orca's own hook is responsible for what it sends to the Orca server.

- Each queued, running or nested child has one card per invocation. Resuming a child starts a new invocation. A late completion can't remove the newer card.
- Overlapping background jobs share one hidden `workflow` hold. Finishing one job doesn't release the others. Switching sessions retires leftover bridge entries when that session is restored; it doesn't persist the jobs themselves.
- Bitter Pi's `compact` tool ends one run and starts another. Before Orca can post Done, the bridge checks `bitter-pi:session:status` and starts a separate hidden workflow if Pi plans to resume. `bitter-pi:session:continuation` releases it when the next run takes over or the continuation is cancelled. This does not change manual `/compact`, Pi's automatic compaction or the terminal title animation.
- Loading Orca's status hook again in an SDK child can drop a pending update from the parent. The bridge uses Bitter Pi's `children:root-only` event to exclude just `orca-agent-status.ts` from child discovery. The root still loads the managed hook normally. Don't disable it globally.

## Development

```sh
npm ci --ignore-scripts
npm run check
```

With [pi-extcheck](https://github.com/zenworr/pi-extcheck) installed, `npm run extcheck` exercises startup, reload and session changes in Pi and checks that removing the package breaks the scenario. If `pi` is a shell wrapper, append `-- --pi /absolute/path/to/cli.js` to select the Node entry point.

The [isolated terminal suite](../test/orca/README.md) runs 15 scenarios with a real Orca server, its managed hook, Pi and Bitter Pi. A scripted model drives actual tools. The suite needs no provider account or paired device and is separate from CI.
