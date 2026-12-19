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
  }[name];
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
};
const mb = bytes => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
const driveUrl = id => `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`;
const isTouch = matchMedia('(pointer: coarse)').matches;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = isTouch && !isIOS;
// רק באייפון חלון השיתוף כולל "שמירת תמונות". באנדרואיד מורידים קבצים רגיל.
const canShareFiles = (() => {
  try { return isIOS && !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] }); }
  catch { return false; }
})();
const plural = (n, one, many) => n === 1 ? one : `${n.toLocaleString('he-IL')} ${many}`;
const SHARE_CHUNK = 10; // מקור באיכות מלאה ~5MB לתמונה: 10 בכל פעם כדי לא להעמיס על הטלפון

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
G.sections.forEach((s, si) => s.items.forEach((it, i) => all.push(Object.assign(it, { section: s, si, pos: i }))));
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
    $('p', { class: 'cover-meta' }, counts(all)),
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
    (isTouch || s.zip || s.driveFolder) && $('button', { class: 'btn btn-small', type: 'button', onclick: () => openSectionSheet(s), html: icon('download') + '<span>הורדה</span>', 'aria-label': `הורדת ${s.title}` })),
  $('div', { class: 'grid' }, s.items.map(it => {
    const i = all.indexOf(it);
    return $('a', {
      class: 'tile' + (it.type === 'video' ? ' is-video' : ''), href: it.large, 'data-i': i,
      style: `--r:${(it.w / it.h).toFixed(4)};background-color:${it.color || '#13212D'}`,
      'aria-label': `${it.type === 'video' ? 'סרטון' : 'תמונה'} ${it.pos + 1} מתוך ${s.items.length}, ${s.title}`,
    },
      $('img', { src: it.thumb, alt: '', width: it.w, height: it.h, loading: eager-- > 0 ? 'eager' : 'lazy', decoding: 'async', onload: e => e.target.classList.add('in') }),
      it.type === 'video' && $('span', { class: 'play', html: icon('play') }));
  }))));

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
  bgOpacity: 1, preload: [1, 2], wheelToZoom: true, maxZoomLevel: 4, secondaryZoomLevel: 2.5,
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
lightbox.on('change', () => { clearTimeout(dwell); if (canShareFiles) dwell = setTimeout(() => lightbox.pswp && fileEntry(lightbox.pswp.currIndex), 1200); });
lightbox.on('close', () => clearTimeout(dwell));
const pauseVideos = () => document.querySelectorAll('.pswp video').forEach(v => v.pause());
lightbox.on('change', pauseVideos);
lightbox.on('close', pauseVideos);
lightbox.on('uiRegister', () => {
  const ui = lightbox.pswp.ui;
  ui.registerElement({
    name: 'nv-download', order: 8, isButton: true, tagName: 'button', title: canShareFiles ? 'שמירה לתמונות בטלפון' : 'הורדה באיכות מלאה',
    html: icon('download'), onClick: (e, el, pswp) => quickSave(pswp.currIndex, el),
  });
  ui.registerElement({
    name: 'nv-caption', order: 9, appendTo: 'root',
    onInit: (el, pswp) => pswp.on('change', () => { const it = all[pswp.currIndex]; el.hidden = it.type === 'video'; el.textContent = `${it.section.title} · ${it.pos + 1} מתוך ${it.section.items.length}`; }),
  });
});
lightbox.on('beforeOpen', () => pushLayer(() => lightbox.pswp?.close()));
lightbox.on('close', () => setTimeout(popLayer));
lightbox.init();

