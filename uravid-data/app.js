/* ============================================================
   uravid - app.js
   データ駆動SPA / 年齢確認(cookie) / お気に入り(localStorage)
   並び替え（人気・新着・いいね）/ ハッシュタグ / 検索
   ============================================================ */
'use strict';

/* ---------- 拡大縮小の固定 ----------
   iOS Safariは viewport の user-scalable=no を無視するため、JSでも抑止する */
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('gesturechange', e => e.preventDefault());
document.addEventListener('touchmove', e => {
  if (e.touches.length > 1) e.preventDefault();
}, { passive: false });
let lastTouchEnd = 0;
document.addEventListener('touchend', e => {
  const now = Date.now();
  if (now - lastTouchEnd <= 300) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });
document.addEventListener('wheel', e => {
  if (e.ctrlKey) e.preventDefault();
}, { passive: false });

/* ハッシュ遷移でブラウザがスクロール位置を復元しないようにする */
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

/* 配列をランダムな順序にしたコピーを返す */
function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

/* 新着グリッドのランダム並び（引っ張り操作でセット、画面遷移で解除） */
let homeShuffle = null;

/* ---------- Cookie ユーティリティ ---------- */
const Cookie = {
  get(name) {
    const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  },
  set(name, value, days) {
    const maxAge = days * 24 * 60 * 60;
    document.cookie =
      name + '=' + encodeURIComponent(value) +
      '; max-age=' + maxAge + '; path=/; SameSite=Lax';
  },
};

const AGE_COOKIE = 'uravid_age_verified';
const FAV_KEY = 'uravid_favorites';

/* ---------- 汎用ユーティリティ ---------- */
const $ = (sel, el) => (el || document).querySelector(sel);

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function fmtDuration(sec) {
  sec = sec || 0;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + ':' + String(s).padStart(2, '0');
}

function fmtViews(n) {
  n = n || 0;
  if (n >= 10000) {
    const v = n / 10000;
    return (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + '万';
  }
  return n.toLocaleString('ja-JP');
}

function fmtDate(iso) {
  const d = new Date(iso);
  return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
}

function fmtRelative(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 60) return Math.max(min, 1) + '分前';
  const hour = Math.floor(min / 60);
  if (hour < 24) return hour + '時間前';
  const day = Math.floor(hour / 24);
  if (day < 7) return day + '日前';
  if (day < 30) return Math.floor(day / 7) + '週間前';
  if (day < 365) return Math.floor(day / 30) + 'か月前';
  return Math.floor(day / 365) + '年前';
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/* ---------- トースト ---------- */
let toastTimer = null;
function showToast(msg, isError) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('error', !!isError);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- カウントアップ ---------- */
function countUp(el, target, formatter) {
  if (!el) return;
  const dur = 900;
  const start = performance.now();
  function frame(now) {
    const p = Math.min((now - start) / dur, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    const val = Math.round(target * eased);
    el.textContent = formatter ? formatter(val) : val.toLocaleString('ja-JP');
    if (p < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/* ---------- お気に入り（localStorage） ---------- */
let favorites = [];
try { favorites = JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch (e) { favorites = []; }
if (!Array.isArray(favorites)) favorites = [];

function isFav(id) { return favorites.includes(id); }
function saveFavs() {
  try { localStorage.setItem(FAV_KEY, JSON.stringify(favorites)); } catch (e) { /* 保存不可でも動作継続 */ }
}
function toggleFav(id) {
  if (isFav(id)) {
    favorites = favorites.filter(x => x !== id);
    saveFavs();
    return false;
  }
  favorites.unshift(id);
  saveFavs();
  if (typeof trackHit === 'function') trackHit('fav', id);
  return true;
}

/* ---------- お気に入りクリエイター・視聴履歴・再訪チェック（端末内のみ） ---------- */
const FAVC_KEY = 'uravid_fav_creators';
let favCreators = [];
try { favCreators = JSON.parse(localStorage.getItem(FAVC_KEY) || '[]'); } catch (e) { favCreators = []; }
if (!Array.isArray(favCreators)) favCreators = [];
function isFavCreator(id) { return favCreators.includes(id); }
function toggleFavCreator(id) {
  if (isFavCreator(id)) favCreators = favCreators.filter(x => x !== id);
  else favCreators.unshift(id);
  try { localStorage.setItem(FAVC_KEY, JSON.stringify(favCreators)); } catch (e) {}
  syncPushFavorites();
  return isFavCreator(id);
}

/* ---------- Web Push通知（お気に入りクリエイターの新着） ---------- */
const PUSH_PUBLIC_KEY = 'BBO-xuguCSI3RkUSAkNDbCHMbxSAiJG3tufNNTbMKat91zF_SwNQE_OjUSR-fy-tRlkI9vtS3TLKrID8Z2qLdC0';
function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
async function currentPushSub() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) return null;
  return reg.pushManager.getSubscription();
}
function postPush(payload) {
  return fetch('/push-subscribe.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).then(r => r.json());
}
async function enablePush() {
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('permission');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(PUSH_PUBLIC_KEY),
    });
  }
  const lang = localStorage.getItem('uv_lang') || 'ja';
  const res = await postPush({ action: 'subscribe', subscription: sub.toJSON(), favorites: favCreators, lang: lang });
  if (!res || !res.ok) throw new Error('server');
}
async function disablePush() {
  const sub = await currentPushSub();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  await postPush({ action: 'unsubscribe', endpoint: endpoint }).catch(() => {});
}
function syncPushFavorites() {
  if (!pushSupported()) return;
  currentPushSub().then(sub => {
    if (!sub) return;
    const lang = localStorage.getItem('uv_lang') || 'ja';
    postPush({ action: 'update', subscription: sub.toJSON(), favorites: favCreators, lang: lang }).catch(() => {});
  }).catch(() => {});
}
const HIST_KEY = 'uravid_history';
let watchHistory = [];
try { watchHistory = JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); } catch (e) { watchHistory = []; }
if (!Array.isArray(watchHistory)) watchHistory = [];
function recordHistory(id) {
  watchHistory = watchHistory.filter(h => h.id !== id);
  watchHistory.unshift({ id: id, ts: Date.now() });
  watchHistory = watchHistory.slice(0, 50);
  try { localStorage.setItem(HIST_KEY, JSON.stringify(watchHistory)); } catch (e) {}
}
let prevVisitTs = 0;
try { prevVisitTs = parseInt(localStorage.getItem('uravid_last_visit') || '0', 10) || 0; } catch (e) {}
let newSinceCount = -1;
function computeNewSince() {
  if (newSinceCount >= 0) return newSinceCount;
  newSinceCount = 0;
  if (prevVisitTs) {
    newSinceCount = state.videos.filter(v => new Date(v.postedAt).getTime() > prevVisitTs).length;
  }
  try { localStorage.setItem('uravid_last_visit', String(Date.now())); } catch (e) {}
  return newSinceCount;
}
function creatorNewCount(cid) {
  if (!prevVisitTs) return 0;
  return state.videos.filter(v => v.creatorId === cid && new Date(v.postedAt).getTime() > prevVisitTs).length;
}

/* ---------- データ ---------- */
const state = { creators: [], videos: [], loaded: false };
const creatorById = id => state.creators.find(c => c.id === id);

async function loadData() {
  const [creators, videos] = await Promise.all([
    fetch('data/creators.json?v=' + Math.floor(Date.now()/300000)).then(r => r.json()),
    fetch('data/videos.json?v=' + Math.floor(Date.now()/300000)).then(r => r.json()),
    sleep(550),
  ]);
  state.creators = creators;
  state.videos = videos;
  fetch('data/completion.json', { cache: 'no-cache' }).then(r => r.json()).then(j => { state.completion = j || {}; }).catch(() => { state.completion = {}; });
  fetch('data/search-aliases.json', { cache: 'no-cache' }).then(r => r.json()).then(j => { state.aliases = j || {}; }).catch(() => { state.aliases = {}; });
  state.loaded = true;
  countUp($('#stat-videos'), videos.length);
  countUp($('#stat-creators'), creators.length);
}

/* ---------- スケルトン ---------- */
function skeletonCards(n) {
  let html = '<div class="grid" aria-hidden="true">';
  for (let i = 0; i < n; i++) {
    html += '<div><div class="skeleton skel-thumb"></div>' +
      '<div class="skeleton skel-line"></div>' +
      '<div class="skeleton skel-line short"></div></div>';
  }
  return html + '</div>';
}
function skeletonCreators(n) {
  let html = '<div aria-hidden="true">';
  for (let i = 0; i < n; i++) {
    html += '<div class="skel-row"><div class="skeleton skel-circle"></div>' +
      '<div style="flex:1"><div class="skeleton skel-line"></div>' +
      '<div class="skeleton skel-line short"></div></div></div>';
  }
  return html + '</div>';
}

/* ---------- 並び替え ---------- */
function sortVideos(list, mode) {
  const arr = [...list];
  if (mode === 'new') arr.sort((a, b) => new Date(b.postedAt) - new Date(a.postedAt));
  else if (mode === 'likes') arr.sort((a, b) => (b.likes || 0) - (a.likes || 0));
  else arr.sort((a, b) => (b.views || 0) - (a.views || 0)); // popular
  return arr;
}
let sortMode = 'popular';
let rerenderCurrent = null;

function sortBarHtml(active, excludeLikes) {
  const cur = active || sortMode;
  const btn = (mode, label) =>
    '<button type="button" class="sort-btn pressable' + (cur === mode ? ' active' : '') +
    '" data-sort="' + mode + '">' + label + '</button>';
  return '<div class="sortbar">' + btn('popular', '人気順') + btn('new', '新着順') +
    (excludeLikes ? '' : btn('likes', 'いいね順')) + '</div>';
}

/* ---------- カード描画 ---------- */
const HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.7C6.4 17 3 13.9 3 10.2 3 7.2 5.2 5 8 5c1.7 0 3.2.8 4 2.1C12.8 5.8 14.3 5 16 5c2.8 0 5 2.2 5 5.2 0 3.7-3.4 6.8-9 10.5z"/></svg>';
const SHARE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 5.2V3.4L21.7 12 13 20.6v-3.8c-4.6 0-7.8 1.7-10 4.6.6-5.8 3.5-10.7 10-12.2z"/></svg>';
const PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';

const STAT_HEART_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 20.7C6.4 17 3 13.9 3 10.2 3 7.2 5.2 5 8 5c1.7 0 3.2.8 4 2.1C12.8 5.8 14.3 5 16 5c2.8 0 5 2.2 5 5.2 0 3.7-3.4 6.8-9 10.5z"/></svg>';
const STAT_EYE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/></svg>';

function isPortrait(v) {
  return !!(v.width && v.height && v.height > v.width);
}

function videoCard(v, rank, variant) {
  const c = creatorById(v.creatorId) || { name: '', avatar: '' };
  const rankHtml = rank != null
    ? '<span class="rank-badge' + (rank <= 3 ? ' rank-' + rank : '') + '">' + rank + '</span>'
    : '';
  // 人気表示（横スクロール行・人気ページ）では縦動画も横動画と同じ枠サイズにそろえ、
  // 縦サムネイルはぼかし背景の上に全体表示する（FAPXXランキング式）。詳細では縦のまま
  // 'plain' は従来どおりの均一2列カード。'np' は新着用（均一2列＋縦動画だけ縦長で2本ずつ）
  const portrait = isPortrait(v);
  const fit = portrait && variant !== 'plain' && variant !== 'np' && variant !== 'new';
  // 'new'（新着）は全カード同じ16/9枠に統一し、縦動画はぼかし背景＋全体表示で揃える
  const fitCell = portrait && variant === 'new';
  const cls = 'card pressable' +
    ((variant === 'plain' || variant === 'tag') ? ' card-plain'
      : variant === 'np' ? ' card-plain' + (portrait ? ' card-portrait' : '')
      : variant === 'new' ? ' card-plain' + (fitCell ? ' card-fitcell' : '')
      : fit ? ' card-fit' : ' card-wide') +
    (variant === 'h' ? ' hcard' : '');
  const bgHtml = (fit || fitCell)
    ? '<img class="card-thumb-bg" decoding="async" src="' + esc(v.thumb) + '" alt="" aria-hidden="true" loading="lazy">'
    : '';
  const statsHtml = (variant === 'plain' || variant === 'tag' || variant === 'np' || variant === 'new') ? '' :
    '<div class="card-stats">' +
      '<span class="cs">' + STAT_HEART_SVG + '<span>' + fmtViews(v.likes || 0) + '</span></span>' +
      '<span class="cs">' + STAT_EYE_SVG + '<span>' + fmtViews(v.views || 0) + '</span></span>' +
    '</div>';
  const favHtml = '<button type="button" class="card-fav pressable' + (isFav(v.id) ? ' active' : '') +
    '" data-fav="' + esc(v.id) + '" aria-label="お気に入り">' + HEART_SVG + '</button>';
  return (
    '<article class="' + cls + '" data-video-id="' + esc(v.id) + '" tabindex="0" role="button" aria-label="' + esc(v.title) + '">' +
      '<div class="card-thumb-wrap">' +
        bgHtml +
        '<img class="card-thumb" decoding="async" src="' + esc(v.thumb) + '" alt="' + esc(v.title) + '" loading="lazy">' +
        rankHtml +
        '<span class="duration-badge">' + fmtDuration(v.duration) + '</span>' +
        statsHtml +
      '</div>' +
      '<div class="card-body">' +
        '<h3 class="card-title">' + esc(v.title) + '</h3>' +
        '<div class="card-meta">' +
          '<img class="avatar-sm" decoding="async" src="' + esc(c.avatar) + '" alt="">' +
          '<span class="card-creator" data-creator-link="' + esc(v.creatorId) + '">' + esc(c.name) + '</span>' +
          favHtml +
          '<button type="button" class="card-share" data-cshare="' + esc(v.id) + '" aria-label="Xでシェア">' + SHARE_SVG + '</button>' +
        '</div>' +
        '<div class="card-stats-line">' +
          '<span class="csl-views">' + fmtViews(v.views) + '回再生</span>' +
          '<span class="csl">' + STAT_HEART_SVG + fmtViews(v.likes || 0) + '</span>' +
          '<span class="csl-date">' + fmtRelative(v.postedAt) + '</span>' +
        '</div>' +
      '</div>' +
    '</article>'
  );
}

function miniCard(v) {
  return (
    '<article class="mini-card pressable" data-video-id="' + esc(v.id) + '" tabindex="0" role="button" aria-label="' + esc(v.title) + '">' +
      '<div class="mini-thumb-wrap">' +
        '<img class="mini-thumb" decoding="async" src="' + esc(v.thumb) + '" alt="' + esc(v.title) + '" loading="lazy">' +
        '<span class="mini-play">' + PLAY_SVG + '</span>' +
        '<span class="mini-likes">' + HEART_SVG + fmtViews(v.likes || 0) + '</span>' +
      '</div>' +
      '<h4 class="mini-title">' + esc(v.title) + '</h4>' +
    '</article>'
  );
}


let fanzaGridIdx = 0;
function fanzaGridCard() {
  if (!fanzaCache || !fanzaCache.length) return '';
  const it = fanzaCache[fanzaGridIdx++ % fanzaCache.length];
  const samples = (it.samples || []).slice(0, 4).map(u =>
    '<img loading="lazy" referrerpolicy="unsafe-url" src="' + esc('fimg.php?u=' + encodeURIComponent(u)) + '" alt="" style="width:23%;aspect-ratio:16/9;object-fit:cover;border-radius:4px">').join('');
  return '<article class="card card-plain" data-fanza-open="' + esc(it.id) + '">' +
    '<div class="card-thumb-wrap" style="cursor:pointer"><img class="card-thumb" loading="lazy" src="' + esc('fimg.php?u=' + encodeURIComponent(it.image)) + '" alt="">' +
    '<span class="duration-badge">PR</span></div>' +
    '<div class="card-body"><h3 class="card-title">' + esc(it.title) + '</h3>' +
    (samples ? '<div style="display:flex;gap:2%;margin:4px 0">' + samples + '</div>' : '') +
    '<div class="card-stats-line"><span class="csl-views">FANZA</span></div>' +
    '</div>' +

    '</article>';
}
function gridCardsHtml(videos, withRank, variant, offset) {
  const mix = (variant === 'new' || variant === 'tag' || withRank);
  let html = '';
  videos.forEach((v, i) => {
    html += videoCard(v, withRank ? offset + i + 1 : null, variant);
    if (mix && (offset + i + 1) % 4 === 0) html += fanzaGridCard();
  });
  return html;
}

function gridHtml(videos, withRank, variant) {
  if (!videos.length) return '<p class="empty">動画がまだありません。</p>';
  lastGridArgs = { videos, withRank, variant };
  const first = videos.slice(0, GRID_PAGE);
  const more = videos.length > GRID_PAGE;
  return '<div class="grid">' +
    gridCardsHtml(first, withRank, variant, 0) + '</div>' +
    (more ? '<div id="grid-sentinel" aria-hidden="true"></div>' : '');
}

/* 長いグリッドは48件ずつ追加描画して初期表示とスクロールを軽くする */
const GRID_PAGE = 48;
let lastGridArgs = null;
let gridPager = null;
const gridObserver = new IntersectionObserver(entries => {
  if (entries.some(e => e.isIntersecting)) appendGridPage();
}, { rootMargin: '800px 0px' });

function setupGridPager() {
  const sentinel = document.getElementById('grid-sentinel');
  if (!sentinel || !lastGridArgs) { gridPager = null; return; }
  const gridEl = sentinel.previousElementSibling;
  if (!gridEl) { gridPager = null; return; }
  gridPager = { ...lastGridArgs, gridEl, sentinel, idx: GRID_PAGE };
  gridObserver.observe(sentinel);
}

function appendGridPage() {
  const p = gridPager;
  if (!p) return;
  if (!document.contains(p.gridEl)) { gridPager = null; return; }
  const next = p.videos.slice(p.idx, p.idx + GRID_PAGE);
  if (!next.length) { cleanupGridPager(); return; }
  p.gridEl.insertAdjacentHTML('beforeend',
    gridCardsHtml(next, p.withRank, p.variant, p.idx));
  p.idx += next.length;
  if (p.idx >= p.videos.length) cleanupGridPager();
}

function cleanupGridPager() {
  if (!gridPager) return;
  gridObserver.unobserve(gridPager.sentinel);
  gridPager.sentinel.remove();
  gridPager = null;
}

// 縦動画が2列グリッドで孤立しないよう、順番を少し入れ替えて縦動画を2本ずつ並べる
function pairPortraits(list) {
  const arr = [...list];
  for (let i = 0; i < arr.length; i++) {
    if (!isPortrait(arr[i])) continue;
    if (i + 1 < arr.length && isPortrait(arr[i + 1])) { i++; continue; }
    const j = arr.findIndex((v, k) => k > i + 1 && isPortrait(v));
    if (j === -1) break;
    const [p] = arr.splice(j, 1);
    arr.splice(i + 1, 0, p);
    i++;
  }
  return arr;
}

/* ---------- ビュー描画 ---------- */
const view = $('#view');

/* CSSの scroll-behavior: smooth を一時的に無効化して、即座に一番上へ戻す */
function scrollTopNow() {
  const de = document.documentElement;
  const prev = de.style.scrollBehavior;
  de.style.scrollBehavior = 'auto';
  window.scrollTo(0, 0);
  requestAnimationFrame(() => {
    window.scrollTo(0, 0);
    de.style.scrollBehavior = prev;
  });
}

function setView(html) {
  view.innerHTML = html;
  setupGridPager();
  view.classList.remove('view-enter');
  void view.offsetWidth;
  view.classList.add('view-enter');
  scrollTopNow();
}

/* 「今見てる」人数の簡易推定（再生数と時刻から決定的に算出する演出用） */
function watchingNow(v) {
  let h = 0;
  const s = v.id + ':' + new Date().getHours();
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const views = v.views || 0;
  const base = views >= 1000000 ? 90 : views >= 100000 ? 34 : views >= 10000 ? 11 : views >= 1000 ? 4 : 1;
  return base + (h % (base + 1));
}

function crowItem(x) {
  return '<a class="crow-item pressable" href="#/creator/' + esc(x.id) + '">' +
    '<img class="crow-avatar" src="' + esc(x.avatar) + '" alt="' + esc(x.name) + '" loading="lazy" decoding="async">' +
    '<span class="crow-name">' + esc(x.name) + '</span>' +
    '<span class="crow-fol">フォロワー ' + fmtFollowers(x.followers || 0) + '</span>' +
  '</a>';
}

function rankRow(v, rank) {
  return '<article class="rank-row pressable" data-video-id="' + esc(v.id) + '" tabindex="0" role="button" aria-label="' + esc(v.title) + '">' +
    '<span class="rank-num' + (rank <= 3 ? ' top' : '') + '">' + rank + '</span>' +
    '<img class="rank-thumb" src="' + esc(v.thumb) + '" alt="" loading="lazy" decoding="async">' +
    '<span class="rank-info"><span class="rank-title">' + esc(v.title) + '</span>' +
    '<span class="rank-meta">' + fmtViews(v.views) + '回再生 ・ ' + fmtRelative(v.postedAt) + '</span></span></article>';
}

function renderHome() {
  rerenderCurrent = null;
  if (!state.loaded) { setView('<h1 class="page-title blur-in">新着動画</h1><p class="page-sub">最新の投稿から表示しています</p>' + skeletonCards(8)); return; }
  const sorted = homeShuffle || sortVideos(state.videos, 'new');
  // 人気の動画は大きめカードで横スクロール行にする
  const popular = [...state.videos]
    .sort((a, b) => (b.views || 0) - (a.views || 0))
    .slice(0, 10);
  const topCreators = [...state.creators]
    .sort((a, b) => (b.followers || 0) - (a.followers || 0))
    .slice(0, 12);
  const crowHtml = topCreators.map(crowItem).join('');
  const weekAgo = Date.now() - 7 * 864e5;
  const top3 = state.videos
    .filter(v => new Date(v.postedAt).getTime() >= weekAgo)
    .sort((a, b) => (b.views || 0) - (a.views || 0))
    .slice(0, 3);
  const top3Html = top3.length
    ? '<h2 class="section-title hrow-second">今週投稿の人気Top3</h2><div class="rank-list">' +
      top3.map((v, i) => rankRow(v, i + 1)).join('') + '</div>'
    : '';
  // 今日の1本（日付で決まる1本を大きく紹介）
  const daySeed = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  let seedNum = 0;
  for (const ch of daySeed) seedNum = (seedNum * 31 + ch.charCodeAt(0)) >>> 0;
  const pickPool = [...state.videos].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 50);
  const todayPick = pickPool.length ? pickPool[seedNum % pickPool.length] : null;
  const todayHtml = todayPick
    ? '<h2 class="section-title hrow-second">今日の1本</h2><div class="today-pick">' + videoCard(todayPick) + '</div>'
    : '';
  const nsc = computeNewSince();
  const newBanner = nsc > 0
    ? '<p class="new-banner">前回の訪問から <strong>' + nsc + '本</strong> の新着が追加されました</p>'
    : '';
  setView(
    '<h1 class="page-title blur-in">新着動画</h1><p class="page-sub">最新の投稿から表示しています</p>' +
    newBanner +
    '<div class="hrow-head"><h2 class="section-title">人気の動画</h2><a class="hrow-more pressable" href="#/popular">すべて見る</a></div>' +
    '<div class="hrow-track">' + popular.map(v => videoCard(v, null, 'h')).join('') + '</div>' +
    '<div class="hrow-head hrow-second"><h2 class="section-title">人気クリエイター</h2><a class="hrow-more pressable" href="#/creators">すべて見る</a></div>' +
    '<div class="crow-track">' + crowHtml + '</div>' +
    top3Html +
    todayHtml +
    '<h2 class="section-title hrow-second">新着フィード</h2>' +
    '<div style="display:flex;gap:10px;overflow-x:auto;padding-bottom:6px">' + sorted.slice(0, 10).map(v => { const cc = creatorById(v.creatorId) || {}; return '<article class="card card-plain" data-video-id="' + esc(v.id) + '" style="flex:0 0 72%;max-width:320px"><div style="display:flex;gap:8px;align-items:center;padding:8px"><img class="avatar-sm" src="' + esc(cc.avatar || '') + '" alt=""><b>' + esc(cc.name || '') + '</b><span class="small">' + fmtRelative(v.postedAt) + '</span></div><div class="card-thumb-wrap" ><img class="card-thumb" loading="lazy" src="' + esc(v.thumb) + '" alt=""></div><div class="card-body"><h3 class="card-title">' + esc(v.title) + '</h3><div class="card-stats-line"><span class="csl-views">' + fmtViews(v.views) + '回再生</span></div></div></article>'; }).join('') + '</div>' +
    '<h2 class="section-title hrow-second">新着</h2>' +
    gridHtml(sorted, false, 'new')
  );
}

