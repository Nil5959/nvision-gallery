// N Vision — גלריית לקוח. קורא את gallery.json מהתיקייה של הדף.
import PhotoSwipeLightbox from './vendor/photoswipe-lightbox.esm.min.js';

const $ = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
};
const icon = name => {
  const p = {
    download: '<path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 17.5h2"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    zip: '<path d="M5 7a2 2 0 0 1 2-2h4l2 2h4a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M12 11v4m0 0-2-2m2 2 2-2"/>',
    folder: '<path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>',
    play: '<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
  }[name];
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
};
const mb = bytes => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
const driveUrl = id => `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`;
const testIOS = location.hash === '#test-ios'; // לבדיקה במחשב בלבד
const isTouch = testIOS || matchMedia('(pointer: coarse)').matches;
const isIOS = testIOS || /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = isTouch && !isIOS;
// רק באייפון חלון השיתוף כולל "שמירת תמונות". באנדרואיד מורידים קבצים רגיל.
const canShareFiles = (() => {
  try { return isIOS && !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] }); }
  catch { return false; }
})();
const plural = (n, one, many) => n === 1 ? one : `${n.toLocaleString('he-IL')} ${many}`;

const app = document.getElementById('app');
let G;
try {
  const res = await fetch('gallery.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status);
  G = await res.json();
} catch {
  app.innerHTML = '<p class="boot">הגלריה לא נטענה. כדאי לבדוק את החיבור לאינטרנט ולרענן את הדף.</p>';
  throw new Error('gallery.json');
}

// רשימה שטוחה: ההחלקה בלייטבוקס עוברת ברצף בין החלקים
const all = [];
G.sections.forEach((s, si) => { const group = { label: s.title, items: s.items }; s.items.forEach((it, i) => all.push(Object.assign(it, { section: s, si, pos: i, group }))); });
const picks = all.length; // הנבחרות. אחריהן ברשימה: עוד תמונות ובונוס (נכנסות לגריד רק כשפותחים)
G.sections.forEach((s, si) => [['more', 'עוד תמונות'], ['bonus', 'גרסאות בונוס']].forEach(([k, name]) => {
  if (!s[k]) return;
  const group = { label: `${s.nav} · ${name}`, items: s[k] };
  s[k].forEach((it, i) => all.push(Object.assign(it, { section: s, si, pos: i, group })));
}));
const counts = items => {
  const v = items.filter(i => i.type === 'video').length, p = items.length - v;
  return [p && plural(p, 'תמונה אחת', 'תמונות'), v && plural(v, 'סרטון אחד', 'סרטונים')].filter(Boolean).join(' · ');
};

// ---------- שער ----------
const dateText = G.date ? new Date(G.date + 'T12:00').toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const brand = () => $('span', { class: 'brand' }, $('img', { src: '../assets/logo-mark.svg', alt: '', width: 28, height: 28 }), $('span', { class: 'word' }, $('b', {}, 'N'), ' VISION'));
const cover = $('header', { class: 'cover' },
  $('img', { class: 'cover-img', src: G.cover, alt: '', fetchpriority: 'high', decoding: 'async' }),
  $('div', { class: 'cover-top' }, brand()),
  $('div', { class: 'cover-text' },
    $('h1', {}, G.client),
    $('p', { class: 'cover-sub' }, [G.title, dateText].filter(Boolean).join(' · ')),
    $('p', { class: 'cover-meta' }, counts(all.slice(0, picks)) + (all.length > picks ? ` · ועוד ${(all.length - picks).toLocaleString('he-IL')} בהרחבה` : '')),
    $('div', { class: 'cover-actions' },
      $('a', { class: 'btn btn-light', href: '#gallery' }, 'לצפייה בגלריה'),
      (G.drive?.zip || G.drive?.folder) && $('button', { class: 'btn btn-ghost', type: 'button', onclick: () => openAllSheet(), html: icon('download') + '<span>הורדת הכל</span>' }),
    )));

// ---------- ניווט ----------
const chips = G.sections.map((s, si) => $('a', { class: 'chip', href: `#${s.key}`, 'data-si': si, title: s.title }, s.nav));
const nav = $('nav', { class: 'nav', 'aria-label': 'חלקי הגלריה' },
  $('a', { class: 'nav-home', href: '#top', 'aria-label': 'לראש הגלריה', title: 'לראש הגלריה' }, $('img', { src: '../assets/logo-mark.svg', alt: '', width: 26, height: 26 })),
  $('div', { class: 'chips' }, chips));

// ---------- חלקים וגריד ----------
let eager = 8;
const sections = G.sections.map(s => $('section', { class: 'section', id: s.key, 'aria-labelledby': `${s.key}-h` },
  $('div', { class: 'section-head' },
    $('div', {}, $('h2', { id: `${s.key}-h` }, s.title), $('p', { class: 'section-meta' }, counts(s.items))),
    $('button', { class: 'btn btn-small', type: 'button', onclick: () => openSectionSheet(s), html: icon('download') + '<span>הורדה</span>', 'aria-label': `הורדת ${s.title}` })),
  grid(s.items),
  extras(s)));
function tile(it) {
  return $('a', {
    class: 'tile' + (it.type === 'video' ? ' is-video' : ''), href: it.large, 'data-i': all.indexOf(it),
    style: `--r:${(it.w / it.h).toFixed(4)};background-color:${it.color || '#13212D'}`,
    'aria-label': `${it.type === 'video' ? 'סרטון' : 'תמונה'} ${it.pos + 1} מתוך ${it.group.items.length}, ${it.group.label}`,
  },
    $('img', { src: it.thumb, alt: '', width: it.w, height: it.h, loading: eager-- > 0 ? 'eager' : 'lazy', decoding: 'async', onload: e => e.target.classList.add('in') }),
    it.type === 'video' && $('span', { class: 'play', html: icon('play') }));
}
function grid(items) { return $('div', { class: 'grid' }, items.map(tile)); }
// עוד תמונות ובונוס: סגורים, נפתחים בלחיצה. הנבחרות נשארות בראש
function extras(s) {
  const parts = [['more', `עוד ${s.more?.length} תמונות מהשמלה`, 'עוד תמונות'], ['bonus', `${s.bonus?.length} גרסאות בונוס`, 'גרסאות בונוס']].filter(([k]) => s[k]);
  if (!parts.length) return null;
  return $('div', { class: 'extras' }, parts.map(([k, label, name]) => {
    const items = s[k], looks = k === 'bonus' ? [...new Set(items.map(i => i.look))] : null;
    const body = $('div', { class: 'extra-body', hidden: true });
    const btn = $('button', { class: 'extra-toggle', type: 'button', 'aria-expanded': 'false', onclick: () => {
      const open = body.hidden;
      if (open && !body.childElementCount) body.append(
        $('div', { class: 'extra-head' },
          $('p', { class: 'section-meta' }, looks ? looks.join(' · ') : 'עוד זוויות ורגעים מאותה שמלה'),
          $('button', { class: 'btn btn-small', type: 'button', onclick: () => openSectionSheet({ title: `${s.title} · ${name}`, items, driveFolder: null }), html: icon('download') + '<span>הורדה</span>' })),
        ...(looks ? looks.map(l => [$('h3', { class: 'look' }, l), grid(items.filter(i => i.look === l))]).flat() : [grid(items)]));
      body.hidden = !open; btn.setAttribute('aria-expanded', String(open));
      if (picked.size) drawSel();
      btn.querySelector('span').textContent = open ? `סגירת ${name}` : label;
    } }, $('span', {}, label), $('i', { html: icon('chev') }));
    return [btn, body];
  }).flat());
}

const footer = $('footer', { class: 'footer' }, brand(), $('p', {}, `צילום ועריכה: N Vision · ${new Date().getFullYear()}`));
app.replaceChildren(cover, $('div', { id: 'gallery' }), nav, $('main', {}, sections), footer);
document.body.id = 'top';

// מסמנים בניווט את החלק שעל המסך
const chipBox = nav.querySelector('.chips');
const spy = new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) {
    const si = G.sections.findIndex(s => s.key === e.target.id);
    chips.forEach((c, k) => c.toggleAttribute('aria-current', k === si));
    const c = chips[si];
    chipBox.scrollTo({ left: c.offsetLeft - (chipBox.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' });
  }
}, { rootMargin: '-45% 0px -50% 0px' });
sections.forEach(s => spy.observe(s));

// ---------- היסטוריה: כפתור "חזור" סוגר חלונות ולא יוצא מהגלריה ----------
const layers = [];
if (history.state?.nvLayer) history.go(-history.state.nvLayer);
function pushLayer(close) { layers.push(close); history.pushState({ nvLayer: layers.length }, ''); }
function popLayer() { if (layers.length && history.state?.nvLayer === layers.length) { layers.pop(); history.back(); } }
addEventListener('popstate', () => {
  while (layers.length > (history.state?.nvLayer || 0)) layers.pop()();
});

// ---------- לייטבוקס ----------
const lightbox = new PhotoSwipeLightbox({
  dataSource: all.map(it => ({
    src: it.large, msrc: it.thumb, width: it.w, height: it.h, alt: '',
    type: it.type === 'video' ? 'video' : 'image', videoSrc: it.src, poster: it.large,
  })),
  pswpModule: () => import('./vendor/photoswipe.esm.min.js'),
  bgOpacity: 1, preload: [1, 2], counter: false, wheelToZoom: true, maxZoomLevel: 4, secondaryZoomLevel: 2.5,
  showHideAnimationType: 'zoom', imageClickAction: 'zoom', tapAction: 'toggle-controls', doubleTapAction: 'zoom',
  closeTitle: 'סגירה', zoomTitle: 'הגדלה', arrowPrevTitle: 'הקודמת', arrowNextTitle: 'הבאה',
  errorMsg: 'התמונה לא נטענה. כדאי לבדוק את החיבור ולנסות שוב.', indexIndicatorSep: ' / ',
});
lightbox.addFilter('thumbEl', (el, data, index) => document.querySelector(`.tile[data-i="${index}"] img`) || el);
lightbox.addFilter('placeholderSrc', (src, content) => content.data.msrc || src);
lightbox.on('contentLoad', e => {
  const { content } = e;
  if (content.type !== 'video') return;
  e.preventDefault();
  content.element = $('div', { class: 'pswp-video' },
    $('video', { src: content.data.videoSrc, poster: content.data.poster, controls: true, playsinline: true, preload: 'metadata' }));
  content.onLoaded();
});
lightbox.on('pointerDown', e => {
  const v = e.originalEvent.target.closest?.('.pswp-video video');
  if (v && e.originalEvent.clientY > v.getBoundingClientRect().bottom - 64) e.preventDefault();
});
// מכינים מראש את המקור של התמונה שמסתכלים עליה, כדי שהשמירה לטלפון תהיה בלחיצה אחת
let dwell;
lightbox.on('change', () => { clearTimeout(dwell); if (canShareFiles) dwell = setTimeout(() => lightbox.pswp && fileEntry(lightbox.pswp.currIndex), 500); });
lightbox.on('close', () => clearTimeout(dwell));
const pauseVideos = () => document.querySelectorAll('.pswp video').forEach(v => v.pause());
lightbox.on('change', pauseVideos);
lightbox.on('close', pauseVideos);
lightbox.on('uiRegister', () => {
  const ui = lightbox.pswp.ui;
  ui.registerElement({
    name: 'nv-download', order: 8, isButton: true, tagName: 'button', title: canShareFiles ? 'שמירה לתמונות בטלפון' : 'הורדה באיכות מלאה',
    html: icon('download'), onClick: (e, el, pswp) => quickSave(pswp.currIndex),
  });
  ui.registerElement({
    name: 'nv-caption', order: 9, appendTo: 'root',
    onInit: (el, pswp) => pswp.on('change', () => { const it = all[pswp.currIndex]; el.hidden = it.type === 'video'; el.textContent = `${it.group.label} · ${it.pos + 1} מתוך ${it.group.items.length}`; }),
  });
});
lightbox.on('beforeOpen', () => pushLayer(() => lightbox.pswp?.close()));
lightbox.on('close', () => setTimeout(popLayer));
lightbox.init();

// ---------- בחירה: לחיצה ארוכה על תמונה מתחילה בחירה, ואז שומרים רק את הנבחרות ----------
const picked = new Set();
const selbar = $('div', { class: 'savebar selbar', hidden: true });
document.body.append(selbar);
let suppressClick = false;
function drawSel() {
  document.body.classList.toggle('selecting', picked.size > 0);
  document.querySelectorAll('.tile').forEach(t => t.classList.toggle('picked', picked.has(+t.dataset.i)));
  if (!picked.size) { selbar.hidden = true; return; }
  const items = [...picked].sort((a, b) => a - b).map(i => all[i]);
  selbar.replaceChildren($('div', { class: 'savebar-row' },
    $('button', { class: 'savebar-go', type: 'button', html: icon('phone') + `<span>${isTouch ? 'שמירת' : 'הורדת'} ${items.length === 1 ? 'תמונה אחת' : items.length + ' תמונות'}</span>`,
      onclick: () => { clearSel(); startSave(items); } }),
    $('button', { class: 'savebar-x', type: 'button', 'aria-label': 'ביטול הבחירה', title: 'ביטול הבחירה', onclick: clearSel, html: icon('close') })));
  selbar.hidden = false;
}
function clearSel() { if (!picked.size) return; picked.clear(); drawSel(); popLayer(); }
function togglePick(i) {
  if (!picked.size) pushLayer(() => { picked.clear(); drawSel(); }); // "חזור" יוצא מהבחירה
  picked.has(i) ? picked.delete(i) : picked.add(i);
  if (!picked.size) { drawSel(); popLayer(); } else drawSel();
}
let press = null;
document.addEventListener('pointerdown', e => {
  suppressClick = false; // באייפון לחיצה ארוכה לא תמיד שולחת click, אז מאפסים בכל נגיעה חדשה
  const tile = e.target.closest('.tile');
  if (!tile || e.button) return;
  press = { x: e.clientX, y: e.clientY, t: setTimeout(() => { press = null; suppressClick = true; navigator.vibrate?.(10); togglePick(+tile.dataset.i); }, 450) };
});
const cancelPress = () => { if (press) { clearTimeout(press.t); press = null; } };
document.addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancelPress(); });
document.addEventListener('pointerup', cancelPress);
document.addEventListener('pointercancel', cancelPress);
document.addEventListener('contextmenu', e => { if (e.target.closest('.tile')) e.preventDefault(); });

