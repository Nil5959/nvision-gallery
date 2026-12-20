#!/usr/bin/env node
// N Vision — בונה גלריית לקוח מתיקיית ייצוא (תת-תיקייה לכל חלק).
// שימוש:
//   node tools/build.mjs --src "<תיקיית ייצוא>" --client "שם הלקוח" --title "כותרת" --date 2026-12-19 [--drive "שם תיקייה בדרייב"] [--id <מזהה קיים>]
// --drive: מעלה את המקור לדרייב (בתוך תיקיית הלקוחות), בונה ZIP לכל חלק ולכל הגלריה, ומשתף "כל מי שיש לו קישור" לצפייה.
// הרצה חוזרת עם אותו --id מעדכנת את הגלריה ושומרת שינויים ידניים ב-gallery.json (כותרות, nav, cover).
// --more "<תיקייה>": "עוד תמונות" לכל חלק (אותם שמות תיקיות). תת-תיקייה "בונוס - <סגנון>" בתוך חלק (בשתי התיקיות) = גרסאות בונוס.
//   לעוד תמונות ולבונוס נשמרת באתר רק תמונה קטנה; התמונה הגדולה מגיעה מגוגל (lh3), ולכן הן מוצגות רק אחרי העלאה לדרייב.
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
if (!args.src || args.src === true) { console.error('חסר --src'); process.exit(1); }
if (args.drive === true || args.client === true || args.more === true) { console.error('--drive ו---client צריכים ערך'); process.exit(1); }

const PHOTO = /\.(jpe?g|png|heic|tiff?)$/i;
const VIDEO = /\.(mp4|mov|m4v)$/i;
const LARGE = 2048, THUMB = 800;

