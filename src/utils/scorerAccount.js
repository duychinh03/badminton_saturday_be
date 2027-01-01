const Admin = require('../models/Admin');
const { hashPassword, checkPassword } = require('./passwords');

const OLD_DEFAULT = '12345678';
const MIN_LENGTH = 8;

// The "admin" account that only enters tournament scores. Its password comes from SCORER_PASSWORD:
// set or change that variable and restart to set or change the password.
async function ensureScorerAccount(wanted = process.env.SCORER_PASSWORD) {
  const usable = typeof wanted === 'string' && wanted.length >= MIN_LENGTH && wanted !== OLD_DEFAULT;
  if (wanted && !usable) {
    console.warn(`⚠️ SCORER_PASSWORD ignored: use at least ${MIN_LENGTH} characters and not the old default`);
  }

  const scorer = await Admin.findOne({ username: 'admin' });
  if (!scorer) {
    if (!usable) {
      console.warn('⚠️ No scorer account "admin" yet: set SCORER_PASSWORD and restart to create it');
      return;
    }
    await Admin.create({ username: 'admin', password: await hashPassword(wanted, 12), name: 'Trọng Tài Tỉ Số', role: 'scorer' });
    console.log('✅ Scorer account "admin" created');
    return;
  }

  let changed = false;
  if (scorer.role !== 'scorer') {
    scorer.role = 'scorer';
    changed = true;
  }
  if (usable) {
    if (!(await checkPassword(wanted, scorer.password))) {
      scorer.password = await hashPassword(wanted, 12);
      changed = true;
      console.log('✅ Scorer password updated from SCORER_PASSWORD');
    }
  } else if (await checkPassword(OLD_DEFAULT, scorer.password)) {
    console.warn('⚠️ SECURITY: scorer account "admin" still uses the old default password. Set SCORER_PASSWORD and restart');
  }
  if (changed) await scorer.save();
}

module.exports = { ensureScorerAccount };
