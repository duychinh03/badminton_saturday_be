const crypto = require('crypto');
const mongoose = require('mongoose');
const GameClub = require('../models/GameClub');
const GameClubMember = require('../models/GameClubMember');
const GameClubCup = require('../models/GameClubCup');
const GameProfile = require('../models/GameProfile');
const { changed, same, drawMatches, playable, recordResult, MAX_CUP_PLAYERS } = require('../game/clubCup');
const { FORMATS } = require('../game/physics');

const MAX_MEMBERS = 50;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join('');

const text = (v) =>
  (typeof v === 'string' ? v : '')
    .replace(/[\u0000-\u001f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// A refusal the player should read; anything else becomes a 500
const refuse = (status, message) => Object.assign(new Error(message), { status });
const handler = (fn) => async (req, res) => {
  try {
    res.json({ success: true, ...(await fn(req)) });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error('Game club error:', error);
    res.status(500).json({ message: 'Lỗi máy chủ, thử lại nhé' });
  }
};

const findClub = async (id) => {
  const club = mongoose.isValidObjectId(id) ? await GameClub.findById(id) : null;
  if (!club) throw refuse(404, 'CLB không còn tồn tại');
  return club;
};
const ownClub = async (req) => {
  const club = await findClub(req.params.clubId);
  if (!same(club.owner, req.player.id)) throw refuse(403, 'Chỉ chủ CLB mới làm được việc này');
  return club;
};
const findCup = async (club, id) => {
  const cup = mongoose.isValidObjectId(id) ? await GameClubCup.findOne({ _id: id, club: club._id }) : null;
  if (!cup) throw refuse(404, 'Giải đấu không còn tồn tại');
  return cup;
};
const saveCup = async (cup) => {
  try {
    await cup.save();
  } catch (error) {
    if (error instanceof mongoose.Error.VersionError) throw refuse(409, 'Giải vừa thay đổi, hãy thử lại');
    throw error;
  }
};

// id -> how the player appears in the game
const peopleOf = async (ids) => {
  const rows = await GameProfile.find({ member: { $in: ids } }).select('member kind nickname rating wins losses').populate('member', 'name avatarUrl');
  return new Map(
    rows
      .filter((r) => r.member)
      .map((r) => [
        String(r.member._id),
        {
          id: r.member._id,
          name: r.nickname || r.member.name,
          avatarUrl: r.member.avatarUrl || '',
          guest: r.kind === 'GameGuest',
          rating: r.rating,
          wins: r.wins,
          losses: r.losses,
        },
      ])
  );
};

const clubFields = (body) => {
  const name = text(body?.name);
  const description = text(body?.description);
  if (name.length < 3 || name.length > 30) throw refuse(400, 'Tên CLB cần từ 3 đến 30 ký tự');
  if (description.length > 160) throw refuse(400, 'Giới thiệu tối đa 160 ký tự');
  return { name, description, color: GameClub.COLORS.includes(body?.color) ? body.color : GameClub.COLORS[0], open: body?.open === true };
};

const card = (club, members) => ({ id: club._id, name: club.name, description: club.description, color: club.color, open: club.open, members });

const join = async (club, player) => {
  if ((await GameClubMember.countDocuments({ club: club._id })) >= MAX_MEMBERS) throw refuse(400, `CLB đã đủ ${MAX_MEMBERS} người`);
  await GameProfile.ensure(player.id, player.kind);
  try {
    await GameClubMember.create({ club: club._id, player: player.id });
  } catch (error) {
    if (error.code === 11000) throw refuse(409, 'Bạn đang ở một CLB rồi, hãy rời CLB đó trước');
    throw error;
  }
  changed(club._id);
};

// Leaving or being removed also withdraws from a cup that has not been drawn yet
const dropMember = async (club, playerId) => {
  const gone = await GameClubMember.findOneAndDelete({ club: club._id, player: playerId });
  if (!gone) throw refuse(404, 'Người này không ở trong CLB');
  await GameClubCup.updateMany({ club: club._id, status: 'open' }, { $pull: { players: { id: gone.player } }, $inc: { __v: 1 } });
  changed(club._id);
};

module.exports = {
  // GET /api/game/clubs
  list: handler(async (req) => {
    const counts = await GameClubMember.aggregate([{ $group: { _id: '$club', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 100 }]);
    const clubs = new Map((await GameClub.find({ _id: { $in: counts.map((c) => c._id) } })).map((c) => [String(c._id), c]));
    const mine = req.player && (await GameClubMember.findOne({ player: req.player.id }));
    return {
      mine: mine?.club || null,
      clubs: counts.filter((c) => clubs.has(String(c._id))).map((c) => card(clubs.get(String(c._id)), c.n)),
    };
  }),

  // GET /api/game/clubs/:clubId
  get: handler(async (req) => {
    const club = await findClub(req.params.clubId);
    const [rows, cups] = await Promise.all([
      GameClubMember.find({ club: club._id }).sort({ createdAt: 1 }),
      GameClubCup.find({ club: club._id }).sort({ createdAt: -1 }).limit(20),
    ]);
    const people = await peopleOf([...rows.map((r) => r.player), ...cups.flatMap((c) => c.players.map((p) => p.id))]);
    const isMember = !!req.player && rows.some((r) => same(r.player, req.player.id));
    return {
      club: {
        ...card(club, rows.length),
        owner: club.owner,
        isOwner: !!req.player && same(club.owner, req.player.id),
        isMember,
        code: isMember ? club.code : undefined,
        people: rows.map((r) => people.get(String(r.player))).filter(Boolean),
        cups: cups.map((c) => ({
          id: c._id,
          name: c.name,
          format: c.format,
          status: c.status,
          champion: c.champion,
          createdAt: c.createdAt,
          finishedAt: c.finishedAt,
          players: c.players.map((p) => ({ id: p.id, name: p.name, avatarUrl: '', ...people.get(String(p.id)) })),
          matches: c.matches.map((m) => ({ id: m._id, round: m.round, slot: m.slot, a: m.a, b: m.b, winner: m.winner, games: m.games, by: m.by })),
        })),
      },
    };
  }),

  // POST /api/game/clubs — needs an account: a guest profile can be opened by typing its name
  create: handler(async (req) => {
    if (req.player.kind !== 'Member') throw refuse(403, 'Hãy đăng nhập tài khoản để tạo CLB (khách chỉ tham gia được)');
    const fields = clubFields(req.body);
    if (await GameClubMember.exists({ player: req.player.id })) throw refuse(409, 'Bạn đang ở một CLB rồi, hãy rời CLB đó trước');
    let club = null;
    for (let i = 0; !club; i++) {
      try {
        club = await GameClub.create({ ...fields, owner: req.player.id, code: newCode() });
      } catch (error) {
        if (error.code !== 11000) throw error;
        if (error.keyPattern?.owner || i > 4) throw refuse(409, 'Bạn đã có CLB rồi');
      }
    }
    try {
      await join(club, req.player);
    } catch (error) {
      await GameClub.deleteOne({ _id: club._id });
      throw error;
    }
    return { clubId: club._id };
  }),

  // PUT /api/game/clubs/:clubId
  update: handler(async (req) => {
    const club = await ownClub(req);
    club.set(clubFields(req.body));
    await club.save();
    changed(club._id);
    return {};
  }),

  // DELETE /api/game/clubs/:clubId
  remove: handler(async (req) => {
    const club = await ownClub(req);
    await GameClubCup.deleteMany({ club: club._id });
    await GameClubMember.deleteMany({ club: club._id });
    await club.deleteOne();
    changed(club._id);
    return {};
  }),

  // POST /api/game/clubs/join  { code } or { clubId } (open clubs)
  join: handler(async (req) => {
    let club;
    if (req.body?.clubId) {
      club = await findClub(String(req.body.clubId));
      if (!club.open) throw refuse(403, 'CLB này cần mã mời');
    } else {
      club = await GameClub.findOne({ code: text(req.body?.code).toUpperCase() });
      if (!club) throw refuse(404, 'Mã mời không đúng');
    }
    await join(club, req.player);
    return { clubId: club._id, name: club.name };
  }),

  // POST /api/game/clubs/:clubId/leave
  leave: handler(async (req) => {
    const club = await findClub(req.params.clubId);
    if (same(club.owner, req.player.id)) throw refuse(400, 'Chủ CLB không rời được, chỉ có thể giải tán CLB');
    await dropMember(club, req.player.id);
    return {};
  }),

  // DELETE /api/game/clubs/:clubId/members/:playerId
  kick: handler(async (req) => {
    const club = await ownClub(req);
    const { playerId } = req.params;
    if (!mongoose.isValidObjectId(playerId) || same(playerId, club.owner)) throw refuse(400, 'Không thể mời người này ra');
    await dropMember(club, playerId);
    return {};
  }),

  // POST /api/game/clubs/:clubId/cups  { name, format }
  createCup: handler(async (req) => {
    const club = await ownClub(req);
    const name = text(req.body?.name);
    if (name.length < 3 || name.length > 40) throw refuse(400, 'Tên giải cần từ 3 đến 40 ký tự');
    if (!Object.hasOwn(FORMATS, String(req.body?.format))) throw refuse(400, 'Thể thức không hợp lệ');
    try {
      await GameClubCup.create({ club: club._id, name, format: req.body.format });
    } catch (error) {
      if (error.code === 11000) throw refuse(409, 'CLB đang có một giải chưa xong');
      throw error;
    }
    changed(club._id);
    return {};
  }),

  // POST /api/game/clubs/:clubId/cups/:cupId/entry  { join: boolean }
  entry: handler(async (req) => {
    const club = await findClub(req.params.clubId);
    const cup = await findCup(club, req.params.cupId);
    if (cup.status !== 'open') throw refuse(400, 'Giải đã bốc thăm, không đổi đăng ký được nữa');
    const me = req.player.id;
    if (!(await GameClubMember.exists({ club: club._id, player: me }))) throw refuse(403, 'Chỉ thành viên CLB mới đăng ký được');
    const open = { _id: cup._id, status: 'open' };
    if (req.body?.join === false) {
      await GameClubCup.updateOne(open, { $pull: { players: { id: me } }, $inc: { __v: 1 } });
    } else {
      const name = (await peopleOf([me])).get(String(me))?.name || 'Người chơi';
      const done = await GameClubCup.updateOne(
        { ...open, 'players.id': { $ne: me }, [`players.${MAX_CUP_PLAYERS - 1}`]: { $exists: false } },
        { $push: { players: { id: me, name } }, $inc: { __v: 1 } }
      );
      if (!done.matchedCount && !(await GameClubCup.exists({ ...open, 'players.id': me }))) {
        throw refuse(409, `Giải đã đủ ${MAX_CUP_PLAYERS} người hoặc vừa bốc thăm`);
      }
    }
    changed(club._id);
    return {};
  }),

  // POST /api/game/clubs/:clubId/cups/:cupId/start
  startCup: handler(async (req) => {
    const club = await ownClub(req);
    const cup = await findCup(club, req.params.cupId);
    if (cup.status !== 'open') throw refuse(400, 'Giải đã bốc thăm rồi');
    if (cup.players.length < 2) throw refuse(400, 'Cần ít nhất 2 người đăng ký');
    const people = await peopleOf(cup.players.map((p) => p.id));
    cup.players.forEach((p) => {
      p.name = people.get(String(p.id))?.name || p.name;
    });
    cup.matches = drawMatches(cup.players.map((p) => p.id));
    cup.status = 'playing';
    await saveCup(cup);
    changed(club._id);
    return {};
  }),

  // POST /api/game/clubs/:clubId/cups/:cupId/walkover  { matchId, winner } — when one side does not show up
  walkover: handler(async (req) => {
    const club = await ownClub(req);
    const cup = await findCup(club, req.params.cupId);
    const m = mongoose.isValidObjectId(req.body?.matchId) && cup.matches.id(req.body.matchId);
    const winner = m && [m.a, m.b].find((p) => same(p, req.body.winner));
    if (!winner || !playable(cup, m)) throw refuse(400, 'Trận này đã xong hoặc chưa đủ 2 người');
    if (!(await recordResult(cup._id, m._id, winner, 'walkover'))) throw refuse(409, 'Trận này vừa có kết quả');
    return {};
  }),

  // DELETE /api/game/clubs/:clubId/cups/:cupId
  removeCup: handler(async (req) => {
    const club = await ownClub(req);
    const cup = await findCup(club, req.params.cupId);
    await cup.deleteOne();
    changed(club._id);
    return {};
  }),
};