const id = args.id || crypto.randomBytes(8).toString('hex'); // שם בכתובת, למשל maya-and-leshi
if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || ['assets', 'tools'].includes(id)) { console.error('--id: רק אותיות אנגליות קטנות, ספרות ומקף'); process.exit(1); }
const out = path.join(ROOT, id);
console.log(`גלריה: ${id} (להרצה חוזרת: --id ${id})`);
await fs.mkdir(out, { recursive: true });
const prev = await fs.readFile(path.join(out, 'gallery.json'), 'utf8').then(JSON.parse, e => { if (e.code === 'ENOENT') return null; throw e; });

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
async function makeThumb(src, webp) {
  // רק תמונה קטנה לגריד (לעוד תמונות ולבונוס)
  if (!(await fresh(webp, src))) {
    const tmp = path.join(os.tmpdir(), `nv-t-${crypto.randomBytes(4).toString('hex')}.jpg`);
    await run('sips', ['-Z', String(THUMB), '-s', 'format', 'jpeg', '-s', 'formatOptions', '85', '-m', '/System/Library/ColorSync/Profiles/sRGB Profile.icc', src, '--out', tmp]);
    await run('cwebp', ['-quiet', '-q', '72', '-metadata', 'none', tmp, '-o', webp]);
    await fs.rm(tmp);
  }
  const d = await dims(src);
  return { w: d.w, h: d.h, color: await avgColor(webp) };
}
const BONUS = /^בונוס\s*-\s*/;
const photosIn = async dir => (await fs.readdir(dir).catch(() => [])).filter(f => !f.startsWith('.') && PHOTO.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const bonusDirs = async dir => (await fs.readdir(dir, { withFileTypes: true }).catch(() => [])).filter(d => d.isDirectory() && BONUS.test(d.name.normalize('NFC'))).map(d => d.name).sort((a, b) => a.localeCompare(b, 'he'));
// קבוצת תמונות קטנות בלבד: list = [{src, rel, name, stem, look}] -> פריטים
async function thumbGroup(list, outDir, relDir, label) {
  await fs.mkdir(path.join(out, outDir), { recursive: true });
  const seen = new Map(); let done = 0;
  const items = new Array(list.length);
  await pool(list, Math.max(4, os.cpus().length), async (x, i) => {
    const b = (x.stem || path.parse(x.name).name).replace(/[^\w.-]+/g, '_') || 'x';
    const n = seen.get(b) || 0; seen.set(b, n + 1);
    const stem = n ? `${b}-${n}` : b;
    const m = await makeThumb(x.src, path.join(out, outDir, stem + '.webp'));
    items[i] = { type: 'photo', name: x.name, path: x.rel, w: m.w, h: m.h, color: m.color, thumb: `${relDir}/${stem}.webp`, ...(x.look && { look: x.look }) };
    if (++done % 25 === 0 || done === list.length) process.stdout.write(`\r  ${label}: ${done}/${list.length}   `);
  });
  if (list.length) process.stdout.write('\n');
  return items;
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
const usedKeys = new Set(prev?.sections.map(s => s.key) || []);
const freeKey = () => { for (let k = 1; ; k++) { const key = `s${String(k).padStart(2, '0')}`; if (!usedKeys.has(key)) { usedKeys.add(key); return key; } } };
for (const folder of dirs) {
  const files = (await fs.readdir(path.join(args.src, folder))).filter(f => !f.startsWith('.') && (PHOTO.test(f) || VIDEO.test(f)))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!files.length) continue;
  const old = prev?.sections.find(s => s.folder === folder);
  const key = old?.key || freeKey();
  await fs.mkdir(path.join(out, 'img', key), { recursive: true });
  const items = new Array(files.length); let done = 0;
  // שם קובץ באנגלית בלבד, וייחודי בתוך החלק
  const seen = new Map();
  const stems = files.map(f => { const b = path.parse(f).name.replace(/[^\w.-]+/g, '_') || 'x'; const n = seen.get(b) || 0; seen.set(b, n + 1); return n ? `${b}-${n}` : b; });
  await pool(files, Math.max(4, os.cpus().length), async (f, i) => {
    const src = path.join(args.src, folder, f);
    const stem = stems[i];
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
  const sec = { key, folder, title: old?.title || folder, nav: old?.nav || folder, items };
  if (args.more) {
    const moreDir = path.join(args.more, folder);
    sec.more = await thumbGroup((await photosIn(moreDir)).map(f => ({ src: path.join(moreDir, f), rel: `עוד תמונות/${folder}/${f}`, name: f })), `img/${key}/m`, `img/${key}/m`, 'עוד תמונות');
  }
  // בונוס: מתיקיית הנבחרות (מסומן s) ומתיקיית עוד תמונות (m)
  const blist = [];
  for (const [root, tag, prefix] of [[args.src, 's', ''], [args.more, 'm', 'עוד תמונות/']]) {
    if (!root || root === true) continue;
    for (const bd of await bonusDirs(path.join(root, folder))) {
      const look = bd.normalize('NFC').replace(BONUS, '').trim();
      const dir = path.join(root, folder, bd);
      const lk = (await bonusDirs(path.join(root, folder))).indexOf(bd);
      for (const f of await photosIn(dir)) blist.push({ src: path.join(dir, f), rel: `${prefix}${folder}/${bd}/${f}`, name: f, stem: `${tag}${lk}-${path.parse(f).name}`, look });
    }
  }
  if (blist.length) sec.bonus = await thumbGroup(blist, `img/${key}/b`, `img/${key}/b`, 'בונוס');
  sections.push(sec);
}

if (!sections.length) { console.error('לא נמצאו תמונות בתת-תיקיות של --src. כל חלק צריך להיות תת-תיקייה.'); process.exit(1); }

// ---------- דרייב ----------
let drive = prev?.drive || null;
if (args.drive) {
  const remote = DRIVE_REMOTE + args.drive;
  const opts = ['--transfers', '8', '--checkers', '16', '--drive-chunk-size', '64M', '--fast-list', '--checksum']; // checksum: לא מעלה שוב קבצים זהים
  console.log('מעלה מקור לדרייב…');
  // sync: מה שהוסר מהגלריה יורד גם מהדרייב. רק תמונות וסרטונים בתיקיות החלקים.
  // תמונות החלק ותיקיות הבונוס שבתוכו (**). "עוד תמונות" ו-ZIP מוגנים ממחיקה
  const globEsc = d => d.replace(/[\\*?[\]{}]/g, '\\$&');
  const media = ['--filter', '- /ZIP - הורדה/**', '--filter', '- /עוד תמונות/**', '--filter', '- .*', ...dirs.flatMap(d => ['--filter', `+ /${globEsc(d)}/**.{jpg,jpeg,JPG,JPEG,png,PNG,heic,HEIC,tif,tiff,TIF,TIFF,mp4,MP4,mov,MOV,m4v,M4V}`]), '--filter', '- **'];
  await run('rclone', ['sync', args.src, remote, ...media, ...opts], { maxBuffer: 1e8 });
  if (args.more) {
    console.log('מעלה עוד תמונות לדרייב…');
    await run('rclone', ['sync', args.more, remote + '/עוד תמונות', '--filter', '- .*', ...dirs.flatMap(d => ['--filter', `+ /${globEsc(d)}/**.{jpg,jpeg,JPG,JPEG,png,PNG,heic,HEIC,tif,tiff,TIF,TIFF,mp4,MP4,mov,MOV,m4v,M4V}`]), '--filter', '- **', ...opts], { maxBuffer: 1e8 });
  }
  // ZIP אחד של כל הגלריה (בלי דחיסה: JPEG כבר דחוס). הורדה של חלק אחד נבנית באתר עצמו.
  const zdir = path.join(os.tmpdir(), `nv-zip-${id}`);
  await fs.rm(zdir, { recursive: true, force: true }); await fs.mkdir(zdir, { recursive: true });
  const allName = `${(args.client || prev?.client || 'גלריה').replaceAll('/', '-')} - הכל.zip`;
  // bsdtar עם UTF-8: שמות בעברית נפתחים נכון גם בווינדוס
  const zip = (out, entries) => run('bsdtar', ['-a', '-cf', out, '--options', 'zip:compression=store', '--exclude', '.*',
    ...entries], { cwd: args.src, maxBuffer: 1e8, env: { ...process.env, LC_ALL: 'en_US.UTF-8' } });
  const onlyMedia = s => s.items.map(it => `${s.folder}/${it.name}`);
  await zip(path.join(zdir, allName), sections.flatMap(onlyMedia));
  // ZIP שני: עוד תמונות + בונוס, בתיקייה לכל שמלה
  const extraName = `${(args.client || prev?.client || 'גלריה').replaceAll('/', '-')} - עוד תמונות ובונוס.zip`;
  const fromMain = sections.flatMap(s => (s.bonus || []).filter(i => !i.path.startsWith('עוד תמונות/')).map(i => i.path));
  const fromMore = sections.flatMap(s => [...(s.more || []), ...(s.bonus || [])].filter(i => i.path.startsWith('עוד תמונות/')).map(i => i.path.slice('עוד תמונות/'.length)));
  if (args['extra-zip'] && fromMain.length + fromMore.length) { // כבד (כמה GB) ואיטי להעלאה: רק כשמבקשים
    console.log('בונה ZIP של עוד תמונות ובונוס…');
    await run('bsdtar', ['-a', '-cf', path.join(zdir, extraName), '--options', 'zip:compression=store',
      ...(fromMain.length ? ['-C', args.src, ...fromMain] : []), ...(fromMore.length ? ['-C', path.resolve(args.more), ...fromMore] : [])],
      { maxBuffer: 1e8, env: { ...process.env, LC_ALL: 'en_US.UTF-8' } });
  }
  console.log('מעלה ZIP…');
  await run('rclone', ['sync', zdir, remote + '/ZIP - הורדה', ...opts], { maxBuffer: 1e8 });
  await fs.rm(zdir, { recursive: true, force: true });
  await run('rclone', ['link', remote]); // שיתוף: כל מי שיש לו קישור, צפייה בלבד. הילדים יורשים.
  const { stdout } = await run('rclone', ['lsjson', '-R', remote, '--fast-list'], { maxBuffer: 1e8 });
  const list = JSON.parse(stdout);
  const byPath = Object.fromEntries(list.map(e => [e.Path.normalize('NFC'), e]));
  const parent = path.posix.dirname(args.drive), leaf = path.posix.basename(args.drive);
  const { stdout: rootJson } = await run('rclone', ['lsjson', DRIVE_REMOTE + (parent === '.' ? '' : parent), '--dirs-only'], { maxBuffer: 1e8 });
  const rootId = JSON.parse(rootJson).find(e => e.Name.normalize('NFC') === leaf.normalize('NFC'))?.ID;
  const folderUrl = fid => `https://drive.google.com/drive/folders/${fid}`;
  const zipOf = name => { const e = byPath[`ZIP - הורדה/${name}`.normalize('NFC')]; return e && { id: e.ID, size: e.Size }; };
  const lh3 = it => { const e = byPath[it.path.normalize('NFC')]; if (e) { it.drive = e.ID; it.size = e.Size; it.large = `https://lh3.googleusercontent.com/d/${e.ID}=s2048`; } };
  for (const s of sections) {
    [...(s.more || []), ...(s.bonus || [])].forEach(lh3);
    s.driveFolder = byPath[s.folder.normalize('NFC')] && folderUrl(byPath[s.folder.normalize('NFC')].ID);
    for (const it of s.items) {
      const e = byPath[`${s.folder}/${it.name}`.normalize('NFC')];
      if (e) { it.drive = e.ID; it.size = e.Size; }
    }
  }
  drive = { folder: rootId && folderUrl(rootId), zip: zipOf(allName), extraZip: zipOf(extraName) };
} else if (prev) {
  // בלי העלאה: שומרים קישורי דרייב מהבנייה הקודמת
  for (const s of sections) {
    const o = prev.sections.find(p => p.folder === s.folder);
    if (!o) continue;
    s.driveFolder = o.driveFolder;
    for (const it of s.items) { const oi = o.items.find(x => x.name === it.name); if (oi) { it.drive = oi.drive; it.size = oi.size; } }
    for (const g of ['more', 'bonus']) for (const it of s[g] || []) {
      const oi = (o[g] || []).find(x => x.path === it.path); if (oi?.drive) { it.drive = oi.drive; it.size = oi.size; it.large = oi.large; }
    }
  }
}

// עוד תמונות ובונוס בלי קישור לגוגל לא מוצגים (אין להם תמונה גדולה)
for (const s of sections) for (const g of ['more', 'bonus']) {
  if (!s[g]) continue;
  const miss = s[g].filter(i => !i.large).length;
  if (miss) console.warn(`אזהרה: ${miss} תמונות ב-${s.folder} (${g}) עוד לא בדרייב ולא יוצגו. מריצים עם --drive.`);
  s[g] = s[g].filter(i => i.large);
  if (!s[g].length) delete s[g];
}

// ---------- כתיבה ----------
const first = sections.flatMap(s => s.items).find(i => i.type === 'photo') || sections[0].items[0];
const used = new Set(sections.flatMap(s => [...s.items, ...(s.more || []), ...(s.bonus || [])].flatMap(i => [i.large, i.thumb, i.src].filter(Boolean))));
const gallery = {
  client: args.client || prev?.client || '',
  title: args.title || prev?.title || '',
  date: args.date || prev?.date || '',
  cover: used.has(prev?.cover) ? prev.cover : first.large,
  og: prev?.og, // תמונה לתצוגה בוואטסאפ (1200x630), אם קיימת
  drive,
  sections,
};
await fs.writeFile(path.join(out, 'gallery.json'), JSON.stringify(gallery, null, 1));
const tpl = await fs.readFile(path.join(ROOT, 'tools/page.html'), 'utf8');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pageTitle = [gallery.client, gallery.title].filter(Boolean).join(' · ');
const vars = { V: Date.now().toString(36), TITLE: esc(pageTitle), OG_IMAGE: esc(`${SITE.base}/${id}/${gallery.og || gallery.cover}`), URL: esc(`${SITE.base}/${id}/`) };
await fs.writeFile(path.join(out, 'index.html'), tpl.replace(/\{\{(\w+)\}\}/g, (m, k) => vars[k] ?? m));

// ניקוי קבצים שכבר לא בשימוש
for (const e of await fs.readdir(path.join(out, 'img'), { withFileTypes: true, recursive: true })) {
  if (!e.isFile()) continue;
  const rel = path.relative(out, path.join(e.parentPath, e.name)).split(path.sep).join('/');
  if (!used.has(rel) && !/-poster\.jpg$/.test(e.name)) await fs.rm(path.join(out, rel));
}
const n = sections.reduce((a, s) => a + s.items.length, 0);
const nx = sections.reduce((a, s) => a + (s.more?.length || 0) + (s.bonus?.length || 0), 0);
console.log(`\nמוכן: ${n} פריטים ב-${sections.length} חלקים${nx ? ` + ${nx} עוד תמונות ובונוס` : ''}.\nקישור: ${SITE.base}/${id}/`);
