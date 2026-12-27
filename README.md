# pi-orca

A [Pi](https://pi.dev) extension that reports [Bitter Pi](https://github.com/zenworr/bitter-pi) activity to [Orca](https://github.com/stablyai/orca).

- Orca shows a card for each subagent and stays **Working** until all subagents and background jobs finish. Use `/jobs` in Pi to see individual jobs.
- When the model calls Bitter Pi’s `compact` tool, Orca stays **Working** while Pi summarizes the conversation and resumes the task.

## Installation

Install both packages in the Pi profile that Orca uses. Skip the first command if you already have Bitter Pi installed.

```sh
pi install git:github.com/zenworr/bitter-pi
pi install git:github.com/zenworr/pi-orca
```

Start a new Pi terminal in Orca. Reloading an existing session stops its running subagents and jobs.

## Requirements

- Node.js 24 or later, Git and Pi 1.11 or later.
- [Bitter Pi](https://github.com/zenworr/bitter-pi) 1.6 or later. Enable **Session** for compaction, **Agents** for subagents, or **Jobs** for background jobs. Each works independently.
- Orca’s Pi status hook enabled. The extension runs in interactive terminals only, not in Orca Chat.

Tested on Linux with Pi 1.11.0 and 1.12.0, Bitter Pi 2.0.0, and Orca 1.4.321.

## Documentation

- [Troubleshooting and implementation notes](docs/guide.md)
- [Development](docs/guide.md#development)
- [Orca integration tests](test/orca/README.md)

## License

[MIT](LICENSE)
