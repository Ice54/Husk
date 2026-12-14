// Shared pause / resume / cancel control for long-running jobs (backup, restore).
// A job asks for a control object, passes `isCancelled` and `checkpoint` to the service, and the
// service calls `await checkpoint()` between files. While paused, checkpoint() waits; cancelling
// releases everyone so the job can unwind.
function createJobControl() {
  let paused = false;
  let cancelled = false;
  let waiters = [];

  function release() {
    const pending = waiters;
    waiters = [];
    for (const resolve of pending) resolve();
  }

  return {
    get cancelled() { return cancelled; },
    get paused() { return paused; },
    isCancelled: () => cancelled,
    isPaused: () => paused,
    cancel() {
      cancelled = true;
      release();
    },
    pause() {
      if (!cancelled) paused = true;
    },
    resume() {
      paused = false;
      release();
    },
    setPaused(value) {
      if (value) this.pause(); else this.resume();
      return paused;
    },
    async checkpoint() {
      while (paused && !cancelled) await new Promise((resolve) => waiters.push(resolve));
    },
  };
}

module.exports = { createJobControl };