function renderPopular() {
  rerenderCurrent = null;
  if (!state.loaded) { setView('<h1 class="page-title blur-in">人気動画</h1><p class="page-sub">再生数が多い順に表示しています</p>' + skeletonCards(8)); return; }
  const sorted = sortVideos(state.videos, 'popular');
  setView('<h1 class="page-title blur-in">人気動画</h1><p class="page-sub">再生数が多い順に表示しています</p>' + gridHtml(sorted, true));
}

let creatorSort = 'followers';
let creatorTagFilter = '';

function fmtFollowers(n) {
  if (!n) return '';
  if (n >= 10000) {
    const w = (n / 10000);
    return (Number.isInteger(w) ? w : w.toFixed(1)) + '万人';
  }
  return n.toLocaleString('ja-JP') + '人';
}

function creatorMomentum(cid) {
  const now = Date.now();
  let last7 = 0, latest = 0;
  for (const v of state.videos) {
    if (v.creatorId !== cid) continue;
    const t = new Date(v.postedAt).getTime();
    if (t > latest) latest = t;
    if (now - t <= 7 * 864e5) last7++;
  }
  return { last7, latest };
}

function momentumLabel(m) {
  if (m.last7 >= 3) return '<span class="mom-label mom-hot">新着多め</span>';
  if (m.latest && Date.now() - m.latest > 30 * 864e5) return '<span class="mom-label mom-stop">更新停止中</span>';
  return '';
}