document.addEventListener('click', e => {
  const tile = e.target.closest('.tile');
  if (!tile || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  if (suppressClick) { suppressClick = false; return; }
  if (picked.size) return togglePick(+tile.dataset.i); // במצב בחירה לחיצה בוחרת
  lightbox.loadAndOpen(+tile.dataset.i);
});

// ---------- חלון הורדה (bottom sheet) ----------
const toastEl = $('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
document.body.append(toastEl);
let toastT;
function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), 3200); }

let sheetEl = null, sheetAbort = null;
function dropSheet() { sheetAbort?.abort(); sheetAbort = null; sheetEl?.remove(); sheetEl = null; }
function closeSheet() { if (sheetEl) { dropSheet(); popLayer(); } }
addEventListener('keydown', e => {
  if (!sheetEl) return;
  e.stopImmediatePropagation();
  if (e.key === 'Escape') closeSheet();
}, true);
function openSheet(title, sub, actions, note) {
  if (sheetEl) closeSheet();
  sheetAbort = new AbortController();
  const panel = $('div', { class: 'sheet-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    $('div', { class: 'sheet-head' },
      $('div', {}, $('h3', {}, title), sub && $('p', {}, sub)),
      $('button', { class: 'icon-btn', type: 'button', 'aria-label': 'סגירה', title: 'סגירה', html: icon('close'), onclick: closeSheet })),
    $('div', { class: 'sheet-actions' }, actions.filter(Boolean)),
    note && $('p', { class: 'sheet-note' }, note));
  sheetEl = $('div', { class: 'sheet', dir: 'rtl', onclick: e => { if (e.target === sheetEl) closeSheet(); } }, panel);
  (lightbox.pswp?.element || document.body).append(sheetEl);
  pushLayer(dropSheet);
  panel.querySelector('.action, .icon-btn').focus();
}
const action = ({ ic, label, sub, href, download, onclick, primary }) => {
  const kids = [$('span', { class: 'action-icon', html: icon(ic) }), $('span', { class: 'action-text' }, $('b', {}, label), sub && $('small', {}, sub))];
  return href
    ? $('a', { class: 'action' + (primary ? ' primary' : ''), href, download: download ?? false, target: ic === 'folder' ? '_blank' : false, rel: 'noopener' }, kids)
    : $('button', { class: 'action' + (primary ? ' primary' : ''), type: 'button', onclick }, kids);
};

