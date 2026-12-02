/* Cinefied · Higher or Lower weekly leaderboard · v1.0.1
   action 'start'  → a new run: a seed the page builds its rounds from (one live run per player)
   action 'finish' → the page sends which movie was tapped each round; the run is played again here
                     with holrun.js and, if it checks out, the score goes on this week's board.

   Database (only the server writes):
     holrun/{uid}        = { seed, at }               the live run, private
     hol/w/{week}/{uid}  = { s, at, n, av }           best score this week, when it was reached, name, picture
     hol/me/{uid}/best   = number                     best score ever
   The week is Monday 00:00 to Monday 00:00 India time. Ties go to whoever got there first. */
const H = require('./holrun.js');
const MOVIES = H.list(require('./movies.js'));
const SIG = H.sig(MOVIES);

const RUN_TTL = 12 * 3600 * 1000;   // a run handed out more than 12 hours ago is not counted
const MIN_MS = 1400;                // a right answer waits 1.5s on the page before the next round
const MAX_TAPS = 2000;

const rankOf = board => Object.keys(board || {})
  .filter(u => board[u] && board[u].s > 0)
  .sort((a, b) => (board[b].s - board[a].s) || (board[a].at - board[b].at));

function makeHol({ db, now, seed }) {
  async function start(uid) {
    const s = seed();
    await db.update({ [`holrun/${uid}`]: { seed: s, at: now() } });
    return { ok: true, seed: s, sig: SIG };
  }

  async function finish(uid, d) {
    const run = await db.get(`holrun/${uid}`);
    if (!run || d.seed !== run.seed) return { ok: false, error: 'no_run' };
    await db.update({ [`holrun/${uid}`]: null });   // a run counts once
    if (d.sig !== SIG) return { ok: false, error: 'data' };
    const t = now();
    if (t - run.at > RUN_TTL) return { ok: false, error: 'old' };
    const taps = d.taps;
    if (!Array.isArray(taps) || taps.length > MAX_TAPS || !taps.every(x => x === 0 || x === 1)) return { ok: false, error: 'bad_run' };
    const score = H.score(MOVIES, run.seed, taps);
    if (score === null || t - run.at < score * MIN_MS) return { ok: false, error: 'bad_run' };

    const wk = H.weekKey(t);
    const before = (await db.get(`hol/w/${wk}`)) || {};
    const prevOrder = rankOf(before);
    const mine = before[uid];
    let newWeek = false, board = before;
    if (score > 0 && (!mine || score > mine.s)) {
      const u = (await db.get(`users/${uid}`)) || {};
      const entry = { s: score, at: t, n: u.username || '', av: u.av || '' };
      const r = await db.txn(`hol/w/${wk}/${uid}`, cur => (!cur || score > cur.s ? entry : undefined));
      if (r.committed) { newWeek = true; board = Object.assign({}, before, { [uid]: entry }); }
    }
    const everTxn = await db.txn(`hol/me/${uid}/best`, cur => (score > (cur || 0) ? score : undefined));
    const ever = everTxn.committed ? score : ((await db.get(`hol/me/${uid}/best`)) || 0);

    const order = rankOf(board), i = order.indexOf(uid);
    let above = i > 0 ? Object.assign({}, board[order[i - 1]]) : null;
    if (above) { const au = await db.get(`users/${order[i - 1]}/username`); if (au) above.n = au; }   // their name now, not when they scored
    return {
      ok: true, score, wk, newWeek, newEver: everTxn.committed && score > 0, ever,
      week: i >= 0 ? board[uid].s : 0,
      rank: i >= 0 ? i + 1 : 0, total: order.length,
      prev: prevOrder.indexOf(uid) + 1,          // 0 = was not on the board
      above: above ? { n: above.n || '', s: above.s } : null,
    };
  }

  async function handle(uid, d) {
    if (d.action === 'start') return start(uid);
    if (d.action === 'finish') return finish(uid, d);
    return { ok: false, error: 'bad_action' };
  }
  return { handle };
}

module.exports = { makeHol, weekKey: H.weekKey };