function renderCreators() {
  rerenderCurrent = null;
  if (!state.loaded) { setView('<h1 class="page-title blur-in">クリエイター</h1><p class="page-sub">登録クリエイターの一覧です</p>' + skeletonCreators(6)); return; }
  const stats = new Map();
  for (const v of state.videos) {
    const s = stats.get(v.creatorId) || { count: 0, views: 0, latest: '' };
    s.count += 1;
    s.views += v.views || 0;
    if (v.postedAt > s.latest) s.latest = v.postedAt;
    stats.set(v.creatorId, s);
  }
  let list = state.creators.map(c => ({ c, s: stats.get(c.id) || { count: 0, views: 0, latest: '' } }));
  if (creatorTagFilter) list = list.filter(x => (x.c.tags || []).includes(creatorTagFilter));
  if (creatorSort === 'videos') list.sort((a, b) => b.s.count - a.s.count);
  else if (creatorSort === 'views') list.sort((a, b) => b.s.views - a.s.views);
  else if (creatorSort === 'new') list.sort((a, b) => (b.s.latest || '').localeCompare(a.s.latest || ''));
  else list.sort((a, b) => (b.c.followers || 0) - (a.c.followers || 0));

  const sbtn = (mode, label) =>
    '<button type="button" class="sort-btn pressable' + (creatorSort === mode ? ' active' : '') +
    '" data-csort="' + mode + '">' + label + '</button>';
  const sortBar = '<div class="sortbar">' + sbtn('followers', 'フォロワー数順') + sbtn('videos', '動画数順') + sbtn('new', '最新投稿順') + sbtn('views', '総再生数順') + '</div>';

  const tagCount = new Map();
  for (const c of state.creators) for (const t of (c.tags || [])) tagCount.set(t, (tagCount.get(t) || 0) + 1);
  const allTags = [...tagCount.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
  const chip = (t, label) =>
    '<button type="button" class="chip pressable' + (creatorTagFilter === t ? ' active' : '') +
    '" data-ctag="' + esc(t) + '">' + esc(label) + '</button>';
  const tagBar = '<div class="tag-filter">' + chip('', 'すべて') + allTags.map(t => chip(t, t)).join('') + '</div>';

  const rows = list.map(({ c, s }) => {
    const tags = (c.tags || []).map(t => '<span class="tag">' + esc(t) + '</span>').join('');
    const fol = c.followers ? '<br><span class="creator-sub">フォロワー ' + fmtFollowers(c.followers) + '</span>' : '';
    const latest = s.latest ? '<br><span class="creator-sub">最新投稿 ' + fmtRelative(s.latest) + '</span>' : '';
    return (
      '<a class="creator-row pressable" href="#/creator/' + esc(c.id) + '">' +
        '<img class="creator-avatar" src="' + esc(c.avatar) + '" alt="' + esc(c.name) + '" loading="lazy">' +
        '<span class="creator-info">' +
          '<span class="creator-name">' + esc(c.name) + '</span>' + momentumLabel(creatorMomentum(c.id)) + '<br>' +
          '<span class="creator-handle">' + esc(c.handle) + '</span><br>' + tags +
        '</span>' +
        '<span class="creator-count">' + (c.linkUrl && !s.count ? 'myfansで公開中' : '動画 ' + s.count + '本') + fol + latest + '</span>' +
      '</a>'
    );
  }).join('');
  setView('<h1 class="page-title blur-in">クリエイター</h1><p class="page-sub">登録クリエイターの一覧です</p>' +
    sortBar + tagBar +
    '<div class="creator-list">' + (rows || '<p class="empty">このタグのクリエイターはいません。</p>') + '</div>');
}

function renderCreator(id) {
  if (!state.loaded) { rerenderCurrent = null; setView(skeletonCreators(2) + skeletonCards(4)); return; }
  const c = creatorById(id);
  if (!c) { rerenderCurrent = null; setView('<p class="empty">クリエイターが見つかりませんでした。</p>'); return; }
  const draw = () => {
    // クリエイターページには「いいね順」を出さない（他ページで選択中でも人気順に寄せる）
    const mode = sortMode === 'likes' ? 'popular' : sortMode;
    const vids = sortVideos(state.videos.filter(v => v.creatorId === id), mode);
    const all = state.videos.filter(v => v.creatorId === id);
    const totalViews = all.reduce((sum, v) => sum + (v.views || 0), 0);
    const mom = creatorMomentum(id);
    const topVid = [...all].sort((a, b) => (b.views || 0) - (a.views || 0))[0];
    let watchUrl = topVid && topVid.watchUrl ? topVid.watchUrl : '';
    if (c.linkUrl) watchUrl = c.linkUrl;
    if (!watchUrl) {
      watchUrl = c.id === 'vachivoko'
        ? 'https://bsky.app/profile/vachivoko.bsky.social'
        : 'https://x.com/' + (c.handle || '').replace('@', '');
    }
    const isSales = !/x\.com|bsky\.app/.test(watchUrl);
    const tags = (c.tags || []).map(t => '<span class="tag">' + esc(t) + '</span>').join('');
    const top5 = [...all].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 5);
    const top5Html = top5.length >= 3
      ? '<h2 class="section-title">' + esc(c.name) + 'の人気動画Top5</h2><div class="rank-list">' +
        top5.map((v, i) => rankRow(v, i + 1)).join('') + '</div>'
      : '';
    const myTags = new Set(c.tags || []);
    const similar = state.creators
      .filter(x => x.id !== id)
      .map(x => ({ x, s: (x.tags || []).filter(t => myTags.has(t)).length }))
      .filter(r => r.s > 0)
      .sort((a, b) => b.s - a.s || (b.x.followers || 0) - (a.x.followers || 0))
      .slice(0, 8).map(r => r.x);
    const similarHtml = similar.length
      ? '<h2 class="section-title">似ているクリエイター</h2><div class="crow-track">' + similar.map(crowItem).join('') + '</div>'
      : '';
    setView(
      '<a class="back-link pressable" href="#/creators">‹ クリエイター一覧へ</a>' +
      (topVid ? '<div style="height:140px;border-radius:14px;overflow:hidden;margin-bottom:-46px"><img src="' + esc(topVid.thumb) + '" alt="" style="width:100%;height:100%;object-fit:cover;filter:brightness(.75)"></div>' : '') +
      '<div class="creator-head" style="position:relative;padding-left:8px">' +
        '<img class="creator-avatar" src="' + esc(c.avatar) + '" alt="' + esc(c.name) + '" style="border:3px solid #111;border-radius:50%">' +
        '<div><h1 class="page-title blur-in" style="margin:0">' + esc(c.name) + momentumLabel(mom) + '</h1>' +
        '<div class="creator-handle">' + esc(c.handle) + '</div>' + tags + '</div>' +
      '</div>' +
      '<p class="creator-bio">' + esc(c.bio) + '</p>' +
      '<p class="page-sub">' + (all.length ? '動画 <strong>' + all.length + '</strong> 本 ・ 総再生数 <strong>' + fmtViews(totalViews) + '</strong> 回' : '動画はmyfansで公開中') +
      (c.followers ? ' ・ フォロワー <strong>' + fmtFollowers(c.followers) + '</strong>' : '') +
      (mom.last7 ? ' ・ 直近7日で <strong>' + mom.last7 + '</strong> 本投稿' : '') + '</p>' +
      '<a class="btn btn-primary creator-watch pressable" href="' + esc(watchUrl) + '" target="_blank" rel="noopener">' + (isSales ? 'myfansで続きを見る' : 'フル動画を見る') + '</a>' +
      (isSales ? '<p class="creator-pr">PR：外部サイト myfans の販売ページへ移動します</p>' : '') +
      '<button type="button" class="btn btn-ghost creator-share pressable" data-share="' + esc(c.name + 'の動画まとめ | uravid') + '" data-url="https://uravid.com/c/' + esc(c.id) + '.html">Xでシェア</button>' +
      '<button type="button" class="btn btn-ghost creator-favc pressable" data-favc="' + esc(c.id) + '">' + (isFavCreator(c.id) ? 'お気に入りクリエイター登録済み（タップで解除）' : 'お気に入りクリエイターに登録') + '</button>' +
      top5Html +
      (c.linkUrl && !all.length ? '' : sortBarHtml(mode, true) + gridHtml(vids, mode === 'popular', 'plain')) +
      similarHtml
    );
  };
  rerenderCurrent = draw;
  draw();
}

/* ---------- ハッシュタグ ---------- */
function tagStats() {
  const map = new Map();
  for (const v of state.videos) {
    for (const t of (v.tags || [])) {
      const s = map.get(t) || { tag: t, count: 0, views: 0, likes: 0 };
      s.count += 1;
      s.views += v.views || 0;
      s.likes += v.likes || 0;
      map.set(t, s);
    }
  }
  return [...map.values()].sort((a, b) => b.views - a.views);
}

function renderTags() {
  rerenderCurrent = null;
  if (!state.loaded) { setView('<h1 class="page-title blur-in">人気ハッシュタグ</h1><p class="page-sub">タグごとの人気ランキングです</p>' + skeletonCreators(6)); return; }
  const rows = tagStats().map((s, i) =>
    '<a class="tag-rank-row pressable" href="#/tag/' + encodeURIComponent(s.tag) + '">' +
      '<span class="tag-rank-num' + (i < 3 ? ' top' : '') + '">' + (i + 1) + '</span>' +
      '<span class="tag-rank-name">#' + esc(s.tag) + '</span>' +
      '<span class="tag-rank-meta">動画 ' + s.count + '本<br>総再生 ' + fmtViews(s.views) + '回</span>' +
    '</a>'
  ).join('');
  setView('<h1 class="page-title blur-in">人気ハッシュタグ</h1><p class="page-sub">タグごとの人気ランキングです</p><div class="tag-rank-list">' + rows + '</div>');
}

function renderTag(tag) {
  if (!state.loaded) { rerenderCurrent = null; setView(skeletonCards(6)); return; }
  const draw = () => {
    const vids = sortVideos(state.videos.filter(v => (v.tags || []).includes(tag)), sortMode);
    const totalViews = vids.reduce((sum, v) => sum + (v.views || 0), 0);
    const relCreators = state.creators.filter(x => (x.tags || []).includes(tag));
    const crowHtml = relCreators.length
      ? '<h2 class="section-title">このタグのクリエイター</h2><div class="crow-track">' + relCreators.map(crowItem).join('') + '</div>'
      : '';
    setView(
      '<a class="back-link pressable" href="#/tags">‹ タグ一覧へ</a>' +
      '<h1 class="page-title blur-in">#' + esc(tag) + '</h1>' +
      '<p class="page-sub">動画 ' + vids.length + ' 本 ・ 総再生数 ' + fmtViews(totalViews) + ' 回</p>' +
      crowHtml +
      sortBarHtml() +
      gridHtml(vids, sortMode === 'popular', 'tag')
    );
  };
  rerenderCurrent = draw;
  draw();
}

/* ---------- 検索 ---------- */
let sfState = { dur: 'all', period: 'all', tags: [], creator: 'all' };
function sfBarHtml(hits) {
  const tc = {};
  hits.forEach(v => (v.tags || []).forEach(t => { tc[t] = (tc[t] || 0) + 1; }));
  const tagList = Object.keys(tc).sort((a, b) => tc[b] - tc[a]).slice(0, 12);
  const cids = [...new Set(hits.map(v => v.creatorId))];
  const chip = (kind, val, label) =>
    '<button type="button" class="chip pressable' + (sfState[kind] === val ? ' active' : '') +
    '" data-sf="' + kind + '" data-sfv="' + val + '">' + label + '</button>';
  const tagChips = tagList.map(t =>
    '<button type="button" class="chip pressable' + (sfState.tags.includes(t) ? ' active' : '') +
    '" data-sftag="' + esc(t) + '">#' + esc(t) + '</button>').join('');
  const creatorOpts = '<option value="all">クリエイター: すべて</option>' + cids.map(id => {
    const c = creatorById(id);
    return c ? '<option value="' + esc(id) + '"' + (sfState.creator === id ? ' selected' : '') + '>' + esc(c.name) + '</option>' : '';
  }).join('');
  const active = sfState.dur !== 'all' || sfState.period !== 'all' || sfState.tags.length || sfState.creator !== 'all';
  return '<div class="sfbar">' +
    '<div class="sfrow"><span class="sflabel">期間</span>' + chip('period', 'all', 'すべて') + chip('period', 'week', '今週') + chip('period', 'month', '今月') + '</div>' +
    '<div class="sfrow"><span class="sflabel">長さ</span>' + chip('dur', 'all', 'すべて') + chip('dur', 'short', '〜1分') + chip('dur', 'mid', '1〜10分') + chip('dur', 'long', '10分〜') + '</div>' +
    (tagList.length ? '<div class="sfrow"><span class="sflabel">タグ</span>' + tagChips + '</div>' : '') +
    '<div class="sfrow"><select id="sf-creator" class="sfselect">' + creatorOpts + '</select>' +
    (active ? '<button type="button" class="chip pressable" data-sfclear="1">条件をクリア</button>' : '') + '</div>' +
    '</div>';
}
function applySf(hits) {
  const now = Date.now();
  return hits.filter(v => {
    if (sfState.creator !== 'all' && v.creatorId !== sfState.creator) return false;
    if (sfState.dur === 'short' && !(v.duration <= 60)) return false;
    if (sfState.dur === 'mid' && !(v.duration > 60 && v.duration < 600)) return false;
    if (sfState.dur === 'long' && !(v.duration >= 600)) return false;
    if (sfState.period !== 'all') {
      const days = sfState.period === 'week' ? 7 : 30;
      if (now - new Date(v.postedAt).getTime() > days * 86400000) return false;
    }
    if (sfState.tags.length && !sfState.tags.every(t => (v.tags || []).includes(t))) return false;
    return true;
  });
}

function renderSearch(q) {
  if (!state.loaded) { rerenderCurrent = null; setView(skeletonCards(6)); return; }
  let needle = (q || '').toLowerCase();
  let aliasNote = '';
  const al = (state.aliases || {})[q] || (state.aliases || {})[(q || '').trim()];
  let needles = null;
  if (al && al.value) { needle = String(al.value).toLowerCase(); needles = needle.split('|').map(s => s.trim()).filter(Boolean); aliasNote = '「' + q + '」は「' + needles.join('・') + '」として検索しました'; }
  const draw = () => {
    const hits = state.videos.filter(v => {
      const c = creatorById(v.creatorId) || { name: '', handle: '' };
      const hay = (v.title + ' ' + c.name + ' ' + c.handle + ' ' + (v.tags || []).join(' ')).toLowerCase();
      return needles ? needles.some(n => hay.includes(n)) : hay.includes(needle);
    });
    const filtered = applySf(hits);
    const vids = sortVideos(filtered, sortMode);
    if (window.__lastSearchQ !== needle) {
      window.__lastSearchQ = needle;
      trackHit('search', '', 0, { s: q, n: hits.length });
    }
    const sub = hits.length === filtered.length
      ? '「' + esc(q) + '」の検索結果 ' + hits.length + ' 件'
      : '「' + esc(q) + '」の検索結果 ' + hits.length + ' 件中、絞り込みで ' + filtered.length + ' 件';
    setView(
      '<h1 class="page-title blur-in">検索結果</h1>' +
      '<p class="page-sub">' + sub + (aliasNote ? '<br>' + esc(aliasNote) : '') + '</p>' +
      sortBarHtml() +
      (hits.length ? sfBarHtml(hits) : '') +
      (filtered.length ? gridHtml(vids, sortMode === 'popular', 'plain')
        : hits.length ? '<div class="empty-box"><p class="empty">条件に合う動画がありません。<br>絞り込み条件を変えてみてください。</p><button type="button" class="btn btn-primary pressable" data-sfclear="1">条件をクリア</button></div>'
        : '<div class="empty-box"><p class="empty">見つかりませんでした。<br>別の言葉で試すか、タグから探してみてください。</p><a class="btn btn-primary pressable" href="#/tags">タグ一覧へ</a></div>')
    );
  };
  rerenderCurrent = draw;
  draw();
}

