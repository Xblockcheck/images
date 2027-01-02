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
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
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


/* ============================================================
   第1段階（2026-12-14）: フォロー中新着・既読管理・削除UI・
   通知種別ON/OFF・同期案内・匿名計測イベント
   既存キー（uravid_favorites / uravid_fav_creators / uravid_history /
   uravid_last_visit）は変更しない。新規キーのみ追加する。
   localStorageが使えない環境でも停止しない（メモリ上のみで動作）。
   ============================================================ */
const SEEN_KEY = 'uravid_follow_seen';       // {creatorId:{through:番号, read:[動画ID]}}
const TOPICS_KEY = 'uravid_push_topics';     // {all,follow,notice} 真偽値
const PENDING_KEY = 'uravid_push_pending';   // 通信失敗時の保留操作（次回訪問で再送）
const FNEW_PAGE = 20;

/* ---------- 安全なlocalStorageアクセス ---------- */
function s1StoreGet(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
function s1StoreSet(key, value) {
  try { localStorage.setItem(key, value); return true; } catch (e) { return false; }
}
function s1StoreRemove(key) {
  try { localStorage.removeItem(key); } catch (e) { /* noop */ }
}

/* ---------- 第1段階の文案（5言語。i18n.jsは触らずapp.js内辞書で持つ） ----------
   既存i18nと同じ言語判定（uv_lang優先、なければブラウザ言語）を使う。
   要素には data-s1="キー" を付け、言語切替時にその場で差し替える。 */
const S1_LANGS = ['ja', 'en', 'zh-CN', 'zh-TW', 'ko'];
function s1Lang() {
  const saved = s1StoreGet('uv_lang');
  if (saved && S1_LANGS.includes(saved)) return saved;
  const nav = ((navigator && navigator.language) || 'ja').toLowerCase();
  if (nav.indexOf('zh-tw') === 0 || nav.indexOf('zh-hk') === 0) return 'zh-TW';
  if (nav.indexOf('zh') === 0) return 'zh-CN';
  if (nav.indexOf('ko') === 0) return 'ko';
  if (nav.indexOf('en') === 0) return 'en';
  return 'ja';
}
const S1_TEXT = {
  follow: ['フォローする', 'Follow', '关注', '追蹤', '팔로우'],
  following: ['フォロー中', 'Following', '已关注', '追蹤中', '팔로우 중'],
  followDone: ['フォローしました', 'Following this creator', '已关注该创作者', '已追蹤該創作者', '크리에이터를 팔로우했습니다'],
  unfollowDone: ['フォローを解除しました', 'Unfollowed this creator', '已取消关注该创作者', '已取消追蹤該創作者', '크리에이터 팔로우를 취소했습니다'],
  followNewTitle: ['フォロー中の新着', 'New from creators you follow', '关注创作者的新视频', '追蹤中創作者的新影片', '팔로우 중인 크리에이터의 새 영상'],
  followNewEmpty: ['フォロー中の新着はありません。', 'No new videos from creators you follow.', '暂无关注创作者的新视频。', '暫無追蹤中創作者的新影片。', '팔로우 중인 크리에이터의 새 영상이 없습니다.'],
  followNone: ['クリエイターをフォローすると、新着がここに表示されます。', 'Follow creators and their new videos will appear here.', '关注创作者后，其新视频会显示在这里。', '追蹤創作者後，其新影片會顯示在這裡。', '크리에이터를 팔로우하면 새 영상이 여기에 표시됩니다.'],
  seeCreators: ['クリエイター一覧へ', 'Browse creators', '前往创作者一览', '前往創作者一覽', '크리에이터 목록으로'],
  showMore: ['さらに表示', 'Show more', '显示更多', '顯示更多', '더 보기'],
  remaining: ['残り{n}本', '{n} more', '还剩{n}部', '還剩{n}部', '{n}개 남음'],
  newBadge: ['新着{n}', 'New {n}', '新视频{n}', '新影片{n}', '새 영상 {n}'],
  followingTitle: ['フォロー中のクリエイター', 'Creators you follow', '您关注的创作者', '您追蹤的創作者', '팔로우 중인 크리에이터'],
  favVideosTitle: ['お気に入り動画', 'Favorite videos', '收藏的视频', '收藏的影片', '즐겨찾기 영상'],
  histTitle: ['最近見た動画', 'Recently watched', '最近观看', '最近觀看', '최근 본 영상'],
  notifTitle: ['通知設定', 'Notification settings', '通知设置', '通知設定', '알림 설정'],
  notifDesc: [
    '通知をオンにすると、通知の送信先情報、フォロー中のクリエイター一覧、通知の種別設定がサーバーに保存されます。アカウント登録は不要で、メールアドレスや氏名は取得しません。通知をオフにすると、保存された情報は削除されます。通知にはサイト名と件数だけが表示されます。',
    'When notifications are on, your notification destination, the list of creators you follow, and your notification type settings are stored on the server. No account is required, and we do not collect your email address or name. Turning notifications off deletes the stored information. Notifications show only the site name and a count.',
    '开启通知后，通知的发送目标信息、您关注的创作者列表和通知类型设置会保存在服务器上。无需注册账号，也不会获取您的邮箱或姓名。关闭通知后，保存的信息将被删除。通知中只会显示网站名称和数量。',
    '開啟通知後，通知的傳送目標資訊、您追蹤的創作者列表和通知類型設定會保存在伺服器上。無需註冊帳號，也不會取得您的電子郵件或姓名。關閉通知後，保存的資訊將被刪除。通知中只會顯示網站名稱和數量。',
    '알림을 켜면 알림 전송 대상 정보, 팔로우 중인 크리에이터 목록, 알림 종류 설정이 서버에 저장됩니다. 계정 등록은 필요 없으며 이메일 주소나 이름을 수집하지 않습니다. 알림을 끄면 저장된 정보가 삭제됩니다. 알림에는 사이트 이름과 개수만 표시됩니다.'],
  topicAll: ['全体新着', 'All new videos', '全部新视频', '全部新影片', '전체 새 영상'],
  topicAllDesc: [
    'サイト全体の新着を1日1回まとめてお知らせします。オンにした方にだけ送信されます。',
    'A once-a-day summary of all new videos on the site. Sent only if you turn this on.',
    '每天一次汇总通知本站的全部新视频。仅发送给开启此项的用户。',
    '每天一次彙總通知本站的全部新影片。僅傳送給開啟此項的使用者。',
    '사이트 전체의 새 영상을 하루 한 번 모아서 알려드립니다. 켠 분에게만 전송됩니다.'],
  topicFollowDesc: [
    'フォロー中のクリエイターの新着をお知らせします。',
    'New videos from creators you follow.',
    '通知您关注的创作者的新视频。',
    '通知您追蹤的創作者的新影片。',
    '팔로우 중인 크리에이터의 새 영상을 알려드립니다.'],
  topicNotice: ['お知らせ', 'Announcements', '公告', '公告', '공지'],
  topicNoticeDesc: [
    'サイトからのお知らせを送信します（1日1回まで）。オンにした方にだけ送信されます。',
    'Announcements from the site (at most once a day). Sent only if you turn this on.',
    '发送本站公告（每天最多一次）。仅发送给开启此项的用户。',
    '傳送本站公告（每天最多一次）。僅傳送給開啟此項的使用者。',
    '사이트 공지를 전송합니다(하루 최대 한 번). 켠 분에게만 전송됩니다.'],
  notifOnBtn: ['通知をオンにする', 'Turn on notifications', '开启通知', '開啟通知', '알림 켜기'],
  notifOffBtn: ['通知オン（タップでオフ）', 'Notifications on (tap to turn off)', '通知已开启（点按关闭）', '通知已開啟（點按關閉）', '알림 켜짐 (탭하여 끄기)'],
  notifOnDone: ['通知をオンにしました', 'Notifications turned on', '通知已开启', '通知已開啟', '알림을 켰습니다'],
  notifOffDone: ['通知をオフにしました', 'Notifications turned off', '通知已关闭', '通知已關閉', '알림을 껐습니다'],
  notifFail: ['通知を設定できませんでした', 'Could not set up notifications', '无法设置通知', '無法設定通知', '알림을 설정할 수 없었습니다'],
  chooseTopic: ['通知の種類を1つ以上選んでください', 'Please choose at least one notification type.', '请至少选择一种通知类型。', '請至少選擇一種通知類型。', '알림 종류를 하나 이상 선택해 주세요.'],
  pendingNotice: [
    '通知設定の変更がまだサーバーに反映されていません。次回訪問時に自動で再送します。',
    'Your notification change has not reached the server yet. It will be resent automatically on your next visit.',
    '通知设置的更改尚未反映到服务器。下次访问时将自动重新发送。',
    '通知設定的更改尚未反映到伺服器。下次造訪時將自動重新傳送。',
    '알림 설정 변경이 아직 서버에 반영되지 않았습니다. 다음 방문 시 자동으로 다시 전송합니다.'],
  retryNow: ['今すぐ再送する', 'Retry now', '立即重新发送', '立即重新傳送', '지금 다시 전송'],
  pendingDone: ['通知設定を反映しました', 'Notification settings updated', '通知设置已反映', '通知設定已反映', '알림 설정을 반영했습니다'],
  pendingToast: [
    '通信に失敗したため、通知設定の反映を保留しました。次回訪問時に再送します。',
    'The connection failed, so your notification change is pending. It will be resent on your next visit.',
    '通信失败，通知设置的反映已保留。下次访问时将重新发送。',
    '通訊失敗，通知設定的反映已保留。下次造訪時將重新傳送。',
    '통신에 실패하여 알림 설정 반영이 보류되었습니다. 다음 방문 시 다시 전송합니다.'],
  notifUnsupported: [
    'このブラウザは通知に対応していません。iPhoneの場合はホーム画面に追加してから開いてください。',
    'This browser does not support notifications. On iPhone, add uravid to your home screen first.',
    '此浏览器不支持通知。iPhone用户请先将本站添加到主屏幕。',
    '此瀏覽器不支援通知。iPhone使用者請先將本站加入主畫面。',
    '이 브라우저는 알림을 지원하지 않습니다. iPhone에서는 홈 화면에 추가한 뒤 열어주세요.'],
  notifDenied: [
    '通知がブロックされています。ブラウザの設定から許可してください。',
    'Notifications are blocked. Please allow them in your browser settings.',
    '通知已被阻止。请在浏览器设置中允许。',
    '通知已被封鎖。請在瀏覽器設定中允許。',
    '알림이 차단되어 있습니다. 브라우저 설정에서 허용해 주세요.'],
  dataTitle: ['この端末のデータ', 'Data on this device', '此设备上的数据', '此裝置上的資料', '이 기기의 데이터'],
  dataDesc: [
    'お気に入り・フォロー・最近見た動画・「続きが気になる」の登録は、この端末のブラウザ内にだけ保存されています。アカウント登録は不要で、サーバーにあなたの閲覧履歴が保存されることはありません。通知をオンにした場合のみ、通知の送信先情報とフォロー中のクリエイター一覧がサーバーに保存されます。ブラウザのデータを削除すると、端末内の情報も消えます。',
    'Favorites, follows, recently watched videos and "want to see more" marks are stored only in this device\'s browser. No account is required, and your browsing history is never stored on the server. Only when notifications are on are your notification destination and the list of creators you follow stored on the server. Clearing your browser data also deletes the information on this device.',
    '收藏、关注、最近观看的视频和“想看后续”的标记仅保存在此设备的浏览器内。无需注册账号，您的浏览记录不会保存在服务器上。仅当开启通知时，通知的发送目标信息和您关注的创作者列表会保存在服务器上。删除浏览器数据时，设备内的信息也会被删除。',
    '收藏、追蹤、最近觀看的影片和「想看後續」的標記僅保存在此裝置的瀏覽器內。無需註冊帳號，您的瀏覽記錄不會保存在伺服器上。僅當開啟通知時，通知的傳送目標資訊和您追蹤的創作者列表會保存在伺服器上。刪除瀏覽器資料時，裝置內的資訊也會被刪除。',
    '즐겨찾기·팔로우·최근 본 영상·"계속 보고 싶어요" 표시는 이 기기의 브라우저 안에만 저장됩니다. 계정 등록은 필요 없으며, 시청 기록이 서버에 저장되는 일은 없습니다. 알림을 켠 경우에만 알림 전송 대상 정보와 팔로우 중인 크리에이터 목록이 서버에 저장됩니다. 브라우저 데이터를 삭제하면 기기 내 정보도 삭제됩니다.'],
  delHist: ['履歴だけ消す', 'Delete history only', '仅删除观看记录', '僅刪除觀看記錄', '시청 기록만 삭제'],
  delFav: ['お気に入り動画を全部消す', 'Delete all favorite videos', '删除全部收藏视频', '刪除全部收藏影片', '즐겨찾기 영상 모두 삭제'],
  delFollow: ['フォローを全部消す', 'Unfollow everyone', '取消全部关注', '取消全部追蹤', '팔로우 모두 해제'],
  delAll: ['保存データをすべて消す', 'Delete all saved data', '删除全部保存数据', '刪除全部保存資料', '저장된 데이터 모두 삭제'],
  delHistConfirm: [
    '最近見た動画の履歴をこの端末から消します。お気に入りやフォローは消えません。この操作は取り消せません。',
    'This deletes your recently watched history from this device. Favorites and follows are kept. This cannot be undone.',
    '将从此设备删除最近观看记录。收藏和关注不会被删除。此操作无法撤销。',
    '將從此裝置刪除最近觀看記錄。收藏和追蹤不會被刪除。此操作無法復原。',
    '최근 본 영상 기록을 이 기기에서 삭제합니다. 즐겨찾기와 팔로우는 삭제되지 않습니다. 이 작업은 되돌릴 수 없습니다.'],
  delFavConfirm: [
    'お気に入り動画をすべてこの端末から消します。フォローや履歴は消えません。この操作は取り消せません。',
    'This deletes all favorite videos from this device. Follows and history are kept. This cannot be undone.',
    '将从此设备删除全部收藏视频。关注和观看记录不会被删除。此操作无法撤销。',
    '將從此裝置刪除全部收藏影片。追蹤和觀看記錄不會被刪除。此操作無法復原。',
    '즐겨찾기 영상을 모두 이 기기에서 삭제합니다. 팔로우와 시청 기록은 삭제되지 않습니다. 이 작업은 되돌릴 수 없습니다.'],
  delFollowConfirm: [
    'フォロー中のクリエイターをすべて解除し、既読情報も消します。通知のフォロー対象も空になります（全体新着・お知らせのオン／オフ設定は変わりません）。この操作は取り消せません。',
    'This unfollows all creators and deletes read-state information. Notification targets for follows become empty (your all-new and announcement on/off settings do not change). This cannot be undone.',
    '将取消全部关注并删除已读信息。通知的关注对象也会变为空（全部新视频和公告的开关设置不会改变）。此操作无法撤销。',
    '將取消全部追蹤並刪除已讀資訊。通知的追蹤對象也會變為空（全部新影片和公告的開關設定不會改變）。此操作無法復原。',
    '팔로우 중인 크리에이터를 모두 해제하고 읽음 정보도 삭제합니다. 알림의 팔로우 대상도 비게 됩니다(전체 새 영상·공지 알림의 켜기/끄기 설정은 바뀌지 않습니다). 이 작업은 되돌릴 수 없습니다.'],
  delAllConfirm: [
    '履歴・お気に入り動画・フォロー・「続きが気になる」の登録・既読情報・前回訪問時刻・流入元情報を消し、通知の購読も解除してサーバー側の購読情報も削除します。言語・年齢確認・ホーム画面追加案内の表示設定は消えません。この操作は取り消せません。',
    'This deletes history, favorite videos, follows, your "want to see more" marks, read-state information, your last-visit time and referral information, unsubscribes from notifications, and deletes the subscription information on the server. Language, age verification and the home-screen prompt setting are kept. This cannot be undone.',
    '将删除观看记录、收藏视频、关注、“想看后续”的标记、已读信息、上次访问时间和来源信息，取消通知订阅，并删除服务器上的订阅信息。语言、年龄确认和添加到主屏幕提示的设置不会被删除。此操作无法撤销。',
    '將刪除觀看記錄、收藏影片、追蹤、「想看後續」的標記、已讀資訊、上次造訪時間和來源資訊，取消通知訂閱，並刪除伺服器上的訂閱資訊。語言、年齡確認和加入主畫面提示的設定不會被刪除。此操作無法復原。',
    '시청 기록·즐겨찾기 영상·팔로우·"계속 보고 싶어요" 표시·읽음 정보·지난 방문 시각·유입 경로 정보를 삭제하고, 알림 구독을 해제하며 서버 측 구독 정보도 삭제합니다. 언어·연령 확인·홈 화면 추가 안내 설정은 삭제되지 않습니다. 이 작업은 되돌릴 수 없습니다.'],
  cancel: ['キャンセル', 'Cancel', '取消', '取消', '취소'],
  deleteBtn: ['消す', 'Delete', '删除', '刪除', '삭제'],
  delHistDone: ['履歴を消しました', 'History deleted', '观看记录已删除', '觀看記錄已刪除', '시청 기록을 삭제했습니다'],
  delFavDone: ['お気に入り動画を消しました', 'Favorite videos deleted', '收藏视频已删除', '收藏影片已刪除', '즐겨찾기 영상을 삭제했습니다'],
  delFollowDone: ['フォローをすべて解除しました', 'Unfollowed everyone', '已取消全部关注', '已取消全部追蹤', '팔로우를 모두 해제했습니다'],
  delAllDone: ['保存データを消しました', 'Saved data deleted', '已删除保存数据', '已刪除保存資料', '저장된 데이터를 삭제했습니다'],
  delAllPending: [
    '端末内のデータは消しました。通知の解除は保留中です。次回訪問時に再送します。',
    'Data on this device was deleted. Unsubscribing from notifications is pending and will be retried on your next visit.',
    '此设备上的数据已删除。取消通知订阅正在保留中，下次访问时将重新发送。',
    '此裝置上的資料已刪除。取消通知訂閱正在保留中，下次造訪時將重新傳送。',
    '기기 내 데이터는 삭제했습니다. 알림 구독 해제는 보류 중이며 다음 방문 시 다시 전송합니다.'],
  syncQ: ['別の端末でも使いたいですか？', 'Want to use this on another device?', '想在其他设备上使用吗？', '想在其他裝置上使用嗎？', '다른 기기에서도 사용하고 싶으신가요?'],
  syncDesc: [
    '現在、お気に入り・フォロー・履歴はこの端末のブラウザ内にだけ保存されています。別の端末へ引き継ぐ同期機能はまだありません。この案内を開いたことが匿名で集計され、今後の検討材料になります。',
    'Right now, favorites, follows and history are stored only in this device\'s browser. There is no sync feature to carry them to another device yet. Opening this note is counted anonymously to help us decide whether to build one.',
    '目前，收藏、关注和观看记录仅保存在此设备的浏览器内。尚无同步到其他设备的功能。打开此说明会被匿名统计，作为今后考虑的参考。',
    '目前，收藏、追蹤和觀看記錄僅保存在此裝置的瀏覽器內。尚無同步到其他裝置的功能。打開此說明會被匿名統計，作為今後考量的參考。',
    '현재 즐겨찾기·팔로우·시청 기록은 이 기기의 브라우저 안에만 저장됩니다. 다른 기기로 이어받는 동기화 기능은 아직 없습니다. 이 안내를 연 것은 익명으로 집계되어 향후 검토 자료가 됩니다.'],
};
function s1t(key, n) {
  const row = S1_TEXT[key];
  if (!row) return key;
  let s = row[S1_LANGS.indexOf(s1Lang())] || row[0];
  if (n != null) s = s.replace('{n}', String(n));
  return s;
}
/* 言語切替時に data-s1 要素の文言を差し替える（再描画しないので既読化が進まない） */
function s1RefreshTexts() {
  document.querySelectorAll('[data-s1]').forEach(el => {
    const n = el.dataset.s1n != null && el.dataset.s1n !== '' ? el.dataset.s1n : null;
    el.textContent = s1t(el.dataset.s1, n);
  });
  s1SyncFollowButtons();
  if (document.getElementById('push-box')) updatePushBox();
}

/* S1-PURE-BEGIN ここから純粋ロジック（DOM・localStorage・stateに触れない。単体テスト対象） */
function s1VideoNum(id) {
  const m = /^v(\d+)$/.exec(String(id || ''));
  return m ? parseInt(m[1], 10) : 0;
}
function s1NormalizeSeen(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const cid of Object.keys(raw)) {
    const e = raw[cid];
    if (!e || typeof e !== 'object') continue;
    const through = Number.isFinite(e.through) ? Math.max(0, Math.floor(e.through)) : 0;
    const read = Array.isArray(e.read)
      ? [...new Set(e.read.filter(x => typeof x === 'string' && s1VideoNum(x) > through))]
      : [];
    out[cid] = { through: through, read: read };
  }
  return out;
}
/* フォロー登録・初回初期化: 現在最大番号まで既読とし過去分を新着にしない */
function s1InitSeenFor(seen, creatorId, maxNum) {
  seen[creatorId] = { through: Math.max(0, maxNum || 0), read: [] };
  return seen;
}
/* 未読 = フォロー中クリエイターの動画で 番号>through かつ readに無いもの（番号降順）。
   seenに無いクリエイターは through=0 として扱うため、呼び出し側で初期化を済ませること。 */
