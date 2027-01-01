import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  fauxProvider,
  fauxAssistantMessage,
  fauxToolCall,
  contentText,
} from "@earendil-works/pi-ai";
export default function (pi: any) {
  const faux = fauxProvider({
    provider: "script",
    models: [{ id: "main", contextWindow: 200000 }],
  });
  const log = (data: any) =>
    appendFileSync(
      `${process.env.D}/${process.env.TAG}.log`,
      JSON.stringify({ time: Date.now(), ...data }) + "\n",
    );
  pi.on("session_start", (e: any, ctx: any) =>
    log({
      start: true,
      reason: e.reason,
      session: ctx.sessionManager.getSessionId(),
      pane: !!process.env.ORCA_PANE_KEY,
      owned: !!process.env.ORCA_PI_STATUS_OWNED,
    }),
  );
  if (process.env.TAG === "compact" || process.env.TAG === "veto") {
    const gate = `${process.env.D}/${process.env.TAG}0`;
    pi.on("session_before_compact", async () => {
      writeFileSync(`${gate}.start`, String(process.pid));
      for (let i = 0; i < 300 && !existsSync(`${gate}.go`); i++)
        await new Promise((resolve) => setTimeout(resolve, 100));
      if (process.env.TAG === "veto") return { cancel: true };
    });
    pi.on("session_compact", () => {
      log({ compacted: true });
      writeFileSync(`${gate}.end`, "");
    });
    pi.events.on("bitter-pi:session:continuation", (e: any) => log({ continuation: e.outcome }));
  }
  // Leave a workflow open alongside the first job. On switch/reload the
  // bridge must retire it without an end event, even if Orca parked its ID.
  const tag = process.env.TAG;
  if (tag === "resume" || tag === "reload") {
    pi.on("tool_execution_start", (e: any, ctx: any) => {
      if (e.toolName !== "job_run" || !e.args.command.includes(`${tag}0.start`)) return;
      pi.events.emit("bitter-pi:workflow:start", { sessionId: ctx.sessionManager.getSessionId(), id: "open" });
      log({ openWorkflow: true });
    });
  }
  const memo = `${process.env.D}/${process.env.TAG}.memo`;
  pi.registerCommand("away", {
    handler: async (_: string, ctx: any) => {
      writeFileSync(memo, ctx.sessionManager.getSessionFile());
      await ctx.newSession();
    },
  });
  pi.registerCommand("back", {
    handler: async (_: string, ctx: any) => {
      await ctx.switchSession(readFileSync(memo, "utf8"));
    },
  });
  pi.on("message_end", ({ message: m }: any) => {
    if (m.role === "assistant" && m.stopReason === "stop")
      log({ reply: contentText(m.content) });
  });
  async function reply({ messages }: any) {
    // Bitter Pi may append context or worker-depth notes after a prompt or tool result.
    const m = messages.findLast(
      (v: any) => v.role !== "user" || !contentText(v.content).startsWith("[Pi] "),
    );
    const t = contentText(m.content).trim();
    log({ role: m.role, tool: m.toolName, t });
    if (
      Number(process.env.DELAY_MS) > 0 &&
      (m.role === "toolResult" || (m.role === "user" && t.startsWith("DO ")))
    )
      await new Promise((r) => setTimeout(r, Number(process.env.DELAY_MS)));
    const call = (name: string, args: any) =>
      fauxAssistantMessage(fauxToolCall(name, args), { stopReason: "toolUse" });
    if (
      m.role === "toolResult" &&
      m.toolName === "agent_run" &&
      messages.some(
        (v: any) =>
          v.role === "user" && contentText(v.content).startsWith("NEST "),
      )
    )
      return call("wait", { completionOf: JSON.parse(t).id });
    if (m.role === "user" && t.startsWith("NEST "))
      return call("agent_run", JSON.parse(t.slice(5)));
    if (m.role === "user" && t.startsWith("DO ")) {
      const [name, args] = JSON.parse(t.slice(3));
      return call(name, args);
    }
    return fauxAssistantMessage("ACK " + t.slice(0, 250));
  }
  faux.setResponses(Array(500).fill(reply));
  pi.registerProvider(faux.provider);
}
