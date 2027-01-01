const { parentPort } = require('worker_threads');
const bcrypt = require('bcryptjs');

parentPort.on('message', async ({ id, op, args }) => {
  try {
    parentPort.postMessage({ id, out: await bcrypt[op](...args) });
  } catch (err) {
    parentPort.postMessage({ id, error: err.message });
  }
});