// שמירה לתמונות בטלפון: מורידים מראש (כדי שחלון השיתוף ייפתח מיד בלחיצה) ואז navigator.share
const fileName = it => it.name.replace(/\.[^.]+$/, it.type === 'video' ? '.mp4' : '.jpg');
// 6 הורדות במקביל (כדי שדרייב לא יחסום), וניסיון חוזר אחד לכל קובץ
async function toFiles(items, signal, onProgress) {
  let n = 0;
  const out = new Array(items.length);
  await pool(items, 6, async (it, i) => { out[i] = await getFile(it, signal); onProgress?.(++n, items.length); });
  return out;
}
async function pool(items, size, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (next < items.length) { const i = next++; await fn(items[i], i); } }));
}
async function getFile(it, signal, onBytes) {
  // תמונות: המקור המלא דרך lh3 של גוגל (drive.usercontent חוסם משיכה מהאתר). וידאו: מהאתר
  const full = it.type !== 'video' && it.drive;
  const url = it.type === 'video' ? it.src : full ? `https://lh3.googleusercontent.com/d/${it.drive}=s0` : it.large;
  try {
    for (let attempt = 0; ; attempt++) {
      const ctl = new AbortController(), stop = () => ctl.abort();
      signal?.addEventListener('abort', stop);
      // נתקע (20 שניות בלי אף בייט): עוברים לעותק מהאתר. חיבור איטי שמתקדם ממשיך עד הסוף
      let timer = setTimeout(stop, 20000);
      const alive = () => { clearTimeout(timer); timer = setTimeout(stop, 20000); };
      let got = 0;
      try {
        const r = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
        if (!r.ok) throw new Error(r.status);
        const parts = [], reader = r.body.getReader();
        for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onBytes?.(value.length); alive(); }
        const blob = new Blob(parts, { type: r.headers.get('content-type') || '' });
        if (full && !blob.type.startsWith('image/')) throw new Error('not-image');
        return new File([blob], full ? it.name : fileName(it), { type: blob.type && blob.type !== 'application/octet-stream' ? blob.type : it.type === 'video' ? 'video/mp4' : 'image/jpeg' });
      } catch (err) {
        onBytes?.(-got); // מה שירד מהניסיון שנכשל לא נספר
        if (signal?.aborted) throw err;
        if (attempt || full) throw err;
      } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
    }
  } catch (err) {
    if (signal?.aborted || !full) throw err;
    const f = await getFile({ ...it, drive: null }, signal, onBytes); // גיבוי: 2048 מהאתר
    f.reduced = true;
    return f;
  }
}