function s1UnreadVideos(videos, favIds, seen) {
  const favSet = new Set(favIds || []);
  return (videos || [])
    .filter(v => {
      if (!favSet.has(v.creatorId)) return false;
      const e = seen[v.creatorId] || { through: 0, read: [] };
      return s1VideoNum(v.id) > e.through && !e.read.includes(v.id);
    })
    .sort((a, b) => s1VideoNum(b.id) - s1VideoNum(a.id));
}
/* 描画したバッチ分だけ既読化する。throughより大きい既存動画が全てreadに入ったら圧縮する。 */
function s1MarkRead(seen, batch, videos) {
  const affected = new Set();
  for (const v of batch || []) {
    if (!v || !v.creatorId) continue;
    if (!seen[v.creatorId]) seen[v.creatorId] = { through: 0, read: [] };
    const e = seen[v.creatorId];
    if (s1VideoNum(v.id) > e.through && !e.read.includes(v.id)) e.read.push(v.id);
    affected.add(v.creatorId);
  }
  for (const cid of affected) {
    const e = seen[cid];
    const mine = (videos || []).filter(v => v.creatorId === cid);
    const above = mine.filter(v => s1VideoNum(v.id) > e.through);
    if (above.length && above.every(v => e.read.includes(v.id))) {
      e.through = Math.max(e.through, ...mine.map(v => s1VideoNum(v.id)));
      e.read = [];
    } else if (e.read.length > 500) {
      /* 圧縮できないまま肥大化した場合の安全弁（計画書4.2）。古いものから間引く */
      e.read.sort((a, b) => s1VideoNum(b) - s1VideoNum(a));
      e.read = e.read.slice(0, 500);
    }
  }
  return seen;
}
function s1BadgeText(n) {
  if (!n || n <= 0) return '';
  return n > 99 ? '99+' : String(n);
}
/* fnewviewの未読件数帯符号: 1件=1 / 2-5件=2 / 6件以上=3 / 0件=0（送らない） */
function s1UnreadBand(n) {
  if (!n || n <= 0) return 0;
  if (n === 1) return 1;
  if (n <= 5) return 2;
  return 3;
}
const S1_TOPIC_KEYS = ['all', 'follow', 'notice'];
function s1TopicsToArray(topics) {
  return S1_TOPIC_KEYS.filter(k => !!(topics && topics[k]));
}
function s1NormalizeTopics(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return { all: !!raw.all, follow: !!raw.follow, notice: !!raw.notice };
}
/* 保留操作の統合: unsubscribeは同一endpointのupdate/subscribeを上書きし、
   update/subscribeは最新のものだけ残す。再購読（subscribe/update）は
   同一endpointの古いunsubscribe保留を上書きする（解除失敗後に再びオンに
   した利用者を、古い保留で勝手に解除しないため）。別endpointの解除保留は
   サーバー側レコード削除のため残す。 */
function s1PendingMerge(pending, op) {
  let list = Array.isArray(pending) ? pending.slice() : [];
  if (!op || !op.type) return list;
  if (op.type === 'unsubscribe') {
    list = list.filter(p => !(p.type === 'unsubscribe' && p.endpoint === op.endpoint)
      && p.type !== 'update' && p.type !== 'subscribe');
  } else if (op.type === 'update' || op.type === 'subscribe') {
    list = list.filter(p => p.type !== 'update' && p.type !== 'subscribe'
      && !(p.type === 'unsubscribe' && op.endpoint && p.endpoint === op.endpoint));
  }
  list.push(op);
  return list;
}
/* S1-PURE-END */

