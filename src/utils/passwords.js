const path = require('path');
const { Worker } = require('worker_threads');
const bcrypt = require('bcryptjs');

// Password hashing on its own thread. bcryptjs holds its thread for up to 100 ms at a time, which
// would freeze every live match each time somebody logs in.

let worker = null;
let nextId = 1;
const jobs = new Map(); // id -> { op, args, resolve, reject }

const runHere = ({ op, args, resolve, reject }) => bcrypt[op](...args).then(resolve, reject);

function getWorker() {
  if (worker) return worker;
  const w = new Worker(path.join(__dirname, 'passwordWorker.js'));
  w.unref(); // never keeps the process alive by itself
  w.on('message', ({ id, out, error }) => {
    const job = jobs.get(id);
    jobs.delete(id);
    if (!jobs.size) w.unref();
    if (error) job?.reject(new Error(error));
    else job?.resolve(out);
  });
  // If the thread dies, finish its work here; the next call starts a new one.
  const lost = () => {
    if (worker !== w) return;
    worker = null;
    const left = [...jobs.values()];
    jobs.clear();
    left.forEach(runHere);
  };
  w.on('error', (err) => {
    console.error('Password thread error:', err.message);
    lost();
  });
  w.on('exit', lost);
  worker = w;
  return w;
}

function run(op, args) {
  return new Promise((resolve, reject) => {
    const job = { op, args, resolve, reject };
    const id = nextId++;
    try {
      const w = getWorker();
      w.ref();
      jobs.set(id, job);
      w.postMessage({ id, op, args });
    } catch (err) {
      jobs.delete(id);
      runHere(job);
    }
  });
}

module.exports = {
  hashPassword: (plain, rounds = 10) => run('hash', [plain, rounds]),
  checkPassword: (plain, hash) => run('compare', [plain, hash]),
};
