// Passive Node diagnostics, no changes to hook delivery or payload.
const { subscribe } = require("node:diagnostics_channel"),
  fs = require("node:fs");
const bodies = new WeakMap();
subscribe("undici:request:bodyChunkSent", ({ request, chunk }) => {
  if (request.path === "/hook/pi")
    bodies.set(
      request,
      (bodies.get(request) || "") + Buffer.from(chunk).toString(),
    );
});
subscribe("undici:request:headers", ({ request, response }) => {
  if (!bodies.has(request)) return;
  try {
    const { payload: p } = JSON.parse(bodies.get(request));
    fs.appendFileSync(
      `${process.env.D}/${process.env.TAG}.hooks`,
      JSON.stringify({
        time: Date.now(),
        status: response.statusCode,
        event: p.hook_event_name,
        boundary: p.session_boundary === true,
        cards: p.subagents || [],
      }) + "\n",
    );
  } catch {}
});
