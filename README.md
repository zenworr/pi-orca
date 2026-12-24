# pi-orca

**See when Pi is actually done.**

If you run [Pi](https://pi.dev) in an [Orca](https://github.com/stablyai/orca) terminal, Pi can finish replying while [Bitter Pi](https://github.com/zenworr/bitter-pi) is still running tests or working with other agents. **pi-orca** keeps Orca’s status in sync with that work.

| What’s happening | What you see in Orca |
| --- | --- |
| Pi says “Tests started” and the tests run in the background | **Working** |
| Two subagents review your code | **Working** · one card for each agent |
| The review is over but the tests are still running | **Working** |
| Pi, the tests and both reviewers have finished | **Done** |

## Install

Run these commands where you normally run Pi. Already using the latest Bitter Pi? Skip the first line.

```sh
pi install git:github.com/zenworr/bitter-pi
pi install git:github.com/zenworr/pi-orca
```

Open a **new Pi terminal in Orca**. That’s it. There’s nothing to configure in pi-orca.

> [!NOTE]
> Use Orca’s **Terminal**, not its built-in Chat. Start a fresh session rather than reloading one with active jobs, since reloading stops them.

## Try it in 20 seconds

Ask Pi:

> Run `sleep 20` as a background job with notifications off. Say “Started” right away instead of waiting for it to finish.

Orca should stay **Working** after Pi replies. Type `/jobs` to see the timer running. When it finishes, Orca should switch to **Done** if nothing else is running.

[Requirements & troubleshooting](docs/guide.md) · [How it works](docs/guide.md#how-it-works) · [Development](docs/guide.md#development) · [MIT license](LICENSE)