/* ---------- 既読管理（uravid_follow_seen） ---------- */
let followSeen = s1NormalizeSeen((() => {
  try { return JSON.parse(s1StoreGet(SEEN_KEY) || 'null'); } catch (e) { return null; }
})());
function saveFollowSeen() {
  s1StoreSet(SEEN_KEY, JSON.stringify(followSeen));
}
function s1MaxNumByCreator() {
  const map = new Map();
  for (const v of state.videos) {
    const n = s1VideoNum(v.id);
    if (n > (map.get(v.creatorId) || 0)) map.set(v.creatorId, n);
  }
  return map;
}
/* 初回・未初期化のフォロー先を現在最大番号で初期化し、フォロー外の記録を掃除する */
function ensureFollowSeenInit() {
  if (!state.loaded) return;
  const maxMap = s1MaxNumByCreator();
  let changed = false;
  for (const cid of favCreators) {
    if (!followSeen[cid]) { s1InitSeenFor(followSeen, cid, maxMap.get(cid) || 0); changed = true; }
  }
  for (const cid of Object.keys(followSeen)) {
    if (!favCreators.includes(cid)) { delete followSeen[cid]; changed = true; }
  }
  if (changed) saveFollowSeen();
}
function unreadFollowVideos() {
  ensureFollowSeenInit();
  return s1UnreadVideos(state.videos, favCreators, followSeen);
}
function markBatchRead(batch) {
  if (!batch || !batch.length) return;
  s1MarkRead(followSeen, batch, state.videos);
  saveFollowSeen();
  updateFollowBadge();
}
/* 下部タブ（お気に入り）の未読バッジ。実数は丸めず、表示のみ99+ */
function updateFollowBadge() {
  const tab = document.querySelector('.tab[data-route="favorites"]');
  if (!tab) return;
  let badge = tab.querySelector('.s1-tab-badge');
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 's1-tab-badge';
    badge.hidden = true;
    tab.appendChild(badge);
  }
  const n = state.loaded ? unreadFollowVideos().length : 0;
  badge.textContent = s1BadgeText(n);
  badge.hidden = n <= 0;
}

/* ---------- 通知種別設定（全体新着・お知らせは既定OFF・明示許可者のみ） ---------- */
/* 新規購読時の初期選択。全体新着とお知らせは既定OFFで、利用者が明示的に
   オンにした場合だけ送信対象になる（2026-12-14最終仕上げでお知らせもOFF化）。 */
const S1_TOPICS_DEFAULT = { all: false, follow: true, notice: false };
/* 既存購読者（種別設定が無い旧レコード）はフォローのみとみなす（計画書5.1）。
   勝手に全体・お知らせを足さないための区別。 */
const S1_TOPICS_LEGACY = { all: false, follow: true, notice: false };
function loadPushTopics() {
  try { return s1NormalizeTopics(JSON.parse(s1StoreGet(TOPICS_KEY) || 'null')); }
  catch (e) { return null; }
}
function savePushTopics(topics) {
  s1StoreSet(TOPICS_KEY, JSON.stringify(s1NormalizeTopics(topics) || S1_TOPICS_DEFAULT));
}
/* 購読中の同期で送る種別。未保存なら旧レコード扱い（フォローのみ）。 */
function effectivePushTopics() {
  return loadPushTopics() || { ...S1_TOPICS_LEGACY };
}

/* ---------- 通信失敗時の保留（次回訪問時に再送） ---------- */
function loadPendingPush() {
  try {
    const list = JSON.parse(s1StoreGet(PENDING_KEY) || '[]');
    return Array.isArray(list) ? list.filter(p => p && p.type) : [];
  } catch (e) { return []; }
}
function savePendingPush(list) {
  if (list && list.length) s1StoreSet(PENDING_KEY, JSON.stringify(list));
  else s1StoreRemove(PENDING_KEY);
  refreshPendingNotice();
}
function addPendingPush(op) {
  savePendingPush(s1PendingMerge(loadPendingPush(), { ...op, ts: Date.now() }));
}
function clearPendingPush(types) {
  savePendingPush(loadPendingPush().filter(p => !types.includes(p.type)));
}
/* 購読の再開・同期が成功したら、同一endpointの古い解除保留は無効化する。
   残すと次回訪問時に再購読したばかりの購読を解除してしまう。 */
function clearPendingUnsubscribe(endpoint) {
  if (!endpoint) return;
  savePendingPush(loadPendingPush()
    .filter(p => !(p.type === 'unsubscribe' && p.endpoint === endpoint)));
}
function refreshPendingNotice() {
  const el = document.getElementById('push-pending');
  if (el) el.hidden = loadPendingPush().length === 0;
}
let pendingPushRunning = false;
/* 保留操作を再送する。成功したものだけ消し、失敗は残して次回に回す。 */
async function processPendingPush() {
  if (pendingPushRunning) return { ok: true, remaining: loadPendingPush().length };
  const list = loadPendingPush();
  if (!list.length) { refreshPendingNotice(); return { ok: true, remaining: 0 }; }
  pendingPushRunning = true;
  const remaining = [];
  try {
    for (const op of list) {
      try {
        if (op.type === 'unsubscribe') {
          const res = await postPush({ action: 'unsubscribe', endpoint: op.endpoint });
          if (!res || !res.ok) throw new Error('server');
          const sub = await currentPushSub().catch(() => null);
          if (sub && sub.endpoint === op.endpoint) await sub.unsubscribe().catch(() => {});
        } else if (op.type === 'update' || op.type === 'subscribe') {
          const sub = await currentPushSub().catch(() => null);
          if (!sub) continue; /* 購読自体が無い。endpointは失効掃除（404/410）に任せて破棄 */
          const favorites = op.type === 'update' && Array.isArray(op.favorites) ? op.favorites : favCreators;
          const topics = op.type === 'update' && Array.isArray(op.topics)
            ? op.topics : s1TopicsToArray(effectivePushTopics());
          const res = await postPush({
            action: op.type === 'subscribe' ? 'subscribe' : 'update',
            subscription: sub.toJSON(), favorites: favorites, topics: topics,
            lang: s1StoreGet('uv_lang') || 'ja',
          });
          if (!res || !res.ok) throw new Error('server');
          /* 再購読が確定したendpointの古い解除保留はここで無効化する
             （保留リストへの反映は末尾のaddedDuring判定と競合しないよう
             直接ストレージを書き換えず、remaining側でも除外する） */
          for (let i = remaining.length - 1; i >= 0; i--) {
            if (remaining[i].type === 'unsubscribe' && remaining[i].endpoint === sub.endpoint) {
              remaining.splice(i, 1);
            }
          }
          clearPendingUnsubscribe(sub.endpoint);
        }
      } catch (e) {
        remaining.push(op);
      }
    }
  } finally {
    pendingPushRunning = false;
  }
  const keyOf = p => p.type + '|' + (p.endpoint || '') + '|' + (p.ts || 0);
  const originalKeys = new Set(list.map(keyOf));
  const addedDuring = loadPendingPush().filter(p => !originalKeys.has(keyOf(p)));
  savePendingPush(remaining.concat(addedDuring));
  if (document.getElementById('push-box')) updatePushBox();
  const total = remaining.length + addedDuring.length;
  return { ok: total === 0, remaining: total };
}

/* ---------- フォローボタン ---------- */
function followBtnHtml(creatorId, small) {
  const on = isFavCreator(creatorId);
  return '<button type="button" class="s1-follow-btn pressable' + (small ? ' s1-follow-btn-small' : '') +
    (on ? ' on' : '') + '" data-favc="' + esc(creatorId) + '" aria-pressed="' + (on ? 'true' : 'false') +
    '" data-s1="' + (on ? 'following' : 'follow') + '">' + esc(s1t(on ? 'following' : 'follow')) + '</button>';
}
/* 表示中の全フォローボタン（クリエイター詳細・一覧・動画詳細）の状態と言語をそろえる */
function s1SyncFollowButtons(onlyId) {
  document.querySelectorAll('[data-favc]').forEach(btn => {
    const id = btn.dataset.favc;
    if (!id || (onlyId && id !== onlyId)) return;
    const on = isFavCreator(id);
    if (btn.classList.contains('s1-follow-btn')) {
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.dataset.s1 = on ? 'following' : 'follow';
      btn.textContent = s1t(on ? 'following' : 'follow');
    } else if (btn.classList.contains('creator-favc')) {
      btn.dataset.s1 = on ? 'following' : 'follow';
      btn.textContent = s1t(on ? 'following' : 'follow');
    }
  });
}

/* ---------- 確認ダイアログ（削除UI用） ---------- */
function s1Confirm(bodyKey) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 's1-modal-ov';
    ov.innerHTML = '<div class="s1-modal" role="alertdialog" aria-modal="true">' +
      '<p class="s1-modal-body"></p>' +
      '<div class="s1-modal-btns">' +
      '<button type="button" class="btn btn-ghost pressable" data-s1-cancel></button>' +
      '<button type="button" class="btn s1-btn-danger pressable" data-s1-ok></button>' +
      '</div></div>';
    ov.querySelector('.s1-modal-body').textContent = s1t(bodyKey);
    ov.querySelector('[data-s1-cancel]').textContent = s1t('cancel');
    ov.querySelector('[data-s1-ok]').textContent = s1t('deleteBtn');
    document.body.appendChild(ov);
    const done = val => {
      document.removeEventListener('keydown', onKey, true);
      ov.remove();
      resolve(val);
    };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('click', e => { if (e.target === ov) done(false); });
    ov.querySelector('[data-s1-cancel]').addEventListener('click', () => done(false));
    ov.querySelector('[data-s1-ok]').addEventListener('click', () => done(true));
    ov.querySelector('[data-s1-cancel]').focus();
  });
}

/* ---------- 第1段階CSS（style.cssは触らずapp.jsから注入） ---------- */
function s1InjectStyle() {
  if (document.getElementById('s1-style')) return;
  const style = document.createElement('style');
  style.id = 's1-style';
  style.textContent = [
    '.tab{position:relative}',
    '.s1-tab-badge{position:absolute;top:2px;right:calc(50% - 24px);background:#ff2d55;color:#fff;font-size:10px;font-weight:700;line-height:1;border-radius:999px;padding:2px 5px;min-width:16px;text-align:center;z-index:2}',
    '.s1-follow-btn{flex:none;min-height:44px;min-width:44px;padding:0 14px;border-radius:999px;border:1px solid var(--accent);color:var(--accent);font-weight:700;font-size:0.82rem;background:transparent;white-space:nowrap}',
    '.s1-follow-btn.on{background:var(--accent-soft);color:var(--text);border-color:var(--border)}',
    '.s1-follow-btn-small{padding:0 10px;font-size:0.76rem}',
    '.s1-creator-row{display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--border);max-width:100%}',
    '.s1-creator-row .creator-row{flex:1;min-width:0;border-bottom:0}',
    '.s1-creator-row .creator-info{overflow-wrap:anywhere}',
    '#detail-creator-name{overflow-wrap:anywhere}',
    '#detail-follow-btn{flex:none}',
    '.s1-note{color:var(--muted);font-size:0.82rem;line-height:1.7;margin:0.4rem 0 0.8rem}',
    '.s1-compact{color:var(--muted);font-size:0.85rem;margin:0.6rem 0}',
    '.s1-more-row{text-align:center;margin:0.8rem 0 0.4rem}',
    '.s1-topic-row{display:flex;align-items:center;gap:10px;padding:0.65rem 0;border-top:1px solid var(--border);text-align:left;max-width:100%}',
    '.s1-topic-text{flex:1;min-width:0}',
    '.s1-topic-name{font-weight:700;font-size:0.92rem}',
    '.s1-topic-desc{color:var(--muted);font-size:0.78rem;line-height:1.6}',
    '.s1-switch{flex:none;position:relative;width:52px;height:44px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}',
    '.s1-switch input{position:absolute;opacity:0;width:44px;height:44px;margin:0;cursor:pointer}',
    '.s1-switch-track{width:48px;height:28px;border-radius:999px;background:var(--surface-3);border:1px solid var(--border);position:relative;transition:background-color 0.15s ease;pointer-events:none}',
    '.s1-switch-track::after{content:"";position:absolute;top:2px;left:2px;width:22px;height:22px;border-radius:50%;background:#fff;transition:left 0.15s ease}',
    '.s1-switch input:checked + .s1-switch-track{background:var(--accent)}',
    '.s1-switch input:checked + .s1-switch-track::after{left:22px}',
    '.s1-switch input:disabled + .s1-switch-track{opacity:0.4}',
    '.s1-switch input:focus-visible + .s1-switch-track{outline:2px solid var(--accent);outline-offset:2px}',
    '.s1-pending{border:1px solid var(--accent);border-radius:12px;padding:0.7rem 0.8rem;margin-top:0.8rem;text-align:left;font-size:0.82rem;line-height:1.6}',
    '.s1-pending .btn{margin-top:0.5rem}',
    '.s1-del-list{display:flex;flex-direction:column;gap:0.55rem;margin-top:0.6rem}',
    '.s1-del-btn{width:100%;min-height:48px;text-align:left;justify-content:flex-start}',
    '.s1-btn-danger{background:#b00020;color:#fff}',
    '.s1-modal-ov{position:fixed;inset:0;background:rgba(0,0,0,0.7);z-index:10000;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box}',
    '.s1-modal{background:var(--surface-2);border:1px solid var(--border);border-radius:16px;padding:1.1rem;max-width:420px;width:100%;box-sizing:border-box}',
    '.s1-modal-body{margin:0;line-height:1.7;font-size:0.92rem}',
    '.s1-modal-btns{display:flex;gap:0.6rem;margin-top:1rem}',
    '.s1-modal-btns .btn{flex:1;min-height:48px}',
    '.s1-sync{margin-top:1.6rem;text-align:center}',
    '.s1-sync-btn{color:var(--muted);font-size:0.85rem;min-height:44px;padding:0 12px;text-decoration:underline;text-underline-offset:3px}',
    '.s1-sync-desc{color:var(--muted);font-size:0.82rem;line-height:1.7;text-align:left;margin-top:0.4rem}',
  ].join('\n');
  document.head.appendChild(style);
}

