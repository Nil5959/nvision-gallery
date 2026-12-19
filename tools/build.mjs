#!/usr/bin/env node
// N Vision — בונה גלריית לקוח מתיקיית ייצוא (תת-תיקייה לכל חלק).
// שימוש:
//   node tools/build.mjs --src "<תיקיית ייצוא>" --client "שם הלקוח" --title "כותרת" --date 2026-12-19 [--drive "שם תיקייה בדרייב"] [--id <מזהה קיים>]
// --drive: מעלה את המקור לדרייב (בתוך תיקיית הלקוחות), בונה ZIP לכל חלק ולכל הגלריה, ומשתף "כל מי שיש לו קישור" לצפייה.
// הרצה חוזרת עם אותו --id מעדכנת את הגלריה ושומרת שינויים ידניים ב-gallery.json (כותרות, nav, cover).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';

const run = promisify(execFile);
const ROOT = path.resolve(import.meta.dirname, '..');
const SITE = JSON.parse(await fs.readFile(path.join(ROOT, 'tools/site.json'), 'utf8'));
const DRIVE_REMOTE = SITE.driveRemote; // למשל gdrive,root_folder_id=...:

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => {
  if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return a;
}, []));
if (!args.src) { console.error('חסר --src'); process.exit(1); }

const PHOTO = /\.(jpe?g|png|heic|tiff?)$/i;
const VIDEO = /\.(mp4|mov|m4v)$/i;
const LARGE = 2048, THUMB = 800;

const id = args.id || crypto.randomBytes(8).toString('hex');
const out = path.join(ROOT, 'g', id);
await fs.mkdir(out, { recursive: true });
const prev = await fs.readFile(path.join(out, 'gallery.json'), 'utf8').then(JSON.parse).catch(() => null);

// ---------- עזרים ----------
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}
async function fresh(target, source) {
  const [t, s] = await Promise.all([fs.stat(target).catch(() => null), fs.stat(source)]);
  return t && t.mtimeMs >= s.mtimeMs;
}
async function dims(file) {
  const { stdout } = await run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file]);
  return { w: +stdout.match(/pixelWidth: (\d+)/)[1], h: +stdout.match(/pixelHeight: (\d+)/)[1] };
}
async function avgColor(file) {
  const tmp = path.join(os.tmpdir(), `nv-px-${crypto.randomBytes(4).toString('hex')}.bmp`);
  await run('sips', ['-z', '1', '1', '-s', 'format', 'bmp', file, '--out', tmp]);
  const b = await fs.readFile(tmp); await fs.rm(tmp);
  const o = b.readUInt32LE(10); // BMP = BGR
  return '#' + [b[o + 2], b[o + 1], b[o]].map(x => x.toString(16).padStart(2, '0')).join('');
}
async function makeImages(src, base) {
  // base = נתיב בלי סיומת. יוצא: base.jpg (2048, גם לשמירה בטלפון) ו-base.webp (תמונה קטנה לגריד)
  const jpg = base + '.jpg', webp = base + '.webp';
  if (!(await fresh(jpg, src))) {
    const s = await dims(src); // לא מגדילים תמונה קטנה
    await run('sips', [...(Math.max(s.w, s.h) > LARGE ? ['-Z', String(LARGE)] : []), '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', '-m', '/System/Library/ColorSync/Profiles/sRGB Profile.icc', src, '--out', jpg]);
  }
  const d = await dims(jpg);
  if (!(await fresh(webp, jpg))) {
    const s = THUMB / Math.max(d.w, d.h);
    await run('cwebp', ['-quiet', '-q', '72', '-metadata', 'none', '-resize', String(Math.round(d.w * s)), String(Math.round(d.h * s)), jpg, '-o', webp]);
  }
  return { ...d, color: await avgColor(webp.replace(/\.webp$/, '.jpg')) };
}
async function makeVideo(src, base) {
  const mp4 = base + '.mp4', poster = base + '-poster.jpg';
  if (!(await fresh(mp4, src))) {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-vf', "scale='if(gt(iw,ih),min(1920,iw),-2)':'if(gt(iw,ih),-2,min(1920,ih))'",
      '-c:v', 'libx264', '-crf', '23', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', mp4]);
  }
  if (!(await fresh(poster, mp4))) await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '0.5', '-i', mp4, '-frames:v', '1', '-q:v', '3', poster]);
  const img = await makeImages(poster, base + '-p');
  const size = (await fs.stat(mp4)).size;
  if (size > 95 * 1024 * 1024) console.warn(`אזהרה: ${path.basename(src)} גדול מ-95MB, GitHub לא יקבל אותו. כדאי לקצר או לדחוס.`);
  return img;
}

