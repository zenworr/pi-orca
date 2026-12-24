# pi-orca

Keep an Orca terminal marked **Working** while [Bitter Pi](https://github.com/zenworr/bitter-pi) subagents and background jobs run, even after [Pi](https://pi.dev) has replied.

For example, ask Pi to start a test suite in the background. Pi can reply “Tests started” and take another question without Orca showing **Done** while the tests are still running. Subagents get individual cards. Jobs keep the pane busy without creating fake subagents.

## Install

Run this on the machine where Orca launches Pi, using the same Pi profile. If you already have a compatible Bitter Pi installed, **skip the first command**.

```sh
pi install git:github.com/zenworr/bitter-pi
pi install git:github.com/zenworr/pi-orca
```

Open a **new Pi terminal in Orca**. No API key, daemon, custom launch command or hook edits are needed for pi-orca. Avoid reloading an active session: Bitter Pi stops running agents and jobs on reload.

- Use Node.js 24+, Git and Pi 1.11+. Tested with Pi 1.11.0 and Orca 1.4.321 on Linux.
- Use Bitter Pi's `main` branch with [lifecycle events](https://github.com/zenworr/bitter-pi/blob/main/docs/events.md). The older `v1.5.2` tag lacks the required events. A [tested revision](https://github.com/zenworr/bitter-pi/commit/61988708428ffcc171dc9a7c633efdfbfa55c1b3) is available for pinning.
- Bitter Pi includes other extensions. Use `pi config` to select **Agents** and **Jobs** if those are all you want. Each works independently. Leave Orca's own Pi status hook enabled.
- This is for the interactive terminal, not Orca's native chat. Outside an Orca pane, in structured chat, or in RPC/print mode, the integration stays inactive.

## Try it

Ask Pi in the new terminal:

> Use Bitter Pi's `job_run` to run `sleep 20` with notifications off. Reply immediately with “Started” and don't wait for it.

After the reply, check `/jobs`. Orca should stay **Working** until the job finishes, then show **Done** if nothing else is running. A silent job counts too. Run long-lived services in a separate shell if you don't want them to keep the pane working.

### If the status looks wrong

| Symptom | Check |
| --- | --- |
| No status at all | Check Orca's agent hooks with `orca-ide agent hooks status` on the host. Launch Pi from an Orca terminal, not a standalone shell. |
| Done too early | Run `pi list` in the same profile. Check `pi config` for the relevant Bitter Pi extension and pi-orca. Avoid duplicate installs, including old local copies or `-e` flags. |
| Working after a reply | Check `/jobs` and `/agents` for ongoing work. Pending delivery alone gets a two-second grace period. A later wake can start a new turn. |
| No phone alert | Orca owns notifications. Correct pane status does not guarantee delivery to a device. |

To remove just the bridge, run `pi remove git:github.com/zenworr/pi-orca` and open a fresh terminal. Bitter Pi and Orca's managed files are unchanged.

## How it works

The extension listens on Pi's event bus and maps Bitter Pi activity to Orca's `task:subagent:lifecycle` events. It emits IDs, phases and fixed labels, not prompts, commands, results or transcripts. It makes no network requests and starts no polling loop. Orca's own hook is responsible for what it sends to the Orca server.

- Each queued, running or nested child has one card per invocation. Resuming a child starts a new invocation. A late completion can't remove the newer card.
- Overlapping background jobs share one hidden `workflow` hold. Finishing one job doesn't release the others. Switching sessions retires leftover bridge entries when that session is restored; it doesn't persist the jobs themselves.
- Loading Orca's status hook again in an SDK child can drop a pending update from the parent. The bridge uses Bitter Pi's `children:root-only` event to exclude just `orca-agent-status.ts` from child discovery. The root still loads the managed hook normally. Don't disable it globally.

## Development

```sh
npm ci --ignore-scripts
npm run check
```

With [pi-extcheck](https://github.com/zenworr/pi-extcheck) installed, `npm run extcheck` exercises startup, reload and session changes in Pi and checks that removing the package breaks the scenario. If `pi` is a shell wrapper, append `-- --pi /absolute/path/to/cli.js` to select the Node entry point.

The [isolated terminal suite](test/orca/README.md) runs 14 scenarios with a real Orca server, its managed hook, Pi and Bitter Pi. A scripted model drives actual tools. The suite needs no provider account or paired device and is separate from CI.

Independent community integration. [MIT license](LICENSE).
