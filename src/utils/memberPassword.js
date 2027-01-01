const Member = require('../models/Member');

// The password club members were first given. It was shown publicly, so nobody may keep or reuse it.
const DEFAULT_PASSWORD = '12345678';
const MIN_LENGTH = 8;

// Why this password cannot be used, or null if it is fine.
const passwordProblem = (password, username) => {
  if (typeof password !== 'string' || password.trim().length < MIN_LENGTH) return `Mật khẩu phải có ít nhất ${MIN_LENGTH} ký tự`;
  if (password === DEFAULT_PASSWORD) return 'Không được dùng mật khẩu mặc định, hãy chọn mật khẩu khác';
  if (username && password.toLowerCase() === String(username).toLowerCase()) return 'Mật khẩu không được trùng tên đăng nhập';
  return null;
};

// Until a member has chosen their own password, their login only allows changing it. Read from the
// database each time, so it also holds for logins made before the password was reset.
const mustChangePassword = async (memberId) => {
  const member = await Member.findById(memberId).select('isFirstLogin');
  return !!member?.isFirstLogin;
};

const MUST_CHANGE = { code: 'PASSWORD_CHANGE_REQUIRED', message: 'Bạn cần đổi mật khẩu trước khi tiếp tục' };

module.exports = { DEFAULT_PASSWORD, MUST_CHANGE, passwordProblem, mustChangePassword };
