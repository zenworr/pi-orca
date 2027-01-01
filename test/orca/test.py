"""Black-box Orca terminal E2E. Only run via ./run (PID 1 in a fresh namespace)."""

from concurrent.futures import ThreadPoolExecutor
import json, os, sys, subprocess as sp, time, hashlib
from pathlib import Path

D = Path.cwd()
mode = sys.argv[1]
work = D / "work"
assert os.getpid() == 1 and os.environ["D"] == str(D)
assert Path.home() == D / "home"
assert os.environ["ORCA_USER_DATA"] == os.environ["ORCA_USER_DATA_PATH"] == str(D / "o")
assert os.environ["XDG_CONFIG_HOME"] == str(D / "home/.config")
assert not (D / "o").exists()


def cli(*args, raw=False):
    p = sp.run(
        ["orca-ide", *args, *([] if raw else ["--json"])],
        text=True,
        capture_output=True,
        timeout=10,
    )
    if p.returncode:
        raise RuntimeError(args, p.stdout, p.stderr)
    return p.stdout if raw else json.loads(p.stdout)["result"]


def until(fn, n=12):
    end = time.monotonic() + n
    while time.monotonic() < end:
        if v := fn():
            return v
        time.sleep(0.15)
    raise TimeoutError(fn)


settings = {
    "defaultProvider": "script",
    "defaultModel": "main",
    # As in a normal install, Orca's local hooks load before Bitter Pi's packages.
    "packages": [
        {
            "source": str(D / "bitter"),
            "extensions": [
                f"extensions/{name}.ts" for name in ("agents", "jobs", "session")
            ],
        }
    ],
    "compaction": {"keepRecentTokens": 12},
}
if mode == "staged":
    settings["packages"].append(str(D / "bridge"))
(D / "home/.pi/agent/settings.json").write_text(json.dumps(settings))
sp.run(["git", "init", "-q", work], check=True)
sp.run(
    [
        "git",
        "-C",
        work,
        "-c",
        "user.name=test",
        "-c",
        "user.email=test@example.invalid",
        "commit",
        "--allow-empty",
        "-qm",
        "init",
    ],
    check=True,
)
server = sp.Popen(
    [
        "orca-ide",
        "serve",
        "--bind",
        "127.0.0.1",
        "--port",
        "43825",
        "--refuse-public",
        "--no-pairing",
        "--project-root",
        work,
    ],
    stdout=open("server.log", "w"),
    stderr=sp.STDOUT,
)
try:
    until(
        lambda: "Bound endpoint: ws://127.0.0.1:43825" in Path("server.log").read_text()
    )
except:
    print(Path("server.log").read_text()[:1000])
    raise
cli("repo", "add", "--path", str(work))


def launch(tag):
    cmd = (
        f"exec env TAG={tag} NODE_OPTIONS=--require={D}/tap.cjs {D}/bin/pi "
        "HELLO"
    )
    return cli(
        "terminal",
        "create",
        "--worktree",
        f"path:{work}",
        "--title",
        tag,
        "--command",
        cmd,
    )["terminal"]["handle"]


def term(h, op, *args):
    return cli("terminal", op, "--terminal", h, *args, raw=True)


pool = ThreadPoolExecutor(8)
staged = mode == "staged"
suite = [
    "agent",
    "job",
    "mixed",
    "nested",
    "cancel",
    "fail",
    "reload",
    "repeat",
    "resume",
    "batch",
    "stopjob",
    "timeout",
    "draft",
    "collect",
    "compact",
    "veto",
]
cases = sys.argv[2:] or suite
assert len(set(cases)) == len(cases) and set(cases) <= set(suite), suite
print(
    mode,
    "latency",
    os.environ["DELAY_MS"],
    "ms",
    "bridge sha256",
    hashlib.sha256(Path("bridge/index.ts").read_bytes()).hexdigest() if staged else "-",
)


def rows(tag, suffix="log"):
    path = Path(f"{tag}.{suffix}")
    return (
        [json.loads(v) for v in path.read_text().splitlines()] if path.exists() else []
    )


def hooks(tag):
    return rows(tag, "hooks")


def ready(tag):
    return any(v["event"] == "agent_end" for v in hooks(tag))


handles = {cases[0]: launch(cases[0])}
h = handles[cases[0]]
until(lambda: "Trust project folder?" in term(h, "read", "--screen"))
term(h, "send", "--enter")
until(lambda: ready(cases[0]))
handles.update(zip(cases[1:], pool.map(launch, cases[1:])))
until(lambda: all(map(ready, cases)), 20)
for tag in cases:
    assert rows(tag)[0]["pane"] and any(
        v.get("reply") == "ACK HELLO" for v in rows(tag)
    )
assert (D / "home/.pi/agent/extensions/orca-agent-status.ts").exists()


def states():
    agents = cli("agent", "list")["agents"]
    return {
        v["title"]: v["state"]
        for v in agents
        if v["agent"] == "pi" and v["orcaSessionId"]
    }


until(
    lambda: all(states_now.get(t) == "done" for states_now in [states()] for t in cases)
)
issues = []