document.addEventListener('click', e => {
  const tile = e.target.closest('.tile');
  if (!tile || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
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
async function toFiles(items, signal) {
  return Promise.all(items.map(async it => {
    const r = await fetch(it.drive ? driveUrl(it.drive) : it.type === 'video' ? it.src : it.large, { signal });
    if (!r.ok) throw new Error(r.status);
    const blob = await r.blob();
    const type = it.type === 'video' ? 'video/mp4' : 'image/jpeg';
    return new File([blob], it.drive ? it.name : fileName(it), { type: blob.type && blob.type !== 'application/octet-stream' ? blob.type : type });
  }));
}
function shareButton(items) {
  let from = 0, ready = null, btn;
  const label = () => items.length <= SHARE_CHUNK ? (items.length === 1 ? 'שמירה לתמונות בטלפון' : `שמירת ${items.length} תמונות לטלפון`)
    : `שמירה לטלפון: ${from + 1}–${Math.min(from + SHARE_CHUNK, items.length)} מתוך ${items.length}`;
  const prep = () => {
    const chunk = items.slice(from, from + SHARE_CHUNK);
    btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
    btn.querySelector('small').textContent = 'מכין את הקבצים…';
    ready = toFiles(chunk, sheetAbort?.signal).then(f => { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.querySelector('small').textContent = 'באיכות מלאה. בחלון שייפתח בוחרים "שמירת תמונות"'; return f; },
      err => { btn.removeAttribute('aria-busy'); btn.querySelector('small').textContent = 'ההכנה נכשלה. לחיצה תנסה שוב.'; btn.disabled = false; ready = null; throw err; });
    ready.catch(() => {});
  };
  btn = action({ ic: 'phone', label: label(), sub: items.some(i => i.type === 'video') ? 'לחיצה מכינה את הקובץ' : ' ', primary: true, onclick: async () => {
    if (!ready) return prep();
    try {
      await navigator.share({ files: await ready });
      from += SHARE_CHUNK;
      if (from >= items.length) { toast('נשמר. התמונות נמצאות באפליקציית התמונות.'); from = 0; }
      else toast(`נשמרו ${from} מתוך ${items.length}. ממשיכים בלחיצה הבאה.`);
      btn.querySelector('b').textContent = label();
      prep();
    } catch (err) {
      if (err.name !== 'AbortError') toast('השמירה לא הצליחה. אפשר לנסות שוב, או להוריד את הקובץ המקורי.');
    }
  } });
  if (!items.some(i => i.type === 'video')) queueMicrotask(prep);
  return btn;
}
// אנדרואיד: מורידים את התמונות (2048) אחת אחרי השנייה לתיקיית ההורדות, שמופיעה בגלריה
function downloadButton(items) {
  return action({ ic: 'phone', label: items.length === 1 ? 'הורדה לטלפון' : `הורדת ${items.length} תמונות לטלפון`, sub: 'באיכות מלאה, נשמר בגלריה של הטלפון', primary: true, onclick: () => {
    items.forEach((it, k) => setTimeout(() => { const a = $('a', { href: it.drive ? driveUrl(it.drive) : it.type === 'video' ? it.src : it.large, download: fileName(it) }); document.body.append(a); a.click(); a.remove(); }, k * 350));
    toast(items.length === 1 ? 'ההורדה התחילה.' : `מוריד ${items.length} קבצים. אם הטלפון שואל, מאשרים הורדה של כמה קבצים.`);
  } });
}

const fileCache = new Map();
function fileEntry(i) {
  let e = fileCache.get(i);
  if (!e) {
    e = { file: null };
    e.p = toFiles([all[i]]).then(([f]) => (e.file = f), err => { fileCache.delete(i); throw err; });
    e.p.catch(() => {});
    fileCache.set(i, e);
    if (fileCache.size > 6) fileCache.delete(fileCache.keys().next().value);
  }
  return e;
}
async function quickSave(i, el) {
  const it = all[i];
  if (!canShareFiles) { // אנדרואיד ומחשב: הורדה ישירה של המקור
    const a = $('a', { href: it.drive ? driveUrl(it.drive) : it.type === 'video' ? it.src : it.large, download: fileName(it) });
    document.body.append(a); a.click(); a.remove();
    return toast('ההורדה התחילה, באיכות מלאה.');
  }
  const e = fileEntry(i);
  if (e.file) {
    try { await navigator.share({ files: [e.file] }); toast('נשמר. התמונה באפליקציית התמונות.'); }
    catch (err) { if (err.name !== 'AbortError') toast('השמירה לא הצליחה. אפשר ללחוץ שוב.'); }
    return;
  }
  el.classList.add('is-loading');
  toast('מכין את התמונה באיכות מלאה…');
  e.p.then(() => toast('מוכן. לחיצה נוספת שומרת לתמונות.'), () => toast('ההכנה נכשלה. בודקים את החיבור ולוחצים שוב.'))
    .finally(() => el.classList.remove('is-loading'));
}

function openItemSheet(it) {
  const video = it.type === 'video';
  openSheet(video ? 'הורדת הסרטון' : 'הורדת התמונה', `${it.section.title} · ${it.pos + 1}`, [
    canShareFiles ? shareButton([it]) : isAndroid && downloadButton([it]),
    it.drive
      ? action({ ic: 'file', label: video ? 'הסרטון המקורי' : 'קובץ מקורי באיכות מלאה', sub: [it.size && mb(it.size), isTouch && 'נשמר באפליקציית הקבצים'].filter(Boolean).join(' · '), href: driveUrl(it.drive), primary: !isTouch })
      : action({ ic: 'file', label: video ? 'הורדת הסרטון' : 'הורדת התמונה', sub: 'איכות גבוהה', href: video ? it.src : it.large, download: fileName(it), primary: !isTouch }),
  ]);
}
function openSectionSheet(s) {
  openSheet(s.title, counts(s.items), [
    canShareFiles ? shareButton(s.items) : isAndroid && downloadButton(s.items),
    s.zip && action({ ic: 'zip', label: 'קובץ ZIP באיכות מלאה', sub: `${mb(s.zip.size)}${isTouch ? ' · נוח יותר במחשב' : ''}`, href: driveUrl(s.zip.id), primary: !isTouch }),
    s.driveFolder && action({ ic: 'folder', label: 'פתיחה בגוגל דרייב', sub: 'כל קובץ בנפרד, באיכות מלאה', href: s.driveFolder }),
  ]);
}
function openAllSheet() {
  openSheet('הורדת כל הגלריה', counts(all), [
    G.drive?.zip && action({ ic: 'zip', label: 'כל הגלריה בקובץ ZIP אחד', sub: `${mb(G.drive.zip.size)} · מומלץ במחשב ועם Wi-Fi`, href: driveUrl(G.drive.zip.id), primary: true }),
    G.drive?.folder && action({ ic: 'folder', label: 'פתיחה בגוגל דרייב', sub: 'תיקייה לכל חלק, באיכות מלאה', href: G.drive.folder }),
  ], isTouch ? 'בטלפון הכי נוח לשמור כל חלק בנפרד, בכפתור "הורדה" שליד שם החלק.' : null);
}
