const mongoose = require('mongoose');

const COLORS = ['blue', 'emerald', 'violet', 'rose', 'amber', 'cyan'];

// A club that a player runs inside the badminton game.
const gameClubSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 30 },
    description: { type: String, trim: true, maxlength: 160, default: '' },
    color: { type: String, enum: COLORS, default: COLORS[0] },
    // Invite code. `open`: anyone may join from the list without it.
    code: { type: String, required: true, unique: true },
    open: { type: Boolean, default: false },
    owner: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('GameClub', gameClubSchema);
module.exports.COLORS = COLORS;