/* ---------- お気に入り ---------- */
function renderFavorites() {
  rerenderCurrent = null;
  if (!state.loaded) { setView('<h1 class="page-title blur-in">お気に入り</h1>' + skeletonCards(4)); return; }
  const vids = favorites
    .map(id => state.videos.find(v => v.id === id))
    .filter(Boolean);
  const fcList = favCreators.map(id => creatorById(id)).filter(Boolean);
  const fcHtml = fcList.length
    ? '<h2 class="section-title">お気に入りクリエイター</h2><div class="crow-track">' +
      fcList.map(c => {
        const n = creatorNewCount(c.id);
        return '<span class="crow-wrap">' + crowItem(c) + (n ? '<span class="new-badge">新着' + n + '</span>' : '') + '</span>';
      }).join('') + '</div>'
    : '';
  const histVids = watchHistory
    .map(h => state.videos.find(v => v.id === h.id))
    .filter(Boolean)
    .slice(0, 20);
  const histHtml = histVids.length
    ? '<h2 class="section-title">最近見た動画</h2>' + gridHtml(histVids, false, 'plain')
    : '';
  setView(
    '<h1 class="page-title blur-in">お気に入り</h1>' +
    '<p class="page-sub">この端末に保存した動画です（' + vids.length + ' 本）</p>' +
    '<h2 class="section-title">新着通知</h2>' +
    '<div class="empty-box" id="push-box">' +
    '<p class="empty">お気に入りクリエイターの新着動画をプッシュ通知でお知らせします。</p>' +
    '<button type="button" class="btn btn-primary pressable" data-push-toggle>通知をオンにする</button>' +
    '</div>' +
    fcHtml +
    (vids.length ? gridHtml(vids, false, 'plain')
      : '<div class="empty-box"><p class="empty">まだお気に入りがありません。<br>気になる動画のハートを押すと、ここに保存されます。</p><a class="btn btn-primary pressable" href="#/popular">人気動画を見にいく</a></div>') +
    histHtml
  );
  updatePushBox();
}
async function updatePushBox() {
  const box = document.getElementById('push-box');
  if (!box) return;
  const btn = box.querySelector('[data-push-toggle]');
  const note = box.querySelector('p');
  if (!pushSupported()) {
    if (btn) btn.remove();
    if (note) note.textContent = 'このブラウザは通知に対応していません。iPhoneの場合はホーム画面に追加してから開いてください。';
    return;
  }
  if (Notification.permission === 'denied') {
    if (btn) btn.remove();
    if (note) note.textContent = '通知がブロックされています。ブラウザの設定から許可してください。';
    return;
  }
  try {
    const sub = await currentPushSub();
    if (btn && document.body.contains(btn)) {
      btn.textContent = sub ? '通知オン（タップでオフ）' : '通知をオンにする';
    }
  } catch (e) { /* 状態取得失敗時は既定表示のまま */ }
}