// הורדה ברקע: פס התקדמות למטה, ממשיכים לגלול. באייפון, כשהכל מוכן הפס הופך לכפתור שמירה
// (אייפון פותח את חלון השמירה רק מלחיצה של המשתמש, לא לבד אחרי שההכנה נגמרת)
const bar = $('div', { class: 'savebar', role: 'status', 'aria-live': 'polite', hidden: true });
document.body.append(bar);
let job = null;
function endJob() { job?.ctrl.abort(); job = null; bar.hidden = true; bar.replaceChildren(); document.body.classList.remove('has-savebar'); }
function drawBar() {
  if (!job?.visible) return;
  const { items, files, ready } = job, n = items.length;
  const x = $('button', { class: 'savebar-x', type: 'button', 'aria-label': 'ביטול', onclick: endJob, html: icon('close') });
  if (!ready) {
    bar.replaceChildren($('div', { class: 'savebar-row' }, $('div', { class: 'savebar-text' },
      $('b', {}, (n === 1 ? 'מכין את התמונה' : `מכין ${files.length} מתוך ${n}`) + (job.total ? ` · ${Math.round(job.got / 1e6)}/${mb(job.total)}` : '')),
      $('div', { class: 'savebar-track' }, $('i', { style: `width:${Math.max(3, job.total ? Math.min(1, job.got / job.total) * 100 : files.length / n * 100)}%` }))), x));
  } else {
    const part = job.files.slice(job.from, job.from + job.chunk), rest = n > job.chunk;
    const label = n === 1 ? 'שמירה לטלפון' : rest ? `שמירת ${job.from + 1}–${job.from + part.length} מתוך ${n}` : `שמירת ${n} ${items.some(i => i.type === 'video') ? 'קבצים' : 'תמונות'} לטלפון`;
    bar.replaceChildren($('div', { class: 'savebar-row' }, $('button', { class: 'savebar-go', type: 'button', onclick: shareNow, html: icon('phone') + `<span>${label}</span>` }), x));
  }
  bar.hidden = false; document.body.classList.add('has-savebar');
}
async function shareNow(e) {
  const part = job.files.slice(job.from, job.from + job.chunk);
  const span = e?.currentTarget?.querySelector('span'), was = span?.textContent;
  if (span) span.textContent = 'פותח את חלון השמירה…'; // לוקח לאייפון כמה שניות עם הרבה תמונות
  try {
    await navigator.share({ files: part });
    job.from += part.length;
    if (job.from >= job.files.length) {
      const low = job.files.filter(f => f.reduced).length;
      endJob(); toast(low ? `נשמר. ${low} תמונות נשמרו בגודל מוקטן כי החיבור היה איטי.` : 'נשמר. התמונות באפליקציית התמונות.');
    } else drawBar();
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (job.chunk > 20) { job.chunk = 20; drawBar(); return toast('הטלפון לא קיבל את כולן בבת אחת. ממשיכים בחבילות של 20.'); }
    toast('השמירה לא הצליחה. אפשר ללחוץ שוב.');
  } finally { if (span?.isConnected) span.textContent = was; }
}
async function startSave(items, quiet) {
  if (job) return toast('הורדה קודמת עוד בהכנה. אפשר לבטל אותה ב-X למטה.');
  const me = job = { items, files: [], ready: false, visible: !quiet, from: 0, chunk: 60, ctrl: new AbortController(), got: 0, total: items.reduce((a, it) => a + (it.size || 0), 0) };
  let paint = 0;
  const onBytes = k => { me.got += k; if (job === me && performance.now() - paint > 250) { paint = performance.now(); drawBar(); } };
  drawBar();
  try {
    const out = new Array(items.length);
    await pool(items, 8, async (it, i) => { // 8 במקביל: גוגל מחכה כחצי שנייה לפני כל קובץ, ובמקביל ההמתנות חופפות (נמדד: פי 2 מהר יותר מ-3)
      out[i] = await getFile(it, me.ctrl.signal, onBytes);
      if (!canShareFiles) saveFile(out[i]); // אנדרואיד ומחשב: כל קובץ נשמר ברגע שהוא מגיע
      me.files.push(out[i]); if (job === me) drawBar();
    });
    if (job !== me) return;
    if (!canShareFiles) { endJob(); return toast(items.length === 1 ? 'ירד באיכות מלאה.' : `ירדו ${items.length} קבצים באיכות מלאה.`); }
    me.files = out; me.ready = true; drawBar();
  } catch (err) {
    if (job !== me) return;
    const shown = me.visible; endJob();
    if (shown) toast('ההורדה נכשלה. בודקים את החיבור ומנסים שוב.');
  }
}
function saveFile(f) {
  const url = URL.createObjectURL(f), a = $('a', { href: url, download: f.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
// מחשב: האתר בונה ZIP של החלק מהקבצים המקוריים (דרייב מאפשר למשוך אותם), בלי דחיסה
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(u8) { let c = ~0; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
async function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const data = new Uint8Array(await f.arrayBuffer()), name = enc.encode(f.name), crc = crc32(data);
    const head = (sig, extra) => { const b = new DataView(new ArrayBuffer(extra)); b.setUint32(0, sig, true); return b; };
    const l = head(0x04034b50, 30);
    l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true); l.setUint16(8, 0, true); l.setUint16(10, 0, true); l.setUint16(12, 0x5A21, true);
    l.setUint32(14, crc, true); l.setUint32(18, data.length, true); l.setUint32(22, data.length, true); l.setUint16(26, name.length, true);
    const c = head(0x02014b50, 46);
    c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(14, 0x5A21, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    parts.push(l, name, data); central.push(c, name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((a, p) => a + p.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, e], { type: 'application/zip' });
}
function zipButton(s) {
  const total = s.items.reduce((a, it) => a + (it.size || 0), 0);
  const btn = action({ ic: 'zip', label: 'הורדת ZIP של החלק', sub: `${counts(s.items)} באיכות מלאה${total ? ` · ${mb(total)}` : ''}`, primary: true, onclick: async () => {
    const small = btn.querySelector('small'), was = small.textContent;
    btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    try {
      const files = await toFiles(s.items, sheetAbort?.signal, (k, t) => { small.textContent = `מוריד ${k} מתוך ${t}…`; });
      small.textContent = 'אורז…';
      const url = URL.createObjectURL(await makeZip(files));
      const a = $('a', { href: url, download: `${s.title}.zip` }); document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      small.textContent = was; toast('ה-ZIP ירד לתיקיית ההורדות.');
    } catch (err) {
      small.textContent = was;
      if (err.name !== 'AbortError') toast('ההורדה נכשלה. בודקים את החיבור ומנסים שוב.');
    } finally { btn.disabled = false; btn.removeAttribute('aria-busy'); }
  } });
  return btn;
}

const fileCache = new Map();
function fileEntry(i) {
  let e = fileCache.get(i);
  if (!e) {
    e = { file: null };
    e.p = getFile(all[i]).then(f => (e.file = f), err => { fileCache.delete(i); throw err; });
    e.p.catch(() => {});
    fileCache.set(i, e);
    if (fileCache.size > 6) fileCache.delete(fileCache.keys().next().value);
  }
  return e;
}
async function quickSave(i) {
  const e = canShareFiles && fileCache.get(i);
  if (e?.file) {
    try { await navigator.share({ files: [e.file] }); toast('נשמר. התמונה באפליקציית התמונות.'); }
    catch (err) { if (err.name !== 'AbortError') toast('השמירה לא הצליחה. אפשר ללחוץ שוב.'); }
    return;
  }
  startSave([all[i]]);
}

function openSectionSheet(s) {
  // באייפון מתחילים להכין כבר כשהחלון נפתח, כדי שהשמירה תהיה מוכנה מהר יותר. נסגר בלי שמירה: מבטלים
  let pre = null;
  const save = () => {
    if (pre && job === pre) { pre.visible = true; closeSheet(); drawBar(); }
    else { closeSheet(); startSave(s.items); }
  };
  openSheet(s.title, counts(s.items), [
    isTouch && action({ ic: 'phone', label: `${canShareFiles ? 'שמירת' : 'הורדת'} ${counts(s.items)} לטלפון`, sub: 'באיכות מלאה. מכין ברקע, אפשר להמשיך לגלול', primary: true, onclick: save }),
    !isTouch && zipButton(s),
    s.driveFolder && action({ ic: 'folder', label: 'פתיחה בגוגל דרייב', sub: 'כל קובץ בנפרד, באיכות מלאה', href: s.driveFolder }),
  ]);
  if (canShareFiles && !job) {
    startSave(s.items, true); pre = job;
    sheetAbort.signal.addEventListener('abort', () => { if (job === pre && !pre.visible) endJob(); });
  }
}
function openAllSheet() {
  openSheet('הורדת כל הגלריה', counts(all), [
    G.drive?.zip && action({ ic: 'zip', label: 'כל הגלריה בקובץ ZIP אחד', sub: `${mb(G.drive.zip.size)} · מומלץ במחשב ועם Wi-Fi`, href: driveUrl(G.drive.zip.id), primary: true }),
    G.drive?.folder && action({ ic: 'folder', label: 'פתיחה בגוגל דרייב', sub: 'תיקייה לכל חלק, באיכות מלאה', href: G.drive.folder }),
  ], isTouch ? 'בטלפון הכי נוח לשמור כל חלק בנפרד, בכפתור "הורדה" שליד שם החלק.' : null);
}
