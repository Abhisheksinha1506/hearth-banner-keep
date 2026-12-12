// Fixed-timestep engine loop. Sim ticks at SIM_HZ; render decoupled via rAF.
// Game-speed multiplier (Slow/Normal/Fast) is a documented original feature.

export const SIM_HZ = 20;
export const SIM_DT = 1 / SIM_HZ;

export type GameSpeed = 0.5 | 1 | 2; // slow / normal / fast

export class Engine {
  private acc = 0;
  private last = 0;
  speed: GameSpeed = 1;
  paused = false;

  constructor(
    private readonly step: (dt: number) => void,
    private readonly render: (alpha: number) => void,
  ) {}

  /** Call once per rAF frame with elapsed ms. */
  frame(nowMs: number): void {
    if (!this.last) this.last = nowMs;
    let frameDt = (nowMs - this.last) / 1000;
    this.last = nowMs;
    if (frameDt > 0.25) frameDt = 0.25; // tab-switch clamp

    if (!this.paused) {
      this.acc += frameDt * this.speed;
      while (this.acc >= SIM_DT) {
        this.step(SIM_DT);
        this.acc -= SIM_DT;
      }
    }
    this.render(this.acc / SIM_DT);
  }

  setSpeed(s: GameSpeed): void { this.speed = s; }
  togglePause(): void { this.paused = !this.paused; }
}
