const mongoose = require('mongoose');

// `player` is a Member or GameGuest id (same as GameProfile.member). Unique: one club per player.
const gameClubMemberSchema = new mongoose.Schema(
  {
    club: { type: mongoose.Schema.Types.ObjectId, ref: 'GameClub', required: true, index: true },
    player: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('GameClubMember', gameClubMemberSchema);