/* 動画詳細のクリエイター名横にフォローボタンを置く（index.htmlは触らない） */
function s1InjectDetailFollowBtn() {
  if (document.getElementById('detail-follow-btn')) return;
  const row = document.querySelector('.detail-creator-row');
  const favBtn = document.getElementById('detail-fav');
  if (!row) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'detail-follow-btn';
  btn.className = 's1-follow-btn pressable';
  btn.hidden = true;
  if (favBtn && favBtn.parentNode === row) row.insertBefore(btn, favBtn);
  else row.appendChild(btn);
}
function s1UpdateDetailFollowBtn(creatorId) {
  const btn = document.getElementById('detail-follow-btn');
  if (!btn) return;
  if (!creatorId) { btn.hidden = true; btn.removeAttribute('data-favc'); return; }
  btn.hidden = false;
  btn.dataset.favc = creatorId;
  s1SyncFollowButtons(creatorId);
}

function s1Init() {
  s1InjectStyle();
  s1InjectDetailFollowBtn();
  document.addEventListener('change', e => {
    if (e.target && e.target.classList && e.target.classList.contains('lang-select')) {
      setTimeout(s1RefreshTexts, 0);
    }
  });
  window.addEventListener('online', () => { processPendingPush(); });
  /* スクリプト全体の評価後に実行する（後方宣言の変数に触れるため） */
  setTimeout(() => {
    updateFollowBadge();
    processPendingPush();
  }, 0);
}
s1Init();


/* ---------- フォロー・視聴履歴・再訪チェック（端末内のみ） ---------- */
const FAVC_KEY = 'uravid_fav_creators';
let favCreators = [];
try { favCreators = JSON.parse(localStorage.getItem(FAVC_KEY) || '[]'); } catch (e) { favCreators = []; }
if (!Array.isArray(favCreators)) favCreators = [];
function isFavCreator(id) { return favCreators.includes(id); }
function toggleFavCreator(id) {
  const now = !isFavCreator(id);
  if (now) {
    favCreators.unshift(id);
    /* フォロー登録時は現在最大番号で初期化し、過去分を新着にしない。
       データ未読込時は記録を作らず、読込後の初期化に任せる。 */
    if (state.loaded) {
      s1InitSeenFor(followSeen, id, s1MaxNumByCreator().get(id) || 0);
      saveFollowSeen();
    } else {
      delete followSeen[id];
    }
    if (typeof trackHit === 'function') trackHit('follow', '');
  } else {
    favCreators = favCreators.filter(x => x !== id);
    /* フォロー解除時は既読情報を削除する（再フォロー時は現在最大番号で初期化） */
    delete followSeen[id];
    saveFollowSeen();
  }
  try { localStorage.setItem(FAVC_KEY, JSON.stringify(favCreators)); } catch (e) {}
  syncPushFavorites();
  updateFollowBadge();
  return now;
}

/* ---------- Web Push通知（全体新着／フォロー新着／お知らせ） ---------- */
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
/* 購読開始。topicsは利用者が選んだ種別（全体新着・お知らせは既定OFFで明示選択のみ）。
   サーバー登録に失敗したら保留に残し、次回訪問時に再送する。 */
async function enablePush(topics) {
  const chosen = s1NormalizeTopics(topics) || { ...S1_TOPICS_DEFAULT };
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
  savePushTopics(chosen);
  try {
    const res = await postPush({
      action: 'subscribe', subscription: sub.toJSON(), favorites: favCreators,
      topics: s1TopicsToArray(chosen), lang: s1StoreGet('uv_lang') || 'ja',
    });
    if (!res || !res.ok) throw new Error('server');
  } catch (e) {
    addPendingPush({ type: 'subscribe', endpoint: sub.endpoint });
    throw e;
  }
  clearPendingPush(['subscribe', 'update']);
  clearPendingUnsubscribe(sub.endpoint);
}
/* 購読解除＋サーバー側レコード削除。
   サーバー削除に失敗したらendpointを保留に残し次回訪問時に再送する
   （ブラウザ側の購読はその場で解除するので通知は止まる）。
   戻り値: {pending: サーバー削除が保留中か} */
async function disablePush() {
  const sub = await currentPushSub().catch(() => null);
  if (!sub) {
    /* ブラウザ側に購読が無くても、保留中の解除があれば再送を試みる */
    const r = await processPendingPush();
    return { pending: r.remaining > 0 };
  }
  const endpoint = sub.endpoint;
  let pending = false;
  try {
    const res = await postPush({ action: 'unsubscribe', endpoint: endpoint });
    if (!res || !res.ok) throw new Error('server');
    clearPendingPush(['subscribe', 'update']);
  } catch (e) {
    addPendingPush({ type: 'unsubscribe', endpoint: endpoint });
    pending = true;
  }
  await sub.unsubscribe().catch(() => {});
  refreshPendingNotice();
  return { pending: pending };
}
/* フォロー一覧・種別設定をサーバーへ同期。失敗時は保留に残して次回再送する。 */
function syncPushFavorites() {
  if (!pushSupported()) return Promise.resolve({ ok: true, skipped: true });
  return currentPushSub().then(async sub => {
    if (!sub) return { ok: true, skipped: true };
    const payload = {
      action: 'update', subscription: sub.toJSON(), favorites: favCreators.slice(),
      topics: s1TopicsToArray(effectivePushTopics()), lang: s1StoreGet('uv_lang') || 'ja',
    };
    try {
      const res = await postPush(payload);
      if (!res || !res.ok) throw new Error('server');
      clearPendingPush(['update']);
      clearPendingUnsubscribe(sub.endpoint);
      return { ok: true };
    } catch (e) {
      addPendingPush({ type: 'update', endpoint: sub.endpoint, favorites: payload.favorites, topics: payload.topics });
      showToast(s1t('pendingToast'), true);
      return { ok: false, pending: true };
    }
  }).catch(() => ({ ok: false, pending: loadPendingPush().length > 0 }));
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
  // 2026-12-19 軽量化: 最新200本の videos-head.json を先に読み込んで描画し、
  // 全件 videos.json は初回描画後に背景取得して差し替える。検索・タグ・
  // 人気・おすすめ等は全件到着後に完全になる（到着前はhead範囲で動作）。
  // head取得に失敗した場合は従来どおり全件一括読み込みにフォールバックする。
  const bust = Math.floor(Date.now()/300000);
  let creators = null;
  let head = null;
  try {
    [creators, head] = await Promise.all([
      fetch('data/creators.json?v=' + bust).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      fetch('data/videos-head.json?v=' + bust).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      sleep(550),
    ]);
    if (!head || !Array.isArray(head.videos) || !head.videos.length) head = null;
  } catch (e) { head = null; }
  if (!head) {
    const [c2, videos] = await Promise.all([
      creators ? Promise.resolve(creators)
        : fetch('data/creators.json?v=' + bust).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      fetch('data/videos.json?v=' + bust).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    ]);
    creators = c2;
    state.creators = creators;
    state.videos = videos;
    state.fullLoaded = true;
    fetch('data/completion.json', { cache: 'no-cache' }).then(r => r.json()).then(j => { state.completion = j || {}; }).catch(() => { state.completion = {}; });
    fetch('data/search-aliases.json', { cache: 'no-cache' }).then(r => r.json()).then(j => { state.aliases = j || {}; if (currentViewName === 'search') route(); }).catch(() => { state.aliases = {}; });
    state.loaded = true;
    ensureFollowSeenInit();
    updateFollowBadge();
    processPendingPush();
    countUp($('#stat-videos'), videos.length);
    countUp($('#stat-creators'), creators.length);
    return;
  }
  state.creators = creators;
  state.videos = head.videos;
  state.fullLoaded = false;
  fetch('data/completion.json', { cache: 'no-cache' }).then(r => r.json()).then(j => { state.completion = j || {}; }).catch(() => { state.completion = {}; });
  fetch('data/search-aliases.json', { cache: 'no-cache' }).then(r => r.json()).then(j => { state.aliases = j || {}; if (currentViewName === 'search') route(); }).catch(() => { state.aliases = {}; });
  state.loaded = true;
  ensureFollowSeenInit();
  updateFollowBadge();
  processPendingPush();
  countUp($('#stat-videos'), head.total || head.videos.length);
  countUp($('#stat-creators'), creators.length);
  // 全件を背景取得。失敗してもhead表示のまま使える（次回訪問で再試行）。
  fetch('data/videos.json?v=' + bust).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(videos => {
      if (!Array.isArray(videos) || videos.length < state.videos.length) return;
      state.videos = videos;
      state.fullLoaded = true;
      newSinceCount = -1;
      updateFollowBadge();
      countUp($('#stat-videos'), videos.length);
      // 詳細シート表示中は描画を邪魔しない（stateは差し替え済みなので
      // 閉じた後の遷移・検索・おすすめは全件で動く）。それ以外は
      // スクロール位置を保って現在ビューを全件で再描画する。
      // headに無い動画への直接リンク（#/video/<id>）もここで開ける。
      if (!currentDetailId) {
        const y = window.scrollY;
        route();
        window.scrollTo(0, y);
      }
    })
    .catch(() => {});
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
/* 急上昇スコア: 直近の伸びを近似する。累計再生数そのものではなく、
   (再生数 + いいね×10) を投稿からの日数で割った「1日あたりの伸び」。
   古い動画ほど分母が大きくなるため、累計人気とは順位が変わる。 */
function trendingScore(v, now) {
  const ageDays = Math.max(1, ((now || Date.now()) - new Date(v.postedAt).getTime()) / 864e5);
  return ((v.views || 0) + (v.likes || 0) * 10) / ageDays;
}
function sortVideos(list, mode) {
  const arr = [...list];
  if (mode === 'new') arr.sort((a, b) => new Date(b.postedAt) - new Date(a.postedAt));
  else if (mode === 'likes') arr.sort((a, b) => (b.likes || 0) - (a.likes || 0));
  else if (mode === 'trending') { const now = Date.now(); arr.sort((a, b) => trendingScore(b, now) - trendingScore(a, now)); }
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
  return '<div class="sortbar">' + btn('popular', '人気順') + btn('trending', '急上昇') + btn('new', '新着順') +
    (excludeLikes ? '' : btn('likes', 'いいね順')) + '</div>';
}

/* ---------- カード描画 ---------- */
const HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.7C6.4 17 3 13.9 3 10.2 3 7.2 5.2 5 8 5c1.7 0 3.2.8 4 2.1C12.8 5.8 14.3 5 16 5c2.8 0 5 2.2 5 5.2 0 3.7-3.4 6.8-9 10.5z"/></svg>';
const SHARE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 5.2V3.4L21.7 12 13 20.6v-3.8c-4.6 0-7.8 1.7-10 4.6.6-5.8 3.5-10.7 10-12.2z"/></svg>';
const PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';

const STAT_HEART_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 20.7C6.4 17 3 13.9 3 10.2 3 7.2 5.2 5 8 5c1.7 0 3.2.8 4 2.1C12.8 5.8 14.3 5 16 5c2.8 0 5 2.2 5 5.2 0 3.7-3.4 6.8-9 10.5z"/></svg>';
const STAT_EYE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/></svg>';

const LINK_BADGES = { own: '本編へ', post: '同じ人の販売ページ', profile: 'myfansトップ' };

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
          (LINK_BADGES[v.linkType] ? '<span class="link-badge link-badge-' + esc(v.linkType) + '">' + LINK_BADGES[v.linkType] + '</span>' : '') +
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
/* FANZA独立PR枠（2027-01-02本人承認）: トップに1枠だけ、動画一覧に混ぜない */
function fanzaTopSlotHtml() {
  if (!fanzaCache || !fanzaCache.length) return '';
  const it = fanzaCache[0];
  return '<section class="fanza-top-slot" style="margin:18px 0;padding:14px;border:1px solid rgba(255,46,99,.45);border-radius:16px;max-width:100%;box-sizing:border-box">' +
    '<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px"><span style="background:#ff2e63;color:#fff;font-size:12px;font-weight:bold;padding:2px 8px;border-radius:999px">PR</span>' +
    '<h2 class="section-title" style="margin:0">FANZAおすすめ作品</h2></div>' +
    '<a href="' + esc(it.url) + '" target="_blank" rel="nofollow noopener sponsored" data-fanza-grid="1" data-fanza-top-slot="1" style="display:block;text-decoration:none;color:inherit">' +
    '<img loading="lazy" src="' + esc('fimg.php?u=' + encodeURIComponent(it.image)) + '" alt="" style="width:100%;max-width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:12px;display:block">' +
    '<p style="margin:10px 0 4px;font-weight:bold;line-height:1.4">' + esc(it.title) + '</p>' +
    (it.price ? '<p style="margin:0 0 10px;opacity:.85">¥' + Number(it.price).toLocaleString('ja-JP') + '〜</p>' : '') +
    '<span style="display:block;text-align:center;padding:14px;border-radius:999px;background:linear-gradient(90deg,#ff2e63,#c026d3);color:#fff;font-weight:bold">FANZAで続きを見る（PR）</span></a></section>';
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
let s1GridMarkCreatorId = null; /* クリエイターページ表示中のみ、そのクリエイターID */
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
  /* クリエイターページで追加描画したバッチ分だけ既読化する */
  if (s1GridMarkCreatorId && currentViewName === 'creator') {
    markBatchRead(next.filter(v => v.creatorId === s1GridMarkCreatorId));
  }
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
  const trendNow = Date.now();
  const trending = state.videos
    .filter(v => v.id !== 'v1968' && v.id !== 'v1985') // 要確認2件は判断まで宣伝面に出さない
    .filter(v => trendNow - new Date(v.postedAt).getTime() <= 14 * 864e5)
    .sort((a, b) => trendingScore(b, trendNow) - trendingScore(a, trendNow))
    .slice(0, 10);
  const trendingHtml = trending.length
    ? '<div class="hrow-head hrow-second"><h2 class="section-title">急上昇</h2><a class="hrow-more pressable" href="#/popular">すべて見る</a></div>' +
      '<p class="trend-note">直近14日投稿を、1日あたりの再生・いいねの伸び順に表示</p>' +
      '<div class="hrow-track">' + trending.map(v => videoCard(v, null, 'h')).join('') + '</div>'
    : '';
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
    '<a class="gacha-entry pressable" href="#/gacha"><span class="gacha-entry-title">ガチャを回す</span><span class="gacha-entry-sub">ランダムに1本出ます。サンプル視聴できます</span></a>' +
    '<div class="hrow-head"><h2 class="section-title">人気の動画</h2><a class="hrow-more pressable" href="#/popular">すべて見る</a></div>' +
    '<div class="hrow-track">' + popular.map(v => videoCard(v, null, 'h')).join('') + '</div>' +
    trendingHtml +
    '<div class="hrow-head hrow-second"><h2 class="section-title">人気クリエイター</h2><a class="hrow-more pressable" href="#/creators">すべて見る</a></div>' +
    '<div class="crow-track">' + crowHtml + '</div>' +
    top3Html +
    todayHtml +
    fanzaTopSlotHtml() +
    '<h2 class="section-title hrow-second">新着フィード</h2>' +
    '<div style="display:flex;gap:10px;overflow-x:auto;padding-bottom:6px">' + sorted.slice(0, 10).map(v => { const cc = creatorById(v.creatorId) || {}; return '<article class="card card-plain" data-video-id="' + esc(v.id) + '" style="flex:0 0 72%;max-width:320px"><div style="display:flex;gap:8px;align-items:center;padding:8px"><img class="avatar-sm" src="' + esc(cc.avatar || '') + '" alt=""><b>' + esc(cc.name || '') + '</b><span class="small">' + fmtRelative(v.postedAt) + '</span></div><div class="card-thumb-wrap" ><img class="card-thumb" loading="lazy" src="' + esc(v.thumb) + '" alt=""></div><div class="card-body"><h3 class="card-title">' + esc(v.title) + '</h3><div class="card-stats-line"><span class="csl-views">' + fmtViews(v.views) + '回再生</span></div></div></article>'; }).join('') + '</div>' +
    '<h2 class="section-title hrow-second">新着</h2>' +
    gridHtml(sorted, false, 'new')
  );
}