/* ---------- ルーター ---------- */
let currentViewName = 'home';
function route() {
  stopPreview();
  const hash = location.hash.replace(/^#/, '') || '/';
  const parts = hash.split('/').filter(Boolean).map(decodeURIComponent);
  let name = 'home';
  if (parts[0] === 'popular') name = 'popular';
  else if (parts[0] === 'tags') name = 'tags';
  else if (parts[0] === 'tag' && parts[1]) name = 'tag';
  else if (parts[0] === 'creators') name = 'creators';
  else if (parts[0] === 'creator' && parts[1]) name = 'creator';
  else if (parts[0] === 'favorites') name = 'favorites';
  else if (parts[0] === 'search') name = 'search';
  else if (parts[0] === 'video' && parts[1]) name = 'video';

  document.querySelectorAll('.tab').forEach(t => {
    const r = t.dataset.route;
    t.classList.toggle('active',
      ((name === 'home' || name === 'video') && r === 'home') ||
      (name === 'popular' && r === 'popular') ||
      ((name === 'tags' || name === 'tag') && r === 'tags') ||
      ((name === 'creators' || name === 'creator') && r === 'creators') ||
      (name === 'favorites' && r === 'favorites'));
  });

  currentViewName = name;
  if (name === 'home') homeShuffle = null;

  if (name === 'popular') renderPopular();
  else if (name === 'tags') renderTags();
  else if (name === 'tag') renderTag(parts[1]);
  else if (name === 'creators') renderCreators();
  else if (name === 'creator') renderCreator(parts[1]);
  else if (name === 'favorites') renderFavorites();
  else if (name === 'search') {
    const q = parts.slice(1).join('/') || '';
    const input = $('#search-input');
    if (input && document.activeElement !== input) input.value = q;
    renderSearch(q);
  }
  else if (name === 'video') { renderHome(); if (state.loaded) openDetail(parts[1]); }
  else renderHome();
}
window.addEventListener('hashchange', route);

/* 検索フィルタの委譲ハンドラ */
view.addEventListener('click', e => {
  const sf = e.target.closest('[data-sf]');
  if (sf) { sfState[sf.dataset.sf] = sf.dataset.sfv; if (rerenderCurrent) rerenderCurrent(); return; }
  const sft = e.target.closest('[data-sftag]');
  if (sft) {
    const t = sft.dataset.sftag;
    const i = sfState.tags.indexOf(t);
    if (i >= 0) sfState.tags.splice(i, 1); else sfState.tags.push(t);
    if (rerenderCurrent) rerenderCurrent();
    return;
  }
  if (e.target.closest('[data-sfclear]')) {
    sfState = { dur: 'all', period: 'all', tags: [], creator: 'all' };
    if (rerenderCurrent) rerenderCurrent();
  }
});
view.addEventListener('change', e => {
  if (e.target.id === 'sf-creator') {
    sfState.creator = e.target.value;
    if (rerenderCurrent) rerenderCurrent();
  }
});

/* 並び替えボタンの委譲ハンドラ */
view.addEventListener('click', e => {
  const btn = e.target.closest('[data-sort]');
  if (!btn) return;
  sortMode = btn.dataset.sort;
  if (rerenderCurrent) rerenderCurrent();
});

/* クリエイター一覧の並び替え・タグ絞り込み */
view.addEventListener('click', e => {
  const s = e.target.closest('[data-csort]');
  if (s) { creatorSort = s.dataset.csort; renderCreators(); return; }
  const t = e.target.closest('[data-ctag]');
  if (t) { creatorTagFilter = t.dataset.ctag || ''; renderCreators(); return; }
  const sh = e.target.closest('[data-share]');
  if (sh) {
    window.open('https://x.com/intent/tweet?text=' + encodeURIComponent(sh.dataset.share) +
      '&url=' + encodeURIComponent(sh.dataset.url), '_blank', 'noopener');
  }
});

/* 検索フォーム */
$('#search-form').addEventListener('submit', e => {
  e.preventDefault();
  const q = $('#search-input').value.trim();
  if (q) location.hash = '#/search/' + encodeURIComponent(q);
});

/* 検索サジェスト（入力中にクリエイター→タグ→タイトルの順で候補を出す。ひらがな・漢字の読みにも対応） */
const suggestBox = $('#search-suggest');
const searchInput = $('#search-input');
function hideSuggest() { if (suggestBox) suggestBox.hidden = true; }
function fmtCount(n) { return n >= 10000 ? (Math.round(n / 1000) / 10) + '万' : String(n); }
function kanaNorm(s) { return String(s).toLowerCase().replace(/[ァ-ヶ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60)); }
const TAG_READINGS = {
  'ハメ撮り': 'はめどり', '美女': 'びじょ', 'ソロ': 'そろ', '脚': 'あし', 'M男': 'えむおとこ',
  '中出し': 'なかだし', '手コキ': 'てこき', '潮吹き': 'しおふき', '爆乳': 'ばくにゅう', 'パイズリ': 'ぱいずり',
  'お姉さん': 'おねえさん', 'コスプレ': 'こすぷれ', '学生': 'がくせい', '巨乳': 'きょにゅう', '複数プレイ': 'ふくすうぷれい',
  'フェラ': 'ふぇら', '人妻': 'ひとづま', 'スナップ': 'すなっぷ', 'ドS': 'どえす', '声かけ': 'こえかけ',
  '清楚': 'せいそ', 'ギャル': 'ぎゃる', '大学生': 'だいがくせい', 'NTR': 'ねとられ', '騎乗位': 'きじょうい',
  'オナニー': 'おなにー', 'ナンパ': 'なんぱ', '処女': 'しょじょ', '女子大生': 'じょしだいせい', 'ドM': 'どえむ',
  'コンカフェ': 'こんかふぇ', '美少女': 'びしょうじょ', '生ハメ': 'なまはめ', '制服': 'せいふく', 'サキュバス': 'さきゅばす',
  '太もも': 'ふともも', 'ローション': 'ろーしょん', '汗': 'あせ', '首輪': 'くびわ', '寝取り': 'ねとり',
  '素人': 'しろうと', 'オイル': 'おいる', '調教': 'ちょうきょう', 'インスタグラマー': 'いんすたぐらまー', '貧乳': 'ひんにゅう',
  'メイド': 'めいど', 'モデル': 'もでる', '目隠し': 'めかくし', '軟体': 'なんたい', 'メスガキ': 'めすがき',
  'ニート': 'にーと', '耳舐め': 'みみなめ', '新体操': 'しんたいそう', '温泉': 'おんせん', 'ご褒美': 'ごほうび',
  '車内': 'しゃない', 'ダンス部': 'だんすぶ', '言葉責め': 'ことばぜめ',
  '羞恥': 'しゅうち', '熟女': 'じゅくじょ', 'レズ': 'れず', '2穴': 'にあな',
  'スレンダー': 'すれんだー', '美乳': 'びにゅう', 'キス': 'きす', '白目': 'しろめ', 'デート': 'でーと',
  'ホテル': 'ほてる', '旅行': 'りょこう', '淫乱': 'いんらん', 'おっぱい': 'おっぱい', '金髪': 'きんぱつ',
  'OL': 'おーえる', 'キャバ嬢': 'きゃばじょう', '風俗': 'ふうぞく', 'マッサージ': 'まっさーじ',
  '汗だく': 'あせだく', 'お風呂': 'おふろ', 'トイレ': 'といれ', 'セフレ': 'せふれ', '後輩': 'こうはい',
  'アイドル': 'あいどる', '女優': 'じょゆう', 'バック': 'ばっく', 'ローター': 'ろーたー'
};
const KANJI_MAP = {
  '裏': 'うら', '垢': 'あか', '精': 'せい', '搾': 'さく', '巨': 'きょ', '乳': 'にゅう', '人': 'ひと', '妻': 'づま',
  '女': 'じょ', '子': 'こ', '男': 'だん', '生': 'なま', '中': 'なか', '出': 'だ', '撮': 'どり', '寝': 'ね',
  '取': 'と', '温': 'おん', '泉': 'せん', '学': 'がく', '大': 'だい', '美': 'び', '猫': 'ねこ', '姫': 'ひめ',
  '宮': 'みや', '伝': 'でん', '説': 'せつ', '顔': 'かお', '本': 'ほん', '屋': 'や', '長': 'ちょう', '新': 'しん',
  '日': 'にち', '白': 'しろ', '豚': 'ぶた', '黒': 'くろ', '赤': 'あか', '青': 'あお', '金': 'きん', '銀': 'ぎん',
  '星': 'ほし', '野': 'の', '川': 'かわ', '山': 'やま', '田': 'た', '森': 'もり', '林': 'はやし', '海': 'うみ',
  '空': 'そら', '花': 'はな', '月': 'つき', '雪': 'ゆき', '雨': 'あめ', '風': 'かぜ', '音': 'おと', '声': 'こえ',
  '手': 'て', '足': 'あし', '目': 'め', '口': 'くち', '耳': 'みみ', '首': 'くび', '腰': 'こし', '指': 'ゆび',
  '髪': 'かみ', '体': 'からだ', '心': 'こころ', '夢': 'ゆめ', '恋': 'こい', '愛': 'あい', '王': 'おう', '様': 'さま',
  '先': 'せん', '校': 'こう', '園': 'えん', '部': 'ぶ', '員': 'いん', '店': 'てん', '島': 'しま', '橋': 'はし',
  '町': 'まち', '村': 'むら', '市': 'し', '県': 'けん', '都': 'と', '道': 'どう', '区': 'く', '社': 'しゃ',
  '会': 'かい', '仕': 'し', '事': 'こと', '者': 'しゃ', '若': 'わか', '高': 'こう', '低': 'てい', '小': 'しょう',
  '上': 'じょう', '下': 'か', '前': 'まえ', '後': 'あと', '今': 'いま', '年': 'ねん', '時': 'とき', '分': 'ふん',
  '秒': 'びょう', '回': 'かい', '番': 'ばん', '枚': 'まい', '円': 'えん', '万': 'まん', '玉': 'たま', '姫': 'ひめ',
  '湯': 'ゆ', '浴': 'よく', '室': 'しつ', '部': 'ぶ', '活': 'かつ', '動': 'どう', '画': 'が', '像': 'ぞう',
  '公': 'こう', '開': 'かい', '非': 'ひ', '限': 'げん', '定': 'てい', '特': 'とく', '別': 'べつ', '無': 'む',
  '料': 'りょう', '有': 'ゆう', '料': 'りょう', '完': 'かん', '全': 'ぜん', '作': 'さく', '品': 'ひん', '放': 'ほう',
  '題': 'だい', '見': 'み', '聞': 'き', '話': 'はなし', '言': 'こと', '葉': 'ば', '力': 'りょく', '気': 'き',
  '元': 'もと', '天': 'てん', '地': 'ち', '水': 'すい', '火': 'か', '木': 'もく', '土': 'ど', '曜': 'よう'
};
function toReading(s) {
  return kanaNorm(s).split('').map(ch => KANJI_MAP[ch] || ch).join('');
}
function renderSuggest() {
  if (!suggestBox || !searchInput || !state.loaded) return;
  const q = kanaNorm(searchInput.value.trim());
  if (!q) { hideSuggest(); return; }
  const creators = state.creators
    .filter(c => kanaNorm(c.name).includes(q) || kanaNorm(c.handle || '').includes(q) || toReading(c.name).includes(q))
    .sort((a, b) => {
      const ap = kanaNorm(a.name).startsWith(q) || toReading(a.name).startsWith(q) ? 0 : 1;
      const bp = kanaNorm(b.name).startsWith(q) || toReading(b.name).startsWith(q) ? 0 : 1;
      return ap - bp || (b.followers || 0) - (a.followers || 0);
    });
  const tagCounts = new Map();
  state.videos.forEach(v => (v.tags || []).forEach(t => { if (t !== 'myfans') tagCounts.set(t, (tagCounts.get(t) || 0) + 1); }));
  const tags = [...tagCounts.entries()]
    .filter(([t]) => kanaNorm(t).includes(q) || (TAG_READINGS[t] || '').includes(q))
    .sort((a, b) => b[1] - a[1]);
  const titles = state.videos
    .filter(v => kanaNorm(v.title).includes(q) || toReading(v.title).includes(q))
    .sort((a, b) => (b.views || 0) - (a.views || 0));
  let rows = [];
  creators.forEach(c => {
    const n = state.videos.filter(v => v.creatorId === c.id).length;
    rows.push('<a class="suggest-row pressable" href="#/creator/' + esc(c.id) + '">' +
      '<img class="suggest-avatar" src="' + esc(c.avatar) + '" alt="" loading="lazy" decoding="async">' +
      '<span class="suggest-name">' + esc(c.name) + '</span>' +
      '<span class="suggest-meta">動画' + n + '本</span></a>');
  });
  tags.forEach(([t, n]) => {
    rows.push('<a class="suggest-row pressable" href="#/tag/' + encodeURIComponent(t) + '">' +
      '<span class="suggest-tagmark">#</span>' +
      '<span class="suggest-name">' + esc(t) + '</span>' +
      '<span class="suggest-meta">' + fmtCount(n) + '本</span></a>');
  });
  titles.forEach(v => {
    const c = creatorById(v.creatorId);
    rows.push('<a class="suggest-row pressable" href="#/video/' + esc(v.id) + '">' +
      '<img class="suggest-thumb" src="' + esc(v.thumb) + '" alt="" loading="lazy" decoding="async">' +
      '<span class="suggest-name">' + esc(v.title) + '</span>' +
      '<span class="suggest-meta">' + esc(c ? c.name : '') + '</span></a>');
  });
  rows = rows.slice(0, 4);
  if (!rows.length) { hideSuggest(); return; }
  suggestBox.innerHTML = rows.join('');
  suggestBox.hidden = false;
}
let suggestTimer = null;
if (searchInput) {
  searchInput.addEventListener('input', () => { clearTimeout(suggestTimer); suggestTimer = setTimeout(renderSuggest, 100); });
  searchInput.addEventListener('focus', renderSuggest);
  searchInput.addEventListener('blur', () => setTimeout(hideSuggest, 200));
  searchInput.addEventListener('keydown', e => { if (e.key === 'Escape') hideSuggest(); });
}
if (suggestBox) suggestBox.addEventListener('click', () => { hideSuggest(); if (searchInput) searchInput.blur(); });
window.addEventListener('hashchange', hideSuggest);
$('#search-form').addEventListener('submit', hideSuggest);

/* ---------- 一覧プレビュー（MissAV式: サムネイルをタップでその場で飛ばし再生・複数同時可） ---------- */
const previews = new Map(); // videoId -> { wrap, vid, timer }
const MAX_PREVIEWS = 4; // 同時プレビューの上限（重くならないための制限）

function stopPreviewById(id) {
  const p = previews.get(id);
  if (!p) return;
  clearInterval(p.timer);
  previewObserver.unobserve(p.wrap);
  p.vid.pause();
  p.vid.removeAttribute('src');
  p.vid.load();
  p.vid.remove();
  const chip = p.wrap.querySelector('.preview-chip');
  if (chip) chip.remove();
  p.wrap.classList.remove('previewing');
  previews.delete(id);
}

function stopPreview() {
  for (const id of [...previews.keys()]) stopPreviewById(id);
}

const previewObserver = new IntersectionObserver(entries => {
  for (const en of entries) {
    if (en.isIntersecting) continue;
    const card = en.target.closest('[data-video-id]');
    if (card) stopPreviewById(card.dataset.videoId);
  }
}, { threshold: 0.15 });

function startPreview(card) {
  const id = card.dataset.videoId;
  if (previews.has(id)) return;
  const v = state.videos.find(x => x.id === id);
  if (!v || !(v.previewUrl || v.videoUrl)) return;
  const wrap = card.querySelector('.card-thumb-wrap');
  if (!wrap) return;
  // 上限を超えたら一番古いプレビューから止める
  while (previews.size >= MAX_PREVIEWS) {
    stopPreviewById(previews.keys().next().value);
  }
  const vid = document.createElement('video');
  vid.dataset.vid = id;
  vid.className = 'card-preview-video';
  vid.referrerPolicy = 'no-referrer'; // X CDNはReferer付きだと403を返すため必須
  vid.src = v.previewUrl || v.videoUrl;
  vid.muted = true;
  vid.loop = true;
  vid.playsInline = true;
  vid.setAttribute('playsinline', '');
  vid.autoplay = true;
  vid.preload = 'auto';
  wrap.appendChild(vid);
  const chip = document.createElement('span');
  chip.className = 'preview-chip';
  chip.textContent = 'プレビュー';
  wrap.appendChild(chip);
  wrap.classList.add('previewing');
  // 飛ばし再生: 4秒ごとに再生位置を約22%先へジャンプする。
  // シーク中・読み込み不足のタイミングではジャンプを見送り、カクつきを防ぐ
  const timer = setInterval(() => {
    if (!vid.duration || isNaN(vid.duration) || vid.duration < 30) return;
    if (vid.seeking || vid.readyState < 2) return;
    const d = vid.duration;
    let next = vid.currentTime + d * 0.22;
    if (next > d * 0.92) next = d * 0.06;
    try { vid.currentTime = next; } catch (e) { /* seek失敗は無視 */ }
  }, 4000);
  vid.play().catch(() => {});
  previews.set(id, { wrap, vid, timer });
  previewObserver.observe(wrap);
}

/* ---------- 動画詳細 ---------- */
const detail = $('#detail');
let lastThumbEl = null;
let currentDetailId = null;

function updateFavBtn() {
  const btn = $('#detail-fav');
  const active = currentDetailId && isFav(currentDetailId);
  btn.classList.toggle('active', !!active);
  btn.setAttribute('aria-pressed', active ? 'true' : 'false');
}

function fillDetail(v) {
  const c = creatorById(v.creatorId) || { name: '', avatar: '', id: '' };
  currentDetailId = v.id;
  syncWantBtn();
  const img = $('#detail-thumb');
  // プレーヤーは開くたびに新しい要素を作る（要素を使い回すと読み込みが止まる事象があったため、
  // テストで再生が確認できた組み立て方式に合わせる）
  const oldVid = $('#detail-video');
  if (oldVid) oldVid.remove();
  // 縦動画は縦のまま全体が写る枠にする
  const wrap = img.closest('.detail-thumb-wrap');
  if (wrap) wrap.classList.toggle('portrait', isPortrait(v));
  // 動画URLがあるものはサイト内で再生、無いものはサムネイル表示
  const pn0 = $('#detail-play-note'); if (pn0) pn0.hidden = true;
  if (v.videoUrl) {
    img.hidden = true;
    $('#detail-duration').hidden = true;
    const vid = document.createElement('video');
    vid.dataset.vid = v.id;
    vid.id = 'detail-video';
    vid.className = 'detail-video';
    vid.setAttribute('controls', '');
    vid.setAttribute('playsinline', '');
    vid.setAttribute('preload', 'metadata');
    vid.setAttribute('referrerpolicy', 'no-referrer');
    vid.poster = v.thumb;
    vid.src = v.videoUrl;
    // 主URLが読めない場合は軽量版に自動で切り替え、それもダメなら案内を出す
    let fellBack = false;
    vid.onerror = () => {
      if (!fellBack && v.previewUrl && vid.src.indexOf(v.previewUrl) === -1) { fellBack = true; vid.src = v.previewUrl; return; }
      const n = $('#detail-play-note'); if (n) n.hidden = false;
    };
    vid.addEventListener('ended', () => { const w = $('#detail-watch'); if (w) w.classList.add('cta-pulse'); });
    vid.addEventListener('play', () => { const w = $('#detail-watch'); if (w) w.classList.remove('cta-pulse'); });
    wrap.appendChild(vid);
  } else {
    img.hidden = false;
    $('#detail-duration').hidden = false;
    img.src = v.thumb;
    img.alt = v.title;
  }
  $('#detail-duration').textContent = fmtDuration(v.duration);
  $('#detail-title').textContent = v.title;
  $('#detail-watch').href = v.watchUrl || '#';
  $('#detail-watch').dataset.vid = v.id;
  $('#detail-watch').classList.remove('cta-pulse');
  $('#detail-pr').hidden = !v.watchUrl;
  const watchBottom = $('#detail-watch-bottom');
  if (watchBottom) {
    watchBottom.href = v.watchUrl || '#';
    watchBottom.dataset.vid = v.id;
    watchBottom.hidden = !v.watchUrl;
  }
  const prBottom = $('#detail-pr-bottom');
  if (prBottom) prBottom.hidden = !v.watchUrl;
  const ln = $('#detail-link-note');
  if (ln) {
    const lt = linkNoteText(v);
    ln.textContent = lt;
    ln.hidden = !lt;
  }
  $('#detail-avatar').src = c.avatar;
  $('#detail-creator-name').textContent = c.name;
  $('#detail-creator-date').textContent = fmtRelative(v.postedAt) + 'に投稿';
  $('#detail-creator').href = '#/creator/' + c.id;
  $('#detail-likes').textContent = fmtViews(v.likes || 0);
  $('#detail-views').textContent = fmtViews(v.views || 0);
  $('#detail-posted').textContent = fmtRelative(v.postedAt);
  const wn = $('#detail-watching');
  wn.hidden = false;
  wn.innerHTML = '<span class="live-dot"></span>' + watchingNow(v) + '人が今見ています';
  $('#detail-source').href = v.sourceUrl || '#';
  const rbox = $('#detail-report');
  if (rbox) {
    rbox.hidden = true;
    $('#report-detail').value = '';
    $('#report-reason').selectedIndex = 0;
    $('#report-done').hidden = true;
    $('#report-send').hidden = false;
  }
  updateFavBtn();

  // ハッシュタグ
  $('#detail-tags').innerHTML = (v.tags || [])
    .map(t => '<a class="chip pressable" href="#/tag/' + encodeURIComponent(t) + '">#' + esc(t) + '</a>')
    .join('');

  // 同じクリエイターの他の動画（人気順）
  const others = state.videos
    .filter(x => x.creatorId === v.creatorId && x.id !== v.id)
    .sort((a, b) => ((b.linkType === 'own') - (a.linkType === 'own')) || (b.views || 0) - (a.views || 0))
    .slice(0, 10);
  $('#detail-others-wrap').hidden = !others.length;
  if (others.length) {
    $('#detail-others-title').textContent = c.name + 'の他の動画';
    $('#detail-others-link').href = '#/creator/' + c.id;
    $('#detail-others').innerHTML = others.map(miniCard).join('');
  }

  // おすすめ（タグが近い順 → 視聴完了率が高い順 → 再生数順）
  const myTags = new Set(v.tags || []);
  const comp = state.completion || {};
  const recs = state.videos
    .filter(x => x.id !== v.id && x.creatorId !== v.creatorId)
    .map(x => ({ x, score: (x.tags || []).filter(t => myTags.has(t)).length, rate: comp[x.id] || 0 }))
    .filter(r => r.score > 0)
    .sort((a, b) => (b.score + (b.rate >= 0.5 ? 1 : 0) + (b.x.linkType === 'own' ? 0.5 : 0)) - (a.score + (a.rate >= 0.5 ? 1 : 0) + (a.x.linkType === 'own' ? 0.5 : 0)) || b.rate - a.rate || (b.x.views || 0) - (a.x.views || 0))
    .slice(0, 10)
    .map(r => r.x);
  $('#detail-recs-wrap').hidden = !recs.length;
  if (recs.length) $('#detail-recs').innerHTML = recs.map(miniCard).join('');
  renderFanza(v);
}


let fanzaCache = null;
fetch('data/fanza.json', { cache: 'no-cache' }).then(r => r.json()).then(d => { fanzaCache = d.items || []; }).catch(() => { fanzaCache = []; });
async function renderFanza(v) {
  const wrap = $('#detail-fanza-wrap');
  if (!wrap) return;
  try {
    if (!fanzaCache) {
      const r = await fetch('data/fanza.json', { cache: 'no-cache' });
      fanzaCache = (await r.json()).items || [];
    }
  } catch (e) { fanzaCache = []; }
  if (!fanzaCache.length) { wrap.hidden = true; return; }
  let h = 0; for (const ch of v.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const picks = [0, 1, 2].map(i => fanzaCache[(h + i) % fanzaCache.length]);
  $('#detail-fanza').innerHTML = picks.map(it =>
    '<div class="mini-card" data-fanza-product-id="' + esc(it.id) + '" data-source-video-id="' + esc(v.id) + '">' +
    '<a href="' + esc(it.url) + '" target="_blank" rel="nofollow noopener sponsored">' +
    '<img loading="lazy" referrerpolicy="unsafe-url" src="' + esc('fimg.php?u=' + encodeURIComponent(it.image)) + '" alt="">' +
    '<span class="mini-title">' + esc(it.title) + '</span>' +
    (it.price ? '<span class="mini-meta">¥' + Number(it.price).toLocaleString() + '</span>' : '') + '</a>' +
    ((it.samples && it.samples.length) ? '<div style="display:flex;gap:4px;overflow-x:auto;margin-top:4px">' + it.samples.map(u => '<a href="' + esc(it.url) + '" target="_blank" rel="nofollow noopener sponsored"><img loading="lazy" src="' + esc('fimg.php?u=' + encodeURIComponent(u)) + '" alt="" style="width:72px;height:auto;border-radius:4px"></a>').join('') + '</div>' : '') +
    (it.movie ? '<button type="button" data-fanza-movie="' + esc(it.movie) + '" style="margin-top:4px">サンプル動画</button><div class="fanza-movie"></div>' : '') +
    '</div>').join('');
  wrap.hidden = false;
}

function openDetail(id, thumbEl) {
  if (typeof trackHit === 'function') trackHit('pv');
  const hadPreview = previews.size > 0;
  stopPreview();
  const v = state.videos.find(x => x.id === id);
  if (!v) return;
  recordHistory(id);
  lastThumbEl = thumbEl || null;
  const show = () => {
    fillDetail(v);
    detail.hidden = false;
    const sheet = $('.detail-sheet');
  sheet.style.animation = '';
  sheet.style.transform = '';
  sheet.style.transition = '';
  sheet.scrollTop = 0;
    document.body.style.overflow = 'hidden';
  };
  if (document.startViewTransition && thumbEl && !thumbEl.closest('.detail-sheet') && !hadPreview) {
    thumbEl.style.viewTransitionName = 'detail-thumb';
    const vt = document.startViewTransition(show);
    vt.finished.finally(() => { thumbEl.style.viewTransitionName = ''; });
  } else {
    show();
  }
}

function closeDetail() {
  const vid = $('#detail-video');
  if (vid) { vid.pause(); vid.remove(); }
  detail.hidden = true;
  document.body.style.overflow = '';
  currentDetailId = null;
}

/* シート上部のバーを下へ引っ張ると閉じる（パッと戻れるように） */
const sheetEl = $('.detail-sheet');
const handleEl = $('#sheet-handle');
sheetEl.addEventListener('animationend', () => { sheetEl.style.animation = 'none'; });
let sheetDragY = null;
handleEl.addEventListener('pointerdown', e => {
  sheetDragY = e.clientY;
  try { handleEl.setPointerCapture(e.pointerId); } catch (err) {}
  sheetEl.style.transition = 'none';
});
handleEl.addEventListener('pointermove', e => {
  if (sheetDragY === null) return;
  const dy = Math.max(0, e.clientY - sheetDragY);
  sheetEl.style.transform = 'translateY(' + dy + 'px)';
});
function endSheetDrag(e) {
  if (sheetDragY === null) return;
  const dy = Math.max(0, e.clientY - sheetDragY);
  sheetDragY = null;
  sheetEl.style.transition = 'transform 0.22s ease';
  sheetEl.style.transform = '';
  if (dy > 80) closeDetail();
}
handleEl.addEventListener('pointerup', endSheetDrag);
handleEl.addEventListener('pointercancel', endSheetDrag);

$('#detail-fav').addEventListener('click', () => {
  if (!currentDetailId) return;
  const now = toggleFav(currentDetailId);
  updateFavBtn();
  document.querySelectorAll('[data-fav="' + currentDetailId + '"]').forEach(b => b.classList.toggle('active', now));
  showToast(now ? 'お気に入りに登録しました' : 'お気に入りから外しました');
});

$('#detail-report-open').addEventListener('click', () => {
  const rbox = $('#detail-report');
  if (rbox) rbox.hidden = !rbox.hidden;
});
$('#report-send').addEventListener('click', async () => {
  if (!currentDetailId) return;
  const btn = $('#report-send');
  btn.disabled = true;
  try {
    const res = await fetch('report.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        v: currentDetailId,
        reason: $('#report-reason').value,
        detail: $('#report-detail').value.slice(0, 500)
      })
    });
    const j = await res.json();
    if (j && j.ok) {
      btn.hidden = true;
      $('#report-done').hidden = false;
      showToast('報告を受け付けました');
    } else {
      showToast('送信できませんでした');
      btn.disabled = false;
    }
  } catch (err) {
    showToast('送信できませんでした');
    btn.disabled = false;
  }
});

