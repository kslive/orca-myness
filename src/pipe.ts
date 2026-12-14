// myness-link writes a 13-byte header followed by JSON, an Annex B access unit or a JPEG.
import type { Frame } from "./protocol.ts";

export class Packets {
  private header = Buffer.alloc(13);
  private filled = 0;
  private body: Buffer | undefined;
  private used = 0;
  push(chunk: Buffer, consume: (kind: number, stamp: number, body: Buffer) => void) {
    let pos = 0;
    while (pos < chunk.length) {
      if (!this.body) {
        const take = Math.min(13 - this.filled, chunk.length - pos);
        chunk.copy(this.header, this.filled, pos, pos + take);
        this.filled += take;
        pos += take;
        if (this.filled !== 13) return;
        const n = this.header.readUInt32BE(1);
        if (this.header[0] > 3 || !n || n > 8388608) throw new Error("Bad stream packet");
        this.body = Buffer.allocUnsafe(n);
        this.used = 0;
      }
      const n = Math.min(this.body.length - this.used, chunk.length - pos);
      chunk.copy(this.body, this.used, pos, pos + n);
      pos += n;
      this.used += n;
      if (this.used === this.body.length) {
        const data = this.body;
        this.filled = 0;
        this.body = undefined;
        consume(this.header[0], Number(this.header.readBigUInt64BE(5)), data);
      }
    }
  }
}

// Keep a single JPEG or an unbroken run of H.264 frames. Never feed an orphaned P-frame
// to the decoder and never send a JSON reply close to the 1 MiB bridge cap.
export class Latest {
  private queue: Frame[] = [];
  private bytes = 0;
  private keyNeeded = true;
  skipped = 0;
  get size() {
    return this.bytes;
  }
  reset() {
    this.skipped += this.queue.length;
    this.keyNeeded = true;
    this.queue = [];
    this.bytes = 0;
  }
  put(kind: number, stamp: number, data: Buffer): boolean {
    if (kind === 3 || kind === 1) this.reset();
    if (this.keyNeeded && kind === 2) {
      this.skipped++;
      return false;
    }
    if (this.bytes + data.length > 525000 || this.queue.length >= 12) {
      this.reset();
      this.skipped++;
      return false;
    }
    this.keyNeeded = false;
    this.bytes += data.length;
    this.queue.push([kind, stamp, data.toString("base64")]);
    return true;
  }
  read() {
    const next = this.queue;
    this.queue = [];
    this.bytes = 0;
    return next;
  }
}