// ---------- סריקת התיקיות ----------
const dirs = (await fs.readdir(args.src, { withFileTypes: true }))
  .filter(d => d.isDirectory() && !d.name.startsWith('.'))
  .map(d => d.name)
  .sort((a, b) => a.localeCompare(b, 'he', { numeric: true }));
// שומרים סדר קיים מהבנייה הקודמת; חדשים בסוף
if (prev) {
  const order = prev.sections.map(s => s.folder);
  dirs.sort((a, b) => (order.indexOf(a) + 1 || 1e9) - (order.indexOf(b) + 1 || 1e9));
}

const sections = [];
for (const [si, folder] of dirs.entries()) {
  const files = (await fs.readdir(path.join(args.src, folder))).filter(f => PHOTO.test(f) || VIDEO.test(f))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!files.length) continue;
  const old = prev?.sections.find(s => s.folder === folder);
  const key = old?.key || `s${String(si + 1).padStart(2, '0')}`;
  await fs.mkdir(path.join(out, 'img', key), { recursive: true });
  const items = new Array(files.length); let done = 0;
  await pool(files, Math.max(4, os.cpus().length), async (f, i) => {
    const src = path.join(args.src, folder, f);
    const stem = path.parse(f).name.replace(/[^\w.-]+/g, '_');
    const base = path.join(out, 'img', key, stem);
    const rel = `img/${key}/${stem}`;
    if (VIDEO.test(f)) {
      const m = await makeVideo(src, base);
      items[i] = { type: 'video', name: f, w: m.w, h: m.h, color: m.color, src: rel + '.mp4', large: rel + '-p.jpg', thumb: rel + '-p.webp' };
    } else {
      const m = await makeImages(src, base);
      items[i] = { type: 'photo', name: f, w: m.w, h: m.h, color: m.color, large: rel + '.jpg', thumb: rel + '.webp' };
    }
    if (++done % 10 === 0 || done === files.length) process.stdout.write(`\r${folder}: ${done}/${files.length}   `);
  });
  process.stdout.write('\n');
  sections.push({ key, folder, title: old?.title || folder, nav: old?.nav || folder, items });
}