$('#detail-share').addEventListener('click', () => {
  const v = state.videos.find(x => x.id === currentDetailId);
  if (!v) return;
  const url = 'https://x.com/intent/tweet?text=' + encodeURIComponent(v.title + ' | uravid') +
    '&url=' + encodeURIComponent('https://uravid.com/v/' + v.id + '.html');
  window.open(url, '_blank', 'noopener');
});

document.addEventListener('click', e => {
  const fo = e.target.closest('[data-fanza-open]');
  if (fo) { const it = (fanzaCache || []).find(x => String(x.id) === fo.dataset.fanzaOpen); if (it) {
    let ov = document.getElementById('fanza-sheet'); if (ov) ov.remove();
    ov = document.createElement('div'); ov.id = 'fanza-sheet'; ov.dataset.fanzaProductId = it.id; ov.dataset.sourceVideoId = currentDetailId || '';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:9999;display:flex;align-items:flex-end;overflow:hidden'; document.body.style.overflow='hidden';
    ov.innerHTML = '<div style="background:#14141c;width:100%;max-height:92%;overflow:auto;border-radius:18px 18px 0 0;padding:14px">' +
      '<div style="text-align:right"><button type="button" id="fanza-close" style="background:none;border:0;color:#fff;font-size:22px">×</button></div>' +
      (it.movie ? '<a href="' + esc(it.url) + '" target="_blank" rel="nofollow noopener sponsored" data-fanza-grid="1" style="display:block;position:relative"><img src="fimg.php?u=' + encodeURIComponent(it.image) + '" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:12px"><span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:48px;text-shadow:0 2px 8px #000">▶</span></a>' : '<img src="fimg.php?u=' + encodeURIComponent(it.image) + '" style="width:100%;border-radius:12px">') +
      '<h2 style="margin:12px 0">' + esc(it.title) + '</h2>' +
      ((it.genres && it.genres.length) ? '<div style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0">' + it.genres.map(g => '<span style="border:1px solid #555;border-radius:999px;padding:3px 10px;font-size:12px">' + esc(g) + '</span>').join('') + '</div>' : '') +
      '<a href="' + esc(it.url) + '" target="_blank" rel="nofollow noopener sponsored" data-fanza-grid="1" style="display:block;text-align:center;padding:16px;border-radius:999px;background:linear-gradient(90deg,#ff2e63,#c026d3);color:#fff;font-weight:bold;text-decoration:none">FANZAで続きを見る</a>' +
      '<p style="color:#999;text-align:center">PR：外部サイト FANZA の販売ページへ移動します</p>' +
      ((it.samples && it.samples.length) ? '<div style="display:flex;gap:6px;overflow-x:auto">' + it.samples.map(u => '<img loading="lazy" src="fimg.php?u=' + encodeURIComponent(u) + '" style="width:120px;aspect-ratio:16/9;object-fit:cover;border-radius:8px;flex:0 0 auto">').join('') + '</div>' : '') +
      '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', ev => { if (ev.target === ov || ev.target.id === 'fanza-close') { ov.remove(); document.body.style.overflow=''; } });
  } return; }
  const fp = e.target.closest('[data-fanza-play]');
  if (fp && fp.dataset.fanzaPlay) { fp.innerHTML = '<iframe src="' + fp.dataset.fanzaPlay + '" style="width:100%;aspect-ratio:560/360;border:0" allowfullscreen allow="autoplay; fullscreen; encrypted-media; picture-in-picture" referrerpolicy="unsafe-url"></iframe>'; return; }
  const fmBtn = e.target.closest('[data-fanza-movie]');
  if (fmBtn) { const box = fmBtn.nextElementSibling; box.innerHTML = box.innerHTML ? '' : '<iframe src="' + fmBtn.dataset.fanzaMovie + '" style="width:100%;aspect-ratio:560/360;border:0" allowfullscreen allow="autoplay; fullscreen; encrypted-media; picture-in-picture" referrerpolicy="unsafe-url" loading="lazy"></iframe>'; }
  if (e.target.closest('#detail-fanza a') || e.target.closest('[data-fanza-grid]')) { var fh = e.target.closest('[data-fanza-product-id]'); var fsv = fh ? (fh.dataset.sourceVideoId || '') : ''; var ffp = fh ? (fh.dataset.fanzaProductId || '') : ''; if (typeof trackHit === 'function') trackHit('fanzaclick', fsv, 0, { sv: fsv, fp: ffp }); }
  const pushBtn = e.target.closest('[data-push-toggle]');
  if (pushBtn) {
    pushBtn.disabled = true;
    currentPushSub().then(sub => sub ? disablePush() : enablePush())
      .then(() => currentPushSub())
      .then(sub => {
        showToast(sub ? '通知をオンにしました' : '通知をオフにしました');
        updatePushBox();
      })
      .catch(() => {
        showToast('通知を設定できませんでした');
        updatePushBox();
      })
      .finally(() => { pushBtn.disabled = false; });
    return;
  }
  const favcBtn = e.target.closest('[data-favc]');
  if (favcBtn) {
    const now = toggleFavCreator(favcBtn.dataset.favc);
    showToast(now ? 'お気に入りクリエイターに登録しました' : 'お気に入りクリエイターから外しました');
    if (rerenderCurrent) rerenderCurrent();
    return;
  }
  const cshBtn = e.target.closest('[data-cshare]');
  if (cshBtn) {
    const sv2 = state.videos.find(x => x.id === cshBtn.dataset.cshare);
    if (sv2) {
      window.open('https://x.com/intent/tweet?text=' + encodeURIComponent(sv2.title + ' | uravid') +
        '&url=' + encodeURIComponent('https://uravid.com/v/' + sv2.id + '.html'), '_blank', 'noopener');
    }
    return;
  }
  const favBtn = e.target.closest('[data-fav]');
  if (favBtn && !favBtn.closest('#reels') && !favBtn.closest('.detail-sheet')) {
    const now = toggleFav(favBtn.dataset.fav);
    document.querySelectorAll('[data-fav="' + favBtn.dataset.fav + '"]').forEach(b => b.classList.toggle('active', now));
    showToast(now ? 'お気に入りに登録しました' : 'お気に入りから外しました');
    return;
  }
  const clink = e.target.closest('[data-creator-link]');
  if (clink) { location.hash = '#/creator/' + clink.dataset.creatorLink; return; }
  const card = e.target.closest('[data-video-id]');
  if (card) {
    // サムネイル部分のタップはその場プレビュー、プレビュー中のタップは詳細を開く
    if (e.target.closest('.card-thumb-wrap') && !card.closest('.detail-sheet')) {
      if (previews.has(card.dataset.videoId)) {
        openDetail(card.dataset.videoId, card.querySelector('.card-thumb, .mini-thumb'));
      } else {
        startPreview(card);
      }
      return;
    }
    openDetail(card.dataset.videoId, card.querySelector('.card-thumb, .mini-thumb'));
    return;
  }
  if (e.target.closest('[data-close]')) closeDetail();
  // 詳細内のリンク（クリエイター・タグ・すべて見る）は詳細を閉じてから遷移
  if (e.target.closest('.detail-sheet a')) closeDetail();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && reelsOpen) closeReels();
  if (e.key === 'Escape' && !detail.hidden) closeDetail();
  if (e.key === 'Enter') {
    const card = e.target.closest && e.target.closest('[data-video-id]');
    if (card) openDetail(card.dataset.videoId, card.querySelector('.card-thumb, .mini-thumb'));
  }
});

/* ---------- リール（Instagramリール式: 全画面の縦スワイプフィード） ---------- */
const reelsEl = $('#reels');
const reelsTrack = $('#reels-track');
let reelsOpen = false;
let reelsMuted = true;
let reelsObserver = null;
const SOUND_ON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z" fill="currentColor" stroke="none"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18 6a8.5 8.5 0 0 1 0 12"/></svg>';
const SOUND_OFF_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z" fill="currentColor" stroke="none"/><path d="M16 9l6 6M22 9l-6 6"/></svg>';

function updateSoundBtn() {
  $('#reels-sound').innerHTML = reelsMuted ? SOUND_OFF_SVG : SOUND_ON_SVG;
}

const LINK_NOTES = {
  own: 'この動画の本編（フル）ページへ移動します',
  post: 'このクリエイターの販売ページへ移動します',
  profile: 'このクリエイターのmyfansトップページへ移動します',
  direct: 'このクリエイターのmyfansページへ移動します'
};
function linkNoteText(v) {
  if (!v || !v.watchUrl) return '';
  return LINK_NOTES[v.linkType] || '';
}