def check(tag, condition, error):
    if not condition:
        issues.append(f"{tag}: {error}")


def prompt(tag, text):
    term(handles[tag], "send", "--text", text, "--enter")


def do(name, **args):
    return "DO " + json.dumps([name, args], separators=(",", ":"))


def receipt(tag):
    return [
        json.loads(v["t"])["id"]
        for v in rows(tag)
        if v.get("tool") in ("agent_run", "job_run") and v["t"].startswith("{")
    ]


def worker(tag, part):
    label = tag + str(part)
    return (
        f'echo $$ >"$D/{label}.start"; for i in {{1..300}}; do test -e "$D/{label}.go" && break; sleep .1; done; touch "$D/{label}.end"; echo OK_{label}'
        + ("; exit 7" if tag == "fail" else "")
    )


def agent(command):
    return dict(
        subagent_type="general-purpose",
        description="leaf",
        prompt=do("bash", command=command),
        notify=False,
    )


def submit(tag):
    if tag in ("compact", "veto"):
        return prompt(tag, do("compact"))
    cmd = worker(tag, 0)
    if tag in ("agent", "mixed", "nested", "cancel"):
        args = agent(cmd)
        if tag == "nested":
            args.update(prompt="NEST " + json.dumps(args), description="outer")
        prompt(tag, do("agent_run", **{**args, "notify": tag == "agent"}))
    else:
        prompt(
            tag,
            do(
                "job_run",
                command=cmd,
                notify=tag in ("job", "fail", "draft", "collect", "timeout"),
                **({"timeoutSeconds": 10} if tag == "timeout" else {}),
            ),
        )
    if tag in ("mixed", "batch"):
        until(lambda: any(v.get("reply", "").startswith("ACK {") for v in rows(tag)))
        prompt(tag, do("job_run", command=worker(tag, 1), notify=False))


def go(tag, part=0):
    Path(f"{tag}{part}.go").touch()


def began(tag, part=0):
    return Path(f"{tag}{part}.start").exists()


def ended(tag, part=0):
    return Path(f"{tag}{part}.end").exists()


def done_events(tag):
    # Exclude HELLO and the explicit switch-away boundary, not a second completion.
    return sum(e["event"] == "agent_end" and not e["boundary"] for e in hooks(tag)) - 1


def sample(tags):
    snapshot = states()
    for tag in tags:
        cards = hooks(tag)[-1]["cards"]
        status = snapshot.get(tag)
        print(tag, status, "cards", len(cards), "agent_end", done_events(tag))
        check(
            tag,
            status == ("working" if staged else "done"),
            f"unexpected active verdict: {status}",
        )
        expected = (
            {"agent": 1, "cancel": 1, "mixed": 1, "nested": 2}.get(tag, 0)
            if staged
            else 0
        )
        if tag == "mixed" and ended(tag):
            expected = 0
        check(tag, len(cards) == expected, f"expected {expected} cards, got {cards}")
        if staged:
            check(tag, done_events(tag) == 0, "early agent_end")


# Keep real workers behind file gates until every parent emitted its ACK.
list(pool.map(submit, cases))
try:
    until(
        lambda: all(
            began(t) and (t not in ("mixed", "batch") or began(t, 1)) for t in cases
        )
    )
except:
    for t in cases:
        if not began(t):
            print(t, rows(t), term(handles[t], "read", "--screen")[-800:])
    raise
time.sleep(0.8)
for t in cases:
    if t not in ("compact", "veto"):
        assert any(v.get("reply", "").startswith('ACK {"id":') for v in rows(t)), rows(t)
    assert (
        not ended(t) and Path("/proc", Path(t + "0.start").read_text().strip()).exists()
    )
sample(cases)
if "collect" in cases:
    # Wait while live to collect the result before its automatic wake.
    prompt("collect", do("wait", completionOf=receipt("collect")[0]))
    until(lambda: any(v.get("t", "").startswith('DO ["wait"') for v in rows("collect")))
    time.sleep(0.5)
if "draft" in cases:
    # Hold a real, unsent Pi editor draft while a notify:true job completes.
    draft_text = "DRAFT_PENDING_724"
    term(handles["draft"], "send", "--text", draft_text)
    until(lambda: draft_text in term(handles["draft"], "read", "--screen"))
for t in cases:
    if t not in ("cancel", "stopjob", "reload", "resume", "timeout"):
        go(t)
for t in ("cancel", "stopjob"):
    if t in cases:
        prompt(t, do("stop", id=receipt(t)[0]))
if "reload" in cases:
    prompt("reload", "/reload")
    until(lambda: sum(bool(v.get("start")) for v in rows("reload")) >= 2)
time.sleep(0.9)
for t in ("mixed", "batch"):
    if t in cases:
        assert ended(t) and not ended(t, 1)
        sample([t])
        go(t, 1)