/* ---------- ガチャ（2026-12-20、サンプル視聴付き） ---------- */
let gachaCurrentId = null;
let gachaRolls = 0;
let gachaRolling = false;
function gachaMachineHtml() {
  // ガチャマシン本体（外部画像なしのSVG）。カプセルは演出時に .gacha-capsule へ表示
  const caps = [[92,62,'#ff2d55'],[128,48,'#8a3ffc'],[162,64,'#c81d78'],[110,86,'#ff5a7a'],[146,88,'#a86bff'],[78,92,'#c81d78'],[180,94,'#ff2d55'],[128,104,'#8a3ffc']]
    .map(c => '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="17" fill="' + c[2] + '" opacity=".9"/><path d="M' + (c[0]-17) + ' ' + c[1] + 'h34" stroke="rgba(255,255,255,.75)" stroke-width="3"/>').join('');
  return '<div class="gacha-machine" id="gacha-machine" aria-hidden="true">' +
    '<svg viewBox="0 0 256 252" role="img" aria-label="ガチャマシン">' +
      '<defs><linearGradient id="gachaBodyGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff2d55"/><stop offset=".55" stop-color="#c81d78"/><stop offset="1" stop-color="#8a3ffc"/></linearGradient></defs>' +
      '<circle cx="128" cy="82" r="72" fill="var(--surface-2)" stroke="var(--border)" stroke-width="4"/>' + caps +
      '<path d="M62 140h132l14 88a10 10 0 0 1-10 12H58a10 10 0 0 1-10-12z" fill="url(#gachaBodyGrad)"/>' +
      '<rect x="92" y="154" width="72" height="34" rx="8" fill="rgba(5,5,8,.45)"/>' +
      '<g class="gacha-knob"><circle cx="128" cy="171" r="13" fill="#fff"/><rect x="124" y="158" width="8" height="26" rx="4" fill="var(--accent)"/></g>' +
      '<rect x="98" y="202" width="60" height="26" rx="7" fill="rgba(5,5,8,.5)"/>' +
    '</svg>' +
    '<div class="gacha-capsule" id="gacha-capsule" hidden><span class="gacha-capsule-top"></span><span class="gacha-capsule-bottom"></span><span class="gacha-capsule-glow"></span></div>' +
  '</div>';
}
function gachaPool() {
  // 要確認2件は判断までガチャ母集団に出さない
  return state.videos.filter(v => v.id !== 'v1968' && v.id !== 'v1985' && v.watchUrl);
}
function gachaRarity(v, pool) {
  // レアリティは再生数の順位で決まる表示上の演出。抽選自体は全動画均等
  const sorted = [...pool].sort((a, b) => (b.views || 0) - (a.views || 0));
  const rank = sorted.findIndex(x => x.id === v.id);
  const pct = pool.length ? (rank + 1) / pool.length : 1;
  if (pct <= 0.05) return { stars: '★★★', label: '再生数上位5%', tier: 3 };
  if (pct <= 0.20) return { stars: '★★', label: '再生数上位20%', tier: 2 };
  return { stars: '★', label: '', tier: 1 };
}
function gachaResultHtml(v, pool) {
  const c = creatorById(v.creatorId) || { name: '', avatar: '', id: '' };
  const r = gachaRarity(v, pool);
  const badge = LINK_BADGES[v.linkType]
    ? '<span class="link-badge link-badge-' + esc(v.linkType) + '">' + LINK_BADGES[v.linkType] + '</span>' : '';
  const media = v.videoUrl
    ? '<video class="gacha-video" data-vid="' + esc(v.id) + '" controls playsinline preload="metadata" referrerpolicy="no-referrer" poster="' + esc(v.thumb) + '" src="' + esc(v.videoUrl) + '"></video>' +
      '<p class="gacha-play-note" hidden>動画を読み込めませんでした。下のボタンからmyfansで確認できます。</p>'
    : '<img class="gacha-video" src="' + esc(v.thumb) + '" alt="' + esc(v.title) + '">';
  return '<div class="gacha-card gacha-card-r' + r.tier + '">' +
    '<p class="gacha-rarity gacha-rarity-r' + r.tier + '">' + r.stars + (r.label ? ' <span>' + r.label + '</span>' : '') + '</p>' +
    media +
    '<h2 class="gacha-title">' + esc(v.title) + '</h2>' +
    '<p class="gacha-meta">' +
      '<a class="gacha-creator" href="#/creator/' + esc(c.id) + '">' + esc(c.name) + '</a>' +
      '<span>' + fmtViews(v.views) + '回再生</span>' + badge +
    '</p>' +
    '<a class="btn btn-primary btn-wide pressable" data-vid="' + esc(v.id) + '" href="' + esc(v.watchUrl) + '" target="_blank" rel="noopener sponsored">myfansで続きを見る</a>' +
    '<p class="gacha-pr">PR：外部サイト myfans の販売ページへ移動します</p>' +
    '<div class="gacha-actions">' +
      '<button type="button" class="btn btn-ghost pressable" data-gacha-roll>もう1回回す</button>' +
      '<button type="button" class="btn btn-ghost pressable" data-cshare="' + esc(v.id) + '">Xでシェア</button>' +
    '</div>' +
  '</div>';
}
function gachaAttachFallback() {
  const vid = view.querySelector('.gacha-video[data-vid]');
  if (!vid || vid.tagName !== 'VIDEO') return;
  const v = state.videos.find(x => x.id === vid.dataset.vid);
  let fellBack = false;
  vid.onerror = () => {
    if (!fellBack && v && v.previewUrl && vid.src.indexOf(v.previewUrl) === -1) { fellBack = true; vid.src = v.previewUrl; return; }
    const n = view.querySelector('.gacha-play-note'); if (n) n.hidden = false;
  };
}
function renderGacha() {
  rerenderCurrent = null;
  if (!state.loaded) { setView('<h1 class="page-title blur-in">ガチャ</h1><p class="page-sub">読み込み中です</p>' + skeletonCards(2)); return; }
  const pool = gachaPool();
  const current = gachaCurrentId ? pool.find(v => v.id === gachaCurrentId) : null;
  setView(
    '<h1 class="page-title blur-in">ガチャ</h1>' +
    '<p class="page-sub">全' + pool.length.toLocaleString() + '本からランダムに1本出ます。抽選は全動画均等で、★は再生数の順位表示です（★★★=上位5%、★★=上位20%）</p>' +
    gachaMachineHtml() +
    '<div id="gacha-result">' +
      (current ? gachaResultHtml(current, pool)
        : '<button type="button" class="btn btn-primary gacha-roll-btn pressable" data-gacha-roll>ガチャを回す</button>') +
    '</div>' +
    (gachaRolls ? '<p class="gacha-count">この訪問で' + gachaRolls + '回回しました</p>' : '')
  );
  gachaAttachFallback();
}
function rollGacha() {
  if (gachaRolling) return;
  const pool = gachaPool();
  if (!pool.length) return;
  let v = pool[Math.floor(Math.random() * pool.length)];
  if (pool.length > 1 && v.id === gachaCurrentId) {
    v = pool[Math.floor(Math.random() * pool.length)]; // 直前と同じ1本の連続を避ける（1回だけ引き直し）
  }
  const box = $('#gacha-result');
  if (!box) { gachaCurrentId = v.id; gachaRolls += 1; renderGacha(); return; }
  const tier = gachaRarity(v, pool).tier;
  const finish = () => {
    gachaCurrentId = v.id;
    gachaRolls += 1;
    gachaRolling = false;
    if (!box.isConnected) { if (currentViewName === 'gacha') renderGacha(); return; }
    box.innerHTML = gachaResultHtml(v, pool);
    gachaAttachFallback();
    let count = view.querySelector('.gacha-count');
    if (!count) { count = document.createElement('p'); count.className = 'gacha-count'; box.after(count); }
    count.textContent = 'この訪問で' + gachaRolls + '回回しました';
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const machine = $('#gacha-machine');
  const capsule = $('#gacha-capsule');
  if (reduced || !machine || !capsule) { finish(); return; }
  // カプセルが出て開く演出（約0.95秒）。★★★は金色＋発光、★★はピンク、★は青
  gachaRolling = true;
  view.querySelectorAll('[data-gacha-roll]').forEach(b => { b.disabled = true; });
  capsule.className = 'gacha-capsule gacha-capsule-r' + tier;
  capsule.hidden = false;
  machine.classList.remove('gacha-machine-rolling');
  void machine.offsetWidth; // アニメーション再始動
  machine.classList.add('gacha-machine-rolling');
  setTimeout(() => { capsule.hidden = true; machine.classList.remove('gacha-machine-rolling'); finish(); }, 950);
}
view.addEventListener('click', e => {
  if (e.target.closest('[data-gacha-roll]')) rollGacha();
});

let popMode = 'popular';
function renderPopular() {
  if (!state.loaded) { rerenderCurrent = null; setView('<h1 class="page-title blur-in">人気動画</h1><p class="page-sub">再生数が多い順に表示しています</p>' + skeletonCards(8)); return; }
  const draw = () => {
    const base = popMode === 'trending'
      ? state.videos.filter(v => v.id !== 'v1968' && v.id !== 'v1985' && Date.now() - new Date(v.postedAt).getTime() <= 14 * 864e5)
      : state.videos;
    const sorted = sortVideos(base, popMode);
    const sub = popMode === 'trending'
      ? '直近14日投稿を、1日あたりの再生・いいねの伸び順に表示しています（累計人気とは別）'
      : popMode === 'new' ? '最新の投稿から表示しています' : '再生数が多い順に表示しています';
    const btn = (mode, label) => '<button type="button" class="sort-btn pressable' + (popMode === mode ? ' active' : '') + '" data-popmode="' + mode + '">' + label + '</button>';
    setView('<h1 class="page-title blur-in">' + (popMode === 'trending' ? '急上昇動画' : '人気動画') + '</h1><p class="page-sub">' + sub + '</p>' +
      '<div class="sortbar">' + btn('popular', '人気順') + btn('trending', '急上昇') + btn('new', '新着順') + '</div>' +
      gridHtml(sorted, popMode !== 'new'));
  };
  rerenderCurrent = draw;
  draw();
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
      '<div class="s1-creator-row">' +
      '<a class="creator-row pressable" href="#/creator/' + esc(c.id) + '">' +
        '<img class="creator-avatar" src="' + esc(c.avatar) + '" alt="' + esc(c.name) + '" loading="lazy">' +
        '<span class="creator-info">' +
          '<span class="creator-name">' + esc(c.name) + '</span>' + momentumLabel(creatorMomentum(c.id)) + '<br>' +
          '<span class="creator-handle">' + esc(c.handle) + '</span><br>' + tags +
        '</span>' +
        '<span class="creator-count">' + (c.linkUrl && !s.count ? 'myfansで公開中' : '動画 ' + s.count + '本') + fol + latest + '</span>' +
      '</a>' +
      followBtnHtml(c.id, true) +
      '</div>'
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
      '<button type="button" class="btn btn-ghost creator-favc pressable" data-favc="' + esc(c.id) + '" aria-pressed="' + (isFavCreator(c.id) ? 'true' : 'false') + '" data-s1="' + (isFavCreator(c.id) ? 'following' : 'follow') + '">' + esc(s1t(isFavCreator(c.id) ? 'following' : 'follow')) + '</button>' +
      top5Html +
      (c.linkUrl && !all.length ? '' : sortBarHtml(mode, true) + gridHtml(vids, mode === 'popular', 'plain')) +
      similarHtml
    );
    /* このページで描画したバッチ分（Top5＋グリッド先頭）だけ既読化する。
       追加描画分はappendGridPage側で同じ扱いにする。 */
    s1GridMarkCreatorId = isFavCreator(id) ? id : null;
    if (isFavCreator(id)) {
      markBatchRead([...top5, ...vids.slice(0, GRID_PAGE)]);
    }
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

let tagFilter = { base: '', include: [], exclude: [], mode: 'include' };
function renderTag(tag) {
  if (!state.loaded) { rerenderCurrent = null; setView(skeletonCards(6)); return; }
  if (tagFilter.base !== tag) tagFilter = { base: tag, include: [], exclude: [], mode: 'include' };
  const draw = () => {
    const baseVids = state.videos.filter(v => (v.tags || []).includes(tag));
    const filtered = baseVids.filter(v =>
      tagFilter.include.every(t => (v.tags || []).includes(t)) &&
      !tagFilter.exclude.some(t => (v.tags || []).includes(t)));
    const vids = sortVideos(filtered, sortMode);
    const tc = {};
    baseVids.forEach(v => (v.tags || []).forEach(t => { if (t !== tag) tc[t] = (tc[t] || 0) + 1; }));
    const relTags = Object.keys(tc).sort((a, b) => tc[b] - tc[a]).slice(0, 16);
    const modeBtn = (mode, label) => '<button type="button" class="chip pressable' + (tagFilter.mode === mode ? ' active' : '') + '" data-tfmode="' + mode + '">' + label + '</button>';
    const tagChips = relTags.map(t => {
      const cls = tagFilter.include.includes(t) ? ' active' : tagFilter.exclude.includes(t) ? ' excluded' : '';
      const mark = tagFilter.include.includes(t) ? '＋' : tagFilter.exclude.includes(t) ? '−' : '';
      return '<button type="button" class="chip pressable' + cls + '" data-tftag="' + esc(t) + '">' + mark + '#' + esc(t) + '</button>';
    }).join('');
    const selParts = [];
    if (tagFilter.include.length) selParts.push('追加: ' + tagFilter.include.map(t => '#' + esc(t)).join(' '));
    if (tagFilter.exclude.length) selParts.push('除外: ' + tagFilter.exclude.map(t => '#' + esc(t)).join(' '));
    const filterHtml = relTags.length
      ? '<div class="sfbar tag-and-bar"><div class="sfrow"><span class="sflabel">絞込</span>' + modeBtn('include', 'タグ追加（AND）') + modeBtn('exclude', '除外する') +
        ((tagFilter.include.length || tagFilter.exclude.length) ? '<button type="button" class="chip pressable" data-tfclear="1">クリア</button>' : '') + '</div>' +
        '<div class="sfrow">' + tagChips + '</div>' +
        (selParts.length ? '<p class="trend-note">' + selParts.join(' ／ ') + '（' + filtered.length + '本）</p>' : '<p class="trend-note">チップをタップで絞り込み。除外モードでは選んだタグの動画を外します</p>') + '</div>'
      : '';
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
      filterHtml +
      sortBarHtml() +
      (vids.length ? gridHtml(vids, sortMode === 'popular' || sortMode === 'trending', 'tag')
        : '<div class="empty-box"><p class="empty">条件に合う動画がありません。<br>追加・除外タグを減らしてみてください。</p><button type="button" class="btn btn-primary pressable" data-tfclear="1">条件をクリア</button></div>')
    );
  };
  rerenderCurrent = draw;
  draw();
}

