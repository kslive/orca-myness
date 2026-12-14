import { assert, mockHost, mountWorker, test } from "orca/testing";
import { Latest, Packets } from "./pipe.ts";
import { goodInput, isHost, isQuality } from "./protocol.ts";
import { codecFor } from "./view/video.ts";
import * as main from "./worker.ts";

test("read a split header, split payload and two packets in one buffer", () => {
  const header = Buffer.alloc(13);
  header.writeUInt8(1);
  header.writeUInt32BE(3, 1);
  header.writeBigUInt64BE(123n, 5);
  const data = Buffer.concat([header, Buffer.from("abc"), header, Buffer.from("def")]);
  for (let offset = 0; offset <= data.length; offset++) {
    const p = new Packets(),
      got: unknown[] = [];
    const push = (kind: number, stamp: number, frame: Buffer) =>
      got.push([kind, stamp, frame.toString()]);
    p.push(data.subarray(0, offset), push);
    p.push(data.subarray(offset), push);
    assert.deepEqual(got, [
      [1, 123, "abc"],
      [1, 123, "def"],
    ]);
  }
});

test("malformed packet lengths are refused before allocation", () => {
  const bad = Buffer.alloc(13);
  for (const size of [0, 8388609, 4294967295]) {
    bad.writeUInt32BE(size, 1);
    assert.throws(() => new Packets().push(bad, () => assert.fail()), /Bad stream packet/);
  }
});

test("retain newest photo, require a keyframe on loss or overflow", () => {
  const q = new Latest(),
    b = Buffer.from("a");
  q.put(3, 0, b);
  q.put(3, 1, b);
  assert.deepEqual(q.read(), [[3, 1, "YQ=="]]);
  q.reset();
  assert.equal(q.put(2, 2, b), false);
  assert.equal(q.put(1, 3, b), true);
  assert.equal(q.put(2, 4, b), true);
  assert.equal(q.read().length, 2);
  assert.equal(q.put(2, 5, b), true);
  assert.equal(q.put(2, 6, Buffer.alloc(525001)), false);
  assert.deepEqual(q.read(), []);
  assert.equal(q.put(2, 7, b), false);
  assert.equal(q.put(1, 8, b), true);
  assert.equal(q.read()[0][1], 8);
});

test("parse SPS in Annex B, ignoring leading access unit delimiters", () => {
  assert.equal(
    codecFor(new Uint8Array([0, 0, 1, 9, 16, 0, 0, 0, 1, 103, 100, 0, 42])),
    "avc1.64002a",
  );
  assert.equal(codecFor(new Uint8Array([0, 0, 1, 103, 66, 192, 31])), "avc1.42c01f");
});

test("limit hosts, profiles and commands accepted from frames", () => {
  assert.ok(isHost("h" + "b".repeat(20)));
  for (const id of [
    "h",
    "/etc",
    "localhost",
    null,
    "h" + "a".repeat(20) + "\n",
    "h" + "a".repeat(21),
  ])
    assert.equal(isHost(id), false);
  for (const q of ["auto", "light", "balance", "detail"]) assert.ok(isQuality(q));
  for (const a of [
    ["m", 0, 32766],
    ["p", 30000, 800, 15],
    ["w", -1, 2],
    ["k", 91, 1, 8],
    ["b", 1, 0],
    ["t", "Привет"],
    ["reset"],
  ])
    assert.ok(goodInput(a));
  for (const a of [
    ["m", 32767, 1],
    ["p", 2000, 111, 21],
    ["p", 1, 2, -1],
    ["p", 1, 2, 0.2],
    ["m", 0.5, 0],
    ["t", "a\0b"],
    ["t", "a".repeat(951)],
    ["k", 1, 1, 16],
    ["batch", []],
    ["b", 1, 2],
    ["stop"],
    ["reset", 1],
    null,
  ])
    assert.equal(goodInput(a), false);
});

test("no panel can request an alternate address or read a missing session", async () => {
  const w = await mountWorker(main, { host: mockHost() });
  try {
    assert.deepEqual(await w.request("screen.expand", { session: "invalid" }), { shown: false });
    await assert.rejects(
      w.request("screen.open", { host: "invalid.example", quality: "auto", avc: true }),
    );
    await assert.rejects(
      w.request("screen.read", {
        session: "absent",
        quality: "auto",
        input: [],
        elapsed: 0,
        queue: 0,
      }),
    );
    assert.deepEqual(await w.request("screen.close", { session: "absent" }), { closed: false });
    const host = "h" + "a".repeat(20);
    await assert.rejects(
      w.request("screen.open", { host, window: "", quality: "auto", avc: false }),
    );
    await assert.rejects(
      w.request("screen.open", { host, window: "wrong", quality: "auto", avc: true }),
    );
    assert.deepEqual(await w.request("screen.raise", { session: "invalid" }), { accepted: false });
    assert.deepEqual(await w.request("library.windows", { host, app: "--option" }), {
      ok: false,
      error: "invalid",
    });
    assert.deepEqual(await w.request("library.close", { host, window: "../escape" }), {
      ok: false,
      error: "invalid",
    });
    assert.deepEqual(w.posts, []);
  } finally {
    await w.deactivate();
  }
});