if "resume" in cases:
    prompt("resume", "/away")
    until(lambda: any(v.get("reason") == "new" for v in rows("resume")))
    time.sleep(0.6)
    prompt("resume", "/back")
    until(
        lambda: any(
            v.get("reason") == "resume" and v["session"] == rows("resume")[0]["session"]
            for v in rows("resume")
        )
    )
    time.sleep(0.7)
if "draft" in cases:
    until(lambda: ended("draft"))
    time.sleep(2.6)
    screen = term(handles["draft"], "read", "--screen")
    print("draft parked", states().get("draft"), "ends", done_events("draft"))
    check("draft", draft_text in screen, "editor draft lost")
    check(
        "draft",
        states().get("draft") == "done" and done_events("draft") == 1,
        "indefinite parked hold",
    )
    check(
        "draft",
        not any(v.get("t", "").startswith('{"from":') for v in rows("draft")),
        "premature draft wake",
    )
    term(handles["draft"], "send", "--enter")

# Confirm that session teardown leaves neither an orphan nor a stuck hold.
second = sorted(set(cases) & {"repeat", "reload", "resume"})
prior = {t: done_events(t) for t in second}
for t in second:
    check(t, prior[t] == 1, "expected one ordinary end before second job")
    print(t, "between", states().get(t), "ends", prior[t])
    prompt(t, do("job_run", command=worker(t, 1), notify=False))
    until(lambda: began(t, 1))
time.sleep(0.8)
for t in second:
    state = states().get(t)
    print(t, "second", state)
    check(t, state == ("working" if staged else "done"), "wrong second state")
    go(t, 1)
if "timeout" in cases:
    until(lambda: any(v.get("reply", "").startswith('ACK {"from":') for v in rows("timeout")), 16)
# Leave the terminal quiet beyond the final wake to catch duplicate hook posts.
time.sleep(2.6)
final = states()
for t in cases:
    ev = hooks(t)
    ends = done_events(t)
    wakes = [
        json.loads(v["t"])
        for v in rows(t)
        if v.get("role") == "user" and v["t"].startswith('{"from":')
    ]
    boundaries = sum(e["boundary"] for e in ev)
    check(t, boundaries <= int(t == "resume"), "unexpected session boundary")
    print(
        t,
        "final",
        final.get(t),
        "agent_end",
        ends,
        "wakes",
        len(wakes),
        "boundary",
        boundaries,
    )
    check(t, final.get(t) == "done" and not ev[-1]["cards"], "failed to settle")
    check(t, all(e["status"] == 204 for e in ev), "hook HTTP error")
    if t not in ("agent", "nested", "cancel", "mixed"):
        check(t, all(not e["cards"] for e in ev), "job appeared as agent")
    if t in ("agent", "job", "fail", "draft", "timeout"):
        check(t, len(wakes) == 1 and wakes[0]["from"] == receipt(t)[0], "bad wake")
        if wakes:
            check(
                t,
                "completion" in wakes[0]
                and any(v.get("reply", "").startswith('ACK {"from":') for v in rows(t)),
                "missing wake reply",
            )
        if t == "timeout" and wakes:
            check(t, wakes[0]["completion"]["reason"] == "timeout", "missing timeout")
        if t == "fail" and wakes:
            check(t, wakes[0]["completion"]["exitCode"] == 7, "missing failure")
    else:
        check(t, not wakes, "unexpected wake")
    if staged:
        check(t, ends == prior.get(t, int(t == "draft")) + 1, f"agent_end count {ends}")
    if t == "veto":
        check(t, any(v.get("continuation") == "cancelled" for v in rows(t)), "no cancellation")
        check(t, not ended(t) and sum("reply" in v for v in rows(t)) == 1, "unexpected resume")
    if t == "compact":
        check(t, any(v.get("compacted") for v in rows(t)), "no summary saved")
        check(t, any(v.get("continuation") == "success" for v in rows(t)), "no continuation")
        check(t, sum("reply" in v for v in rows(t)) == 2, "expected HELLO and resumed answer")
    if t == "collect":
        check(
            t,
            any(
                v.get("tool") == "wait" and "OK_collect0" in v.get("t", "")
                for v in rows(t)
            ),
            "result not collected",
        )
    if t in ("cancel", "stopjob"):
        check(
            t,
            not ended(t) and any(v.get("tool") == "stop" for v in rows(t)),
            "not cancelled",
        )
    elif t not in ("reload", "resume", "timeout", "veto"):
        check(t, ended(t), "worker did not finish")
    if t in ("reload", "resume", "cancel", "stopjob", "timeout"):
        pid = Path(t + "0.start").read_text().strip()
        check(t, not Path("/proc", pid).exists(), "worker still alive")
    if t in ("reload", "resume"):
        check(t, any(v.get("openWorkflow") for v in rows(t)), "workflow was not opened")
    if t in second or t in ("mixed", "batch"):
        check(t, ended(t, 1), "second worker did not finish")
    if any(i.startswith(t + ":") for i in issues):
        print(t, ev, rows(t)[-4:])
list(pool.map(lambda h: term(h, "close"), handles.values()))
if issues:
    raise SystemExit("\n".join(issues))
print(mode, "PASS")