/* ---------- 検索 ---------- */
let sfState = { dur: 'all', period: 'all', tags: [], exclude: [], creator: 'all' };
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
  const exChips = tagList.map(t =>
    '<button type="button" class="chip pressable' + (sfState.exclude.includes(t) ? ' excluded' : '') +
    '" data-sfxtag="' + esc(t) + '">−#' + esc(t) + '</button>').join('');
  const active = sfState.dur !== 'all' || sfState.period !== 'all' || sfState.tags.length || sfState.exclude.length || sfState.creator !== 'all';
  return '<div class="sfbar">' +
    '<div class="sfrow"><span class="sflabel">期間</span>' + chip('period', 'all', 'すべて') + chip('period', 'week', '今週') + chip('period', 'month', '今月') + '</div>' +
    '<div class="sfrow"><span class="sflabel">長さ</span>' + chip('dur', 'all', 'すべて') + chip('dur', 'short', '〜1分') + chip('dur', 'mid', '1〜10分') + chip('dur', 'long', '10分〜') + '</div>' +
    (tagList.length ? '<div class="sfrow"><span class="sflabel">タグ</span>' + tagChips + '</div>' : '') +
    (tagList.length ? '<div class="sfrow"><span class="sflabel">除外</span>' + exChips + '</div>' : '') +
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
    if (sfState.exclude.length && sfState.exclude.some(t => (v.tags || []).includes(t))) return false;
    return true;
  });
}

