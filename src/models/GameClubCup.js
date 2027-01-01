const mongoose = require('mongoose');

const cupMatchSchema = new mongoose.Schema({
  round: { type: Number, required: true }, // 0 = first round; the last round is the final
  slot: { type: Number, required: true }, // the winner goes to slot/2 of the next round
  a: { type: mongoose.Schema.Types.ObjectId, default: null },
  b: { type: mongoose.Schema.Types.ObjectId, default: null },
  winner: { type: mongoose.Schema.Types.ObjectId, default: null },
  games: { type: [[Number]], default: [] }, // [a, b] points per game
  by: { type: String, enum: ['', 'match', 'forfeit', 'walkover', 'bye'], default: '' },
});

// A knockout tournament between members of one club, played as live online matches.
const gameClubCupSchema = new mongoose.Schema(
  {
    club: { type: mongoose.Schema.Types.ObjectId, ref: 'GameClub', required: true },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    format: { type: String, enum: ['quick', 'standard', 'bo3'], default: 'quick' },
    status: { type: String, enum: ['open', 'playing', 'done'], default: 'open' },
    running: { type: Boolean, default: true }, // false once done; only here for the unique index below
    // Names are kept as they were at the draw, for cups whose players have since left
    players: { type: [{ _id: false, id: mongoose.Schema.Types.ObjectId, name: String }], default: [] },
    matches: { type: [cupMatchSchema], default: [] },
    champion: { type: mongoose.Schema.Types.ObjectId, default: null },
    finishedAt: { type: Date },
  },
  { timestamps: true, optimisticConcurrency: true }
);

gameClubCupSchema.index({ club: 1, createdAt: -1 });
// Only one unfinished cup per club
gameClubCupSchema.index({ club: 1 }, { name: 'one_running_cup', unique: true, partialFilterExpression: { running: true } });

module.exports = mongoose.model('GameClubCup', gameClubCupSchema);
