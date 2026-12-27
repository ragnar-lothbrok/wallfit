/** Undo and redo over saved states. No page code in this file. */
export class History {
  private past: string[] = [];
  private future: string[] = [];
  private tag = '';
  private at = 0;
  private now: string;
  private limit: number;

  constructor(now = '', limit = 100) { this.now = now; this.limit = limit; }

  /** Start again from this state, for example after a new photo. */
  reset(now: string) { this.now = now; this.past = []; this.future = []; this.tag = ''; }

  /** Take this state as the current one without making it a step to undo. */
  rebase(now: string) { this.now = now; }

  /**
   * Record a change. Returns false when nothing changed.
   * Changes with the same tag less than 1.5 seconds apart count as one step,
   * so a run of arrow keys or typed digits is undone together.
   */
  commit(next: string, tag = '', time = Date.now()): boolean {
    if (next === this.now) return false;
    if (!(tag && tag === this.tag && time - this.at < 1500)) {
      this.past.push(this.now);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.now = next; this.future = []; this.tag = tag; this.at = time;
    return true;
  }

  undo(): string | null { return this.step(this.past, this.future); }
  redo(): string | null { return this.step(this.future, this.past); }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  private step(from: string[], to: string[]): string | null {
    const s = from.pop();
    if (s === undefined) return null;
    to.push(this.now); this.now = s; this.tag = '';
    return s;
  }
}
