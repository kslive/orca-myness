import { assert, test } from "orca/testing";
import { Delivery } from "./delivery.ts";
import type { PictureBatch } from "./protocol.ts";
import { Pacing, type Priority } from "./view/pacing.ts";
import { panelError } from "./view/replies.ts";

function deferred() {
  let resolve!: (p: PictureBatch) => void;
  const promise = new Promise<PictureBatch>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
test("large keyframes stay on the requesting panel's response lane", async () => {
  const arrival = deferred();
  const channel = new Delivery("fixture", arrival.resolve);
  assert.equal(channel.read(true, 0).push, true);
  channel.put(1, 8, Buffer.alloc(210_000));
  assert.deepEqual(await arrival.promise, { sequence: 0, session: "fixture", frames: [] });
  const reply = channel.read(true, 0);
  assert.equal(reply.sequence, 1);
  assert.equal(reply.frames[0][2].length, 280_000);
  assert.deepEqual(channel.read(true, 1).frames, []);
  channel.reset();
});
test("push delivers one ordered batch and returning to reads never replays it", async () => {
  const arrival = deferred();
  const channel = new Delivery("active", arrival.resolve);
  channel.read(true, 0);
  channel.put(1, 1, Buffer.from([1]));
  channel.put(2, 2, Buffer.from([2]));
  const frame = await arrival.promise;
  assert.equal(frame.session, "active");
  assert.equal(frame.sequence, 1);
  assert.deepEqual(
    frame.frames.map((f) => f[0]),
    [1, 2],
  );
  assert.deepEqual(channel.read(false, 1).frames, []);
  channel.put(2, 3, Buffer.from([3]));
  const read = channel.read(false, 1);
  assert.equal(read.sequence, 2);
  assert.deepEqual(read.frames, [[2, 3, "Aw=="]]);
  channel.reset();
});
test("a burst reserves capacity for releases and cannot starve the library", () => {
  const pacing = new Pacing();
  const recent: number[] = [];
  for (let t = 0; t < 42_000; t++) {
    const priority: Priority = t % 800 < 80 ? "edge" : t % 2 ? "move" : "idle";
    if (pacing.wait(t, priority)) continue;
    pacing.spend(t);
    while (recent.length && recent[0] <= t - 10_000) recent.shift();
    recent.push(t);
    assert.ok(recent.length <= 105);
  }
  const motion = new Pacing();
  for (let t = 0; t <= 1000; t++) if (!motion.wait(t, "move")) motion.spend(t);
  assert.ok(motion.wait(1001, "move") > 0);
  assert.equal(motion.wait(1001, "edge"), 0);
  motion.backoff(1002, 625);
  assert.equal(motion.wait(1003, "edge"), 624);
});
test("an expired session and an occupied player are not host outages", () => {
  assert.equal(panelError({ code: "unavailable" }), "panelLost");
  assert.equal(panelError({ code: "rate_limited" }), "slowDown");
  assert.equal(panelError({ code: "conflict" }), "busy");
  assert.equal(panelError({ code: "invalid_request" }), "panelLost");
});
