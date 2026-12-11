'use strict';

// Moving the app's own folders from ~/OpenGhost to ~/Scoria (main.js, at startup, before anything
// reads them): entries that are not at the destination yet are renamed over; ones already there
// win and stay. Deliberately a pure filesystem helper with explicit paths, so importing it can
// never move anything by accident.
const fs = require('node:fs');
const path = require('node:path');

function migrateDir(from, to) {
 try {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
   const src = path.join(from, name), dst = path.join(to, name);
   if (fs.existsSync(dst)) continue;
   try { fs.renameSync(src, dst); }
   catch {
    try { fs.cpSync(src, dst, { recursive: true }); fs.rmSync(src, { recursive: true, force: true }); } catch {}
   }
  }
 } catch {}
}

function migrateFile(from, to) {
 try {
  if (!fs.existsSync(from) || fs.existsSync(to)) return;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try { fs.renameSync(from, to); }
  catch { fs.copyFileSync(from, to); fs.rmSync(from, { force: true }); }
 } catch {}
}

module.exports = { migrateDir, migrateFile };