// ---------- דרייב ----------
let drive = prev?.drive || null;
if (args.drive) {
  const remote = DRIVE_REMOTE + args.drive;
  const opts = ['--transfers', '8', '--checkers', '16', '--drive-chunk-size', '64M', '--fast-list'];
  console.log('מעלה מקור לדרייב…');
  await run('rclone', ['copy', args.src, remote, '--exclude', '.*', '--exclude', 'ZIP - הורדה/**', ...opts], { maxBuffer: 1e8 });
  // ZIP לכל חלק ולכל הגלריה (בלי דחיסה: JPEG כבר דחוס)
  const zdir = path.join(os.tmpdir(), `nv-zip-${id}`);
  await fs.mkdir(zdir, { recursive: true });
  const allName = `${args.client || 'גלריה'} - הכל.zip`;
  for (const s of sections) {
    const z = path.join(zdir, `${s.folder}.zip`);
    await fs.rm(z, { force: true });
    await run('zip', ['-0', '-q', '-r', z, s.folder, '-x', '.*', '*/.*'], { cwd: args.src, maxBuffer: 1e8 });
  }
  await fs.rm(path.join(zdir, allName), { force: true });
  await run('zip', ['-0', '-q', '-r', path.join(zdir, allName), ...sections.map(s => s.folder), '-x', '.*', '*/.*'], { cwd: args.src, maxBuffer: 1e8 });
  console.log('מעלה ZIP…');
  await run('rclone', ['copy', zdir, remote + '/ZIP - הורדה', ...opts], { maxBuffer: 1e8 });
  await fs.rm(zdir, { recursive: true, force: true });
  await run('rclone', ['link', remote]); // שיתוף: כל מי שיש לו קישור, צפייה בלבד. הילדים יורשים.
  const { stdout } = await run('rclone', ['lsjson', '-R', remote, '--fast-list'], { maxBuffer: 1e8 });
  const list = JSON.parse(stdout);
  const byPath = Object.fromEntries(list.map(e => [e.Path.normalize('NFC'), e]));
  const { stdout: rootJson } = await run('rclone', ['lsjson', DRIVE_REMOTE, '--dirs-only'], { maxBuffer: 1e8 });
  const rootId = JSON.parse(rootJson).find(e => e.Name.normalize('NFC') === args.drive.normalize('NFC'))?.ID;
  const folderUrl = fid => `https://drive.google.com/drive/folders/${fid}`;
  const zipOf = name => { const e = byPath[`ZIP - הורדה/${name}`.normalize('NFC')]; return e && { id: e.ID, size: e.Size }; };
  for (const s of sections) {
    s.driveFolder = byPath[s.folder.normalize('NFC')] && folderUrl(byPath[s.folder.normalize('NFC')].ID);
    s.zip = zipOf(`${s.folder}.zip`);
    for (const it of s.items) {
      const e = byPath[`${s.folder}/${it.name}`.normalize('NFC')];
      if (e) { it.drive = e.ID; it.size = e.Size; }
    }
  }
  drive = { folder: rootId && folderUrl(rootId), zip: zipOf(allName) };
} else if (prev) {
  // בלי העלאה: שומרים קישורי דרייב מהבנייה הקודמת
  for (const s of sections) {
    const o = prev.sections.find(p => p.folder === s.folder);
    if (!o) continue;
    s.driveFolder = o.driveFolder; s.zip = o.zip;
    for (const it of s.items) { const oi = o.items.find(x => x.name === it.name); if (oi) { it.drive = oi.drive; it.size = oi.size; } }
  }
}

// ---------- כתיבה ----------
const first = sections[0]?.items.find(i => i.type === 'photo');
const gallery = {
  client: args.client || prev?.client || '',
  title: args.title || prev?.title || '',
  date: args.date || prev?.date || '',
  cover: prev?.cover || (first && first.large),
  drive,
  sections,
};
await fs.writeFile(path.join(out, 'gallery.json'), JSON.stringify(gallery, null, 1));
const tpl = await fs.readFile(path.join(ROOT, 'tools/page.html'), 'utf8');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pageTitle = [gallery.client, gallery.title].filter(Boolean).join(' · ');
await fs.writeFile(path.join(out, 'index.html'), tpl
  .replaceAll('{{TITLE}}', esc(pageTitle))
  .replaceAll('{{OG_IMAGE}}', esc(`${SITE.base}/g/${id}/${gallery.cover}`))
  .replaceAll('{{URL}}', esc(`${SITE.base}/g/${id}/`)));

// ניקוי קבצים שכבר לא בשימוש
const used = new Set(sections.flatMap(s => s.items.flatMap(i => [i.large, i.thumb, i.src].filter(Boolean))));
for (const s of await fs.readdir(path.join(out, 'img'))) {
  for (const f of await fs.readdir(path.join(out, 'img', s))) {
    const rel = `img/${s}/${f}`;
    if (!used.has(rel) && !/-poster\.jpg$/.test(f)) await fs.rm(path.join(out, rel));
  }
}
const n = sections.reduce((a, s) => a + s.items.length, 0);
console.log(`\nמוכן: ${n} פריטים ב-${sections.length} חלקים.\nקישור: ${SITE.base}/g/${id}/`);
