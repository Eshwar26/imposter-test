/* Cinefied cloud referee · Cloud Functions (2nd gen), Singapore.
   The game rules are in referee.js (Imposter), pictionary.js, wavelength.js and cluepool.js.
   Usernames are in account.js, games played and Daily streaks in stats.js, friends in friends.js,
   the Higher or Lower weekly leaderboard in hol.js. This file only connects them to Firebase. */
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onValueDeleted } = require('firebase-functions/v2/database');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { setGlobalOptions } = require('firebase-functions/v2');
const admin = require('firebase-admin');
const crypto = require('crypto');
const { makeGames } = require('./games.js');
const { makeAccount } = require('./account.js');
const { makeStats } = require('./stats.js');
const { makeFriends } = require('./friends.js');
const { makeHol, weekKey } = require('./hol.js');
const PARTS = {
  Referee: require('./referee.js'), ImposterWords: require('./words.js'),
  Pictionary: require('./pictionary.js'), PictionaryMovies: require('./pictionary-words.js'),
  Wavelength: require('./wavelength.js'), WavelengthScales: require('./wavelength-scales.js'),
  CluePool: require('./cluepool.js'), CluePoolMovies: require('./cluepool-movies.js'), CluePoolNames: require('./cluepool-names.js'),
};

const REGION = 'asia-southeast1';
const INSTANCE = 'cinefied-9f6a3-default-rtdb';
const ROOM_MAX_AGE_MS = 24 * 60 * 60 * 1000;   // rooms older than a day are swept away

admin.initializeApp({ databaseURL: `https://${INSTANCE}.${REGION}.firebasedatabase.app` });
setGlobalOptions({ region: REGION, maxInstances: 10, memory: '256MiB', timeoutSeconds: 30 });

const db = admin.database();
const dbTools = {
  get: async path => (await db.ref(path).once('value')).val(),
  update: map => db.ref().update(map),
  txn: async (path, fn) => { const r = await db.ref(path).transaction(fn, undefined, false); return { committed: r.committed }; },
};

const referee = makeGames({
  rng: n => crypto.randomInt(n),
  now: () => Date.now(),
  id: () => crypto.randomBytes(9).toString('hex'),
  db: dbTools,
}, PARTS);

const account = makeAccount({
  now: () => Date.now(),
  // a guest = signed in without Google (Firebase anonymous sign-in)
  isGuest: async uid => (await admin.auth().getUser(uid)).providerData.length === 0,
  deleteUser: uid => admin.auth().deleteUser(uid),
  // the photo of the Google account this player signed in with ('' if none)
  photoOf: async uid => { const u = await admin.auth().getUser(uid); const g = u.providerData.find(p => p.providerId === 'google.com'); return (g && g.photoURL) || u.photoURL || ''; },
  db: dbTools,
});

const stats = makeStats({ now: () => Date.now(), db: dbTools });

const friends = makeFriends({
  now: () => Date.now(),
  id: () => Date.now().toString(36) + crypto.randomBytes(4).toString('hex'),
  isGoogle: async uid => (await admin.auth().getUser(uid)).providerData.some(p => p.providerId === 'google.com'),
  db: dbTools,
});

const hol = makeHol({
  now: () => Date.now(),
  seed: () => crypto.randomInt(1, 2147483647),
  db: dbTools,
});

// Every phone talks to the referee through this one door.
exports.referee = onCall({ cors: true }, async request => {
  if (!request.auth || !request.auth.uid) throw new HttpsError('unauthenticated', 'signin');
  return referee.handle(request.auth.uid, request.data);
});

// Usernames: pick one, change it (once every 30 days), or drop a guest profile before switching to Google.
exports.account = onCall({ cors: true }, async request => {
  if (!request.auth || !request.auth.uid) throw new HttpsError('unauthenticated', 'signin');
  return account.handle(request.auth.uid, request.data || {});
});

// Games played and Daily results.
exports.stats = onCall({ cors: true }, async request => {
  if (!request.auth || !request.auth.uid) throw new HttpsError('unauthenticated', 'signin');
  return stats.handle(request.auth.uid, request.data || {});
});

// Friends: requests, invites and "ask to join".
exports.friends = onCall({ cors: true }, async request => {
  if (!request.auth || !request.auth.uid) throw new HttpsError('unauthenticated', 'signin');
  return friends.handle(request.auth.uid, request.data || {});
});

// Higher or Lower: hand out a run, and check a finished one for the weekly leaderboard.
exports.hol = onCall({ cors: true }, async request => {
  if (!request.auth || !request.auth.uid) throw new HttpsError('unauthenticated', 'signin');
  return hol.handle(request.auth.uid, request.data || {});
});

// A player left or was removed: let the round move on (or stop it if it cannot continue).
exports.playerGone = onValueDeleted({ ref: '/rooms/{code}/players/{uid}', instance: INSTANCE }, event => referee.playerGone(event.params.code));

// A room was deleted: throw away its hidden words, votes, drawings and join requests.
exports.roomGone = onValueDeleted({ ref: '/rooms/{code}', instance: INSTANCE }, async event => {
  await db.ref(`asks/${event.params.code}`).remove();
  return referee.wipeRoom(event.params.code);
});

// Once an hour: delete rooms nobody closed.
exports.sweep = onSchedule({ schedule: 'every 60 minutes', timeZone: 'Asia/Kolkata' }, async () => {
  const snap = await db.ref('rooms').orderByChild('createdAt').endAt(Date.now() - ROOM_MAX_AGE_MS).limitToFirst(200).once('value');
  const up = {};
  snap.forEach(child => { up[`rooms/${child.key}`] = null; up[`private/${child.key}`] = null; up[`secret/${child.key}`] = null; up[`draw/${child.key}`] = null; up[`asks/${child.key}`] = null; });
  if (Object.keys(up).length) await db.ref().update(up);
  // Higher or Lower: keep the last 8 weeks of leaderboards
  const old = await db.ref('hol/w').orderByKey().endAt(weekKey(Date.now() - 8 * 7 * 24 * 60 * 60 * 1000)).limitToFirst(5).once('value');
  const gone = {};
  old.forEach(child => { gone[`hol/w/${child.key}`] = null; });
  if (Object.keys(gone).length) await db.ref().update(gone);
});
