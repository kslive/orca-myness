import type { Frame } from "../protocol.ts";

const decoderConfig: VideoDecoderConfig = { codec: "avc1.64002a", optimizeForLatency: true };

export async function videoAvailable() {
  if (typeof VideoDecoder === "undefined" || typeof EncodedVideoChunk === "undefined") return false;
  try {
    return (await VideoDecoder.isConfigSupported(decoderConfig)).supported === true;
  } catch {
    return false;
  }
}

function bytes(b64: string) {
  const decoded = atob(b64);
  const data = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) data[i] = decoded.charCodeAt(i);
  return data;
}

// An Annex B SPS carries the actual profile, constraint flags and level.
export function codecFor(data: Uint8Array) {
  for (let i = 0; i + 6 < data.length; i++) {
    if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 1 && (data[i + 3] & 31) === 7) {
      return (
        "avc1." +
        Array.from(data.subarray(i + 4, i + 7), (n) => n.toString(16).padStart(2, "0")).join("")
      );
    }
  }
  return decoderConfig.codec;
}

export class Video {
  private avc: VideoDecoder | undefined;
  private context: CanvasRenderingContext2D;
  private timestamp = 0;
  private sequence = 0;
  private lastDrawn = 0;
  private stopped = false;
  private needsKey = true;
  private pictures = 0;
  skipped = 0;
  private pending: VideoFrame[] = [];
  private tick = 0;
  private due = 0;
  private interactiveUntil = 0;
  interactive() {
    this.interactiveUntil = performance.now() + 430;
  }
  private draw = (time: number) => {
    this.tick = 0;
    if (this.stopped || !this.pending.length) return;
    const active = time < this.interactiveUntil;
    if (active) {
      while (this.pending.length > 2) {
        this.pending.shift()!.close();
        this.skipped++;
      }
    }
    if (active || time + 6 >= this.due || this.pending.length > 3) {
      const image = this.pending.shift()!;
      try {
        this.show(image, image.displayWidth, image.displayHeight);
      } finally {
        image.close();
      }
      this.due = active ? time : Math.max(time - 7, this.due) + 1000 / 30;
    }
    if (this.pending.length) this.tick = requestAnimationFrame(this.draw);
  };
  private present(image: VideoFrame) {
    if (this.stopped) {
      image.close();
      return;
    }
    // Frame batches arrive over RPC. Spread them across display refreshes while
    // preferring fresh pictures if a late reply would leave more than 100 ms queued.
    this.pending.push(image);
    while (this.pending.length > 3) {
      this.pending.shift()!.close();
      this.skipped++;
    }
    if (!this.tick) this.tick = requestAnimationFrame(this.draw);
  }
  private nextPhoto: Frame | undefined;
  private photoBusy = false;
  constructor(
    private canvas: HTMLCanvasElement,
    private presented: () => void,
    private unsupported: () => void,
  ) {
    this.context = canvas.getContext("2d", { alpha: false })!;
  }
  get queue() {
    return this.pending.length + (this.avc?.decodeQueueSize ?? (this.photoBusy ? 1 : 0));
  }
  private show(image: CanvasImageSource, width: number, height: number) {
    if (this.stopped || !width || !height) return;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.context.drawImage(image, 0, 0, width, height);
    this.pictures++;
    this.presented();
  }
  fps() {
    const n = this.pictures;
    this.pictures = 0;
    return n;
  }
  private photo(frame: Frame) {
    if (this.photoBusy) {
      if (this.nextPhoto) this.skipped++;
      this.nextPhoto = frame;
      return;
    }
    const sequence = ++this.sequence;
    const img = new Image();
    this.photoBusy = true;
    const finish = () => {
      this.photoBusy = false;
      const next = this.nextPhoto;
      this.nextPhoto = undefined;
      if (next && !this.stopped) this.photo(next);
    };
    img.onload = () => {
      if (sequence > this.lastDrawn) {
        this.lastDrawn = sequence;
        this.show(img, img.naturalWidth, img.naturalHeight);
      }
      finish();
    };
    img.onerror = () => {
      finish();
      if (!this.stopped) this.unsupported();
    };
    img.src = "data:image/jpeg;base64," + frame[2];
  }
  push(frames: Frame[]) {
    for (const frame of frames) {
      if (this.stopped) return;
      const [kind, , payload] = frame;
      if (kind === 3) {
        this.photo(frame);
        continue;
      }
      const key = kind === 1;
      if (!key && this.needsKey) {
        this.skipped++;
        continue;
      }
      try {
        const data = bytes(payload);
        if (!this.avc) {
          this.avc = new VideoDecoder({
            output: (image) => {
              this.present(image);
            },
            error: () => {
              if (!this.stopped) this.unsupported();
            },
          });
          this.avc.configure({ ...decoderConfig, codec: codecFor(data) });
        }
        // The helper emits one access unit per packet, in decode order, with no B-frames.
        this.avc.decode(
          new EncodedVideoChunk({ type: key ? "key" : "delta", timestamp: this.timestamp, data }),
        );
        this.timestamp += 33333;
        this.needsKey = false;
      } catch {
        this.unsupported();
        return;
      }
    }
  }
  invalidate() {
    if (this.tick) cancelAnimationFrame(this.tick);
    this.tick = 0;
    this.due = 0;
    this.pending.splice(0).forEach((frame) => frame.close());
    if (!this.avc) return;
    if (this.avc.state !== "closed") this.avc.close();
    this.avc = undefined;
    this.needsKey = true;
  }
  close() {
    this.stopped = true;
    this.invalidate();
    this.nextPhoto = undefined;
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.canvas.hidden = true;
  }
}
