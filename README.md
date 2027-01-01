# pi-orca

A [Pi](https://pi.dev) extension that reports [Bitter Pi](https://github.com/zenworr/bitter-pi) activity to [Orca](https://github.com/stablyai/orca).

- Orca shows a card for each subagent and stays **Working** until all subagents and background jobs finish. Use `/jobs` in Pi to see individual jobs.
- When the model calls Bitter Pi’s `compact` tool, Orca stays **Working** while Pi summarizes the conversation and resumes the task.

## Installation

Install both packages in the Pi profile that Orca uses. If Bitter Pi is already installed, update it to 4.2 or later instead of installing a second copy.

```sh
pi install npm:bitter-pi
pi install git:github.com/zenworr/pi-orca
```

If you need to stay on an older Bitter Pi, use [pi-orca 0.1.1](https://github.com/zenworr/pi-orca/releases/tag/v0.1.1).

Start a new Pi terminal in Orca. Reloading an existing session stops its running subagents and jobs.

## Requirements

- Node.js 24 or later, Git and Pi 1.11 or later.
- [Bitter Pi](https://github.com/zenworr/bitter-pi) 4.2 or later. Enable **Session** for compaction, **Agents** for subagents, or **Jobs** for background jobs. Each works independently.
- Orca’s Pi status hook enabled. The extension runs in interactive terminals only, not in Orca Chat.

Tested on Linux with Pi 1.11.0 and 1.12.0, Bitter Pi 4.2.0, and Orca 1.4.321.

## Documentation

- [Troubleshooting and implementation notes](docs/guide.md)
- [Development](docs/guide.md#development)
- [Orca integration tests](test/orca/README.md)

## License

[MIT](LICENSE)
