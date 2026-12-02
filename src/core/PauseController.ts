import { Emitter } from './events';

export type PauseReason = 'ad' | 'hidden' | 'blur' | 'platform' | 'purchase' | 'boot';

/** Central pause: physics, income, timers, audio all obey this. */
export class PauseController extends Emitter {
  private reasons = new Set<PauseReason>();

  get paused(): boolean {
    return this.reasons.size > 0;
  }

  has(r: PauseReason): boolean {
    return this.reasons.has(r);
  }

  pause(r: PauseReason): void {
    const was = this.paused;
    this.reasons.add(r);
    if (!was) this.emit('pause', r);
  }

  resume(r: PauseReason): void {
    if (!this.reasons.delete(r)) return;
    if (!this.paused) this.emit('resume', r);
  }
}