function renderSearch(q) {
  if (!state.loaded) { rerenderCurrent = null; setView(skeletonCards(6)); return; }
  let needle = (q || '').toLowerCase();
  let aliasNote = '';
  const aliasMap = state.aliases || {};
  const aliasKey = (q || '').trim().toLowerCase();
  const al = aliasMap[q] || aliasMap[(q || '').trim()] || aliasMap[aliasKey] ||
    aliasMap[Object.keys(aliasMap).find(k => k.toLowerCase() === aliasKey)];
  let needles = null;
  if (al && al.value) { needle = String(al.value).toLowerCase(); needles = needle.split('|').map(s => s.trim()).filter(Boolean); aliasNote = '「' + q + '」は「' + needles.join('・') + '」として検索しました'; }
  const draw = () => {
    const hits = state.videos.filter(v => {
      const c = creatorById(v.creatorId) || { name: '', handle: '' };
      const hay = (v.title + ' ' + (v.originalTitle || '') + ' ' + c.name + ' ' + c.handle + ' ' + (v.tags || []).join(' ')).toLowerCase();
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
      (filtered.length ? gridHtml(vids, sortMode === 'popular' || sortMode === 'trending', 'plain')
        : hits.length ? '<div class="empty-box"><p class="empty">条件に合う動画がありません。<br>絞り込み条件を変えてみてください。</p><button type="button" class="btn btn-primary pressable" data-sfclear="1">条件をクリア</button></div>'
        : '<div class="empty-box"><p class="empty">見つかりませんでした。<br>別の言葉で試すか、タグから探してみてください。</p><a class="btn btn-primary pressable" href="#/tags">タグ一覧へ</a></div>')
    );
  };
  rerenderCurrent = draw;
  draw();
}

/* ---------- お気に入り ---------- */
/* フォロー中新着の追加表示用に、未表示の未読を保持する */
let fnewRemaining = [];

function topicRowHtml(topic, labelKey, descKey, checked) {
  return '<div class="s1-topic-row">' +
    '<span class="s1-topic-text">' +
      '<span class="s1-topic-name" data-s1="' + labelKey + '">' + esc(s1t(labelKey)) + '</span><br>' +
      '<span class="s1-topic-desc" data-s1="' + descKey + '">' + esc(s1t(descKey)) + '</span>' +
    '</span>' +
    '<label class="s1-switch">' +
      '<input type="checkbox" data-push-topic="' + topic + '"' + (checked ? ' checked' : '') +
        ' aria-label="' + esc(s1t(labelKey)) + '">' +
      '<span class="s1-switch-track" aria-hidden="true"></span>' +
    '</label>' +
  '</div>';
}

function renderFavorites() {
  rerenderCurrent = null;
  if (!state.loaded) { setView('<h1 class="page-title blur-in">お気に入り</h1>' + skeletonCards(4)); return; }
  ensureFollowSeenInit();

  /* --- フォロー中の新着（最上部、20件ずつ。表示したバッチ分だけ既読化） --- */
  const unread = unreadFollowVideos();
  const unreadBefore = unread.length;
  const fnewBatch = unread.slice(0, FNEW_PAGE);
  fnewRemaining = unread.slice(FNEW_PAGE);
  let fnewHtml;
  if (!favCreators.length) {
    fnewHtml = '<h2 class="section-title" data-s1="followNewTitle">' + esc(s1t('followNewTitle')) + '</h2>' +
      '<p class="s1-compact" data-s1="followNone">' + esc(s1t('followNone')) + '</p>' +
      '<a class="btn btn-ghost pressable" href="#/creators" data-s1="seeCreators">' + esc(s1t('seeCreators')) + '</a>';
  } else if (!unreadBefore) {
    fnewHtml = '<h2 class="section-title" data-s1="followNewTitle">' + esc(s1t('followNewTitle')) + '</h2>' +
      '<p class="s1-compact" data-s1="followNewEmpty">' + esc(s1t('followNewEmpty')) + '</p>';
  } else {
    fnewHtml = '<h2 class="section-title" data-s1="followNewTitle">' + esc(s1t('followNewTitle')) + '</h2>' +
      '<div class="grid" id="fnew-grid">' +
        fnewBatch.map(v => videoCard(v, null, 'plain')).join('') +
      '</div>' +
      (fnewRemaining.length
        ? '<div class="s1-more-row"><button type="button" class="btn btn-ghost pressable" data-fnew-more>' +
          '<span data-s1="showMore">' + esc(s1t('showMore')) + '</span>' +
          '（<span data-s1="remaining" data-s1n="' + fnewRemaining.length + '">' +
            esc(s1t('remaining', fnewRemaining.length)) + '</span>）</button></div>'
        : '');
  }

  /* --- フォロー中クリエイター（バッジは表示バッチ既読化後の残り未読） --- */
  const remainingByCreator = new Map();
  for (const v of fnewRemaining) {
    remainingByCreator.set(v.creatorId, (remainingByCreator.get(v.creatorId) || 0) + 1);
  }
  const fcList = favCreators.map(id => creatorById(id)).filter(Boolean);
  const fcHtml = fcList.length
    ? '<h2 class="section-title" data-s1="followingTitle">' + esc(s1t('followingTitle')) + '</h2><div class="crow-track">' +
      fcList.map(c => {
        const n = remainingByCreator.get(c.id) || 0;
        return '<span class="crow-wrap">' + crowItem(c) +
          (n ? '<span class="new-badge" data-s1="newBadge" data-s1n="' + n + '">' + esc(s1t('newBadge', n)) + '</span>' : '') +
          '</span>';
      }).join('') + '</div>'
    : '';

  /* --- お気に入り動画 --- */
  const vids = favorites
    .map(id => state.videos.find(v => v.id === id))
    .filter(Boolean);
  const favHtml = '<h2 class="section-title" data-s1="favVideosTitle">' + esc(s1t('favVideosTitle')) + '</h2>' +
    (vids.length ? gridHtml(vids, false, 'plain')
      : '<div class="empty-box"><p class="empty">まだお気に入りがありません。<br>気になる動画のハートを押すと、ここに保存されます。</p><a class="btn btn-primary pressable" href="#/popular">人気動画を見にいく</a></div>');

  /* --- 最近見た動画 --- */
  const histVids = watchHistory
    .map(h => state.videos.find(v => v.id === h.id))
    .filter(Boolean)
    .slice(0, 20);
  const histHtml = histVids.length
    ? '<h2 class="section-title" data-s1="histTitle">' + esc(s1t('histTitle')) + '</h2>' + gridHtml(histVids, false, 'plain')
    : '';

  /* --- 通知設定（種別ごとのON/OFF。全体新着・お知らせは既定OFF） --- */
  const topicsUi = loadPushTopics() || { ...S1_TOPICS_DEFAULT };
  const pushHtml =
    '<h2 class="section-title" data-s1="notifTitle">' + esc(s1t('notifTitle')) + '</h2>' +
    '<div class="empty-box" id="push-box">' +
    '<p class="empty" id="push-note" data-s1="notifDesc">' + esc(s1t('notifDesc')) + '</p>' +
    '<div id="push-topics">' +
      topicRowHtml('all', 'topicAll', 'topicAllDesc', topicsUi.all) +
      topicRowHtml('follow', 'followNewTitle', 'topicFollowDesc', topicsUi.follow) +
      topicRowHtml('notice', 'topicNotice', 'topicNoticeDesc', topicsUi.notice) +
    '</div>' +
    '<button type="button" class="btn btn-primary pressable" data-push-toggle data-s1="notifOnBtn">' +
      esc(s1t('notifOnBtn')) + '</button>' +
    '<div class="s1-pending" id="push-pending" hidden>' +
      '<span data-s1="pendingNotice">' + esc(s1t('pendingNotice')) + '</span><br>' +
      '<button type="button" class="btn btn-ghost pressable" data-push-retry data-s1="retryNow">' +
        esc(s1t('retryNow')) + '</button>' +
    '</div>' +
    '</div>';

  /* --- この端末のデータ（削除UI） --- */
  const dataHtml =
    '<h2 class="section-title" data-s1="dataTitle">' + esc(s1t('dataTitle')) + '</h2>' +
    '<p class="s1-note" data-s1="dataDesc">' + esc(s1t('dataDesc')) + '</p>' +
    '<div class="s1-del-list">' +
      '<button type="button" class="btn btn-ghost s1-del-btn pressable" data-localdel="hist" data-s1="delHist">' + esc(s1t('delHist')) + '</button>' +
      '<button type="button" class="btn btn-ghost s1-del-btn pressable" data-localdel="fav" data-s1="delFav">' + esc(s1t('delFav')) + '</button>' +
      '<button type="button" class="btn btn-ghost s1-del-btn pressable" data-localdel="follow" data-s1="delFollow">' + esc(s1t('delFollow')) + '</button>' +
      '<button type="button" class="btn s1-btn-danger s1-del-btn pressable" data-localdel="all" data-s1="delAll">' + esc(s1t('delAll')) + '</button>' +
    '</div>';

  /* --- 同期案内（控えめ。タップで説明＋syncinterest計測） --- */
  const syncHtml =
    '<div class="s1-sync">' +
      '<button type="button" class="s1-sync-btn pressable" data-sync-interest aria-expanded="false" data-s1="syncQ">' +
        esc(s1t('syncQ')) + '</button>' +
      '<p class="s1-sync-desc" id="sync-desc" hidden data-s1="syncDesc">' + esc(s1t('syncDesc')) + '</p>' +
    '</div>';

  setView(
    '<h1 class="page-title blur-in">お気に入り</h1>' +
    '<p class="page-sub">この端末に保存した動画です（' + vids.length + ' 本）</p>' +
    fnewHtml +
    fcHtml +
    favHtml +
    histHtml +
    pushHtml +
    dataHtml +
    syncHtml
  );

  /* 描画したバッチ分だけ既読化する。未表示分（fnewRemaining）は未読のまま残る。 */
  if (fnewBatch.length) markBatchRead(fnewBatch);
  else updateFollowBadge();

  /* 匿名計測（ID類は送らない。未読件数は帯符号のみ） */
  if (unreadBefore > 0 && typeof trackHit === 'function') {
    const band = s1UnreadBand(unreadBefore);
    trackHit('fnewview', '', 0, { n: band }); /* track.php契約: n=未読件数帯 */
  }
  if (histVids.length && typeof trackHit === 'function') trackHit('histview', '');

  refreshPendingNotice();
  updatePushBox();
}

/* 通知設定欄の状態反映（購読有無・種別トグル・保留表示） */
async function updatePushBox() {
  const box = document.getElementById('push-box');
  if (!box) return;
  const btn = box.querySelector('[data-push-toggle]');
  const note = box.querySelector('#push-note');
  const topicsBox = box.querySelector('#push-topics');
  const setToggles = (topics, disabled) => {
    box.querySelectorAll('[data-push-topic]').forEach(input => {
      input.checked = !!topics[input.dataset.pushTopic];
      input.disabled = !!disabled;
    });
  };
  refreshPendingNotice();
  if (!pushSupported()) {
    if (btn) btn.hidden = true;
    if (topicsBox) topicsBox.hidden = true;
    if (note) { note.dataset.s1 = 'notifUnsupported'; note.textContent = s1t('notifUnsupported'); }
    return;
  }
  if (Notification.permission === 'denied') {
    if (btn) btn.hidden = true;
    if (topicsBox) topicsBox.hidden = true;
    if (note) { note.dataset.s1 = 'notifDenied'; note.textContent = s1t('notifDenied'); }
    return;
  }
  if (btn) btn.hidden = false;
  if (topicsBox) topicsBox.hidden = false;
  if (note && note.dataset.s1 !== 'notifDesc') {
    note.dataset.s1 = 'notifDesc';
    note.textContent = s1t('notifDesc');
  }
  try {
    const sub = await currentPushSub();
    if (!document.body.contains(box)) return;
    if (sub && !loadPushTopics()) {
      /* 旧購読者: 種別はフォローのみとみなして保存する（全体・お知らせを勝手に足さない） */
      savePushTopics({ ...S1_TOPICS_LEGACY });
    }
    const topics = loadPushTopics() || { ...S1_TOPICS_DEFAULT };
    setToggles(topics, false);
    if (btn) {
      btn.dataset.s1 = sub ? 'notifOffBtn' : 'notifOnBtn';
      btn.textContent = s1t(sub ? 'notifOffBtn' : 'notifOnBtn');
    }
  } catch (e) { /* 状態取得失敗時は既定表示のまま */ }
}

/* 保存データ削除の実行（確認ダイアログ後）。localdel計測は種別符号のみ。
   「保存データをすべて消す」の対象（2026-12-14 全キー洗い出し）:
     対象: uravid_favorites / uravid_fav_creators / uravid_history /
       uravid_follow_seen / uravid_push_topics / uravid_last_visit /
       uravid_wants（「続きが気になる」登録）/ uv_src（流入元、local+session）
     対象外（理由）:
       uv_lang … 言語設定（表示設定として保持、確認文で明示）
       uravid_age_verified（cookie）… 年齢確認（保持、確認文で明示）
       uravid_pwa_dismissed … ホーム画面追加案内を閉じた印のみ（表示設定、
         確認文で明示）
       uravid_admin（+cookie）… 運営者専用の計測除外印。一般利用者には無く、
         消すと運営アクセスが統計に混ざるため保持
       uravid_push_pending … 通信失敗時の再送キュー。サーバー側購読削除が
         確認できるまで保持し、完了後に自動で消える（消すとサーバー側
         レコードが残ってしまう）。保留中は文案で明示する
       uv_pv / uv_lpv_*（sessionStorage）… セッション内の計測重複防止印
         （'1'のみ）。タブを閉じれば消えるため対象外
       SWの通知ID dedupキャッシュ（Cache API）… 通知IDのハッシュのみ、
         7日で自動掃除。localStorageではないため対象外 */
async function executeLocalDelete(kind) {
  const confirmKey = { hist: 'delHistConfirm', fav: 'delFavConfirm', follow: 'delFollowConfirm', all: 'delAllConfirm' }[kind];
  if (!confirmKey) return;
  if (!(await s1Confirm(confirmKey))) return;

  if (kind === 'hist' || kind === 'all') {
    watchHistory = [];
    s1StoreRemove(HIST_KEY);
  }
  if (kind === 'fav' || kind === 'all') {
    favorites = [];
    s1StoreRemove(FAV_KEY);
  }
  if (kind === 'follow' || kind === 'all') {
    favCreators = [];
    s1StoreRemove(FAVC_KEY);
    followSeen = {};
    s1StoreRemove(SEEN_KEY);
  }
  if (kind === 'all') {
    /* 計測送信より前に流入元を消し、削除操作自体の計測にも残さない */
    prevVisitTs = 0;
    newSinceCount = -1;
    s1StoreRemove('uravid_last_visit');
    s1StoreRemove(TOPICS_KEY);
    s1StoreRemove('uravid_wants');
    s1StoreRemove('uv_src');
    try { sessionStorage.removeItem('uv_src'); } catch (e) { /* noop */ }
    /* メモリ上の流入元コピーも落とし、このセッションの計測に残さない */
    try { uvSrc = { us: '', um: '', uc: '', rf: '' }; } catch (e) { /* noop */ }
    try { window.__uvSrc = null; } catch (e) { /* noop */ }
    if (typeof syncWantBtn === 'function') syncWantBtn();
  }
  if (typeof trackHit === 'function') {
    trackHit('localdel', '', 0, { k: kind }); /* track.php契約: k=hist/fav/follow/all */
  }
  updateFollowBadge();

  if (kind === 'follow') {
    /* Push購読のフォロー一覧を空に更新する（全体新着・お知らせの
       オン／オフ設定は変えない）。通信失敗時は保留に残り再送される。 */
    const r = await syncPushFavorites();
    showToast(r && r.pending ? s1t('pendingToast') : s1t('delFollowDone'), !!(r && r.pending));
  } else if (kind === 'all') {
    const r = await disablePush();
    showToast(r.pending ? s1t('delAllPending') : s1t('delAllDone'), r.pending);
  } else {
    showToast(s1t(kind === 'hist' ? 'delHistDone' : 'delFavDone'));
  }
  renderFavorites();
}


/* ---------- ルーター ---------- */
let currentViewName = 'home';
function route() {
  stopPreview();
  const hash = location.hash.replace(/^#/, '') || '/';
  const parts = hash.split('/').filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
  let name = 'home';
  if (parts[0] === 'popular') name = 'popular';
  else if (parts[0] === 'tags') name = 'tags';
  else if (parts[0] === 'tag' && parts[1]) name = 'tag';
  else if (parts[0] === 'creators') name = 'creators';
  else if (parts[0] === 'creator' && parts[1]) name = 'creator';
  else if (parts[0] === 'favorites') name = 'favorites';
  else if (parts[0] === 'search') name = 'search';
  else if (parts[0] === 'video' && parts[1]) name = 'video';
  else if (parts[0] === 'gacha') name = 'gacha';

  document.querySelectorAll('.tab').forEach(t => {
    const r = t.dataset.route;
    t.classList.toggle('active',
      ((name === 'home' || name === 'video' || name === 'gacha') && r === 'home') ||
      (name === 'popular' && r === 'popular') ||
      ((name === 'tags' || name === 'tag') && r === 'tags') ||
      ((name === 'creators' || name === 'creator') && r === 'creators') ||
      (name === 'favorites' && r === 'favorites'));
  });

  currentViewName = name;
  if (name !== 'creator') s1GridMarkCreatorId = null;
  if (name === 'home') homeShuffle = null;

  if (name === 'gacha') renderGacha();
  else if (name === 'popular') renderPopular();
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
    if (i >= 0) sfState.tags.splice(i, 1); else { sfState.tags.push(t); const j = sfState.exclude.indexOf(t); if (j >= 0) sfState.exclude.splice(j, 1); }
    if (rerenderCurrent) rerenderCurrent();
    return;
  }
  const sfx = e.target.closest('[data-sfxtag]');
  if (sfx) {
    const t = sfx.dataset.sfxtag;
    const i = sfState.exclude.indexOf(t);
    if (i >= 0) sfState.exclude.splice(i, 1);
    else { sfState.exclude.push(t); const j = sfState.tags.indexOf(t); if (j >= 0) sfState.tags.splice(j, 1); }
    if (rerenderCurrent) rerenderCurrent();
    return;
  }
  const tfm = e.target.closest('[data-tfmode]');
  if (tfm) { tagFilter.mode = tfm.dataset.tfmode; if (rerenderCurrent) rerenderCurrent(); return; }
  const tft = e.target.closest('[data-tftag]');
  if (tft) {
    const t = tft.dataset.tftag;
    const list = tagFilter.mode === 'exclude' ? tagFilter.exclude : tagFilter.include;
    const other = tagFilter.mode === 'exclude' ? tagFilter.include : tagFilter.exclude;
    const i = list.indexOf(t);
    if (i >= 0) list.splice(i, 1);
    else { list.push(t); const j = other.indexOf(t); if (j >= 0) other.splice(j, 1); }
    if (rerenderCurrent) rerenderCurrent();
    return;
  }
  if (e.target.closest('[data-tfclear]')) {
    tagFilter.include = []; tagFilter.exclude = [];
    if (rerenderCurrent) rerenderCurrent();
    return;
  }
  const pm = e.target.closest('[data-popmode]');
  if (pm) { popMode = pm.dataset.popmode; if (rerenderCurrent) rerenderCurrent(); return; }
  if (e.target.closest('[data-sfclear]')) {
    sfState = { dur: 'all', period: 'all', tags: [], exclude: [], creator: 'all' };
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
  s1UpdateDetailFollowBtn(c.id);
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
  if (currentDetailId !== v.id) return; // 取得中に別の動画へ移ったら古い結果を描かない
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

/* ad-nex小規模テスト（2026-12-17開始・14日測定、判定2026-12-31）:
   動画詳細を開いた時にだけ、詳細シート下部へ広告タグを1ページ1回だけ注入する。
   トップ・一覧・クリエイターページでは読み込まない。タグのid/type/srcは発行タグのまま改変しない。 */
let adnexLoaded = false;
function loadAdnexOnce() {
  if (adnexLoaded) return;
  const wrap = document.getElementById('detail-adnex-wrap');
  const slot = document.getElementById('detail-adnex-slot');
  if (!wrap || !slot || document.getElementById('uik3wvbjw8h7')) return;
  adnexLoaded = true;
  wrap.hidden = false;
  /* ad-nexタグはdocumentのscrollで表示判定するため、詳細シート内スクロールを
     windowのscrollイベントとして通知する（タグ自体は改変しない） */
  const sheet = document.querySelector('.detail-sheet');
  let adnexScrollTimer = null;
  const notifyAdnexScroll = () => {
    window.dispatchEvent(new Event('scroll'));
    document.dispatchEvent(new Event('scroll'));
  };
  if (sheet) sheet.addEventListener('scroll', notifyAdnexScroll, { passive: true });
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) {
        notifyAdnexScroll();
        let n = 0;
        adnexScrollTimer = setInterval(() => {
          notifyAdnexScroll();
          if (++n >= 10) clearInterval(adnexScrollTimer);
        }, 1000);
        io.disconnect();
      }
    }, { rootMargin: '500px' });
    io.observe(slot);
  }
  const sc = document.createElement('script');
  sc.id = 'uik3wvbjw8h7';
  sc.type = 'text/javascript';
  sc.src = 'https://img.ad-nex.com/file/universal_tag/mik3wuwcoeif/uik3wvbjw8h7.js';
  slot.appendChild(sc);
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
    loadAdnexOnce();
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
  if (fp && fp.dataset.fanzaPlay) { fp.innerHTML = '<iframe src="' + esc(fp.dataset.fanzaPlay) + '" style="width:100%;aspect-ratio:560/360;border:0" allowfullscreen allow="autoplay; fullscreen; encrypted-media; picture-in-picture" referrerpolicy="unsafe-url"></iframe>'; return; }
  const fmBtn = e.target.closest('[data-fanza-movie]');
  if (fmBtn) { const box = fmBtn.nextElementSibling; box.innerHTML = box.innerHTML ? '' : '<iframe src="' + esc(fmBtn.dataset.fanzaMovie) + '" style="width:100%;aspect-ratio:560/360;border:0" allowfullscreen allow="autoplay; fullscreen; encrypted-media; picture-in-picture" referrerpolicy="unsafe-url" loading="lazy"></iframe>'; }
  if (e.target.closest('#detail-fanza a') || e.target.closest('[data-fanza-grid]')) { var fh = e.target.closest('[data-fanza-product-id]'); var fsv = fh ? (fh.dataset.sourceVideoId || '') : ''; var ffp = fh ? (fh.dataset.fanzaProductId || '') : ''; if (typeof trackHit === 'function') trackHit('fanzaclick', fsv, 0, { sv: fsv, fp: ffp }); }
  const pushBtn = e.target.closest('[data-push-toggle]');
  if (pushBtn) {
    pushBtn.disabled = true;
    (async () => {
      const sub = await currentPushSub().catch(() => null);
      if (sub) {
        const r = await disablePush();
        showToast(r.pending ? s1t('pendingToast') : s1t('notifOffDone'), r.pending);
      } else {
        const topics = loadPushTopics() || { ...S1_TOPICS_DEFAULT };
        if (!s1TopicsToArray(topics).length) {
          showToast(s1t('chooseTopic'), true);
          return;
        }
        await enablePush(topics);
        showToast(s1t('notifOnDone'));
      }
    })()
      .catch(() => { showToast(s1t('notifFail'), true); })
      .finally(() => { pushBtn.disabled = false; updatePushBox(); });
    return;
  }
  const retryBtn = e.target.closest('[data-push-retry]');
  if (retryBtn) {
    retryBtn.disabled = true;
    processPendingPush()
      .then(r => { if (r.ok) showToast(s1t('pendingDone')); })
      .finally(() => { retryBtn.disabled = false; updatePushBox(); });
    return;
  }
  const fnewMoreBtn = e.target.closest('[data-fnew-more]');
  if (fnewMoreBtn) {
    const batch = fnewRemaining.splice(0, FNEW_PAGE);
    const grid = document.getElementById('fnew-grid');
    if (grid && batch.length) {
      grid.insertAdjacentHTML('beforeend', batch.map(v => videoCard(v, null, 'plain')).join(''));
    }
    /* 追加描画したバッチ分だけ既読化する */
    markBatchRead(batch);
    if (fnewRemaining.length) {
      const rem = fnewMoreBtn.querySelector('[data-s1="remaining"]');
      if (rem) {
        rem.dataset.s1n = String(fnewRemaining.length);
        rem.textContent = s1t('remaining', fnewRemaining.length);
      }
    } else {
      const row = fnewMoreBtn.closest('.s1-more-row');
      if (row) row.remove();
    }
    return;
  }
  const localDelBtn = e.target.closest('[data-localdel]');
  if (localDelBtn) {
    localDelBtn.disabled = true;
    executeLocalDelete(localDelBtn.dataset.localdel)
      .finally(() => { localDelBtn.disabled = false; });
    return;
  }
  const syncBtn = e.target.closest('[data-sync-interest]');
  if (syncBtn) {
    const desc = document.getElementById('sync-desc');
    const opening = desc && desc.hidden;
    if (desc) desc.hidden = !desc.hidden;
    syncBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
    if (opening && typeof trackHit === 'function') trackHit('syncinterest', '');
    return;
  }
  const favcBtn = e.target.closest('[data-favc]');
  if (favcBtn) {
    const now = toggleFavCreator(favcBtn.dataset.favc);
    showToast(s1t(now ? 'followDone' : 'unfollowDone'));
    s1SyncFollowButtons(favcBtn.dataset.favc);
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
/* 通知種別トグル: 保存し、購読中ならサーバーへ同期する。
   全種別OFFは購読解除＋サーバー削除。通信失敗時は保留に残して次回再送。 */
document.addEventListener('change', async e => {
  const input = e.target.closest ? e.target.closest('[data-push-topic]') : null;
  if (!input) return;
  const topics = loadPushTopics() || { ...S1_TOPICS_DEFAULT };
  topics[input.dataset.pushTopic] = input.checked;
  savePushTopics(topics);
  const sub = await currentPushSub().catch(() => null);
  if (!sub) return; /* 未購読時は選択の保存のみ（購読開始時に反映） */
  if (!s1TopicsToArray(topics).length) {
    const r = await disablePush();
    showToast(r.pending ? s1t('pendingToast') : s1t('notifOffDone'), r.pending);
    updatePushBox();
    return;
  }
  await syncPushFavorites();
  updatePushBox();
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
      .catch(() => { showToast('データの読み込みに失敗しました', true); setView('<div class="empty-box"><p class="empty">データの読み込みに失敗しました。<br>通信環境を確認して、もう一度お試しください。</p><button type="button" class="btn btn-primary pressable" id="load-retry">再読み込み</button></div>'); const rb = $('#load-retry'); if (rb) rb.addEventListener('click', () => location.reload()); });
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
function loadWants() { try { const w = JSON.parse(localStorage.getItem('uravid_wants') || '[]'); return Array.isArray(w) ? w : []; } catch (e) { return []; } }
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
    var pth = location.hash || '#/';
    if (t === 'follow' || t === 'fnewview' || t === 'histview' || t === 'localdel' || t === 'syncinterest') {
      /* 第1段階イベントはID類を送らない。ハッシュ内のクリエイターID等も落とす */
      var seg = pth.replace(/^#\//, '').split('/')[0];
      pth = '#/' + (seg || '');
      v = '';
    }
    var payload = JSON.stringify({
      t: t,
      p: pth,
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
