const test = require('node:test');
const assert = require('node:assert/strict');
const { createJobControl } = require('../electron/services/job-control.cjs');

test('job control pauses and resumes checkpoints', async () => {
  const control = createJobControl();
  let reached = 0;
  const job = (async () => {
    reached++;
    await control.checkpoint();
    reached++;
    control.pause();
    const waiting = control.checkpoint().then(() => { reached++; });
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(reached, 2);
    control.resume();
    await waiting;
  })();
  await job;
  assert.equal(reached, 3);
});

test('job control cancel releases paused checkpoint', async () => {
  const control = createJobControl();
  control.pause();
  const pending = control.checkpoint();
  control.cancel();
  await pending;
  assert.equal(control.cancelled, true);
  assert.equal(control.paused, true);
});
