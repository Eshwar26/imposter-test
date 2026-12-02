/* Copies movies.js, people.js and directors.js from public/data/ into functions/, so the referee
   (Pictionary, Imposter, Clue Pool) reads the same lists as the website.
   Also copies public/core/holrun.js, so the server checks Higher or Lower runs with the same rules as the game page.
   Runs by itself before every functions deploy (see "predeploy" in firebase.json).
   You can also run it by hand from the project folder:  node tools/copy-data.js */
const fs = require('fs'), path = require('path');
const root = process.env.PROJECT_DIR || path.join(__dirname, '..');
const out = [];
for (const f of ['movies.js', 'people.js', 'directors.js']) {
  const from = path.join(root, 'public', 'data', f), to = path.join(root, 'functions', f);
  fs.copyFileSync(from, to);
  const d = require(to);
  out.push(`${f} (${Array.isArray(d) ? d.length : (d.PEOPLE || []).length + ' people, ' + (d.CHARACTERS || []).length + ' characters'})`);
}
fs.copyFileSync(path.join(root, 'public', 'core', 'holrun.js'), path.join(root, 'functions', 'holrun.js'));
out.push('holrun.js');
console.log('copied into functions/: ' + out.join(', '));
