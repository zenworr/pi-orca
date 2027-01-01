# Real Orca terminal E2E

Linux, Bash, unprivileged user/PID/network/mount namespaces, `ip`, Python 3.10+, Git, installed Orca server 1.4.321, Node 24, Pi 1.11.0 or 1.12.0 and local Bitter Pi 4.2.0 source required. Use only trusted installations and source trees. No package install. Run via `run`, not `test.py` or bare Orca.

```sh
cd test/orca
./run baseline                    # expect the false done, bridge absent
./run staged                      # expect working until all real workers finish
DELAY_MS=0 ./run staged
./run staged compact              # hold while summarizing, one Done after the resumed answer
./run staged mixed nested draft   # optional case selection
DELAY_MS=0 ./run staged agent cancel  # fast live-card regression probe
```

`run` accepts absolute paths via environment variables. Defaults:

| Variable | Default |
| --- | --- |
| `ORCA_SERVER_DIR` | `$HOME/.local/share/orca-server` |
| `PI_CLI` | `$HOME/.pi/agent/install/releases/1.11.0/node_modules/.bin/pi` (Node entry point) |
| `NODE_BIN` | `$HOME/.local/share/pi-node/current/bin/node` |
| `BITTER_DIR` | `$HOME/Projects/bitter-pi` (copies only `src`, `extensions`, `package.json`) |
| `BASELINE_BITTER` | `BITTER_DIR`; set to a previous snapshot for an older baseline |
| `BRIDGE_DIR` | `../..` relative to the runner; staged runs install `package.json` and `index.ts` as a local Pi package |
| `E2E_TMP` | runner directory; use a short path outside `/tmp` for Unix sockets |
| `DELAY_MS` | `200` scripted model latency before tool choice and ACK; `0` is synchronous-response stress |

`env -i` starts a private namespace with loopback only, private PID tree, `/proc`, `/tmp`, HOME, Pi sessions, git repo and Orca profile. The server uses `--refuse-public --no-pairing`. No inherited provider, notification, or service environment. Pi gets the private terminal's normal pane/hook environment. The runner trusts the disposable project, never modifies managed files, and closes only its own terminals. On exit namespace teardown kills descendants; a shell trap deletes disposable files. This is not a filesystem sandbox for untrusted code.

The scripted pi-ai provider (`mock.ts`) chooses real tools, never synthesizes their results. Workers hold on gates until after the assistant ACK. `test.py` checks session-qualified `orca-ide agent list` state against the live gated worker, then checks final `done`. `tap.cjs` passively observes Node HTTP diagnostics for the managed `/hook/pi` path and only records status, event, boundary and cards in the disposable profile. Assertions cover HTTP 204 hook rows, not desktop rendering or actual user alerts. `notify:true` is an internal Bitter wake. End counts omit HELLO and report explicit session-boundary events separately. The final quiet window is 2.6 seconds, not an indefinite guarantee.

Cases: `agent`, `job`, `mixed` (agent then job), `nested` (child waits for grandchild), `batch` (two jobs), `cancel`, `stopjob`, `timeout` (real deadline), `fail` (exit 7), `repeat`, `reload`, `resume` (switch away and back to the same file), `draft` (park notice behind unsent editor text, submit later), `collect` (consume notify-enabled result via `wait`, no wake), `compact` (pause a real Bitter Pi compaction before the summary, then verify the resumed answer), `veto` (cancel compaction and verify Done without a resumed run). `reload` and `resume` also leave a synthetic workflow open to test cleanup without a matching end event. All run concurrently by default.

The staged test uses Pi package discovery, not a one-off `-e` flag. The managed status hook is always auto-discovered by the root. `DELAY_MS=0` is important: without Bitter Pi's child-only filter, loading the hook again in a subagent can discard an unsent card even if the pane correctly reports working. No explicit status CLI flag or settings exclusion is used here.
