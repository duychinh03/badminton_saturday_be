/**
 * Seed script - create the admin accounts or change their passwords.
 *
 *   ADMIN_PASSWORD='...' SCORER_PASSWORD='...' npm run seed
 *
 * Passwords are never written in the code. An account whose variable is missing is left alone.
 * (On a running server, SCORER_PASSWORD is also applied at startup.)
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const Admin = require('../models/Admin');
const config = require('../config');
const { hashPassword } = require('../utils/passwords');

const ACCOUNTS = [
  { username: 'chinhdd', name: 'Đoàn Duy Chinh', role: 'admin', env: 'ADMIN_PASSWORD' },
  { username: 'admin', name: 'Trọng Tài Tỉ Số', role: 'scorer', env: 'SCORER_PASSWORD' },
];

const seedAdmin = async () => {
  const todo = ACCOUNTS.filter((a) => process.env[a.env]);
  const weak = todo.filter((a) => process.env[a.env].length < 8);
  if (!todo.length || weak.length) {
    console.error(weak.length
      ? `❌ At least 8 characters needed: ${weak.map((a) => a.env).join(', ')}`
      : '❌ Nothing to do: set ADMIN_PASSWORD and/or SCORER_PASSWORD');
    process.exit(1);
  }

  let code = 0;
  try {
    await mongoose.connect(config.MONGODB_URI);
    for (const { username, name, role, env } of todo) {
      const password = await hashPassword(process.env[env], 12);
      const old = await Admin.findOneAndUpdate({ username }, { $set: { password, name, role } }, { upsert: true });
      console.log(`✅ ${old ? 'Password updated' : 'Account created'}: ${username} (${role})`);
    }
  } catch (error) {
    console.error('❌ Seed error:', error.message);
    code = 1;
  } finally {
    await mongoose.disconnect();
    process.exit(code);
  }
};

seedAdmin();
