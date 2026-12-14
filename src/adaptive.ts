import type { Read, Quality, Watch } from "./protocol.ts";
export function level(q: Quality) {
  return q === "light" ? 0 : q === "detail" ? 2 : 1;
}

// The encoder is reconfigured on the remote Mac. Never let a momentary network
// spike reconfigure it during a swipe. Samples within one RTT share a vote.
export class AdaptiveQuality {
  private down = new Set<number>();
  private wait = 0;
  private next = 0;
  private downCount = 0;
  private upCount = 0;
  private nextChange = 0;
  reset() {
    this.down.clear();
    this.wait = 0;
    this.next = 0;
    this.downCount = this.upCount = this.nextChange = 0;
  }
  observe(state: Pick<Watch, "quality" | "level" | "status" | "rtt">, read: Read, time: number) {
    const automatic = read.quality === "auto";
    for (const action of read.input) {
      if (action[0] === "b") {
        if (action[2]) this.down.add(action[1]);
        else this.down.delete(action[1]);
      }
      if (action[0] === "reset") this.down.clear();
      if (action[0] !== "m") this.wait = time + 680;
    }
    if (state.quality !== read.quality) {
      state.quality = read.quality;
      this.upCount = this.downCount = 0;
      this.nextChange = time + 2000;
    }
    if (this.down.size > 0) return;
    if (!automatic) {
      state.level = level(read.quality);
      return;
    }
    if (
      state.status !== "stream" ||
      read.elapsed <= 0 ||
      time < this.next ||
      time < this.nextChange ||
      time < this.wait
    )
      return;
    this.next = time + 550;
    const bad = read.elapsed > 153 || read.queue >= 3 || state.rtt > 98;
    const smooth = read.elapsed <= 72 && read.queue < 2 && state.rtt > 0 && state.rtt < 47;
    this.downCount = bad ? this.downCount + 1 : Math.max(0, this.downCount - 1);
    this.upCount = smooth ? this.upCount + 1 : 0;
    const change =
      this.downCount >= 4 && state.level > 0 ? -1 : this.upCount >= 8 && state.level < 2 ? 1 : 0;
    if (change) {
      state.level += change;
      this.nextChange = time + (change < 0 ? 4500 : 2700);
      this.upCount = this.downCount = 0;
    }
  }
}
