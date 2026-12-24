# pi-orca

A [Pi](https://pi.dev) extension that reports [Bitter Pi](https://github.com/zenworr/bitter-pi) subagent and background job activity to [Orca](https://github.com/stablyai/orca).

Orca shows a card for each subagent. The terminal stays marked **Working** while any subagent or background job is active, even after Pi replies. Background jobs don’t get individual cards. Use `/jobs` in Pi to list them.

## Installation

Install both packages in the Pi profile that Orca uses. Skip the first command if you already have Bitter Pi installed from `main`.

```sh
pi install git:github.com/zenworr/bitter-pi
pi install git:github.com/zenworr/pi-orca
```

Start a new Pi terminal in Orca. Reloading an existing session stops its running subagents and jobs.

## Requirements

- Node.js 24 or later, Git and Pi 1.11 or later.
- Bitter Pi’s Agents or Jobs extension from `main`. The `v1.5.2` release lacks the required events.
- Orca’s Pi status hook enabled. The extension runs in interactive terminals only, not in Orca Chat.

Tested on Linux with Pi 1.11.0 and Orca 1.4.321.

## Documentation

- [Troubleshooting and implementation notes](docs/guide.md)
- [Development](docs/guide.md#development)
- [Orca integration tests](test/orca/README.md)

## License

[MIT](LICENSE)
