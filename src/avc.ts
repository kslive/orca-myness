// The bundled Myness encoder disables frame reordering. On some Macs VideoToolbox
// omits the corresponding SPS restriction. WebKit then holds several pictures
// even when optimizeForLatency is on. Signal the encoder's actual bound in VUI
// (H.264 sections 7.3.2.1.1 and E.1.1) without changing the coded pictures.
const start = Buffer.from([0, 0, 0, 1]);

function golomb(n: number) {
  const value = (n + 1).toString(2);
  return "0".repeat(value.length - 1) + value;
}

function restrictedSps(escaped: Buffer): Buffer | undefined {
  let bits = "";
  for (let i = 0; i < escaped.length; i++) {
    if (i >= 2 && escaped[i - 1] === 0 && escaped[i - 2] === 0 && escaped[i] <= 3) {
      if (escaped[i] !== 3 || !(escaped[i + 1] <= 3)) return;
      i++;
    }
    bits += escaped[i].toString(2).padStart(8, "0");
  }
  let p = 0;
  function take(n = 1): number {
    if (p + n > bits.length) throw new RangeError();
    const at = p;
    p += n;
    return parseInt(bits.slice(at, p), 2);
  }
  function ue() {
    const zeros = bits.indexOf("1", p) - p;
    if (zeros < 0 || zeros > 16) throw new RangeError();
    p += zeros;
    return take(zeros + 1) - 1;
  }
  // Accept only the progressive, 8-bit 4:2:0 High profile emitted by the link.
  if (take(8) !== 100 || take(8) !== 0 || !take(8) || ue() > 31) return;
  if (ue() !== 1 || ue() || ue() || take() || take()) return;
  if (ue() > 12 || ue() !== 0 || ue() > 12) return;
  const refs = ue();
  if (refs < 1 || refs > 16 || take() || ue() > 511 || ue() > 511 || !take()) return;
  take(); // direct_8x8_inference_flag
  if (take()) for (let i = 0; i < 4; i++) ue();
  const vuiAt = p;
  const vui = take();
  if (vui) {
    if (take() && take(8) === 255) take(32);
    if (take()) take();
    if (take()) {
      take(4);
      if (take()) take(24);
    }
    if (take()) {
      ue();
      ue();
    }
    if (take()) p += 65;
    if (take() || take()) return; // HRD
    take(); // pic_struct_present_flag
    if (take()) return; // honor explicit restrictions
  }
  if (!/^10{0,7}$/.test(bits.slice(p))) return;
  const header = vui ? bits.slice(0, p - 1) : bits.slice(0, vuiAt) + "100000000";
  // Allow cross-picture motion, keep the default limits, zero reorder, retain references.
  const next = header + "11" + [2, 1, 16, 16, 0, refs].map(golomb).join("") + "1";
  const packed = next.padEnd(Math.ceil(next.length / 8) * 8, "0");
  const out: number[] = [];
  for (let i = 0; i < packed.length; i += 8) {
    const b = parseInt(packed.slice(i, i + 8), 2);
    if (b <= 3 && out.at(-1) === 0 && out.at(-2) === 0) out.push(3);
    out.push(b);
  }
  return Buffer.from(out);
}

export function lowDelayKey(key: Buffer): Buffer {
  // Native Annex B always starts an IDR packet with one SPS followed by a PPS.
  const prefix = key.subarray(0, 266);
  if (!prefix.subarray(0, 4).equals(start) || (prefix[4] & 0x9f) !== 7) return key;
  const end = prefix.indexOf(start, 5);
  if (end < 10 || end > 261 || (prefix[end + 4] & 0x9f) !== 8) return key;
  try {
    const sps = restrictedSps(prefix.subarray(5, end));
    if (sps) return Buffer.concat([key.subarray(0, 5), sps, key.subarray(end)]);
  } catch {
    // An unfamiliar or incomplete header stays untouched.
  }
  return key;
}
