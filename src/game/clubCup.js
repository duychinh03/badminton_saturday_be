const { EventEmitter } = require('events');
const mongoose = require('mongoose');
const GameClubCup = require('../models/GameClubCup');

// Knockout rules shared by the HTTP controller and the match server.
// Emits 'changed' (clubId) after any change to a club, so connected players can refresh.
const clubEvents = new EventEmitter();
const changed = (clubId) => clubEvents.emit('changed', String(clubId));

const MAX_CUP_PLAYERS = 16;
const same = (x, y) => !!x && !!y && String(x) === String(y);

// Standard bracket order (1-8, 4-5, 2-7, 3-6...): byes land on different matches, never on each other.
const bracketOrder = (size) => {
  let order = [0];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n - 1 - s]);
  }
  return order;
};

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// All matches of a fresh bracket, byes already decided.
const drawMatches = (playerIds) => {
  const size = 2 ** Math.ceil(Math.log2(Math.max(2, playerIds.length)));
  const seeds = shuffle(playerIds);
  const order = bracketOrder(size);
  const matches = [];
  for (let round = 0, n = size / 2; n >= 1; round++, n /= 2) {
    for (let slot = 0; slot < n; slot++) matches.push({ round, slot, a: null, b: null, winner: null, games: [], by: '' });
  }
  for (let slot = 0; slot < size / 2; slot++) {
    const m = matches[slot];
    m.a = seeds[order[slot * 2]] || null;
    m.b = seeds[order[slot * 2 + 1]] || null;
  }
  const first = matches.slice(0, size / 2);
  for (const m of first) if (!m.a || !m.b) settle(matches, m, m.a || m.b, 'bye');
  return matches;
};

// Records the winner and moves them on. Returns the champion's id when the final is decided.
function settle(matches, m, winner, by, games = []) {
  m.winner = winner;
  m.by = by;
  m.games = games;
  const next = matches.find((x) => x.round === m.round + 1 && x.slot === Math.floor(m.slot / 2));
  if (!next) return winner;
  next[m.slot % 2 ? 'b' : 'a'] = winner;
  return null;
}

const playable = (cup, m) => cup?.status === 'playing' && !!m && !m.winner && !!m.a && !!m.b;

const roundName = (cup, m) => {
  const left = Math.max(...cup.matches.map((x) => x.round)) - m.round;
  return ['Chung kết', 'Bán kết', 'Tứ kết'][left] || `Vòng ${m.round + 1}`;
};

// Decides one match. Does nothing if it was already decided (or the cup is gone).
const recordResult = async (cupId, matchId, winnerId, by, gamesFor) => {
  for (let attempt = 0; attempt < 5; attempt++) {
    const cup = await GameClubCup.findById(cupId);
    const m = cup?.matches.id(matchId);
    if (!playable(cup, m) || !(same(m.a, winnerId) || same(m.b, winnerId))) return null;
    const champion = settle(cup.matches, m, winnerId, by, gamesFor ? gamesFor(m) : []);
    if (champion) {
      cup.champion = champion;
      cup.status = 'done';
      cup.running = false;
      cup.finishedAt = new Date();
    }
    try {
      await cup.save();
      changed(cup.club);
      return cup;
    } catch (err) {
      if (!(err instanceof mongoose.Error.VersionError)) throw err; // two matches ended together: read again
    }
  }
  throw new Error('cup result conflict');
};

module.exports = { clubEvents, changed, same, drawMatches, settle, playable, roundName, recordResult, MAX_CUP_PLAYERS };