function reelSlide(v) {
  const c = creatorById(v.creatorId) || { name: '', avatar: '', id: '' };
  const tags = (v.tags || []).slice(0, 3)
    .map(t => '<span class="reel-tag">#' + esc(t) + '</span>').join('');
  const shareBtn = '<button type="button" class="btn reel-share pressable" data-rshare="' + esc(v.id) + '">' + SHARE_SVG + 'シェア</button>';
  const watch = '<div class="reel-watch-row">' +
    (v.watchUrl
      ? '<a class="btn btn-primary reel-watch" data-vid="' + esc(v.id) + '" href="' + esc(v.watchUrl) + '" target="_blank" rel="noopener sponsored">' +
        '<svg class="btn-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>' +
        'myfansで続きを見る</a>'
      : '') +
    shareBtn +
    '</div>' +
    (v.watchUrl ? '<p class="reel-pr">PR：外部サイト myfans の販売ページへ移動します</p>' : '') +
    (v.watchUrl && LINK_NOTES[v.linkType] ? '<p class="reel-link-note">' + LINK_NOTES[v.linkType] + '</p>' : '');
  return '<section class="reel-slide">' +
    '<video class="reel-video' + (isPortrait(v) ? ' fill' : '') + '" playsinline loop preload="none" referrerpolicy="no-referrer" poster="' + esc(v.thumb) + '" data-vid="' + esc(v.id) + '" data-src="' + esc(v.previewUrl || v.videoUrl || '') + '"></video>' +
    '<img class="reel-poster' + (isPortrait(v) ? ' fill' : '') + '" src="' + esc(v.thumb) + '" alt="" aria-hidden="true">' +
    '<div class="reel-grad"></div>' +
    '<div class="reel-info">' +
      '<a class="reel-creator" href="#/creator/' + esc(c.id) + '">' +
        '<img src="' + esc(c.avatar) + '" alt="">' +
        '<span>' + esc(c.name) + '</span>' +
      '</a>' +
      '<p class="reel-title">' + esc(v.title) + '</p>' +
      (tags ? '<div class="reel-tags">' + tags + '</div>' : '') +
      '<div class="reel-stats">いいね ' + fmtViews(v.likes || 0) + ' ・ 再生 ' + fmtViews(v.views || 0) + '回</div>' +
      watch +
    '</div>' +
    '<div class="reel-actions">' +
      '<button type="button" class="reel-fav' + (isFav(v.id) ? ' active' : '') + '" data-fav="' + esc(v.id) + '">' + HEART_SVG + '<span>お気に入り</span></button>' +
      '<a class="reel-source" href="' + esc(v.sourceUrl) + '" target="_blank" rel="noopener">Xで見る</a>' +
    '</div>' +
  '</section>';
}

const REEL_CHUNK = 30;
let reelList = [];
let reelIdx = 0;
let reelActive = -1;

let reelFanzaCount = 0;
function reelFanzaSlide(it) {
  return '<section class="reel-slide"><div style="display:flex;flex-direction:column;justify-content:center;height:100%;padding:16px;gap:10px">' +
    '<p class="reel-pr">PR：FANZAおすすめ作品（サンプル動画）</p>' +
    (it.movie ? '<iframe src="' + esc(it.movie) + '" style="width:100%;aspect-ratio:560/360;border:0" allowfullscreen allow="autoplay; fullscreen; encrypted-media; picture-in-picture" referrerpolicy="unsafe-url" loading="lazy"></iframe>' : '<img src="' + esc('fimg.php?u=' + encodeURIComponent(it.image)) + '" alt="" style="width:100%">') +
    '<p class="reel-title">' + esc(it.title) + '</p>' +
    ((it.samples && it.samples.length) ? '<div style="display:flex;gap:4px;overflow-x:auto">' + it.samples.map(u => '<img loading="lazy" referrerpolicy="unsafe-url" src="' + esc('fimg.php?u=' + encodeURIComponent(u)) + '" alt="" style="width:72px;height:auto;border-radius:4px">').join('') + '</div>' : '') +
    '<a class="btn btn-primary reel-watch" href="' + esc(it.url) + '" target="_blank" rel="nofollow noopener sponsored">FANZAで見る' + (it.price ? '（¥' + Number(it.price).toLocaleString() + '）' : '') + '</a>' +
    '</div></section>';
}
function appendReelChunk() {
  const part = reelList.slice(reelIdx, reelIdx + REEL_CHUNK);
  if (!part.length) return;
  let html = '';
  part.forEach((v, i) => {
    html += reelSlide(v);
    if (fanzaCache && fanzaCache.length && (reelIdx + i + 1) % 10 === 0) {
      html += reelFanzaSlide(fanzaCache[reelFanzaCount++ % fanzaCache.length]);
    }
  });
  reelsTrack.insertAdjacentHTML('beforeend', html);
  reelIdx += part.length;
  if (reelsObserver) {
    reelsTrack.querySelectorAll('.reel-slide:not([data-obs])').forEach(s => {
      s.dataset.obs = '1';
      reelsObserver.observe(s);
    });
  }
}

function openReels() {
  if (!state.loaded) { showToast('読み込み中です'); return; }
  stopPreview();
  // 全件を一気に作らず、30件ずつ追加していく（開く速さとスクロールの軽さのため）
  // 開くたびに順番をランダムにする
  reelList = shuffled(state.videos);
  reelIdx = 0;
  reelActive = -1;
  reelsTrack.innerHTML = '';
  reelsEl.hidden = false;
  reelsOpen = true;
  if (typeof trackHit === 'function') trackHit('reel', '');
  document.body.style.overflow = 'hidden';
  reelsTrack.scrollTop = 0;
  updateSoundBtn();
  if (reelsObserver) reelsObserver.disconnect();
  reelsObserver = new IntersectionObserver(entries => {
    for (const en of entries) {
      const vd = en.target.querySelector('video');
      if (!vd) continue;
      const idx = Array.prototype.indexOf.call(reelsTrack.children, en.target);
      if (en.intersectionRatio >= 0.6) {
        reelActive = idx;
        if (!vd.src && vd.dataset.src) vd.src = vd.dataset.src;
        vd.muted = reelsMuted;
        // タップで止めた動画は、画面内にある間は自動で再開しない
        if (en.target.dataset.userPaused !== '1') vd.play().catch(() => {});
        // 次のスライドを先読みして切り替えを速くする
        const next = reelsTrack.children[idx + 1];
        if (next) {
          const nv = next.querySelector('video');
          if (nv && !nv.src && nv.dataset.src) nv.src = nv.dataset.src;
        }
        // 末尾が近づいたら次の塊を追加
        if (idx >= reelIdx - 6) appendReelChunk();
      } else {
        vd.pause();
        delete en.target.dataset.userPaused;
        // 現在のスライドから離れた動画は読み込みを解放して軽く保つ
        if (reelActive >= 0 && Math.abs(idx - reelActive) > 2 && vd.src) {
          vd.removeAttribute('src');
          vd.load();
          const pimg = en.target.querySelector('.reel-poster');
          if (pimg) pimg.classList.remove('hide');
        }
      }
    }
  }, { root: reelsTrack, threshold: [0, 0.6, 1] });
  if (!fanzaCache) { fetch('data/fanza.json', { cache: 'no-cache' }).then(r => r.json()).then(d => { fanzaCache = d.items || []; }).catch(() => { fanzaCache = []; }); }
  appendReelChunk();
}

function closeReels() {
  if (!reelsOpen) return;
  reelsOpen = false;
  reelsEl.hidden = true;
  document.body.style.overflow = '';
  if (reelsObserver) { reelsObserver.disconnect(); reelsObserver = null; }
  reelsTrack.querySelectorAll('video').forEach(vd => vd.pause());
  reelsTrack.innerHTML = '';
  reelList = [];
  reelIdx = 0;
  reelActive = -1;
}

$('#tab-reels').addEventListener('click', openReels);
$('#reels-close').addEventListener('click', closeReels);
$('#reels-sound').addEventListener('click', () => {
  reelsMuted = !reelsMuted;
  reelsTrack.querySelectorAll('video').forEach(vd => { vd.muted = reelsMuted; });
  updateSoundBtn();
});
const REEL_PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
const REEL_PAUSE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';

function flashReelIcon(slide, playing) {
  const old = slide.querySelector('.reel-tap-flash');
  if (old) old.remove();
  const el = document.createElement('span');
  el.className = 'reel-tap-flash';
  el.innerHTML = playing ? REEL_PLAY_SVG : REEL_PAUSE_SVG;
  slide.appendChild(el);
  setTimeout(() => el.remove(), 550);
}

reelsTrack.addEventListener('click', e => {
  // 動画そのもののタップで再生/停止を切り替える
  const vd = e.target.closest('.reel-video');
  if (vd) {
    const slide = vd.closest('.reel-slide');
    if (vd.paused) {
      delete slide.dataset.userPaused;
      vd.play().catch(() => {});
      flashReelIcon(slide, true);
    } else {
      slide.dataset.userPaused = '1';
      vd.pause();
      flashReelIcon(slide, false);
    }
    return;
  }
  const shBtn = e.target.closest('[data-rshare]');
  if (shBtn) {
    const sv = state.videos.find(x => x.id === shBtn.dataset.rshare);
    if (sv) {
      window.open('https://x.com/intent/tweet?text=' + encodeURIComponent(sv.title + ' | uravid') +
        '&url=' + encodeURIComponent('https://uravid.com/v/' + sv.id + '.html'), '_blank', 'noopener');
    }
    return;
  }
  const favBtn = e.target.closest('[data-fav]');
  if (favBtn) {
    const now = toggleFav(favBtn.dataset.fav);
    favBtn.classList.toggle('active', now);
    showToast(now ? 'お気に入りに登録しました' : 'お気に入りから外しました');
    return;
  }
  if (e.target.closest('a')) closeReels();
});

/* ---------- 年齢確認ゲート ---------- */
const gate = $('#age-gate');
const app = $('#app');

function enterApp() {
  gate.hidden = true;
  app.hidden = false;
  route();
  setTimeout(maybeShowPwaBanner, 1500);
  if (!state.loaded) {
    loadData()
      .then(() => route())
      .catch(() => showToast('データの読み込みに失敗しました', true));
  }
}

if (Cookie.get(AGE_COOKIE)) {
  enterApp();
} else {
  gate.hidden = false;
  if (typeof trackHit === 'function') trackHit('ageshow', '');
}
$('#age-yes').addEventListener('click', async () => {
  if (typeof trackHit === 'function') trackHit('agepass', '');
  Cookie.set(AGE_COOKIE, '1', 30);
  // 確認直後におすすめクリエイター3人を出して、そのまま入ってもらう
  try {
    const creators = await fetch('data/creators.json?v=' + Math.floor(Date.now()/300000)).then(r => r.json());
    const top = [...creators].sort((a, b) => (b.followers || 0) - (a.followers || 0)).slice(0, 3);
    if (!top.length) throw new Error('empty');
    $('#age-reco-list').innerHTML = top.map(x =>
      '<button type="button" class="age-reco pressable" data-creator="' + esc(x.id) + '">' +
      '<img src="' + esc(x.avatar) + '" alt=""><span class="age-reco-name">' + esc(x.name) + '</span>' +
      '<span class="age-reco-fol">フォロワー ' + fmtFollowers(x.followers || 0) + '</span></button>').join('');
    $('#age-question').hidden = true;
    $('#age-buttons').hidden = true;
    $('#age-note').hidden = true;
    $('#age-recos').hidden = false;
  } catch {
    enterApp();
  }
});
$('#age-enter').addEventListener('click', enterApp);
$('#age-reco-list').addEventListener('click', e => {
  const b = e.target.closest('[data-creator]');
  if (!b) return;
  location.hash = '#/creator/' + b.dataset.creator;
  enterApp();
});
$('#age-no').addEventListener('click', () => {
  const card = $('#age-card');
  card.classList.remove('shake');
  void card.offsetWidth;
  card.classList.add('shake');
  showToast('18歳未満の方はご利用いただけません', true);
});

/* ---------- ホーム画面に追加（PWA）案内 ---------- */
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (Cookie.get(AGE_COOKIE)) setTimeout(maybeShowPwaBanner, 1500);
});
function isStandalone() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
}
function maybeShowPwaBanner() {
  if (isStandalone()) return;
  try { if (localStorage.getItem('uravid_pwa_dismissed')) return; } catch (e) { return; }
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (!isIOS && !deferredInstallPrompt) return;
  if (document.querySelector('.pwa-banner')) return;
  const el = document.createElement('div');
  el.className = 'pwa-banner';
  el.innerHTML = '<div class="pwa-banner-text"><strong>uravidをホーム画面に追加</strong><span>' +
    (isIOS ? '共有ボタンから「ホーム画面に追加」を選ぶと、アプリのように開けます' : '追加するとアプリのようにすぐ開けます') +
    '</span></div>' +
    (isIOS ? '' : '<button type="button" class="pwa-banner-btn pressable">追加する</button>') +
    '<button type="button" class="pwa-banner-close" aria-label="閉じる">×</button>';
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  const dismiss = () => { el.remove(); try { localStorage.setItem('uravid_pwa_dismissed', '1'); } catch (e) { /* noop */ } };
  el.querySelector('.pwa-banner-close').addEventListener('click', dismiss);
  const btn = el.querySelector('.pwa-banner-btn');
  if (btn) btn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) { dismiss(); return; }
    deferredInstallPrompt.prompt();
    try { await deferredInstallPrompt.userChoice; } catch (e) { /* noop */ }
    deferredInstallPrompt = null;
    dismiss();
  });
}

