import { assert, test } from "orca/testing";
import { lowDelayKey } from "./avc.ts";

// A format description with cropping, video signal and colour information.
// No slice data or image. 42 x 90 macroblocks, pic_order_cnt_type 0, one reference.
const sps = "27640020ac5680a80b5eb9b810101010";
const restricted = "27640020ac5680a80b5eb9b81010103682211a80";
const packet = (header: string) => Buffer.from("00000001" + header + "0000000128ee3cb0", "hex");

test("AVC declares zero reorder while preserving colour, cropping and picture data", () => {
  const rest = Buffer.from("00000001060580000000016512345678", "hex");
  const frame = Buffer.concat([packet(sps), rest]);
  const result = lowDelayKey(frame);
  assert.deepEqual(result, Buffer.concat([packet(restricted), rest]));
  assert.deepEqual(frame, Buffer.concat([packet(sps), rest]));
  assert.equal(lowDelayKey(result), result);
});

test("AVC leaves unsupported and truncated headers alone", () => {
  const good = packet(sps);
  for (const other of [
    Buffer.alloc(0),
    Buffer.alloc(210_000),
    packet("2742" + sps.slice(4)),
    packet("67" + "00".repeat(257)),
    packet("27640020ac5680a80b5eb9b810101012"),
    packet("27640020ac5680a80b5eb9b8000003"),
    packet("27640020ac5680a80b5eb9b800000305"),
    packet("27" + "ff".repeat(30)),
    good.subarray(0, 21),
    good.subarray(1),
  ])
    assert.equal(lowDelayKey(other), other);
  for (let i = 0; i < good.length - 4; i++) {
    const partial = good.subarray(0, i);
    assert.equal(lowDelayKey(partial), partial);
  }
});
