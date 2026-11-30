// database/build-seed.js
// Turns seed.template.sql into seed.sql by replacing every __HASH:password__
// marker with a fresh bcrypt hash (each user gets its own salt).
// Run:  node database/build-seed.js      (db-reset.js also calls it)
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');

const src = path.join(__dirname, 'seed.template.sql');
const dest = path.join(__dirname, 'seed.sql');

async function build() {
  let sql = fs.readFileSync(src, 'utf8');
  const markers = [...sql.matchAll(/__HASH:(.+?)__/g)];
  for (const m of markers) {
    const hash = await bcrypt.hash(m[1], 10);
    sql = sql.replace(m[0], () => hash); // function form: '$' in hashes is not special
  }
  fs.writeFileSync(dest, sql);
  console.log(`ok  seed.sql written with ${markers.length} bcrypt hashes`);
}

module.exports = build;
if (require.main === module) build();
