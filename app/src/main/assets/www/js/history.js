// Runs edits one at a time and in order, with undo and redo.
export class History {
  constructor(state, onChange) { this.state = state; this.past = []; this.future = []; this.queue = []; this.busy = false; this.onChange = onChange; }
  // An edit is an async function from the current route to a new one.
  run(edit) {
    return new Promise((done) => { this.queue.push({ edit, done }); this.pump(); });
  }
  async pump() {
    if (this.busy) return;
    this.busy = true;
    while (this.queue.length) {
      const job = this.queue[0], epoch = this.epoch;
      this.onChange('busy');
      let next = null;
      try { next = await job.edit(this.state); } catch (e) { console.error(e); }
      if (epoch === this.epoch && this.queue[0] === job) {
        this.queue.shift();
        if (next && next !== this.state) { this.past.push(this.state); if (this.past.length > 100) this.past.shift(); this.future = []; this.state = next; }
      }
      job.done();
    }
    this.busy = false;
    this.onChange('idle');
  }
  // While taps are still being worked out, undo drops the newest one.
  undo() {
    if (this.queue.length) { const j = this.queue.pop(); j.done(); this.epoch = this.queue.length ? this.epoch : {}; this.onChange('busy'); return; }
    if (!this.past.length) return;
    this.future.push(this.state); this.state = this.past.pop(); this.onChange('idle');
  }
  redo() {
    if (this.queue.length || !this.future.length) return;
    this.past.push(this.state); this.state = this.future.pop(); this.onChange('idle');
  }
  cancelPending() { this.queue.forEach((j) => j.done()); this.queue = []; this.epoch = {}; }
  // Opening a saved route starts a fresh history.
  reset(state) { this.cancelPending(); this.state = state; this.past = []; this.future = []; this.onChange('idle'); }
}