const pwaAddLink = $('#pwa-add-link');
if (pwaAddLink) {
  if (isStandalone()) pwaAddLink.hidden = true;
  pwaAddLink.addEventListener('click', () => {
    try { localStorage.removeItem('uravid_pwa_dismissed'); } catch (e) { /* noop */ }
    maybeShowPwaBanner();
  });
}

/* ---------- 「続きが気になる」ボタン ---------- */
function loadWants() { try { return JSON.parse(localStorage.getItem('uravid_wants') || '[]'); } catch (e) { return []; } }
function syncWantBtn() {
  const b = $('#detail-want'); if (!b) return;
  const on = !!currentDetailId && loadWants().includes(currentDetailId);
  b.classList.toggle('on', on);
  b.textContent = on ? '続きが気になる（登録済み）' : '続きが気になる';
}
const wantBtnEl = $('#detail-want');
if (wantBtnEl) wantBtnEl.addEventListener('click', () => {
  if (!currentDetailId) return;
  const wants = loadWants();
  const i = wants.indexOf(currentDetailId);
  if (i >= 0) wants.splice(i, 1);
  else { wants.push(currentDetailId); trackHit('want', currentDetailId); }
  try { localStorage.setItem('uravid_wants', JSON.stringify(wants)); } catch (e) { /* noop */ }
  syncWantBtn();
});

/* ---------- 引っ張ってランダム切り替え（新着＆リール） ----------
   画面の一番上で下に引っ張ると、動画の並びがランダムに切り替わる */
const pullInd = $('#pull-indicator');
function movePullInd(dist) {
  if (!pullInd) return;
  if (dist <= 0) {
    pullInd.style.transform = 'translate(-50%, -90px)';
    pullInd.classList.remove('ready');
    return;
  }
  const y = -90 + Math.min(dist, 100) * 0.9;
  pullInd.style.transform = 'translate(-50%, ' + y + 'px)';
  pullInd.classList.toggle('ready', dist > 90);
  pullInd.textContent = dist > 90 ? '離すとランダムに切り替え' : '下に引っ張るとランダム';
}

let pullStartY = null;
let pullDist = 0;
document.addEventListener('touchstart', e => {
  pullStartY = null;
  pullDist = 0;
  if (reelsOpen || !$('#detail').hidden) return;
  if (currentViewName !== 'home') return;
  if (window.scrollY > 0) return;
  if (e.touches.length !== 1) return;
  if (e.target.closest && e.target.closest('.hrow-track, .crow-track')) return;
  pullStartY = e.touches[0].clientY;
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (pullStartY === null || e.touches.length !== 1) return;
  if (window.scrollY > 0) { pullDist = 0; movePullInd(0); return; }
  pullDist = e.touches[0].clientY - pullStartY;
  movePullInd(pullDist);
}, { passive: true });
document.addEventListener('touchend', () => {
  if (pullStartY !== null && pullDist > 90 &&
      currentViewName === 'home' && !reelsOpen && $('#detail').hidden &&
      state.loaded) {
    homeShuffle = shuffled(state.videos);
    renderHome();
    showToast('ランダムに並び替えました');
  }
  movePullInd(0);
  pullStartY = null;
  pullDist = 0;
});

/* リール: 先頭スライドで下に引っ張ると並び直して最初から */
let reelPullStart = null;
let reelPullDist = 0;
reelsTrack.addEventListener('touchstart', e => {
  reelPullStart = null;
  reelPullDist = 0;
  if (reelsTrack.scrollTop > 0 || e.touches.length !== 1) return;
  reelPullStart = e.touches[0].clientY;
}, { passive: true });
reelsTrack.addEventListener('touchmove', e => {
  if (reelPullStart === null || e.touches.length !== 1) return;
  reelPullDist = e.touches[0].clientY - reelPullStart;
  if (reelsTrack.scrollTop <= 0) movePullInd(reelPullDist);
}, { passive: true });
reelsTrack.addEventListener('touchend', () => {
  if (reelPullStart !== null && reelPullDist > 90 && reelsTrack.scrollTop <= 0) {
    openReels();
    showToast('ランダムに切り替えました');
  }
  movePullInd(0);
  reelPullStart = null;
  reelPullDist = 0;
});

/* ---------- リール: サムネイルを動画の初回フレームまで被せて黒画面を防ぐ ---------- */
reelsTrack.addEventListener('playing', e => {
  const vd = e.target;
  if (!vd.classList || !vd.classList.contains('reel-video')) return;
  const slide = vd.closest('.reel-slide');
  const img = slide && slide.querySelector('.reel-poster');
  if (img) img.classList.add('hide');
}, true);
reelsTrack.addEventListener('waiting', e => {
  const vd = e.target;
  if (!vd.classList || !vd.classList.contains('reel-video')) return;
  const slide = vd.closest('.reel-slide');
  const img = slide && slide.querySelector('.reel-poster');
  if (img) img.classList.remove('hide');
}, true);

/* ---------- アクセス計測（自前ビーコン、外部サービス不使用） ---------- */
var URAVID_ADMIN = false;
try {
  var aqs = new URLSearchParams(location.search);
  if (aqs.get('admin') === '1') { document.cookie = 'uravid_admin=1; max-age=31536000; path=/'; localStorage.setItem('uravid_admin', '1'); }
  if (aqs.get('admin') === 'off') { document.cookie = 'uravid_admin=; max-age=0; path=/'; localStorage.removeItem('uravid_admin'); }
  URAVID_ADMIN = localStorage.getItem('uravid_admin') === '1';
} catch (e) {}
var uvSrc=null;
try{
  /* first-touch attribution, localStorage 30 days (2026-12-11). Priority:
     stored UTM > current UTM > stored referrer > current referrer > direct. */
  var uvClassifyRf=function(){try{if(!document.referrer)return '';var rh=new URL(document.referrer).hostname;if(!rh||rh===location.hostname)return '';if(rh.indexOf('google')!==-1)return 'google';if(rh==='t.co'||rh.indexOf('x.com')!==-1)return 'x';if(rh.indexOf('bsky')!==-1)return 'bluesky';return rh.slice(0,60);}catch(e){return '';}};
  var uvHasUtm=function(o){return !!(o&&(o.us||o.um||o.uc));};
  var uvStored=null;
  try{var uvRaw=localStorage.getItem('uv_src')||sessionStorage.getItem('uv_src');if(uvRaw){uvStored=JSON.parse(uvRaw);if(uvStored&&uvStored.ts&&Date.now()-uvStored.ts>30*24*3600*1000)uvStored=null;if(uvStored&&!uvStored.ts)uvStored.ts=Date.now();}}catch(e){uvStored=null;}
  var sp=new URLSearchParams(location.search);
  var uvCur={us:sp.get('utm_source')||'',um:sp.get('utm_medium')||'',uc:sp.get('utm_campaign')||sp.get('utm_content')||'',ucmp:sp.get('utm_campaign')||'',ucon:sp.get('utm_content')||'',rf:uvClassifyRf(),ts:Date.now()};
  if(uvHasUtm(uvStored)){uvSrc=uvStored;if(uvCur.us&&uvCur.us===uvStored.us){uvSrc.um=uvSrc.um||uvCur.um;uvSrc.uc=uvSrc.uc||uvCur.uc;uvSrc.ucmp=uvSrc.ucmp||uvCur.ucmp;uvSrc.ucon=uvSrc.ucon||uvCur.ucon;}uvSrc.rf=uvSrc.rf||uvCur.rf;}
  else if(uvHasUtm(uvCur)){uvSrc=uvCur;}
  else if(uvStored&&uvStored.rf&&uvStored.rf!=='direct'){uvSrc=uvStored;}
  else if(uvCur.rf){uvSrc=uvCur;}
  else if(uvStored&&uvStored.rf==='direct'){uvSrc=uvStored;}
  else{uvSrc={us:'',um:'',uc:'',ucmp:'',ucon:'',rf:'direct',ts:Date.now()};}
  try{localStorage.setItem('uv_src',JSON.stringify(uvSrc));}catch(e){}
  try{sessionStorage.setItem('uv_src',JSON.stringify(uvSrc));}catch(e){}
}catch(e){uvSrc={us:'',um:'',uc:'',rf:''};}
function trackHit(t, v, q, extra) {
  try {
    if (URAVID_ADMIN) return;
    var isFirst = !sessionStorage.getItem('uv_pv');
    if (t === 'pv') sessionStorage.setItem('uv_pv', '1');
    var payload = JSON.stringify({
      t: t,
      p: location.hash || '#/',
      v: v || '',
      q: q || 0,
      r: (t === 'pv' && isFirst) ? (document.referrer || '') : ''
    });
    if ((t==='click'||t==='fanzaclick'||t==='lpv'||t==='pv') && uvSrc) { extra = extra||{}; extra.us=uvSrc.us; extra.um=uvSrc.um; extra.uc=uvSrc.uc; extra.ucmp=uvSrc.ucmp||''; extra.ucon=uvSrc.ucon||''; extra.rf=uvSrc.rf; }
    if (t==='click'||t==='fanzaclick') { extra = extra||{}; extra.eid = Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10)+'-'+(v||''); extra.cta = extra.cta || 'spa'; }
    if (extra) { var pl = JSON.parse(payload); for (var k in extra) pl[k] = extra[k]; payload = JSON.stringify(pl); }
    var url = '/track.php';
    if (navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
    } else {
      fetch(url, { method: 'POST', body: payload, keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(function () {});
    }
  } catch (e) {}
}
trackHit('pv');
window.addEventListener('hashchange', function () { trackHit('pv'); });
document.addEventListener('play', function (e) {
  var el = e.target;
  if (el && el.tagName === 'VIDEO' && el.dataset && el.dataset.vid) trackHit('play', el.dataset.vid);
}, true);
var clickLastByVid = {};
document.addEventListener('click', function (e) {
  var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
  if (!a) return;
  var h = a.getAttribute('href') || '';
  if (h.indexOf('mfco.link') !== -1 || h.indexOf('myfans.jp') !== -1) {
    var holder = a.closest ? a.closest('[data-vid]') : null;
    var cvid = (holder && holder.dataset && holder.dataset.vid) ? holder.dataset.vid
      : ((typeof currentDetailId !== 'undefined' && currentDetailId) ? currentDetailId : '');
    var cnow = Date.now();
    if (cvid && clickLastByVid[cvid] && cnow - clickLastByVid[cvid] < 30000) return;
    if (cvid) clickLastByVid[cvid] = cnow;
    trackHit('click', cvid);
  }
}, true);
/* 視聴完了率（25/50/75/90%到達を動画ごとに1回ずつ記録） */
var progSeen = new WeakMap();
document.addEventListener('timeupdate', function (e) {
  var el = e.target;
  if (!el || el.tagName !== 'VIDEO' || !el.dataset || !el.dataset.vid) return;
  var d = el.duration;
  if (!d || !isFinite(d) || d <= 0) return;
  var seen = progSeen.get(el);
  if (!seen) { seen = {}; progSeen.set(el, seen); }
  var pct = (el.currentTime / d) * 100;
  var qs = [25, 50, 75, 90];
  for (var i = 0; i < qs.length; i++) {
    if (pct >= qs[i] && !seen[qs[i]]) {
      seen[qs[i]] = 1;
      trackHit('prog', el.dataset.vid, qs[i]);
    }
  }
}, true);

/* 送客ボタン表示計測: 50%以上が1秒以上表示でbtnviewを同一ページ内1回だけ送信 */
(function(){
  if (!('IntersectionObserver' in window)) return;
  var sent = {}, timers = new WeakMap();
  function keyOf(el){
    if (el.id === 'detail-watch') return el.dataset.vid ? 'm|'+el.dataset.vid : '';
    if (el.classList && el.classList.contains('mini-card')) return 'f|'+(el.dataset.sourceVideoId||'')+'|'+(el.dataset.fanzaProductId||'');
    if (el.dataset && el.dataset.fanzaOpen) return 'g|'+el.dataset.fanzaOpen;
    return '';
  }
  function btnAttrs(){ var h=location.hash||'', tg='', pg='top'; var m=h.match(/tag=([^&]+)/); if(m){tg=decodeURIComponent(m[1]);pg='tag';} else if(h.indexOf('creator=')>=0) pg='creator'; else if(document.getElementById('detail-watch')) pg='detail'; var src={}; try{src=JSON.parse(localStorage.getItem('uv_src')||sessionStorage.getItem('uv_src')||'{}');}catch(e){} return {tg:tg, pg:pg, us:src.us||'', um:src.um||'', uc:src.uc||'', rf:src.rf||''}; }
  var io = new IntersectionObserver(function(entries){
    entries.forEach(function(en){
      var el = en.target, k = keyOf(el);
      if (!k || sent[k]) return;
      if (en.intersectionRatio >= 0.5) {
        if (!timers.has(el)) timers.set(el, setTimeout(function(){
          if (sent[k]) return; sent[k]=1;
          if (el.id === 'detail-watch') trackHit('btnview', el.dataset.vid, 0, {d:'myfans'});
          else if (el.classList.contains('mini-card')) trackHit('btnview', el.dataset.sourceVideoId||'', 0, Object.assign({d:'fanza', sv:el.dataset.sourceVideoId||'', fp:el.dataset.fanzaProductId||''}, btnAttrs()));
          else trackHit('btnview', '', 0, Object.assign({d:'fanza', sv:'', fp:el.dataset.fanzaOpen}, btnAttrs()));
        }, 1000));
      } else if (timers.has(el)) { clearTimeout(timers.get(el)); timers.delete(el); }
    });
  }, {threshold:[0.5]});
  function scan(){
    document.querySelectorAll('#detail-watch, #detail-fanza .mini-card, [data-fanza-open]').forEach(function(el){ if(!el.dataset.btnObs){ el.dataset.btnObs='1'; io.observe(el);} });
  }
  scan();
  new MutationObserver(scan).observe(document.body, {childList:true, subtree:true});
})();
