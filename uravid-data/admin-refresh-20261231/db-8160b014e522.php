<?php
// uravid admin cockpit - aggregates first-party logs + catalog + sales
// Auth: password login (session, 30d). The stats key (?k=) remains a master fallback.
// First-time setup: while no password hash exists, the setup form accepts the
// one-time SETUP_CODE below plus a user-chosen password; the hash is stored
// outside public_html and the code is dead from that moment on.
$KEY = require '/home/uravidco/uravid_config.php';
$AUTH_FILE = dirname(__DIR__) . '/uravid_admin_auth.json';
$DATA_FILE = dirname(__DIR__) . '/uravid_admin_data.json';
$SALES_FILE = dirname(__DIR__) . '/uravid_sales_summary.json';
$OPS_FILE = dirname(__DIR__) . '/uravid_ops.json';
$RATES_FILE = dirname(__DIR__) . '/uravid_creator_rates.json';
$SETUP_CODE = 'uravid-fab4014a';
session_name('uravid_admin');
session_set_cookie_params(array('lifetime' => 60 * 60 * 24 * 30, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax'));
session_start();
if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
function jload($f) { return is_file($f) ? json_decode(file_get_contents($f), true) : null; }
function jsave($f, $d) {
    $bak = $f . '.bak-' . gmdate('Ymd', time() + 9 * 3600);
    if (is_file($f) && !is_file($bak)) { copy($f, $bak); foreach (glob($f . '.bak-*') ?: array() as $old) { if (filemtime($old) < time() - 7 * 86400) unlink($old); } }
    $tmp = $f . '.tmp';
    $fp = fopen($tmp, 'c+');
    if ($fp) { flock($fp, LOCK_EX); ftruncate($fp, 0); rewind($fp); fwrite($fp, json_encode($d, JSON_UNESCAPED_UNICODE)); fflush($fp); flock($fp, LOCK_UN); fclose($fp); rename($tmp, $f); }
}
$auth = jload($AUTH_FILE);
$keyOk = (isset($_GET['k']) && hash_equals($KEY, (string)$_GET['k'])) || (isset($_POST['k']) && hash_equals($KEY, (string)$_POST['k']));
function issue_remember($AUTH_FILE, $auth) {
    $tok = bin2hex(random_bytes(32));
    $auth['remember'] = hash('sha256', $tok);
    file_put_contents($AUTH_FILE, json_encode($auth), LOCK_EX);
    setcookie('uravid_remember', $tok, array('expires' => time() + 60 * 60 * 24 * 90, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => true));
}
// Remember-me: restores the login when the PHP session itself is gone
// (shared-hosting session GC / webview cookie loss). Added 2026-12-05 after
// the owner was silently logged out and every button POST failed.
if (empty($_SESSION['admin']) && $auth && !empty($auth['remember']) && !empty($_COOKIE['uravid_remember'])) {
    if (hash_equals($auth['remember'], hash('sha256', (string)$_COOKIE['uravid_remember']))) { $_SESSION['admin'] = 1; }
}
$authed = $keyOk || !empty($_SESSION['admin']);
$self = strtok($_SERVER['REQUEST_URI'], '?');
if (isset($_GET['logout'])) { if ($auth) { unset($auth['remember']); file_put_contents($AUTH_FILE, json_encode($auth), LOCK_EX); } setcookie('uravid_remember', '', array('expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => true)); $_SESSION = array(); session_destroy(); header('Location: ' . $self); exit; }
if (isset($_GET['api']) && $_GET['api'] === 'requests' && $keyOk) {
    header('Content-Type: application/json; charset=utf-8');
    $ad0 = jload($DATA_FILE); if (!is_array($ad0)) $ad0 = array();
    $reqs0 = isset($ad0['requests']) ? $ad0['requests'] : array();
    $out0 = array();
    foreach ($reqs0 as $r0) { if ($r0['status'] === 'pending' || $r0['status'] === 'doing') $out0[] = $r0; }
    echo json_encode(array('ok' => true, 'standby_until' => isset($ad0['panel_standby_until']) ? (int)$ad0['panel_standby_until'] : 0, 'requests' => $out0), JSON_UNESCAPED_UNICODE);
    exit;
}
if (isset($_GET['api']) && $_GET['api'] === 'promo_queue' && $keyOk) {
    header('Content-Type: application/json; charset=utf-8');
    $ad0 = jload($DATA_FILE); if (!is_array($ad0)) $ad0 = array();
    echo json_encode(array('ok' => true, 'queue' => isset($ad0['promo_queue']) ? $ad0['promo_queue'] : array()), JSON_UNESCAPED_UNICODE);
    exit;
}
// Ops status feed (u166): the agent-side publisher job POSTs a JSON body
// {ops:{...}, rates:{...}} with the stats key. Stored outside public_html;
// the dashboard only renders it. Rates replace the creator-rates file.
if (isset($_GET['api']) && $_GET['api'] === 'ops' && $keyOk && $_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json; charset=utf-8');
    $pl = json_decode(file_get_contents('php://input'), true);
    if (!is_array($pl) || !isset($pl['ops']) || !is_array($pl['ops'])) { echo json_encode(array('ok' => false)); exit; }
    jsave($OPS_FILE, $pl['ops']);
    if (isset($pl['rates']) && is_array($pl['rates'])) jsave($RATES_FILE, $pl['rates']);
    // Sales summary (ledger is source of truth). Only a well-formed payload
    // replaces the stored file; a missing/broken one keeps the last good
    // values. jsave writes via tmp+rename, so readers never see partial JSON.
    // The file lives outside public_html and is only rendered after auth.
    if (isset($pl['sales']) && is_array($pl['sales']) && isset($pl['sales']['sales']) && is_array($pl['sales']['sales']) && isset($pl['sales']['monthly']) && is_array($pl['sales']['monthly'])) {
        $pl['sales']['synced_at'] = gmdate('Y-m-d H:i', time() + 9 * 3600);
        jsave($SALES_FILE, $pl['sales']);
    }
    echo json_encode(array('ok' => true)); exit;
}
$authError = ''; $authMsg = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['api']) && $authed) {
    // No-JS form mode: plain form posts (nojs=1) get a redirect back to the
    // tab instead of a JSON response, so every action works even in browsers
    // where JavaScript does not run (owner's in-app browser, 2026-12-05).
    if (!empty($_POST['nojs'])) {
        ob_start();
        $nojsRet = isset($_POST['ret']) ? preg_replace('/[^a-z]/', '', (string)$_POST['ret']) : 'home';
        $nojsAnchor = isset($_POST['anchor']) ? preg_replace('/[^a-z0-9]/', '', (string)$_POST['anchor']) : '';
        register_shutdown_function(function () use ($self, $nojsRet, $nojsAnchor) {
            $buf = '';
            while (ob_get_level() > 0) { $buf = ob_get_contents() . $buf; ob_end_clean(); }
            $ok = strpos($buf, '"ok":true') !== false;
            if (!headers_sent()) header('Location: ' . $self . '?tab=' . $nojsRet . '&done=' . ($ok ? '1' : '0') . ($nojsAnchor ? '#' . $nojsAnchor : ''));
        });
    }
    header('Content-Type: application/json; charset=utf-8');
    if (!$keyOk && (!isset($_POST['csrf']) || !hash_equals($_SESSION['csrf'], (string)$_POST['csrf']))) { http_response_code(403); echo json_encode(array('ok' => false, 'err' => 'csrf')); exit; }
    $ad = jload($DATA_FILE); if (!is_array($ad)) $ad = array();
    if (!isset($ad['videos'])) $ad['videos'] = array();
    if (!isset($ad['zero_handled'])) $ad['zero_handled'] = array();
    $now = gmdate('Y-m-d H:i', time() + 9 * 3600);
    if ($_POST['api'] === 'video') {
        $id = preg_replace('/[^a-z0-9_]/i', '', (string)$_POST['id']);
        $st = (string)$_POST['status'];
        if (!in_array($st, array('', '未確認', '確認済', '対応済', '保留'), true)) $st = '';
        $memo = mb_substr(trim(strip_tags((string)$_POST['memo'])), 0, 200);
        $cur = isset($ad['videos'][$id]) ? $ad['videos'][$id] : array();
        $cur['status'] = $st; $cur['memo'] = $memo; $cur['updated'] = $now;
        $ad['videos'][$id] = $cur;
        jsave($DATA_FILE, $ad);
        echo json_encode(array('ok' => true)); exit;
    }
    if ($_POST['api'] === 'zero') {
        $kw = mb_substr(trim((string)$_POST['kw']), 0, 100);
        if ((string)$_POST['on'] === '1') $ad['zero_handled'][$kw] = $now; else unset($ad['zero_handled'][$kw]);
        jsave($DATA_FILE, $ad);
        echo json_encode(array('ok' => true)); exit;
    }
    if ($_POST['api'] === 'reports_seen') {
        $ad['reports_seen'] = (string)$_POST['ts'];
        jsave($DATA_FILE, $ad);
        echo json_encode(array('ok' => true)); exit;
    }
    if ($_POST['api'] === 'request') {
        $type = (string)$_POST['type'];
        if (!in_array($type, array('link', 'link_bulk', 'zero', 'report', 'retry', 'bsky_follow'), true)) { echo json_encode(array('ok' => false)); exit; }
        $target = mb_substr(trim((string)$_POST['target']), 0, 100);
        if ($type === 'bsky_follow' && $target !== '200') { echo json_encode(array('ok' => false)); exit; }
        if (!isset($ad['requests'])) $ad['requests'] = array();
        foreach ($ad['requests'] as $r) {
            if ($r['type'] === $type && $r['target'] === $target && ($r['status'] === 'pending' || $r['status'] === 'doing')) { echo json_encode(array('ok' => true, 'dup' => true)); exit; }
        }
        $label = $target;
        $cv = json_decode(file_get_contents(__DIR__ . '/data/videos.json'), true);
        $cc2 = json_decode(file_get_contents(__DIR__ . '/data/creators.json'), true);
        $tm = array(); $cm = array(); $vm = array();
        foreach ((array)$cv as $v) { $tm[$v['id']] = $v['title']; $vm[$v['id']] = $v; }
        foreach ((array)$cc2 as $c) $cm[$c['id']] = $c['name'];
        if ($type === 'link' && isset($vm[$target])) {
            $v = $vm[$target];
            $label = '導線の付け替え: ' . mb_substr($v['title'], 0, 40) . '（' . (isset($cm[$v['creatorId']]) ? $cm[$v['creatorId']] : '') . '・現在' . (isset($v['linkType']) ? $v['linkType'] : '') . '）';
        } elseif ($type === 'zero') { $label = '検索0件「' . $target . '」に対応する動画の仕入れ'; }
        elseif ($type === 'link_bulk') { $label = '弱い導線の一括付け替え（全件・再生数順）'; }
        elseif ($type === 'report') { $label = '問題報告の対応（' . $target . (isset($tm[$target]) ? ' ' . mb_substr($tm[$target], 0, 30) : '') . '）'; }
        elseif ($type === 'retry') { $label = '自動ジョブの再試行: ' . $target; }
        elseif ($type === 'bsky_follow') { $label = 'Blueskyフォローを実行（全垢・各' . $target . '人）'; }
        $ad['requests'][] = array('id' => 'r' . gmdate('ymdHis', time() + 9 * 3600) . mt_rand(100, 999), 'type' => $type, 'target' => $target, 'label' => $label, 'status' => 'pending', 'note' => '', 'created' => $now, 'updated' => $now);
        jsave($DATA_FILE, $ad);
        echo json_encode(array('ok' => true)); exit;
    }
    if ($_POST['api'] === 'request_update') {
        $rid = (string)$_POST['id'];
        $nst = (string)$_POST['status'];
        if (!in_array($nst, array('pending', 'doing', 'done', 'failed', 'cancelled'), true)) { echo json_encode(array('ok' => false)); exit; }
        if (!isset($ad['requests'])) $ad['requests'] = array();
        foreach ($ad['requests'] as $i => $r) {
            if ($r['id'] === $rid) {
                $ad['requests'][$i]['status'] = $nst;
                if (isset($_POST['note'])) $ad['requests'][$i]['note'] = mb_substr(trim((string)$_POST['note']), 0, 300);
                $ad['requests'][$i]['updated'] = $now;
                jsave($DATA_FILE, $ad);
                echo json_encode(array('ok' => true)); exit;
            }
        }
        echo json_encode(array('ok' => false)); exit;
    }
    if ($_POST['api'] === 'job_ack') {
        $jid = preg_replace('/[^a-z0-9_-]/i', '', (string)$_POST['id']);
        if (!isset($ad['job_ack'])) $ad['job_ack'] = array();
        $ad['job_ack'][$jid] = (string)$_POST['run'];
        jsave($DATA_FILE, $ad);
        echo json_encode(array('ok' => true)); exit;
    }
    if ($_POST['api'] === 'standby') {
        if ((string)$_POST['mode'] === 'on') $ad['panel_standby_until'] = time() + 1800;
        else $ad['panel_standby_until'] = 0;
        jsave($DATA_FILE, $ad);
        echo json_encode(array('ok' => true)); exit;
    }
    if ($_POST['api'] === 'promo_add') {
        $id = preg_replace('/[^a-z0-9_]/i', '', (string)$_POST['id']);
        if (!isset($ad['promo_queue'])) $ad['promo_queue'] = array();
        foreach ($ad['promo_queue'] as $q) { if ($q['id'] === $id) { echo json_encode(array('ok' => true, 'dup' => true)); exit; } }
        if (count($ad['promo_queue']) >= 20) { echo json_encode(array('ok' => false, 'err' => 'full')); exit; }
        $ad['promo_queue'][] = array('id' => $id, 'at' => $now);
        jsave($DATA_FILE, $ad);
        echo json_encode(array('ok' => true)); exit;
    }
    if ($_POST['api'] === 'promo_consume') {
        if (!$keyOk) { echo json_encode(array('ok' => false)); exit; }
        $id = preg_replace('/[^a-z0-9_]/i', '', (string)$_POST['id']);
        if (!isset($ad['promo_queue'])) $ad['promo_queue'] = array();
        $ad['promo_queue'] = array_values(array_filter($ad['promo_queue'], function ($q) use ($id) { return $q['id'] !== $id; }));
        jsave($DATA_FILE, $ad);
        echo json_encode(array('ok' => true)); exit;
    }
    if ($_POST['api'] === 'hide_video') {
        $id = preg_replace('/[^a-z0-9_]/i', '', (string)$_POST['id']);
        $vfile = __DIR__ . '/data/videos.json';
        $vids2 = json_decode(file_get_contents($vfile), true);
        $found = null; $rest = array();
        foreach ((array)$vids2 as $v) { if ($v['id'] === $id) $found = $v; else $rest[] = $v; }
        if (!$found) { echo json_encode(array('ok' => false, 'err' => 'notfound')); exit; }
        copy($vfile, dirname(__DIR__) . '/uravid_videos_backup_hide_' . $id . '.json');
        $tmp = $vfile . '.tmp'; file_put_contents($tmp, json_encode($rest, JSON_UNESCAPED_UNICODE)); rename($tmp, $vfile);
        $page = __DIR__ . '/v/' . $id . '.html';
        if (is_file($page)) rename($page, $page . '.hidden');
        if (!isset($ad['hidden'])) $ad['hidden'] = array();
        $ad['hidden'][$id] = array('at' => $now, 'title' => $found['title']);
        if (!isset($ad['requests'])) $ad['requests'] = array();
        $ad['requests'][] = array('id' => 'r' . gmdate('ymdHis', time() + 9 * 3600) . mt_rand(100, 999), 'type' => 'hide_followup', 'target' => $id, 'label' => '非公開化の後処理（恒久除外とページ再生成）: ' . mb_substr($found['title'], 0, 40), 'status' => 'pending', 'note' => '', 'created' => $now, 'updated' => $now);
        jsave($DATA_FILE, $ad);
        echo json_encode(array('ok' => true)); exit;
    }
    if ($_POST['api'] === 'alias') {
        $kw = mb_substr(trim((string)$_POST['kw']), 0, 100);
        $parts = explode('|', (string)$_POST['value'], 2);
        if (count($parts) !== 2 || !in_array($parts[0], array('tag', 'creator'), true)) { echo json_encode(array('ok' => false)); exit; }
        $afile = __DIR__ . '/data/search-aliases.json';
        $al = is_file($afile) ? json_decode(file_get_contents($afile), true) : array(); if (!is_array($al)) $al = array();
        $al[$kw] = array('type' => $parts[0], 'value' => mb_substr($parts[1], 0, 60));
        $tmp = $afile . '.tmp'; file_put_contents($tmp, json_encode($al, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)); rename($tmp, $afile);
        $ad['zero_handled'][$kw] = 1;
        jsave($DATA_FILE, $ad);
        echo json_encode(array('ok' => true)); exit;
    }
    echo json_encode(array('ok' => false)); exit;
}
if ($_SERVER['REQUEST_METHOD'] === 'POST' && !isset($_POST['api'])) {
    if (isset($_POST['setup_code']) && !$auth) {
        if (!hash_equals($SETUP_CODE, (string)$_POST['setup_code'])) { $authError = 'セットアップコードが違います'; }
        elseif (strlen((string)$_POST['pw']) < 8) { $authError = 'パスワードは8文字以上にしてください'; }
        elseif ((string)$_POST['pw'] !== (string)$_POST['pw2']) { $authError = 'パスワードが一致しません'; }
        else {
            file_put_contents($AUTH_FILE, json_encode(array('hash' => password_hash((string)$_POST['pw'], PASSWORD_DEFAULT), 'created' => gmdate('c'))), LOCK_EX);
            session_regenerate_id(true); $_SESSION['admin'] = 1;
            $auth = jload($AUTH_FILE); issue_remember($AUTH_FILE, $auth);
            header('Location: ' . $self); exit;
        }
    } elseif (isset($_POST['login_pw']) && $auth) {
        if (password_verify((string)$_POST['login_pw'], $auth['hash'])) {
            session_regenerate_id(true); $_SESSION['admin'] = 1;
            issue_remember($AUTH_FILE, $auth);
            header('Location: ' . $self); exit;
        }
        sleep(1); $authError = 'パスワードが違います';
    } elseif (isset($_POST['new_pw']) && !empty($_SESSION['admin']) && $auth) {
        if (!isset($_POST['csrf']) || !hash_equals($_SESSION['csrf'], (string)$_POST['csrf'])) { $authError = 'セッションが切れました。もう一度お試しください'; }
        elseif (!password_verify((string)$_POST['cur_pw'], $auth['hash'])) { $authError = '現在のパスワードが違います'; }
        elseif (strlen((string)$_POST['new_pw']) < 8) { $authError = '新しいパスワードは8文字以上にしてください'; }
        elseif ((string)$_POST['new_pw'] !== (string)$_POST['new_pw2']) { $authError = '新しいパスワードが一致しません'; }
        else {
            file_put_contents($AUTH_FILE, json_encode(array('hash' => password_hash((string)$_POST['new_pw'], PASSWORD_DEFAULT), 'created' => $auth['created'], 'remember' => isset($auth['remember']) ? $auth['remember'] : null)), LOCK_EX);
            $authMsg = 'パスワードを変更しました';
            $auth = jload($AUTH_FILE);
            issue_remember($AUTH_FILE, $auth);
        }
    }
}
if (!$authed) {
    header('Content-Type: text/html; charset=utf-8');
    ?><!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>uravid 管理ログイン</title>
<style>
body{background:#09090b;color:#f4f4f5;font-family:sans-serif;margin:0;padding:24px 16px;font-size:15px}
.box{max-width:360px;margin:8vh auto;background:#141418;border:1px solid #27272a;border-radius:12px;padding:20px}
h1{font-size:17px;margin:0 0 14px;background:linear-gradient(90deg,#ff2d55,#8a3ffc);-webkit-background-clip:text;background-clip:text;color:transparent}
label{display:block;margin:12px 0 4px;color:#a1a1aa;font-size:13px}
input{width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid #27272a;background:#09090b;color:#f4f4f5;font-size:16px}
button{width:100%;min-height:44px;box-sizing:border-box;margin-top:18px;padding:11px;border:0;border-radius:8px;background:linear-gradient(90deg,#ff2d55,#8a3ffc);color:#fff;font-size:15px}
.err{color:#f43f5e;font-size:13px;margin-top:10px}
</style></head><body><div class="box">
<h1>uravid 管理画面</h1>
<?php if ($auth) { ?>
<form method="post" autocomplete="off">
<label>パスワード</label>
<input type="password" name="login_pw" required autofocus>
<button type="submit">ログイン</button>
</form>
<?php } else { ?>
<form method="post" autocomplete="off">
<label>セットアップコード（初回のみ）</label>
<input type="text" name="setup_code" required autofocus>
<label>管理パスワード（8文字以上）</label>
<input type="password" name="pw" required>
<label>管理パスワード（確認）</label>
<input type="password" name="pw2" required>
<button type="submit">パスワードを設定してログイン</button>
</form>
<?php } ?>
<?php if ($authError) echo '<p class="err">' . htmlspecialchars($authError, ENT_QUOTES, 'UTF-8') . '</p>'; ?>
</div><script>(function(){var y0=null;document.addEventListener('touchstart',function(e){if(window.scrollY<=0)y0=e.touches[0].clientY;},{passive:true});document.addEventListener('touchend',function(e){if(y0!==null&&e.changedTouches[0].clientY-y0>90)location.reload();y0=null;},{passive:true});})();</script></body></html>
<?php
    exit;
}
header('Content-Type: text/html; charset=utf-8');
$logDir = dirname(__DIR__) . '/uravid_logs';
$vids = json_decode(file_get_contents(__DIR__ . '/data/videos.json'), true);
$crs = json_decode(file_get_contents(__DIR__ . '/data/creators.json'), true);
$title = array(); $cname = array(); $v2c = array(); $linkOf = array(); $viewsOf = array();
foreach ($vids as $v) { $title[$v['id']] = $v['title']; $v2c[$v['id']] = $v['creatorId']; $linkOf[$v['id']] = isset($v['linkType']) ? $v['linkType'] : ''; $viewsOf[$v['id']] = isset($v['views']) ? (int)$v['views'] : 0; }
foreach ($crs as $c) { $cname[$c['id']] = $c['name']; }
function he($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
function ctrTop($map) {
    $rows = array();
    foreach ($map as $r) {
        $r['myfans_ctr'] = $r['viewers'] ? round($r['myfans_clicks'] / $r['viewers'] * 100, 2) : 0;
        $r['fanza_ctr'] = $r['viewers'] ? round($r['fanza_clicks'] / $r['viewers'] * 100, 2) : 0;
        $r['total_ctr'] = $r['viewers'] ? round($r['total_clicks'] / $r['viewers'] * 100, 2) : 0; $r['btn_rate']=isset($r['btn_viewers'])&&$r['viewers']?round($r['btn_viewers']/$r['viewers']*100,2):0; $r['viewer_ctr']=!empty($r['btn_viewers'])?round($r['btn_matched']/$r['btn_viewers']*100,2):0; $r['fanza_viewer_ctr']=!empty($r['fanza_btn_viewers'])?round($r['fanza_btn_matched']/$r['fanza_btn_viewers']*100,2):0; $r['player_click_rate']=!empty($r['players'])?round((isset($r['player_clicks'])?$r['player_clicks']:0)/$r['players']*100,2):0;
        $rows[] = $r;
    }
    usort($rows, function ($x, $y) { return $y['viewers'] - $x['viewers']; });
    return array_slice($rows, 0, 20);
}
function srcLabelD($e){$us=isset($e['us'])?$e['us']:'';$um=isset($e['um'])?$e['um']:'';$rf=isset($e['rf'])?$e['rf']:'';if($us==='bluesky'||$us==='bsky'||$um==='promo_bsky'){if($um==='weekly')return 'Bluesky週間';if($um==='profile')return 'Blueskyプロフィール';return 'Bluesky通常';}if($us==='x'){if($um==='weekly')return 'X週間';if($um==='profile')return 'Xプロフィール';if($um==='pin')return 'X固定';if(strpos($um,'promo_')===0&&$um!=='promo_bsky')return 'X枠:'.substr($um,6);return 'X通常';}if($rf==='google')return 'Google';if($rf==='x')return 'Xその他';if($rf==='bluesky')return 'Blueskyその他';if($us!==''||$um!=='')return $us.'/'.$um;if($rf==='direct')return '直接・ブックマーク';if($rf!=='')return $rf;return '判定不能（UTMなし・リファラなし）';}
function dayAgg($logDir, $day) {
    $a = array('pv' => 0, 'plays' => 0, 'clicks' => 0, 'favs' => 0, 'wants' => 0, 'lpv' => 0, 'users' => array(),
               'fanza_clicks' => 0, 'fanza_btn_views' => 0, 'reel_opens' => 0, 'age_shows' => 0, 'age_passes' => 0,
               'viewU' => array(), 'clickU' => array(), 'fanzaU' => array(), 'srcClick' => array(), 'btnU' => array(), 'fbtnU' => array(), 'fclickK' => array(), 'progU' => array(), 'favU' => array(), 'ctrMap' => array(), 'ctr_by' => array(),
               'playsBy' => array(), 'clicksBy' => array(), 'favsBy' => array(),
               'refs' => array(), 'searches' => array(), 'zero' => array(), 'ccPv' => array(), 'lgPv' => array(), 'ccU' => array(), 'lgU' => array(),
               'lpvMed' => array(), 'lpvSrc' => array(), 'lpvCon' => array(),
               'prog' => array(25 => 0, 50 => 0, 75 => 0, 90 => 0));
    $f = $logDir . '/hits-' . $day . '.log';
    if (!is_file($f)) return $a;
    foreach (file($f, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $ln) {
        $e = json_decode($ln, true); if($e && isset($e['um']) && $e['um']==='promo_test' && isset($e['ucmp']) && $e['ucmp']==='test') continue; if($e && !empty($e['eid']) && isset($e['t']) && ($e['t']==='click'||$e['t']==='fanzaclick')){ if(isset($GLOBALS['seenEid'][$e['eid']])) continue; $GLOBALS['seenEid'][$e['eid']]=1; }
        if (!$e || !isset($e['t'])) continue;
        switch ($e['t']) {
            case 'pv':
                $a['pv']++;
                if (!empty($e['u'])) $a['users'][$e['u']] = 1;
                if (!empty($e['r'])) $a['refs'][$e['r']] = (isset($a['refs'][$e['r']]) ? $a['refs'][$e['r']] : 0) + 1;
                if (!empty($e['cc'])) { $a['ccPv'][$e['cc']]=(isset($a['ccPv'][$e['cc']])?$a['ccPv'][$e['cc']]:0)+1; if(!empty($e['u'])) $a['ccU'][$e['cc']][$e['u']]=1; }
                if (!empty($e['lg'])) { $a['lgPv'][$e['lg']]=(isset($a['lgPv'][$e['lg']])?$a['lgPv'][$e['lg']]:0)+1; if(!empty($e['u'])) $a['lgU'][$e['lg']][$e['u']]=1; }
                break;
            case 'play':
                $a['plays']++;
                if (!empty($e['v'])) $a['playsBy'][$e['v']] = (isset($a['playsBy'][$e['v']]) ? $a['playsBy'][$e['v']] : 0) + 1;
                break;
            case 'click':
                $a['clicks']++; $sl=srcLabelD($e); if(!isset($a['srcClick'][$sl]))$a['srcClick'][$sl]=array('myfans'=>0,'fanza'=>0); $a['srcClick'][$sl]['myfans']++;
                if (!empty($e['v'])) $a['clicksBy'][$e['v']] = (isset($a['clicksBy'][$e['v']]) ? $a['clicksBy'][$e['v']] : 0) + 1;
                if (!empty($e['v']) && !empty($e['u'])) $a['clickU'][$e['v']][$e['u']] = 1;
                break;
            case 'fanzaclick':
                $a['fanza_clicks']++; $sl=srcLabelD($e); if(!isset($a['srcClick'][$sl]))$a['srcClick'][$sl]=array('myfans'=>0,'fanza'=>0); $a['srcClick'][$sl]['fanza']++;
                if (!empty($e['v']) && !empty($e['u'])) $a['fanzaU'][$e['v']][$e['u']] = 1; if (!empty($e['u'])) $a['fclickK'][(isset($e['sv'])?$e['sv']:'').'|'.(isset($e['fp'])?$e['fp']:'')][$e['u']]=1;
                break;
            case 'reel': $a['reel_opens']++; break;
            case 'ageshow': $a['age_shows']++; break;
            case 'agepass': $a['age_passes']++; break;
            case 'lpv':
                $a['lpv']++;
                if (!empty($e['v']) && !empty($e['u'])) $a['viewU'][$e['v']][$e['u']] = 1;
                if (!empty($e['um'])) $a['lpvMed'][$e['um']] = (isset($a['lpvMed'][$e['um']]) ? $a['lpvMed'][$e['um']] : 0) + 1;
                if (!empty($e['us'])) $a['lpvSrc'][$e['us']] = (isset($a['lpvSrc'][$e['us']]) ? $a['lpvSrc'][$e['us']] : 0) + 1;
                if (!empty($e['uc'])) $a['lpvCon'][$e['uc']] = (isset($a['lpvCon'][$e['uc']]) ? $a['lpvCon'][$e['uc']] : 0) + 1;
                break;
            case 'fav':
                $a['favs']++;
                if (!empty($e['v'])) $a['favsBy'][$e['v']] = (isset($a['favsBy'][$e['v']]) ? $a['favsBy'][$e['v']] : 0) + 1; if (!empty($e['v']) && !empty($e['u'])) $a['favU'][$e['v']][$e['u']]=1;
                break;
            case 'want':
                $a['wants']++;
                break;
            case 'prog':
                $qk = isset($e['q']) ? (int)$e['q'] : 0;
                if (isset($a['prog'][$qk])) $a['prog'][$qk]++;
                if (!empty($e['v']) && !empty($e['u']) && isset($a['prog'][$qk])) $a['progU'][$e['v']][$qk][$e['u']]=1;
                break;
            case 'btnview':
                if ((isset($e['d'])?$e['d']:'')==='fanza') $a['fanza_btn_views']++;
                if (!empty($e['u'])) { $bd=isset($e['d'])?$e['d']:''; if ($bd==='myfans' && !empty($e['v'])) $a['btnU'][$e['v']][$e['u']]=1; elseif ($bd==='fanza' && !empty($e['sv'])) $a['fbtnU'][$e['sv'].'|'.(isset($e['fp'])?$e['fp']:'')][$e['u']]=1; }
                break;
            case 'search':
                if (!empty($e['s'])) {
                    $a['searches'][$e['s']] = (isset($a['searches'][$e['s']]) ? $a['searches'][$e['s']] : 0) + 1;
                    if (isset($e['n']) && (int)$e['n'] === 0) $a['zero'][$e['s']] = (isset($a['zero'][$e['s']]) ? $a['zero'][$e['s']] : 0) + 1;
                }
                break;
        }
    }
    foreach ($a['viewU'] as $vid => $us) {
        $vu = count($us);
        $cu = isset($a['clickU'][$vid]) ? count($a['clickU'][$vid]) : 0;
        $fu = isset($a['fanzaU'][$vid]) ? count($a['fanzaU'][$vid]) : 0;
        $tot = array();
        if (isset($a['clickU'][$vid])) foreach ($a['clickU'][$vid] as $u => $one) $tot[$u] = 1;
        if (isset($a['fanzaU'][$vid])) foreach ($a['fanzaU'][$vid] as $u => $one) $tot[$u] = 1;
        $bv=isset($a['btnU'][$vid])?count($a['btnU'][$vid]):0; $bm=0; if(isset($a['btnU'][$vid])&&isset($a['clickU'][$vid])) foreach($a['btnU'][$vid] as $uu=>$one) if(isset($a['clickU'][$vid][$uu])) $bm++; $fbv=array(); $fbm=array(); foreach($a['fbtnU'] as $kk=>$uu2){$pp=explode('|',$kk,2); if($pp[0]===$vid){foreach($uu2 as $uu=>$one){$fbv[$uu]=1; if(isset($a['fclickK'][$kk][$uu])) $fbm[$uu]=1;}}} $a['ctrMap'][$vid] = array('id' => $vid, 'viewers' => $vu, 'myfans_clicks' => $cu, 'fanza_clicks' => $fu, 'total_clicks' => count($tot), 'btn_viewers'=>$bv, 'btn_matched'=>$bm, 'fanza_btn_viewers'=>count($fbv), 'fanza_btn_matched'=>count($fbm), 'p25'=>isset($a['progU'][$vid][25])?count($a['progU'][$vid][25]):0, 'p50'=>isset($a['progU'][$vid][50])?count($a['progU'][$vid][50]):0, 'p75'=>isset($a['progU'][$vid][75])?count($a['progU'][$vid][75]):0, 'p90'=>isset($a['progU'][$vid][90])?count($a['progU'][$vid][90]):0, 'players'=>isset($a['progU'][$vid][25])?count($a['progU'][$vid][25]):0, 'player_clicks'=>0, 'fav_users'=>isset($a['favU'][$vid])?count($a['favU'][$vid]):0); if(isset($a['progU'][$vid][25])&&isset($a['clickU'][$vid])) foreach($a['progU'][$vid][25] as $uu=>$one) if(isset($a['clickU'][$vid][$uu])) $a['ctrMap'][$vid]['player_clicks']++;
    }
    $a['ctr_by'] = ctrTop($a['ctrMap']);
    return $a;
}
$nowTs = time() + 9 * 3600;
$today = gmdate('Y-m-d', $nowTs);
$days = array();
for ($i = 29; $i >= 0; $i--) { $days[] = gmdate('Y-m-d', $nowTs - $i * 86400); }
$daily = array();
foreach ($days as $d) { $daily[$d] = dayAgg($logDir, $d); }
function aggRange($daily, $list) {
    $w = array('pv' => 0, 'plays' => 0, 'clicks' => 0, 'favs' => 0, 'wants' => 0, 'lpv' => 0, 'users' => array(),
               'fanza_clicks' => 0, 'fanza_btn_views' => 0, 'reel_opens' => 0, 'age_shows' => 0, 'age_passes' => 0, 'ctrMap' => array(), 'ctr_by' => array(),
               'playsBy' => array(), 'clicksBy' => array(), 'favsBy' => array(), 'refs' => array(),
               'searches' => array(), 'zero' => array(), 'ccPv' => array(), 'lgPv' => array(), 'ccU' => array(), 'lgU' => array(), 'lpvMed' => array(), 'lpvSrc' => array(), 'lpvCon' => array(), 'srcClick' => array(),
               'prog' => array(25 => 0, 50 => 0, 75 => 0, 90 => 0));
    foreach ($list as $d) {
        $x = $daily[$d];
        foreach (array('pv', 'plays', 'clicks', 'favs', 'wants', 'lpv', 'fanza_clicks', 'fanza_btn_views', 'reel_opens', 'age_shows', 'age_passes') as $k) $w[$k] += isset($x[$k]) ? $x[$k] : 0;
        foreach ($x['users'] as $u => $one) $w['users'][$u] = 1;
        foreach (array('playsBy', 'clicksBy', 'favsBy', 'refs', 'searches', 'zero', 'ccPv', 'lgPv', 'lpvMed', 'lpvSrc', 'lpvCon') as $k) {
            foreach ($x[$k] as $kk => $vv) { $w[$k][$kk] = (isset($w[$k][$kk]) ? $w[$k][$kk] : 0) + $vv; }
        }
        if (isset($x['srcClick'])) foreach ($x['srcClick'] as $sl => $sv) { if (!isset($w['srcClick'][$sl])) $w['srcClick'][$sl] = array('myfans' => 0, 'fanza' => 0); $w['srcClick'][$sl]['myfans'] += isset($sv['myfans']) ? $sv['myfans'] : 0; $w['srcClick'][$sl]['fanza'] += isset($sv['fanza']) ? $sv['fanza'] : 0; }
        foreach ($x['prog'] as $qk => $qv) $w['prog'][$qk] += $qv;
        foreach (array('ccU','lgU') as $k) { if(isset($x[$k])) foreach($x[$k] as $code=>$us){ foreach($us as $u=>$one) $w[$k][$code][$u]=1; } }
        if (isset($x['ctrMap'])) foreach ($x['ctrMap'] as $vid => $r) {
            if (!isset($w['ctrMap'][$vid])) $w['ctrMap'][$vid] = array('id' => $vid, 'viewers' => 0, 'myfans_clicks' => 0, 'fanza_clicks' => 0, 'fanza_btn_views' => 0, 'total_clicks' => 0, 'btn_viewers'=>0,'btn_matched'=>0,'fanza_btn_viewers'=>0,'fanza_btn_matched'=>0,'p25'=>0,'p50'=>0,'p75'=>0,'p90'=>0,'players'=>0,'player_clicks'=>0,'fav_users'=>0);
            foreach (array('viewers', 'myfans_clicks', 'fanza_clicks', 'total_clicks','btn_viewers','btn_matched','fanza_btn_viewers','fanza_btn_matched','p25','p50','p75','p90','players','player_clicks','fav_users') as $k) $w['ctrMap'][$vid][$k] += isset($r[$k])?$r[$k]:0;
        }
    }
    $w['ctr_by'] = ctrTop($w['ctrMap']);
    return $w;
}
$week = aggRange($daily, array_slice($days, -7));
$month = aggRange($daily, array_slice($days, -28));
$t = $daily[$today];
$yday = $daily[$days[28]];
$visitorsT = count($t['users']); $visitorsY = count($yday['users']);
$ctrT = $visitorsT > 0 ? $t['clicks'] / $visitorsT * 100 : 0;
$ctrY = $visitorsY > 0 ? $yday['clicks'] / $visitorsY * 100 : 0;
$cirT = $visitorsT > 0 ? $t['pv'] / $visitorsT : 0;
$cirY = $visitorsY > 0 ? $yday['pv'] / $visitorsY : 0;
// catalog link composition
$linkCount = array('own' => 0, 'post' => 0, 'profile' => 0, 'direct' => 0);
foreach ($linkOf as $lt) { if (isset($linkCount[$lt])) $linkCount[$lt]++; }
$totalV = count($vids);
$strongPct = $totalV > 0 ? ($linkCount['own'] + $linkCount['post']) / $totalV * 100 : 0;
$weakIds = array();
// 月1チェック対象（2026-12-05 本人指示）: 発行不可が確定している3人は作業リストに出さない
$monthlyCheckCreators = array('nagumovie' => 1, 'toyboysamoari' => 1, 'qastaado' => 1);
foreach ($linkOf as $id => $lt) { if (($lt === 'profile' || $lt === 'direct') && !isset($monthlyCheckCreators[$v2c[$id]])) $weakIds[] = $id; }
// admin data + improvement reconciliation
$ad = jload($DATA_FILE); if (!is_array($ad)) $ad = array();
if (!isset($ad['videos'])) $ad['videos'] = array();
if (!isset($ad['zero_handled'])) $ad['zero_handled'] = array();
if (!isset($ad['history'])) $ad['history'] = array();
if (!isset($ad['requests'])) $ad['requests'] = array();
if (!isset($ad['promo_queue'])) $ad['promo_queue'] = array();
if (!isset($ad['hidden'])) $ad['hidden'] = array();
$promoSet = array();
foreach ($ad['promo_queue'] as $pq) $promoSet[$pq['id']] = true;
$RATES_FILE = dirname(__DIR__) . '/uravid_creator_rates.json';
$ratesMap = jload($RATES_FILE); if (!is_array($ratesMap)) $ratesMap = array();
$reqMap = array();
foreach ($ad['requests'] as $r) $reqMap[$r['type'] . ':' . $r['target']] = $r;
$activeReqs = array(); $doneReqs = array();
foreach (array_reverse($ad['requests']) as $r) {
    if ($r['status'] === 'pending' || $r['status'] === 'doing') $activeReqs[] = $r;
    elseif (($r['status'] === 'done' || $r['status'] === 'failed') && count($doneReqs) < 5) $doneReqs[] = $r;
}
$tab = isset($_GET['tab']) && in_array($_GET['tab'], array('home', 'links', 'traffic', 'rev'), true) ? $_GET['tab'] : 'home';
$adChanged = false;
if (!isset($ad['snapshot'])) { $ad['snapshot'] = $linkOf; $adChanged = true; }
else {
    foreach ($linkOf as $id => $lt) {
        $was = isset($ad['snapshot'][$id]) ? $ad['snapshot'][$id] : null;
        if (($was === 'profile' || $was === 'direct') && ($lt === 'own' || $lt === 'post')) {
            $ad['history'][] = array('date' => $today, 'id' => $id, 'from' => $was, 'to' => $lt);
            if (!isset($ad['videos'][$id])) $ad['videos'][$id] = array();
            $ad['videos'][$id]['status'] = '対応済';
            $ad['videos'][$id]['updated'] = gmdate('Y-m-d H:i', $nowTs);
        }
        if ($was !== $lt) { $ad['snapshot'][$id] = $lt; $adChanged = true; }
    }
    if ($adChanged) { /* snapshot updated below */ }
}
if ($adChanged) jsave($DATA_FILE, $ad);
$weakOpen = 0;
foreach ($weakIds as $id) {
    $st = isset($ad['videos'][$id]['status']) ? $ad['videos'][$id]['status'] : '';
    if ($st !== '対応済') $weakOpen++;
}
// problem reports
$repFile = $logDir . '/reports.log';
$reps = array();
if (is_file($repFile)) {
    foreach (file($repFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $ln) {
        $e = json_decode($ln, true); if($e && isset($e['um']) && $e['um']==='promo_test' && isset($e['ucmp']) && $e['ucmp']==='test') continue; if($e && !empty($e['eid']) && isset($e['t']) && ($e['t']==='click'||$e['t']==='fanzaclick')){ if(isset($GLOBALS['seenEid'][$e['eid']])) continue; $GLOBALS['seenEid'][$e['eid']]=1; }
        if ($e && isset($e['v'])) $reps[] = $e;
    }
}
$reps = array_reverse($reps);
$seenTs = isset($ad['reports_seen']) ? (string)$ad['reports_seen'] : '';
$unseenReps = 0; $latestRepTs = '';
foreach ($reps as $e) { if ($latestRepTs === '') $latestRepTs = $e['ts']; if ($seenTs === '' || strcmp($e['ts'], $seenTs) > 0) $unseenReps++; }
// alerts + tasks (rule based, completed days only for drop detection)
$alerts = array(); $tasks = array();
$prev7 = array_slice($days, -8, 7);
$pvAvg7 = 0; foreach ($prev7 as $d) $pvAvg7 += $daily[$d]['pv']; $pvAvg7 = $pvAvg7 / 7;
if ($pvAvg7 >= 50 && $yday['pv'] < $pvAvg7 * 0.6) $alerts[] = array('lv' => 'high', 'text' => '昨日のPV ' . $yday['pv'] . ' が直近7日平均 ' . round($pvAvg7) . ' を大きく下回りました');
if ($unseenReps > 0) $alerts[] = array('lv' => 'high', 'text' => '未確認の問題報告が ' . $unseenReps . ' 件あります');
$wsort = isset($_GET['wsort']) && $_GET['wsort'] === 'prio' ? 'prio' : 'plays';
// 売上実績クリエイター集合（own化優先スコアの係数用）
$salesEarly = jload($SALES_FILE);
$salesCreators = array();
if ($salesEarly && isset($salesEarly['sales'])) foreach ($salesEarly['sales'] as $se) {
    if (!empty($se['creator_id'])) $salesCreators[$se['creator_id']] = true;
    foreach ($cname as $cid2 => $cn2) { $cn2t = trim($cn2); if ($cn2t !== '' && isset($se['creator']) && mb_strpos($se['creator'], $cn2t) !== false) $salesCreators[$cid2] = true; }
}
$weakSorted = $weakIds;
usort($weakSorted, function ($a, $b) use ($week, $wsort, $ratesMap, $v2c, $rateUpMap, $salesCreators) {
    $pa = isset($week['playsBy'][$a]) ? $week['playsBy'][$a] : 0;
    $pb = isset($week['playsBy'][$b]) ? $week['playsBy'][$b] : 0;
    if ($wsort === 'prio') {
        $ra = isset($ratesMap[$v2c[$a]]) && $ratesMap[$v2c[$a]]['kind'] === 'post' ? $ratesMap[$v2c[$a]]['pct'] : 10;
        $rb = isset($ratesMap[$v2c[$b]]) && $ratesMap[$v2c[$b]]['kind'] === 'post' ? $ratesMap[$v2c[$b]]['pct'] : 10;
        $ca = isset($week['clicksBy'][$a]) ? $week['clicksBy'][$a] : 0;
        $cb = isset($week['clicksBy'][$b]) ? $week['clicksBy'][$b] : 0;
        $sa = ($ca * 10 + $pa) * $ra * (isset($salesCreators[$v2c[$a]]) ? 2 : 1);
        $sb = ($cb * 10 + $pb) * $rb * (isset($salesCreators[$v2c[$b]]) ? 2 : 1);
        if (isset($rateUpMap[$v2c[$a]])) $sa *= 3;
        if (isset($rateUpMap[$v2c[$b]])) $sb *= 3;
        if ($sa !== $sb) return $sb - $sa;
    }
    return $pb - $pa;
});
$topWeak = null;
foreach ($weakSorted as $id) {
    $st = isset($ad['videos'][$id]['status']) ? $ad['videos'][$id]['status'] : '';
    if ($st === '対応済' || $st === '保留') continue;
    $p = isset($week['playsBy'][$id]) ? $week['playsBy'][$id] : 0;
    if ($p >= 3) { $topWeak = array('id' => $id, 'plays' => $p); break; }
}
if ($topWeak) $alerts[] = array('lv' => 'mid', 'text' => '再生されているのに弱い導線の動画があります（7日で ' . $topWeak['plays'] . ' 回再生）');
if ($visitorsY >= 10 && $ctrY < 25) $alerts[] = array('lv' => 'mid', 'text' => '昨日の訪問者クリック率は ' . round($ctrY, 1) . '% で目標25%に届いていません');
if ($topWeak) $tasks[] = array('lv' => '高', 'text' => '「' . he(mb_substr($title[$topWeak['id']], 0, 30)) . '」の導線を確認する（' . he($cname[$v2c[$topWeak['id']]]) . '・現在 ' . $linkOf[$topWeak['id']] . '・7日再生 ' . $topWeak['plays'] . '）', 'tab' => 'links');
if ($unseenReps > 0) $tasks[] = array('lv' => '中', 'text' => '問題報告 ' . $unseenReps . ' 件を確認する', 'tab' => 'links');
$zeroOpen = array();
foreach ($week['zero'] as $kw => $n) { if (!isset($ad['zero_handled'][$kw])) $zeroOpen[$kw] = $n; }
arsort($zeroOpen);
if ($zeroOpen) { $zk = array_keys($zeroOpen); $tasks[] = array('lv' => '中', 'text' => '検索結果0件の「' . he($zk[0]) . '」に対応できる動画がないか探す', 'tab' => 'traffic'); }
if (!$tasks) $tasks[] = array('lv' => '-', 'text' => '今日の必須作業はありません', 'tab' => '');
// sales
$sales = jload($SALES_FILE);
$salesOk = is_array($sales) && isset($sales['sales']) && is_array($sales['sales']);
$salesSyncedAt = $salesOk && !empty($sales['synced_at']) ? (string)$sales['synced_at'] : '';
$salesCheckedAt = $salesOk && !empty($sales['ledger_checked_at']) ? (string)$sales['ledger_checked_at'] : ($salesOk && !empty($sales['updated']) ? (string)$sales['updated'] : '');
$salesSyncTs = $salesSyncedAt ? strtotime($salesSyncedAt . ' +09:00') : 0;
$salesStale = $salesOk && (!$salesSyncTs || (time() - $salesSyncTs) > 3 * 3600);
$curMonth = gmdate('Y-m', time() + 9 * 3600);
$salesMonth = null;
if ($salesOk && isset($sales['monthly'][$curMonth]) && is_array($sales['monthly'][$curMonth])) $salesMonth = $sales['monthly'][$curMonth];
$salesTarget = $salesOk && !empty($sales['monthly_target_jpy']) ? (int)$sales['monthly_target_jpy'] : 10000;
// ops status feed (u166): published by the agent-side ops job every 30 min
$ops = jload($OPS_FILE); if (!is_array($ops)) $ops = array();
$opsJobs = isset($ops['jobs']) && is_array($ops['jobs']) ? $ops['jobs'] : array();
$opsUpdatedTs = isset($ops['updated']) ? strtotime((string)$ops['updated']) : 0;
$rateUpMap = array();
if (isset($ops['rate_changes']) && is_array($ops['rate_changes'])) {
    foreach ($ops['rate_changes'] as $rc) {
        if (isset($rc['dir']) && $rc['dir'] === 'up' && isset($rc['at']) && (time() - strtotime((string)$rc['at'])) < 14 * 86400) $rateUpMap[$rc['creator_id']] = $rc;
    }
}
$promotedSet = array();
if (isset($ops['promoted_ids']) && is_array($ops['promoted_ids'])) { foreach ($ops['promoted_ids'] as $pid) $promotedSet[$pid] = true; }
$maxPv = 1;
foreach ($daily as $a) { if ($a['pv'] > $maxPv) $maxPv = $a['pv']; }
$csrf = $_SESSION['csrf'];
// Plain-form action button (works without JavaScript): posts api + fields
// with nojs=1 and returns to the given tab with a done flag.
function actform($api, $fields, $ret, $label, $cls, $style = '') {
    $anchor = 'f' . substr(md5($api . json_encode($fields)), 0, 8);
    $h = '<form id="' . $anchor . '" method="post" action="" style="display:inline;scroll-margin-top:180px"><input type="hidden" name="api" value="' . he($api) . '"><input type="hidden" name="nojs" value="1"><input type="hidden" name="ret" value="' . he($ret) . '"><input type="hidden" name="anchor" value="' . $anchor . '"><input type="hidden" name="csrf" value="' . he($GLOBALS['csrf']) . '">';
    foreach ($fields as $k => $v) $h .= '<input type="hidden" name="' . he($k) . '" value="' . he($v) . '">';
    $h .= '<button type="submit" class="' . he($cls) . '"' . ($style ? ' style="' . he($style) . '"' : '') . '>' . $label . '</button></form>';
    return $h;
}
?>
<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>uravid 管理画面</title>
<style>
*{box-sizing:border-box}
body{background:#09090b;color:#f4f4f5;font-family:sans-serif;margin:0;padding:0 12px 84px;font-size:14px}
header{position:sticky;top:0;background:#09090b;z-index:20;padding:10px 0 6px;border-bottom:1px solid #27272a}
.logo{font-size:19px;font-weight:700;background:linear-gradient(90deg,#ff2d55,#8a3ffc);-webkit-background-clip:text;background-clip:text;color:transparent}
.hrow{display:flex;justify-content:space-between;align-items:center;gap:8px}
.small{color:#a1a1aa;font-size:12px}
.badge{display:inline-block;min-width:18px;text-align:center;background:#f43f5e;color:#fff;border-radius:9px;font-size:11px;padding:1px 5px;margin-left:4px}
.kpistrip{display:flex;gap:12px;margin-top:6px;font-size:12px;color:#a1a1aa;flex-wrap:wrap}
.kpistrip b{color:#f4f4f5;font-size:14px;font-variant-numeric:tabular-nums}
h2{font-size:15px;margin:26px 0 8px;color:#f4f4f5}
h2:first-child{margin-top:14px}
table{border-collapse:collapse;width:100%;margin-top:6px}
td,th{border-bottom:1px solid #27272a;padding:5px 6px;text-align:left;vertical-align:top}
.num{text-align:right;font-variant-numeric:tabular-nums}
.cards{display:flex;gap:8px;flex-wrap:wrap}
.card{background:#141418;border:1px solid #27272a;border-radius:12px;padding:10px 12px;min-width:100px;flex:1}
.card b{font-size:21px;display:block;font-variant-numeric:tabular-nums}
.card .lb{color:#a1a1aa;font-size:12px}
.gauge{margin:10px 0}
.gauge .lb{display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px}
.bar{height:9px;background:#27272a;border-radius:5px;overflow:hidden}
.bar i{display:block;height:100%;background:linear-gradient(90deg,#ff2d55,#8a3ffc)}
.bar.weak i{background:#f59e0b}
.stack{display:flex;height:14px;border-radius:7px;overflow:hidden;margin-top:6px}
.stack i{display:block;height:100%}
.pill{display:inline-block;font-size:10px;font-weight:700;border-radius:8px;padding:1px 6px;border:1px solid}
.pill.own{color:#10b981;border-color:#10b981}
.pill.post{color:#06b6d4;border-color:#06b6d4}
.pill.profile{color:#09090b;background:#f59e0b;border-color:#f59e0b}
.pill.direct{color:#fff;background:#f43f5e;border-color:#f43f5e}
.alert{border:1px solid #27272a;border-left:4px solid #f59e0b;background:#141418;border-radius:8px;padding:9px 11px;margin:7px 0}
.alert.high{border-left-color:#f43f5e}
.task{border:1px solid #27272a;background:#141418;border-radius:8px;padding:9px 11px;margin:7px 0}
.task .lv{color:#ff2d55;font-weight:700;font-size:12px;margin-right:6px}
nav{position:fixed;left:0;right:0;bottom:0;background:#0d0d11;border-top:1px solid #27272a;display:flex;z-index:30}
nav a{flex:1;color:#a1a1aa;font-size:12px;padding:10px 2px 14px;text-align:center;text-decoration:none}
nav a.on{color:#f4f4f5;font-weight:700;box-shadow:inset 0 2px 0 #ff2d55}
.tab{display:none}
.tab.on{display:block}
a{color:#7ab8ff}
select,input[type=text],input[type=password]{background:#09090b;color:#f4f4f5;border:1px solid #27272a;border-radius:7px;padding:6px;font-size:13px}
.memo{width:100%;margin-top:4px}
.btn{background:#27272a;color:#f4f4f5;border:0;border-radius:7px;padding:6px 12px;font-size:13px;cursor:pointer}
.btn.grad{background:linear-gradient(90deg,#ff2d55,#8a3ffc);color:#fff}
.reqdone{display:inline-block;background:#065f46;color:#ecfdf5;padding:6px 12px;border-radius:999px;font-size:12px;font-weight:700}
#toast{position:fixed;left:12px;right:12px;bottom:84px;z-index:60;padding:12px 14px;border-radius:12px;font-size:13px;font-weight:700;display:none;box-shadow:0 6px 24px rgba(0,0,0,.5)}
#toast.ok{background:#065f46;color:#ecfdf5}
#toast.ng{background:#7f1d1d;color:#fee2e2}
.fbtn{background:#141418;color:#a1a1aa;border:1px solid #27272a;border-radius:14px;padding:5px 11px;font-size:12px;cursor:pointer;margin:0 4px 6px 0}
.fbtn.on{color:#f4f4f5;border-color:#ff2d55}
.trend{display:flex;align-items:flex-end;gap:2px;height:90px;margin-top:8px}
.trend .col{flex:1;display:flex;align-items:flex-end;gap:1px;height:100%}
.trend .pv{flex:1;background:#3f3f46;border-radius:2px 2px 0 0}
.trend .ck{flex:1;background:linear-gradient(180deg,#ff2d55,#8a3ffc);border-radius:2px 2px 0 0}
.done{opacity:.45}
.msg{color:#10b981}.err{color:#f43f5e}
details summary{cursor:pointer;color:#a1a1aa;font-size:13px;margin-top:8px}
.opsbar{border:1px solid #27272a;background:#101014;border-radius:10px;padding:8px 10px;margin:10px 0 2px;font-size:12px;color:#a1a1aa}
.opsbar .chip{display:inline-block;margin:0 10px 2px 0;white-space:nowrap}
.opsbar .chip b{color:#f4f4f5;font-weight:600}
.opsbar .ok{color:#10b981}
.opsbar .ng{color:#f43f5e;font-weight:700}
.opsbar .warn{color:#f59e0b;font-weight:700}
.opswarnrow{border-top:1px solid #27272a;padding:7px 0 2px;margin-top:6px;color:#f4f4f5;font-size:13px}
.ctrtable{table-layout:fixed;width:100%}
.ctrtable th,.ctrtable td{padding:5px 3px;white-space:nowrap;overflow:hidden}
.ctrtable .num{width:12%}
.ctrtable th:last-child,.ctrtable td:last-child{width:52px;min-width:52px;text-align:center}
.dmmbanner{border:1px solid #065f46;background:#052e22;color:#a7f3d0;border-radius:10px;padding:10px 12px;margin:10px 0 2px;font-size:14px}
/* UI simplify 2026-12-08 */
body{max-width:1100px;margin:0 auto}
table{display:block;overflow-x:auto;white-space:nowrap}
.card{border-radius:14px}
@media(max-width:640px){body{padding:0 8px 84px;font-size:13px}h2{font-size:15px}th,td{padding:6px 4px}}
td:first-child{white-space:normal;word-break:break-all;max-width:180px}
/* UI optimize 2026-12-08 */
h2{margin:22px 0 8px;font-size:16px}
.card,section{margin-bottom:16px}
@media(max-width:640px){
 body{font-size:14px;line-height:1.5}
 th,td{padding:8px 6px}
 /* hide secondary columns on mobile: keep first 5 */
 table th:nth-child(n+6),table td:nth-child(n+6){display:none}
}
body{font-size:12px}h2{font-size:13px}th,td{font-size:11px;padding:4px 3px}.logo{font-size:15px}
body{font-size:12px!important}
th,td{font-size:11px!important;line-height:1.35!important;padding:4px 3px!important}
td:first-child{white-space:nowrap!important;max-width:none!important}
h2{font-size:13px!important}
button{font-size:11px!important;padding:6px 8px!important}
html,body{width:100%;overflow-x:hidden}
*{max-width:100%}
table{width:100%!important}
table{display:table!important;overflow:visible!important;white-space:normal!important;table-layout:fixed;width:100%!important}td,th{word-break:break-all}
/* title wrap fix 2026-12-13: stage1 CSS was in login style; scope to video tables */
.vidtable{table-layout:fixed;width:100%}
.vidtable th:first-child,.vidtable td:first-child{width:58%;white-space:normal!important;word-break:break-word!important;overflow-wrap:anywhere;max-width:none!important}
.vidtable td:first-child a{overflow-wrap:anywhere;word-break:break-word}
.vidtable th.num,.vidtable td.num{white-space:nowrap}
.summaryband{border:1px solid #27272a;background:#101014;border-radius:14px;padding:12px;margin:14px 0 4px}
.summaryband .cards .card{min-width:calc(50% - 4px)}
.syncwarn{border:1px solid #f59e0b;background:#2a1d05;color:#fde68a;border-radius:10px;padding:10px 12px;margin:10px 0;font-size:13px}
/* Command Center stage1 2026-12-13: iPhone UI (moved from login style) */
td:first-child{white-space:normal!important;word-break:break-word!important;overflow-wrap:anywhere;max-width:none!important}
td,th{overflow-wrap:anywhere}
.ctrtable td:first-child,.ctrtable th:first-child{width:34%;white-space:nowrap!important;overflow:hidden;text-overflow:ellipsis}
button,.btn,.fbtn{min-height:44px!important;padding:10px 14px!important;font-size:13px!important}
a.btn{display:inline-flex;align-items:center;justify-content:center}
header a[href="?logout=1"]{display:inline-flex;min-height:44px;align-items:center;padding:0 6px}
nav a{min-height:44px;display:flex;align-items:center;justify-content:center}
details summary{min-height:44px;padding:12px 0;box-sizing:border-box;font-size:14px;color:#f4f4f5}
</style></head><body>
<header>
<div class="hrow"><span class="logo">uravid.</span><a class="btn grad" href="?tab=<?php echo he($tab); ?>&r=<?php echo time(); ?>" style="text-decoration:none">更新</a><span class="small"><?php echo he(gmdate('m/d H:i', $nowTs)); ?> 更新<?php if ($unseenReps > 0) echo '<span class="badge">' . $unseenReps . '</span>'; ?></span></div>
<div class="kpistrip">
<span>今日PV <b><?php echo $t['pv']; ?></b></span>
<span>クリック率 <b><?php echo round($ctrT, 1); ?>%</b></span>
<span>目標PV <b><?php echo round($t['pv'] / 600 * 100); ?>%</b></span>
<span>弱い導線 <b><?php echo $weakOpen; ?></b> 本</span>
<?php if (!empty($_SESSION['admin'])) echo '<span style="margin-left:auto"><a href="?logout=1">ログアウト</a></span>'; ?>
</div>
<div class="hrow" style="margin-top:6px">
<?php $sbUntil = isset($ad['panel_standby_until']) ? (int)$ad['panel_standby_until'] : 0; $sbLeft = $sbUntil - time(); ?>
<?php if ($sbLeft > 0) { ?>
<span class="reqdone">パネル作業スタンバイ中（残り<?php echo (int)ceil($sbLeft / 60); ?>分）</span>
<?php echo actform('standby', array('mode' => 'off'), $tab, 'オフにする', 'btn'); ?>
<?php } else { ?>
<?php echo actform('standby', array('mode' => 'on'), $tab, 'パネル作業スタンバイ（30分）', 'btn'); ?>
<span class="small">オンの間は付け替え処理が優先・増量されます</span>
<?php } ?>
<?php $bf = isset($reqMap['bsky_follow:200']) ? $reqMap['bsky_follow:200'] : null; $bfOn = ($bf && ($bf['status'] === 'pending' || $bf['status'] === 'doing')); if ($bfOn) echo '<span class="reqdone">Blueskyフォロー実行中（全垢）</span>'; else { echo '<span class="small">Blueskyフォロー（全垢）:</span> '; echo actform('request', array('type' => 'bsky_follow', 'target' => '200'), $tab, '200人', 'btn grad') . ' '; } ?>
</div>
</header>
<?php
// ---- ops status bar (u166) ----
$jobAlerts = array();
$jobAck = isset($ad['job_ack']) && is_array($ad['job_ack']) ? $ad['job_ack'] : array();
foreach ($opsJobs as $j) {
    $ageH = !empty($j['last_run']) ? (time() - strtotime((string)$j['last_run'])) / 3600 : 9999;
    $late = $ageH > (float)(isset($j['cadence_h']) ? $j['cadence_h'] : 26) * 1.6;
    $acked = isset($jobAck[$j['id']]) && $jobAck[$j['id']] === (string)(isset($j['last_run']) ? $j['last_run'] : '');
    if ((empty($j['ok']) || $late) && !$acked) $jobAlerts[] = array('job' => $j, 'late' => $late && !empty($j['ok']));
}
$cred = isset($ops['credits']) && is_array($ops['credits']) ? $ops['credits'] : null;
$credDays = $cred && isset($cred['days']) ? (float)$cred['days'] : null;
$opsStale = !$opsUpdatedTs || (time() - $opsUpdatedTs) > 26 * 3600; // ops自動配信は2026-12-30に無効化済みのため鮮度判定は26時間（手動更新前提）
?>
<div class="opsbar">
<?php if ($opsJobs) { ?>
<span class="chip">自動ジョブ <?php echo ($jobAlerts || $opsStale) ? '<span class="ng">要確認 ' . count($jobAlerts) . '件</span>' : '<span class="ok">全て正常</span>'; ?></span>
<?php foreach ($opsJobs as $j) { $bad = false; foreach ($jobAlerts as $ja) { if ($ja['job']['id'] === $j['id']) $bad = true; } ?>
<span class="chip"><?php echo he($j['label']); ?> <b><?php echo !empty($j['last_run']) ? he(gmdate('m/d H:i', strtotime((string)$j['last_run']) + 9 * 3600)) : '-'; ?></b> <?php echo $bad ? '<span class="ng">異常</span>' : '<span class="ok">正常</span>'; ?></span>
<?php } ?>
<?php } else { echo '<span class="chip">運用ステータスはまだ届いていません</span>'; } ?>
<?php if ($cred) { ?><span class="chip">API残量 <b><?php echo isset($cred['balance']) ? number_format((int)$cred['balance']) : '-'; ?>（約<?php echo $credDays !== null ? (int)round($credDays) : '-'; ?>日）</b><?php if ($credDays !== null && $credDays < 7) echo ' <span class="ng">補充が必要</span>'; elseif ($credDays !== null && $credDays < 14) echo ' <span class="warn">残りわずか</span>'; ?></span><?php } ?>
<span class="chip">状態の最終更新 <?php echo $opsUpdatedTs ? he(gmdate('m/d H:i', $opsUpdatedTs + 9 * 3600)) : '-'; ?><?php if ($opsStale && $opsJobs) echo ' <span class="warn">更新が止まっています</span>'; ?></span>
<?php foreach ($jobAlerts as $ja) { $j = $ja['job']; $rid = isset($j['retry_id']) && $j['retry_id'] ? $j['retry_id'] : $j['id']; $rq = isset($reqMap['retry:' . $rid]) ? $reqMap['retry:' . $rid] : null; $rqOn = $rq && ($rq['status'] === 'pending' || $rq['status'] === 'doing'); ?>
<div class="opswarnrow"><?php echo he($j['label']); ?>が<?php echo $ja['late'] ? '予定より遅れています' : '失敗しています'; ?><?php if (!empty($j['detail'])) echo '（' . he($j['detail']) . '）'; ?> <?php if ($rqOn) echo '<span class="reqdone">再試行を依頼済み</span>'; else echo actform('request', array('type' => 'retry', 'target' => $rid), $tab, '再試行を頼む', 'btn'); ?> <?php echo actform('job_ack', array('id' => $j['id'], 'run' => isset($j['last_run']) ? $j['last_run'] : ''), $tab, '対処済みにする', 'btn'); ?></div>
<?php } ?>
<?php if ($credDays !== null && $credDays < 7) { ?><div class="opswarnrow">TweetAPI の残量が約<?php echo (int)round($credDays); ?>日分です。補充は TweetAPI の支払いページから行ってください</div><?php } ?>
</div>
<?php if ($authMsg) echo '<p class="msg">' . he($authMsg) . '</p>'; ?>
<?php if (isset($_GET['done'])) echo '<p class="msg">' . ($_GET['done'] === '1' ? '完了しました' : '送信に失敗しました。もう一度お試しください') . '</p>'; ?>
<?php if ($authError) echo '<p class="err">' . he($authError) . '</p>'; ?>

<?php if ($tab === 'home') { ?><section class="tab on" id="tab-home">
<h2>経営サマリー（<?php echo he($curMonth); ?>）</h2>
<div class="summaryband">
<?php if (!$salesOk) { ?>
<div class="syncwarn">売上データ未同期です。金額は表示しません（欠損を0円として扱いません）。次回ops更新（手動）で同期されます。</div>
<?php } elseif ($salesStale) { ?>
<div class="syncwarn">売上データの鮮度が超過しています。最後の正常値を表示中です。サーバー同期: <?php echo $salesSyncedAt ? he($salesSyncedAt) : '未同期'; ?></div>
<?php } ?>
<?php if ($salesOk) { $sm = $salesMonth; $exp = $sm ? (int)$sm['expected_jpy'] : 0; $pct = $salesTarget > 0 ? round($exp / $salesTarget * 100, 1) : 0; ?>
<div class="cards">
<div class="card"><span class="lb">月間見込報酬</span><b>¥<?php echo number_format($exp); ?></b></div>
<div class="card"><span class="lb">通常報酬</span><b>¥<?php echo number_format($sm ? (int)$sm['normal_jpy'] : 0); ?></b></div>
<div class="card"><span class="lb">ボーナス</span><b>¥<?php echo number_format($sm ? (int)$sm['bonus_jpy'] : 0); ?></b></div>
<div class="card"><span class="lb">確定報酬</span><b>¥<?php echo number_format($sm ? (int)$sm['confirmed_jpy'] : 0); ?></b></div>
<div class="card"><span class="lb">購入件数</span><b><?php echo $sm ? (int)$sm['count'] : 0; ?>件</b></div>
<div class="card"><span class="lb">否認</span><b>¥<?php echo number_format($sm ? (int)$sm['denied_jpy'] : 0); ?></b></div>
<?php $mx = isset($sales['metrics']) && is_array($sales['metrics']) ? $sales['metrics'] : array(); ?>
<div class="card"><span class="lb">実効報酬率<?php echo !empty($mx['scope_month']) ? '（' . he($mx['scope_month']) . '）' : ''; ?></span><b><?php echo isset($mx['effective_reward_rate_pct']) && $mx['effective_reward_rate_pct'] !== null ? number_format((float)$mx['effective_reward_rate_pct'], 1) . '%' : '未確認'; ?></b></div>
<div class="card"><span class="lb">否認率（件数）</span><b><?php echo isset($mx['denial_rate_count_pct']) && $mx['denial_rate_count_pct'] !== null ? number_format((float)$mx['denial_rate_count_pct'], 1) . '%' : '未確認'; ?></b></div>
</div>
<?php if ($mx) { ?><p class="small">実効報酬率: 見込+確定報酬 ¥<?php echo number_format((int)($mx['effective_reward_basis_jpy'] ?? 0)); ?> ÷ 商品売上総額 <?php echo isset($mx['product_gross_jpy']) && $mx['product_gross_jpy'] !== null ? '¥' . number_format((int)$mx['product_gross_jpy']) : '未確認'; ?>（ボーナス込み）／否認率: <?php echo (int)($mx['denied_count'] ?? 0); ?>件・¥<?php echo number_format((int)($mx['denied_jpy'] ?? 0)); ?>（金額ベース <?php echo isset($mx['denial_rate_amount_pct']) && $mx['denial_rate_amount_pct'] !== null ? number_format((float)$mx['denial_rate_amount_pct'], 1) . '%' : '未確認'; ?>）<?php if (!empty($mx['provisional'])) echo '／確定前の見込時点の暫定値（見込' . (int)($mx['pending_count'] ?? 0) . '件・確定' . (int)($mx['confirmed_count'] ?? 0) . '件）'; ?></p><?php } ?>
<div class="gauge"><div class="lb"><span>月間目標 ¥<?php echo number_format($salesTarget); ?> 達成率</span><span><?php echo $pct; ?>%・残額 ¥<?php echo number_format(max(0, $salesTarget - $exp)); ?></span></div><div class="bar"><i style="width:<?php echo min(100, $pct); ?>%"></i></div></div>
<p class="small">運営費: 未確認／確定利益: 未算出<br>売上確認日時（台帳集計）: <?php echo $salesCheckedAt ? he($salesCheckedAt) : '未確認'; ?>／サーバー同期日時: <?php echo $salesSyncedAt ? he($salesSyncedAt) : '未同期'; ?><?php if (!empty($sales['last_sale_at'])) echo '／直近売上: ' . he($sales['last_sale_at']); ?></p>
<?php } ?>
</div>
<?php $ss = isset($ops['site_status']) && is_array($ops['site_status']) ? $ops['site_status'] : array(); if ($ss) { $cat = isset($ss['catalog']) && is_array($ss['catalog']) ? $ss['catalog'] : null; $gsc = isset($ss['gsc']) && is_array($ss['gsc']) ? $ss['gsc'] : null; $host = isset($ss['hosting']) && is_array($ss['hosting']) ? $ss['hosting'] : null; ?>
<h2>サイト現況</h2>
<div class="cards">
<div class="card"><span class="lb">カタログ</span><b><?php echo $cat ? number_format((int)$cat['videos']) . '本・' . (int)$cat['creators'] . '人' : '未確認'; ?></b></div>
<div class="card"><span class="lb">導線 own/post/profile</span><b><?php echo $cat ? (int)$cat['own'] . '/' . (int)$cat['post'] . '/' . (int)$cat['profile'] : '未確認'; ?></b></div>
<div class="card"><span class="lb">sitemap URL</span><b><?php echo isset($ss['sitemap_urls']) && $ss['sitemap_urls'] !== null ? number_format((int)$ss['sitemap_urls']) : '未確認'; ?></b></div>
<div class="card"><span class="lb">検索クリック（28日）</span><b><?php echo $gsc ? number_format((int)$gsc['clicks28']) : '未確認'; ?></b></div>
<div class="card"><span class="lb">検索表示（28日）</span><b><?php echo $gsc ? number_format((int)$gsc['impressions28']) : '未確認'; ?></b></div>
<div class="card"><span class="lb">検索CTR / 平均順位</span><b><?php echo $gsc ? he((string)$gsc['ctr_pct']) . '% / ' . he((string)$gsc['position']) : '未確認'; ?></b></div>
<div class="card"><span class="lb">インデックス登録済み</span><b><?php echo $gsc ? number_format((int)$gsc['indexed']) . 'ページ' : '未確認'; ?></b></div>
<div class="card"><span class="lb">検索別名</span><b><?php echo isset($ss['search_aliases']) && $ss['search_aliases'] !== null ? number_format((int)$ss['search_aliases']) . '件' : '未確認'; ?></b></div>
<div class="card"><span class="lb">検索0件 滞留</span><b><?php echo isset($ss['search_pending']) && $ss['search_pending'] !== null ? (int)$ss['search_pending'] . '件' : '未確認'; ?></b></div>
<div class="card"><span class="lb">要確認動画</span><b><?php echo !empty($ss['review_videos']) ? count($ss['review_videos']) . '本' : 'なし'; ?></b></div>
</div>
<p class="small"><?php if ($gsc) echo 'Search Console最終確認: ' . he((string)$gsc['date']) . '（過去28日）'; ?><?php if ($host) echo '／ホスティング: ' . he((string)$host['provider']) . ' 請求' . he((string)$host['invoice']) . ' ' . he((string)$host['status']) . '・期間 ' . he((string)$host['period']); ?><?php if (!empty($ss['review_videos'])) { echo '／要確認: '; foreach ($ss['review_videos'] as $rv) echo '<a href="https://uravid.com/v/' . he((string)$rv) . '.html">' . he((string)$rv) . '</a> '; } ?></p>
<?php } ?>
<?php if ($alerts) { ?><h2>重要な警告</h2>
<?php foreach ($alerts as $a) echo '<div class="alert' . ($a['lv'] === 'high' ? ' high' : '') . '">' . he($a['text']) . '</div>'; } ?>
<h2>今日やること</h2>
<?php foreach ($tasks as $tk) { echo '<div class="task"><span class="lv">' . he($tk['lv']) . '</span>' . $tk['text'] . ($tk['tab'] ? ' <a href="?tab=' . $tk['tab'] . '">開く</a>' : '') . '</div>'; } ?>
<h2>目標ゲージ</h2>
<div class="gauge"><div class="lb"><span>日次PV</span><span><?php echo $t['pv']; ?> / 600</span></div><div class="bar"><i style="width:<?php echo min(100, round($t['pv'] / 600 * 100)); ?>%"></i></div></div>
<div class="gauge"><div class="lb"><span>回遊（PV/人）</span><span><?php echo round($cirT, 2); ?> / 3.5</span></div><div class="bar"><i style="width:<?php echo min(100, round($cirT / 3.5 * 100)); ?>%"></i></div></div>
<div class="gauge"><div class="lb"><span>訪問者クリック率</span><span><?php echo round($ctrT, 1); ?>% / 25%</span></div><div class="bar"><i style="width:<?php echo min(100, round($ctrT / 25 * 100)); ?>%"></i></div></div>
<p class="small">昨日: PV <?php echo $yday['pv']; ?> / 回遊 <?php echo round($cirY, 2); ?> / クリック率 <?php echo round($ctrY, 1); ?>%</p>

<h2>今日の数字</h2>
<div class="cards">
<div class="card"><span class="lb">PV（着地 <?php echo $t['lpv']; ?>）</span><b><?php echo $t['pv']; ?></b></div>
<div class="card"><span class="lb">訪問者</span><b><?php echo $visitorsT; ?></b></div>
<div class="card"><span class="lb">再生</span><b><?php echo $t['plays']; ?></b></div>
<div class="card"><span class="lb">クリック</span><b><?php echo $t['clicks']; ?></b></div>
<div class="card"><span class="lb">お気に入り</span><b><?php echo $t['favs']; ?></b></div>
<div class="card"><span class="lb">直近7日PV</span><b><?php echo $week['pv']; ?></b></div>
<div class="card"><span class="lb">FANZAクリック</span><b><?php echo $t['fanza_clicks']; ?></b></div>
<div class="card"><span class="lb">FANZA商品表示</span><b><?php echo $t['fanza_btn_views'] ?? 0; ?></b></div>
<div class="card"><span class="lb">リール開放</span><b><?php echo $t['reel_opens']; ?></b></div>
<div class="card"><span class="lb">年齢確認 表示/通過</span><b><?php echo $t['age_shows']; ?>/<?php echo $t['age_passes']; ?></b></div>
<div class="card"><span class="lb">ほしい</span><b><?php echo $t['wants']; ?></b></div>
<div class="card"><span class="lb">年齢確認通過率</span><b><?php echo $t['age_shows'] ? round($t['age_passes']/$t['age_shows']*100) : 0; ?>%</b></div>
</div>

<h2>動画別CTR Top20（日次ユニーク合計）</h2>
<table class="ctrtable"><tr><th>動画</th><th class="num">閲覧者</th><th class="num">myfans CTR</th><th class="num">FANZA CTR</th><th>信頼度</th></tr>
<?php foreach (($t['ctr_by'] ?? array()) as $r) { $rel = ($r['viewers'] < 30 || ($r['myfans_clicks'] + $r['fanza_clicks']) < 3) ? '参考' : ($r['viewers'] < 100 ? '中' : '高'); echo '<tr><td>' . he($r['id']) . '</td><td class="num">' . $r['viewers'] . '</td><td class="num">' . $r['myfans_ctr'] . '%</td><td class="num">' . $r['fanza_ctr'] . '%</td><td>' . $rel . '</td></tr>'; } ?>
</table>
<?php foreach (array(array('7日間', $week), array('28日間', $month)) as $pair) { ?>
<details><summary>動画別CTR Top20（<?php echo $pair[0]; ?>・日次ユニーク合計）を開く</summary>
<table class="ctrtable"><tr><th>動画</th><th class="num">閲覧者</th><th class="num">myfans CTR</th><th class="num">FANZA CTR</th><th class="num">合計CTR</th><th class="num">表示率</th><th class="num">表示者CTR</th><th class="num">90%到達</th><th class="num">再生者数</th><th class="num">同日再生者クリック率</th><th class="num">お気に入りユーザー数</th><th>信頼度</th></tr>
<?php foreach ($pair[1]['ctr_by'] as $r) { $rel = ($r['viewers'] < 30 || $r['total_clicks'] < 3) ? '参考' : ($r['viewers'] < 100 ? '中' : '高'); echo '<tr><td>' . he($r['id']) . '</td><td class="num">' . $r['viewers'] . '</td><td class="num">' . $r['myfans_ctr'] . '%</td><td class="num">' . $r['fanza_ctr'] . '%</td><td class="num">' . $r['total_ctr'] . '%</td><td class="num">' . (isset($r['btn_rate'])?$r['btn_rate']:0) . '%</td><td class="num">' . (isset($r['viewer_ctr'])?$r['viewer_ctr']:0) . '%</td><td class="num">' . (isset($r['p90'])?$r['p90']:0) . '</td><td class="num">' . (isset($r['players'])?$r['players']:0) . '</td><td class="num">' . (isset($r['player_click_rate'])?$r['player_click_rate']:0) . '%</td><td class="num">' . (isset($r['fav_users'])?$r['fav_users']:0) . '</td><td>' . $rel . '</td></tr>'; } ?>
</table></details>
<?php } ?>
<h2>依頼の状況</h2>
<?php
if ($activeReqs) { foreach ($activeReqs as $r) echo '<div class="task"><span class="lv">' . ($r['status'] === 'doing' ? '対応中' : '依頼中') . '</span>' . he($r['label']) . '<br><span class="small">' . he($r['created']) . ' 依頼' . ($r['note'] ? ' ・ ' . he($r['note']) : '') . '</span></div>'; }
else echo '<p class="small">対応中の依頼はありません。各タブの「頼む」ボタンから依頼できます</p>';
if ($doneReqs) { echo '<details><summary>終わった依頼</summary>'; foreach ($doneReqs as $r) echo '<div class="task"><span class="lv">' . ($r['status'] === 'done' ? '完了' : '失敗') . '</span>' . he($r['label']) . ($r['note'] ? '<br><span class="small">' . he($r['note']) . '</span>' : '') . '</div>'; echo '</details>'; }
?>

<h2>直近30日の推移（グレー=PV / ネオン=クリック）</h2>
<div class="trend">
<?php foreach ($days as $d) { $a = $daily[$d]; $ph = $maxPv > 0 ? max(2, round($a['pv'] / $maxPv * 100)) : 2; $maxCk = 1; foreach ($daily as $x) { if ($x['clicks'] > $maxCk) $maxCk = $x['clicks']; } $ch = max(2, round($a['clicks'] / $maxCk * 100)); ?>
<div class="col" title="<?php echo he($d); ?> PV<?php echo $a['pv']; ?> クリック<?php echo $a['clicks']; ?>"><div class="pv" style="height:<?php echo $ph; ?>%"></div><div class="ck" style="height:<?php echo $ch; ?>%"></div></div>
<?php } ?>
</div>
<table><tr><th>日付</th><th class="num">PV</th><th class="num">訪問者</th><th class="num">再生</th><th class="num">クリック</th><th class="num">お気に入り</th></tr>
<?php foreach (array_slice(array_reverse($days), 0, 7) as $d) { $a = $daily[$d]; ?>
<tr><td><?php echo he($d); ?></td><td class="num"><?php echo $a['pv']; ?></td><td class="num"><?php echo count($a['users']); ?></td><td class="num"><?php echo $a['plays']; ?></td><td class="num"><?php echo $a['clicks']; ?></td><td class="num"><?php echo $a['favs']; ?></td></tr>
<?php } ?>
</table>
<details><summary>残り23日分を見る</summary>
<table><tr><th>日付</th><th class="num">PV</th><th class="num">訪問者</th><th class="num">再生</th><th class="num">クリック</th><th class="num">お気に入り</th></tr>
<?php foreach (array_slice(array_reverse($days), 7) as $d) { $a = $daily[$d]; ?>
<tr><td><?php echo he($d); ?></td><td class="num"><?php echo $a['pv']; ?></td><td class="num"><?php echo count($a['users']); ?></td><td class="num"><?php echo $a['plays']; ?></td><td class="num"><?php echo $a['clicks']; ?></td><td class="num"><?php echo $a['favs']; ?></td></tr>
<?php } ?>
</table></details>

<h2>有望動画（高クリック率・X未宣伝）</h2>
<?php
$cand = array();
foreach ($week['playsBy'] as $id => $pc) {
    if ($pc < 5 || isset($promotedSet[$id]) || isset($promoSet[$id])) continue;
    $ck2 = isset($week['clicksBy'][$id]) ? $week['clicksBy'][$id] : 0;
    if ($ck2 < 1) continue;
    $cand[$id] = array('plays' => $pc, 'clicks' => $ck2, 'ctr' => $ck2 / $pc);
}
uasort($cand, function ($a, $b) { if ($a['ctr'] !== $b['ctr']) return $a['ctr'] < $b['ctr'] ? 1 : -1; return $b['plays'] - $a['plays']; });
$cand = array_slice($cand, 0, 3, true);
if ($cand) { ?>
<table class="vidtable"><tr><th>動画</th><th class="num">再生</th><th class="num">クリック</th><th class="num">CTR</th></tr>
<?php foreach ($cand as $id => $c) { echo '<tr><td><a href="https://uravid.com/v/' . he($id) . '.html">' . he(mb_substr(isset($title[$id]) ? $title[$id] : $id, 0, 40)) . '</a> <span class="pill ' . he($linkOf[$id]) . '">' . he(strtoupper($linkOf[$id])) . '</span><br>' . actform('promo_add', array('id' => $id), 'home', '次のX枠で宣伝', 'btn') . '</td><td class="num">' . $c['plays'] . '</td><td class="num">' . $c['clicks'] . '</td><td class="num">' . round($c['ctr'] * 100, 1) . '%</td></tr>'; } ?>
</table>
<?php } else { echo '<p class="small">今週の候補はありません（再生5回以上・クリックあり・X未宣伝の動画が出ます）</p>'; } ?>

<h2>次の自動投稿</h2>
<?php
// 2026-12-28現行体制: X宣伝4枠＋ガチャ22:00。Bluesky宣伝は定時枠を廃止し
// フォロー成功2回に1回の連動投稿（5垢・最大1日8本/垢）のため定時表示しない。
$slots = array(
    array('13:54', 'X宣伝（発見・新着）'),
    array('18:54', 'X宣伝（共感）'),
    array('20:54', 'X宣伝（人気）'),
    array('22:00', 'Xガチャ宣伝'),
    array('23:14', 'X宣伝（深夜）'),
);
$nowHM = gmdate('H:i', $nowTs);
$nextSlots = array();
foreach ($slots as $sl) { if ($sl[0] > $nowHM) $nextSlots[] = $sl; }
if (!$nextSlots) { foreach ($slots as $sl) $nextSlots[] = array($sl[0], $sl[1] . '（明日）'); }
echo '<p class="small">次は <b>' . he($nextSlots[0][0]) . ' ' . he($nextSlots[0][1]) . '</b>';
if (isset($nextSlots[1])) echo '、その次は ' . he($nextSlots[1][0]) . ' ' . he($nextSlots[1][1]);
if (isset($nextSlots[2])) echo '、' . he($nextSlots[2][0]) . ' ' . he($nextSlots[2][1]);
echo '</p>';
?>

<h2>死に筋動画（今週再生多いのにクリック0）</h2>
<?php
$dead = array();
foreach ($week['playsBy'] as $id => $pc) {
    if ($pc < 10) continue;
    $ck2 = isset($week['clicksBy'][$id]) ? $week['clicksBy'][$id] : 0;
    if ($ck2 > 0) continue;
    $dead[$id] = $pc;
}
arsort($dead);
$dead = array_slice($dead, 0, 5, true);
if ($dead) { ?>
<table class="vidtable"><tr><th>動画</th><th class="num">再生</th><th class="num">クリック</th></tr>
<?php foreach ($dead as $id => $pc) { $rq = isset($reqMap['link:' . $id]) ? $reqMap['link:' . $id] : null; $btn = ($rq && ($rq['status'] === 'pending' || $rq['status'] === 'doing')) ? '<span class="reqdone">付け替え依頼済み</span>' : actform('request', array('type' => 'link', 'target' => $id), 'home', '付け替えを頼む', 'btn grad'); echo '<tr><td><a href="https://uravid.com/v/' . he($id) . '.html">' . he(mb_substr(isset($title[$id]) ? $title[$id] : $id, 0, 40)) . '</a> <span class="pill ' . he($linkOf[$id]) . '">' . he(strtoupper($linkOf[$id])) . '</span><br>' . $btn . '</td><td class="num">' . $pc . '</td><td class="num">0</td></tr>'; } ?>
</table>
<?php } else { echo '<p class="small">今週の死に筋はありません（再生10回以上・クリック0の動画が出ます）</p>'; } ?>
</section>
<?php } ?>
<?php if ($tab === 'links') { ?><section class="tab on" id="tab-links">
<h2>導線の内訳（全<?php echo $totalV; ?>本）</h2>
<div class="stack">
<i style="width:<?php echo round($linkCount['own'] / $totalV * 100, 1); ?>%;background:#10b981"></i>
<i style="width:<?php echo round($linkCount['post'] / $totalV * 100, 1); ?>%;background:#06b6d4"></i>
<i style="width:<?php echo round($linkCount['profile'] / $totalV * 100, 1); ?>%;background:#f59e0b"></i>
<i style="width:<?php echo round($linkCount['direct'] / $totalV * 100, 1); ?>%;background:#f43f5e"></i>
</div>
<p class="small">own <?php echo $linkCount['own']; ?> / post <?php echo $linkCount['post']; ?> / profile <?php echo $linkCount['profile']; ?> / direct <?php echo $linkCount['direct']; ?> — 強い導線 <?php echo round($strongPct, 1); ?>%</p>

<h2>own化優先クリエイター（post残りが多い順・上位10）</h2>
<?php
$ownAgg = array();
foreach ($linkOf as $vid2 => $lt2) {
  $cid3 = $v2c[$vid2];
  if (!isset($ownAgg[$cid3])) $ownAgg[$cid3] = array('own'=>0,'post'=>0,'score'=>0);
  if ($lt2 === 'own') $ownAgg[$cid3]['own']++;
  if ($lt2 === 'post') { $ownAgg[$cid3]['post']++; $ownAgg[$cid3]['score'] += (isset($week['clicksBy'][$vid2]) ? $week['clicksBy'][$vid2]*10 : 0) + (isset($week['playsBy'][$vid2]) ? $week['playsBy'][$vid2] : 0); }
}
foreach ($ownAgg as $cid3 => $a3) { $r3 = isset($ratesMap[$cid3]) && $ratesMap[$cid3]['kind']==='post' ? $ratesMap[$cid3]['pct'] : 10; $ownAgg[$cid3]['score'] = $ownAgg[$cid3]['score'] * $r3 * (isset($salesCreators[$cid3]) ? 2 : 1); }
uasort($ownAgg, function($a,$b){ return $b['score'] - $a['score']; });
$shown3 = 0;
foreach ($ownAgg as $cid3 => $a3) { if ($a3['post']===0 || $shown3>=10) continue; $shown3++; echo '<div class="task"><b>' . he($cname[$cid3]) . '</b> own ' . $a3['own'] . ' / post ' . $a3['post'] . ' <span class="small">優先スコア ' . number_format($a3['score']) . '</span></div>'; }
?>
<h2>弱い導線の作業リスト（残り <?php echo $weakOpen; ?> 本）</h2>
<?php if ($weakOpen === 0) echo '<p class="small">弱い導線（profile / direct）はありません。全動画が own / post 導線です。</p>'; ?>
<p class="small">なぐも・SAMOARI・裏垢Japan（発行不可のため月1チェック対象）は、このリストから除外しています。</p>
<p><?php $rb = isset($reqMap['link_bulk:all']) ? $reqMap['link_bulk:all'] : null; if ($rb && ($rb['status'] === 'pending' || $rb['status'] === 'doing')) echo '<span class="reqdone">一括付け替えを受け付け中' . ($rb['note'] ? '（' . he($rb['note']) . '）' : '') . '</span>'; else echo actform('request', array('type' => 'link_bulk', 'target' => 'all'), 'links', '弱い導線を全部まとめて依頼', 'btn grad'); ?> <span class="small">依頼処理ジョブは現在停止中です（定期実行上限対応）。処理は手動で行います</span></p>
<p class="small">並び替え:
<a href="?tab=links&wsort=plays"<?php if ($wsort === 'plays') echo ' style="color:#fff;font-weight:700"'; ?>>再生数順</a> ・
<a href="?tab=links&wsort=prio"<?php if ($wsort === 'prio') echo ' style="color:#fff;font-weight:700"'; ?>>優先度順</a>
<?php if ($wsort === 'prio') echo '（優先度 = (7日クリック×10＋7日再生) × 確認済み報酬率 × 売上実績係数。売上実績ありは2倍、率が未確認の人は10%として計算。報酬率が上がった人の動画は3倍で計算）'; ?></p>
<div>
<button class="fbtn on" data-f="all">全部</button><button class="fbtn" data-f="open">未対応</button><button class="fbtn" data-f="profile">profileのみ</button><button class="fbtn" data-f="direct">directのみ</button><button class="fbtn" data-f="done">対応済・保留</button>
</div>
<input type="text" id="weakSearch" placeholder="タイトル・人で絞る" style="width:100%;margin:4px 0 8px">
<div id="weakList">
<?php foreach ($weakSorted as $id) {
    $st = isset($ad['videos'][$id]['status']) ? $ad['videos'][$id]['status'] : '';
    $memo = isset($ad['videos'][$id]['memo']) ? $ad['videos'][$id]['memo'] : '';
    $p = isset($week['playsBy'][$id]) ? $week['playsBy'][$id] : 0;
    $cc = isset($week['clicksBy'][$id]) ? $week['clicksBy'][$id] : 0;
?>
<div class="task weak-row<?php echo ($st === '対応済') ? ' done' : ''; ?>" data-link="<?php echo he($linkOf[$id]); ?>" data-status="<?php echo he($st); ?>" data-text="<?php echo he(mb_strtolower($title[$id] . ' ' . $cname[$v2c[$id]])); ?>">
<div><a href="https://uravid.com/v/<?php echo he($id); ?>.html"><?php echo he(mb_substr($title[$id], 0, 44)); ?></a> <span class="pill <?php echo he($linkOf[$id]); ?>"><?php echo he(strtoupper($linkOf[$id])); ?></span></div>
<div class="small"><?php echo he($cname[$v2c[$id]]); ?> ・ 7日再生 <?php echo $p; ?> ・ クリック <?php echo $cc; ?> ・ 累計再生 <?php echo number_format($viewsOf[$id]); ?><?php if (isset($ratesMap[$v2c[$id]]) && $ratesMap[$v2c[$id]]['kind'] === 'post') echo ' ・ 確認済み報酬率 ' . $ratesMap[$v2c[$id]]['pct'] . '%'; ?><?php if (isset($rateUpMap[$v2c[$id]])) echo ' ・ <b style="color:#10b981">報酬率UP ' . (int)$rateUpMap[$v2c[$id]]['old'] . '%→' . (int)$rateUpMap[$v2c[$id]]['new'] . '%</b>'; ?></div>
<form method="post" action="" style="margin-top:5px">
<input type="hidden" name="api" value="video"><input type="hidden" name="nojs" value="1"><input type="hidden" name="ret" value="links"><input type="hidden" name="csrf" value="<?php echo he($csrf); ?>"><input type="hidden" name="id" value="<?php echo he($id); ?>">
<select name="status">
<option value=""<?php echo $st === '' ? ' selected' : ''; ?>>未設定</option>
<?php foreach (array('未確認', '確認済', '対応済', '保留') as $o) echo '<option' . ($st === $o ? ' selected' : '') . '>' . $o . '</option>'; ?>
</select>
<input type="text" name="memo" placeholder="メモ" value="<?php echo he($memo); ?>">
<button type="submit" class="btn">保存</button>
</form>
<div style="margin-top:5px"><?php $rq = isset($reqMap['link:' . $id]) ? $reqMap['link:' . $id] : null; if ($rq && ($rq['status'] === 'pending' || $rq['status'] === 'doing')) echo '<span class="reqdone">付け替え依頼済み（' . ($rq['status'] === 'doing' ? '対応中' : '依頼中') . '）</span>'; else echo actform('request', array('type' => 'link', 'target' => $id), 'links', '付け替えを頼む', 'btn grad'); ?><?php if (isset($rateUpMap[$v2c[$id]])) { echo ' '; if (isset($promoSet[$id])) echo '<span class="reqdone">宣伝予約済</span>'; else echo actform('promo_add', array('id' => $id), 'links', '次のX枠で宣伝', 'btn'); } ?></div>
</div>
<?php } ?>
</div>

<?php if ($ad['history']) { ?>
<h2>改善の履歴</h2>
<table><tr><th>日付</th><th>動画</th><th>変化</th></tr>
<?php foreach (array_slice(array_reverse($ad['history']), 0, 15) as $h) { echo '<tr><td>' . he($h['date']) . '</td><td><a href="https://uravid.com/v/' . he($h['id']) . '.html">' . he(mb_substr(isset($title[$h['id']]) ? $title[$h['id']] : $h['id'], 0, 36)) . '</a></td><td>' . he($h['from']) . ' → ' . he($h['to']) . '</td></tr>'; } ?>
</table>
<?php } ?>

<h2>動画別パフォーマンス（直近7日・再生数順 Top20）</h2>
<table><tr><th>動画</th><th class="num">再生</th><th class="num">クリック</th><th class="num">CTR</th><th class="num">お気に入り</th></tr>
<?php
$rows = $week['playsBy']; arsort($rows); $rows = array_slice($rows, 0, 20, true);
foreach ($rows as $id => $pc) {
    $cc = isset($week['clicksBy'][$id]) ? $week['clicksBy'][$id] : 0;
    $fc = isset($week['favsBy'][$id]) ? $week['favsBy'][$id] : 0;
    $ctr = $pc > 0 ? round($cc / $pc * 100, 1) : 0;
    $pq = isset($promoSet[$id]) ? '<br><span class="reqdone">宣伝予約済</span>' : '<br>' . actform('promo_add', array('id' => $id), 'links', '次のX枠で宣伝', 'btn');
    echo '<tr><td><a href="https://uravid.com/v/' . he($id) . '.html">' . he(mb_substr(isset($title[$id]) ? $title[$id] : $id, 0, 40)) . '</a> <span class="pill ' . he($linkOf[$id]) . '">' . he(strtoupper($linkOf[$id])) . '</span>' . $pq . '</td>'
       . '<td class="num">' . $pc . '</td><td class="num">' . $cc . '</td><td class="num">' . $ctr . '%</td><td class="num">' . $fc . '</td></tr>';
}
?>
</table>

<h2>問題報告（最新20件）<?php if ($unseenReps > 0) echo '<span class="badge">' . $unseenReps . '</span>'; ?></h2>
<?php if (!empty($_GET['confirm_hide'])) { $hv = preg_replace('/[^a-z0-9_]/i', '', (string)$_GET['confirm_hide']); ?>
<div class="task" style="border:1px solid #7f1d1d;padding:10px;margin:10px 0">
<p style="margin:0 0 8px"><b>「<?php echo he(mb_substr(isset($title[$hv]) ? $title[$hv] : $hv, 0, 40)); ?>」を非公開にしますか？</b><br><span class="small">サイトのカタログとページから即時で消えます。後処理（恒久除外）も自動で依頼されます。</span></p>
<?php echo actform('hide_video', array('id' => $hv), 'links', '本当に非公開にする', 'btn'); ?> <a class="btn" href="?tab=links">やめる</a>
</div>
<?php } ?>
<?php if ($reps) { ?>
<?php if ($unseenReps > 0) echo '<p>' . actform('reports_seen', array('ts' => $latestRepTs), 'links', '全部確認済みにする', 'btn') . '</p>'; ?>
<table><tr><th>日時</th><th>動画</th><th>種類</th><th>内容</th></tr>
<?php foreach (array_slice($reps, 0, 20) as $e) { $t2 = isset($title[$e['v']]) ? $title[$e['v']] : ''; $rq = isset($reqMap['report:' . $e['v']]) ? $reqMap['report:' . $e['v']] : null; $rqh = ($rq && ($rq['status'] === 'pending' || $rq['status'] === 'doing')) ? '<br><span class="reqdone">対応依頼中</span>' : '<br>' . actform('request', array('type' => 'report', 'target' => $e['v']), 'links', '対応を頼む', 'btn grad'); if ($e['reason'] === '権利侵害の申告' || $e['reason'] === '不適切な掲載') { $rqh .= isset($ad['hidden'][$e['v']]) ? '<br><span class="reqdone">非公開済み</span>' : '<br><a class="btn" style="background:#7f1d1d;color:#fee2e2" href="?tab=links&confirm_hide=' . he($e['v']) . '">非公開にする（緊急退避）</a>'; } echo '<tr><td>' . he($e['ts']) . '</td><td><a href="/v/' . he($e['v']) . '.html">' . he($e['v']) . '</a> ' . he(mb_substr($t2, 0, 24)) . '</td><td>' . he($e['reason']) . '</td><td>' . he(mb_substr(isset($e['detail']) ? $e['detail'] : '', 0, 80)) . $rqh . '</td></tr>'; } ?>
</table>
<?php } else { echo '<p class="small">まだ報告はありません</p>'; } ?>
</section>
<?php } ?>
<?php if ($tab === 'traffic') { ?><section class="tab on" id="tab-traffic">
<h2>SNSモニター</h2>
<?php $xs = isset($ops['x_slots']) && is_array($ops['x_slots']) ? $ops['x_slots'] : array(); if ($xs) { ?>
<table><tr><th>X宣伝枠</th><th class="num">7日投稿</th><th class="num">成功</th><th class="num">今日の着地</th></tr>
<?php foreach ($xs as $sl) { echo '<tr><td>' . he($sl['label']) . '</td><td class="num">' . (int)$sl['posts7'] . '</td><td class="num">' . (int)$sl['ok7'] . '</td><td class="num">' . (int)$sl['landings_today'] . '</td></tr>'; } ?>
</table>
<?php } else { echo '<p class="small">X宣伝枠の集計は次の配信から表示されます</p>'; } ?>
<?php if (isset($ops['x_search']) && is_array($ops['x_search'])) { $xs2 = $ops['x_search']; ?>
<p>X検索：<b><?php echo he($xs2['status']); ?></b><?php if (!empty($xs2['checked_at'])) echo '（最終確認 ' . he($xs2['checked_at']) . '）'; ?><?php if (!empty($xs2['next_check'])) echo ' ・ 次回確認 ' . he($xs2['next_check']); ?><?php if (!empty($xs2['note'])) echo '<br><span class="small">' . he($xs2['note']) . '</span>'; ?></p>
<?php } ?>
<?php $bskyLand7 = isset($week['lpvMed']['promo_bsky']) ? (int)$week['lpvMed']['promo_bsky'] : 0; ?>
<?php if (isset($ops['bsky_accounts']) && is_array($ops['bsky_accounts']) && $ops['bsky_accounts']) { ?>
<table><tr><th>Bluesky</th><th class="num">フォロワー</th><th class="num">フォロー中</th><th class="num">投稿</th><th class="num">候補残</th></tr>
<?php foreach ($ops['bsky_accounts'] as $bk) { ?>
<tr><td><?php echo he($bk['label']); ?><br><span class="small"><?php echo he($bk['handle']); ?></span></td>
<td class="num"><?php echo number_format((int)$bk['followers']); ?><?php if (isset($bk['delta7'])) echo '<br><span class="small">7日 ' . ((int)$bk['delta7'] >= 0 ? '+' : '') . (int)$bk['delta7'] . '</span>'; ?></td>
<td class="num"><?php echo number_format((int)$bk['follows']); ?></td>
<td class="num"><?php echo number_format((int)$bk['posts']); ?></td>
<td class="num"><?php echo isset($bk['pool_remaining']) ? number_format((int)$bk['pool_remaining']) : '-'; ?></td></tr>
<?php } ?>
</table>
<p class="small">Bluesky経由の着地（7日）: <?php echo $bskyLand7; ?><?php foreach ($ops['bsky_accounts'] as $bk) { if (!empty($bk['follow_last_at'])) echo ' ／ ' . he($bk['label']) . '最終フォロー ' . he(gmdate('m/d H:i', strtotime((string)$bk['follow_last_at']) + 9 * 3600)) . ' +' . (int)$bk['follow_last_new'] . '人（累計' . number_format((int)$bk['followed_total']) . '）'; } ?></p>
<?php } elseif (isset($ops['bsky']) && is_array($ops['bsky'])) { $bk = $ops['bsky']; ?>
<table><tr><th>Bluesky</th><th class="num">現在</th></tr>
<tr><td>フォロワー</td><td class="num"><?php echo (int)$bk['followers']; ?>（7日 <?php echo (int)$bk['delta7'] >= 0 ? '+' : ''; ?><?php echo (int)$bk['delta7']; ?>）</td></tr>
<tr><td>フォロー中 / 投稿</td><td class="num"><?php echo (int)$bk['follows']; ?> / <?php echo isset($bk['posts']) ? (int)$bk['posts'] : '-'; ?></td></tr>
<tr><td>Bluesky経由の着地（7日）</td><td class="num"><?php echo $bskyLand7; ?></td></tr>
</table>
<?php } ?>
<h2>宣伝の着地（直近7日・UTM別）</h2>
<table><tr><th>媒体（utm_medium）</th><th class="num">着地</th></tr>
<?php $medLabels = array('pin' => '固定ポスト X', 'promo' => '宣伝ポスト', 'weekly' => '週間ポスト', 'promo_bsky' => '宣伝ポスト Bluesky', 'profile' => 'プロフィール', 'social' => 'SNS投稿', 'verifytest' => 'テスト'); $rr = $week['lpvMed']; arsort($rr); foreach (array_slice($rr, 0, 12, true) as $h => $n) { echo '<tr><td>' . he(isset($medLabels[$h]) ? $medLabels[$h] : $h) . '</td><td class="num">' . $n . '</td></tr>'; } if (!$rr) echo '<tr><td colspan="2" class="small">データなし</td></tr>'; ?>
</table>
<table><tr><th>枠・種別（utm_content）</th><th class="num">着地</th></tr>
<?php $conLabels = array('site_intro' => 'Bluesky サイト紹介', 'popular' => 'Bluesky 人気', 'new_arrival' => 'Bluesky 新着', 'ranking_weekly' => '週間ランキング'); $rr = $week['lpvCon']; arsort($rr); foreach (array_slice($rr, 0, 15, true) as $h => $n) { $lbl = isset($conLabels[$h]) ? $conLabels[$h] : (strpos($h, 'creator_') === 0 ? 'クリエイター ' . substr($h, 8) : $h); echo '<tr><td>' . he($lbl) . '</td><td class="num">' . $n . '</td></tr>'; } if (!$rr) echo '<tr><td colspan="2" class="small">データなし</td></tr>'; ?>
</table>
<h2>流入元別クリック（直近7日）</h2>
<table><tr><th>流入元</th><th class="num">myfans</th><th class="num">FANZA</th></tr>
<?php $rr = isset($week['srcClick']) ? $week['srcClick'] : array(); uasort($rr, function($a,$b){ return (($b['myfans']+$b['fanza']) <=> ($a['myfans']+$a['fanza'])); }); foreach ($rr as $h => $n) { echo '<tr><td>' . he($h) . '</td><td class="num">' . $n['myfans'] . '</td><td class="num">' . $n['fanza'] . '</td></tr>'; } if (!$rr) echo '<tr><td colspan="3" class="small">データなし</td></tr>'; ?>
</table>
<h2>流入元（直近7日）</h2>
<table><tr><th>参照元</th><th class="num">セッション</th></tr>
<?php $rr = $week['refs']; arsort($rr); foreach (array_slice($rr, 0, 15, true) as $h => $n) { echo '<tr><td>' . he($h) . '</td><td class="num">' . $n . '</td></tr>'; } if (!$rr) echo '<tr><td colspan="2" class="small">データなし</td></tr>'; ?>
</table>
<h2>国・言語（直近7日）</h2>
<table><tr><th>国</th><th class="num">訪問者</th><th class="num">PV</th></tr>
<?php $rr=array(); foreach((array)$week['ccPv'] as $code=>$n){ $rr[$code]=array('v'=>isset($week['ccU'][$code])?count($week['ccU'][$code]):0,'pv'=>$n); } uasort($rr,function($a,$b){return $b['v']-$a['v'];}); foreach(array_slice($rr,0,15,true) as $code=>$n){ echo '<tr><td>'.he($code).'</td><td class="num">'.$n['v'].'</td><td class="num">'.$n['pv'].'</td></tr>'; } if(!$rr) echo '<tr><td colspan="3" class="small">計測開始後データなし</td></tr>'; ?>
</table>
<table><tr><th>言語</th><th class="num">訪問者</th><th class="num">PV</th></tr>
<?php $rr=array(); foreach((array)$week['lgPv'] as $code=>$n){ $rr[$code]=array('v'=>isset($week['lgU'][$code])?count($week['lgU'][$code]):0,'pv'=>$n); } uasort($rr,function($a,$b){return $b['v']-$a['v'];}); foreach(array_slice($rr,0,15,true) as $code=>$n){ echo '<tr><td>'.he($code).'</td><td class="num">'.$n['v'].'</td><td class="num">'.$n['pv'].'</td></tr>'; } if(!$rr) echo '<tr><td colspan="3" class="small">計測開始後データなし</td></tr>'; ?>
</table>
<h2>検索キーワード（直近7日）</h2>
<table><tr><th>キーワード</th><th class="num">回数</th></tr>
<?php $ss = $week['searches']; arsort($ss); foreach (array_slice($ss, 0, 15, true) as $w2 => $n) { echo '<tr><td>' . he($w2) . '</td><td class="num">' . $n . '</td></tr>'; } if (!$ss) echo '<tr><td colspan="2" class="small">データなし</td></tr>'; ?>
</table>
<h2>検索結果0件のキーワード（直近7日）</h2>
<?php
$allTags = array();
foreach ($vids as $v) foreach ((array)(isset($v['tags']) ? $v['tags'] : array()) as $tg) $allTags[$tg] = true;
$tagKeys = array_keys($allTags); sort($tagKeys);
$aliasOpts = '<option value="">既存タグ・人に紐づけ</option>';
foreach ($tagKeys as $tg) $aliasOpts .= '<option value="tag|' . he($tg) . '">タグ: ' . he($tg) . '</option>';
foreach ($crs as $c) $aliasOpts .= '<option value="creator|' . he($c['name']) . '">人: ' . he($c['name']) . '</option>';
?>
<table><tr><th>キーワード</th><th class="num">回数</th><th></th></tr>
<?php $zz = $week['zero']; arsort($zz); foreach (array_slice($zz, 0, 20, true) as $w2 => $n) { $hd = isset($ad['zero_handled'][$w2]); $rq = isset($reqMap['zero:' . $w2]) ? $reqMap['zero:' . $w2] : null; $rqh = ($rq && ($rq['status'] === 'pending' || $rq['status'] === 'doing')) ? ' <span class="reqdone">仕入れ依頼中</span>' : ' ' . actform('request', array('type' => 'zero', 'target' => $w2), 'traffic', '仕入れを頼む', 'btn grad'); $alAnchor = 'f' . substr(md5('alias' . $w2), 0, 8); $alh = '<br><form id="' . $alAnchor . '" method="post" action="" style="display:inline;scroll-margin-top:180px"><input type="hidden" name="api" value="alias"><input type="hidden" name="nojs" value="1"><input type="hidden" name="ret" value="traffic"><input type="hidden" name="anchor" value="' . $alAnchor . '"><input type="hidden" name="csrf" value="' . he($csrf) . '"><input type="hidden" name="kw" value="' . he($w2) . '"><select name="value" style="max-width:150px">' . $aliasOpts . '</select> <button type="submit" class="btn">登録</button></form>'; echo '<tr' . ($hd ? ' class="done"' : '') . '><td>' . he($w2) . '</td><td class="num">' . $n . '</td><td class="num">' . actform('zero', array('kw' => $w2, 'on' => $hd ? '0' : '1'), 'traffic', ($hd ? '戻す' : '対応済み'), 'btn') . $rqh . $alh . '</td></tr>'; } if (!$zz) echo '<tr><td colspan="3" class="small">データなし</td></tr>'; ?>
</table>
<h2>視聴完了率（直近7日）</h2>
<p>25%: <?php echo $week['prog'][25]; ?> / 50%: <?php echo $week['prog'][50]; ?> / 75%: <?php echo $week['prog'][75]; ?> / 90%: <?php echo $week['prog'][90]; ?></p>
</section>
<?php } ?>
<?php if ($tab === 'rev') { ?><section class="tab on" id="tab-rev">
<?php $rcs = isset($ops['rate_changes']) && is_array($ops['rate_changes']) ? array_slice(array_reverse($ops['rate_changes']), 0, 5) : array(); if ($rcs) { ?>
<h2>報酬率の変更</h2>
<?php foreach ($rcs as $rc) { echo '<div class="task"><b style="color:' . ($rc['dir'] === 'up' ? '#10b981' : '#f43f5e') . '">' . ($rc['dir'] === 'up' ? '上昇' : '下落') . '</b> ' . he($rc['name']) . ' ' . (int)$rc['old'] . '% → ' . (int)$rc['new'] . '% <span class="small">（' . he(gmdate('m/d', strtotime((string)$rc['at']) + 9 * 3600)) . '）</span>' . ($rc['dir'] === 'up' ? '<br><span class="small">弱い導線は優先度を上げて表示しています</span>' : '') . '</div>'; } ?>
<?php } ?>
<h2>売上・振込状況</h2>
<?php if ($salesOk) { $conf = (int)($sales['confirmed_total_jpy'] ?? 0); $pend = (int)($sales['pending_total_jpy'] ?? 0); $tgt = (int)($sales['payout_target_jpy'] ?? 5000); ?>
<?php if ($salesStale) echo '<div class="syncwarn">売上データの鮮度が超過しています。最後の正常値を表示中です。サーバー同期: ' . ($salesSyncedAt ? he($salesSyncedAt) : '未同期') . '</div>'; ?>
<div class="cards">
<div class="card"><span class="lb">確定報酬</span><b>¥<?php echo number_format($conf); ?></b></div>
<div class="card"><span class="lb">審査中（見込）</span><b>¥<?php echo number_format($pend); ?></b></div>
<div class="card"><span class="lb">否認</span><b>¥<?php echo number_format((int)($sales['denied_total_jpy'] ?? 0)); ?></b></div>
<div class="card"><span class="lb">売上件数</span><b><?php echo isset($sales['count']) ? (int)$sales['count'] : count($sales['sales']); ?></b></div>
<?php $mx = isset($sales['metrics']) && is_array($sales['metrics']) ? $sales['metrics'] : array(); ?>
<div class="card"><span class="lb">実効報酬率<?php echo !empty($mx['scope_month']) ? '（' . he($mx['scope_month']) . '）' : ''; ?></span><b><?php echo isset($mx['effective_reward_rate_pct']) && $mx['effective_reward_rate_pct'] !== null ? number_format((float)$mx['effective_reward_rate_pct'], 1) . '%' : '未確認'; ?></b></div>
<div class="card"><span class="lb">否認率（件数）</span><b><?php echo isset($mx['denial_rate_count_pct']) && $mx['denial_rate_count_pct'] !== null ? number_format((float)$mx['denial_rate_count_pct'], 1) . '%' : '未確認'; ?></b></div>
</div>
<?php if ($mx) { ?><p class="small">実効報酬率: 見込+確定報酬 ¥<?php echo number_format((int)($mx['effective_reward_basis_jpy'] ?? 0)); ?> ÷ 商品売上総額 <?php echo isset($mx['product_gross_jpy']) && $mx['product_gross_jpy'] !== null ? '¥' . number_format((int)$mx['product_gross_jpy']) : '未確認'; ?>（ボーナス込み）／否認率: <?php echo (int)($mx['denied_count'] ?? 0); ?>件・¥<?php echo number_format((int)($mx['denied_jpy'] ?? 0)); ?>（金額ベース <?php echo isset($mx['denial_rate_amount_pct']) && $mx['denial_rate_amount_pct'] !== null ? number_format((float)$mx['denial_rate_amount_pct'], 1) . '%' : '未確認'; ?>）<?php if (!empty($mx['provisional'])) echo '／確定前の見込時点の暫定値（見込' . (int)($mx['pending_count'] ?? 0) . '件・確定' . (int)($mx['confirmed_count'] ?? 0) . '件）'; ?></p><?php } ?>
<p class="small">売上確認日時（台帳集計）: <?php echo $salesCheckedAt ? he($salesCheckedAt) : '未確認'; ?>／サーバー同期日時: <?php echo $salesSyncedAt ? he($salesSyncedAt) : '未同期'; ?></p>
<div class="gauge"><div class="lb"><span>振込ライン（確定ベース・手数料 ¥<?php echo number_format($sales['payout_fee_jpy']); ?>）</span><span>¥<?php echo number_format($conf); ?> / ¥<?php echo number_format($tgt); ?></span></div><div class="bar"><i style="width:<?php echo $tgt > 0 ? min(100, round($conf / $tgt * 100)) : 0; ?>%"></i></div></div>
<?php $sumNormal = 0; $sumBonus = 0; foreach ($sales['sales'] as $sx) { $sumNormal += (int)$sx['reward_normal_jpy']; $sumBonus += (int)$sx['reward_bonus_jpy']; } ?>
<p class="small">内訳: 通常報酬 ¥<?php echo number_format($sumNormal); ?> ＋ 初回ボーナス ¥<?php echo number_format($sumBonus); ?></p>
<p class="small"><?php echo he($sales['confirm_note']); ?>。振込申請は確定¥<?php echo number_format($tgt); ?>以上・手数料¥<?php echo number_format($sales['payout_fee_jpy']); ?>（台帳の反映日: <?php echo he($sales['updated']); ?>）</p>
<table><tr><th>日付</th><th>クリエイター・商品</th><th class="num">価格</th><th class="num">報酬</th><th>状態</th></tr>
<?php foreach ($sales['sales'] as $s) { echo '<tr><td>' . he($s['date']) . '</td><td>' . he($s['creator']) . '<br><span class="small">' . he($s['product']) . '</span></td><td class="num">¥' . number_format($s['price_jpy']) . '</td><td class="num">¥' . number_format($s['reward_total_jpy']) . '<br><span class="small">通常' . number_format($s['reward_normal_jpy']) . ($s['reward_bonus_jpy'] ? '＋初回' . number_format($s['reward_bonus_jpy']) : '') . '</span></td><td>' . he($s['status']) . '</td></tr>'; } ?>
</table>
<?php $byConf = array(); foreach ($sales['sales'] as $s) { if ($s['status'] === '確定') continue; $k = isset($s['confirm_by']) ? $s['confirm_by'] : '未定'; if (!isset($byConf[$k])) $byConf[$k] = 0; $byConf[$k] += (int)$s['reward_total_jpy']; } ?>
<?php if ($byConf) { ?>
<h2>確定予定スケジュール</h2>
<table><tr><th>確定予定日</th><th class="num">見込報酬</th></tr>
<?php foreach ($byConf as $k => $v) { echo '<tr><td>' . he($k) . '</td><td class="num">¥' . number_format($v) . '</td></tr>'; } ?>
</table>
<p class="small">振込ラインまで：確定ベースで残り ¥<?php echo number_format(max(0, $tgt - $conf)); ?>。見込がすべて確定した場合は残り ¥<?php echo number_format(max(0, $tgt - $conf - $pend)); ?><?php if ($conf >= $tgt) echo '（振込申請できます）'; ?></p>
<?php } ?>
<?php } else { echo '<div class="syncwarn">売上データ未同期です。金額は表示しません（欠損を0円として扱いません）。</div>'; } ?>

<?php if (isset($ops['dmm']) && is_array($ops['dmm']) && $ops['dmm']['status'] !== '通過') { $dm = $ops['dmm']; ?>
<h2>DMMアフィリエイト審査</h2>
<p>状態：<b><?php echo he($dm['status']); ?></b><?php if (!empty($dm['checked_at'])) echo '（最終確認 ' . he(gmdate('m/d H:i', strtotime((string)$dm['checked_at']) + 9 * 3600)) . '）'; ?><?php if (!empty($dm['note'])) echo '<br><span class="small">' . he($dm['note']) . '</span>'; ?></p>
<?php } ?>

<h2>クリエイター（直近7日）</h2>
<?php $csort = isset($_GET['sort']) && in_array($_GET['sort'], array('clicks', 'perclick', 'strong', 'videos', 'followers'), true) ? $_GET['sort'] : 'clicks'; ?>
<p class="small">並び替え:
<a href="?tab=rev&sort=clicks"<?php if ($csort === 'clicks') echo ' style="color:#fff;font-weight:700"'; ?>>クリック数順</a> ・
<a href="?tab=rev&sort=perclick"<?php if ($csort === 'perclick') echo ' style="color:#fff;font-weight:700"'; ?>>1本あたりクリック順</a> ・
<a href="?tab=rev&sort=strong"<?php if ($csort === 'strong') echo ' style="color:#fff;font-weight:700"'; ?>>強導線率順</a> ・
<a href="?tab=rev&sort=videos"<?php if ($csort === 'videos') echo ' style="color:#fff;font-weight:700"'; ?>>動画数順</a> ・
<a href="?tab=rev&sort=followers"<?php if ($csort === 'followers') echo ' style="color:#fff;font-weight:700"'; ?>>フォロワー順</a></p>
<table><tr><th>名前</th><th class="num">動画</th><th class="num">7日再生</th><th class="num">7日クリック</th><th>導線の内訳</th></tr>
<?php
$cAgg = array();
foreach ($crs as $c) { $cAgg[$c['id']] = array('n' => 0, 'own' => 0, 'post' => 0, 'profile' => 0, 'direct' => 0, 'fol' => isset($c['followers']) ? (int)$c['followers'] : 0, 'plays' => 0, 'clicks' => 0); }
foreach ($vids as $v) { $cid = $v['creatorId']; if (!isset($cAgg[$cid])) continue; $cAgg[$cid]['n']++; $lt = isset($v['linkType']) ? $v['linkType'] : ''; if (isset($cAgg[$cid][$lt])) $cAgg[$cid][$lt]++; }
foreach ($week['playsBy'] as $id => $n) { if (isset($v2c[$id]) && isset($cAgg[$v2c[$id]])) $cAgg[$v2c[$id]]['plays'] += $n; }
foreach ($week['clicksBy'] as $id => $n) { if (isset($v2c[$id]) && isset($cAgg[$v2c[$id]])) $cAgg[$v2c[$id]]['clicks'] += $n; }
uasort($cAgg, function ($a, $b) use ($csort) {
    if ($csort === 'perclick') { $pa = $a['n'] ? $a['clicks'] / $a['n'] : 0; $pb = $b['n'] ? $b['clicks'] / $b['n'] : 0; if ($pa !== $pb) return $pb > $pa ? 1 : -1; return $b['clicks'] - $a['clicks']; }
    if ($csort === 'strong') { $sa = $a['n'] ? ($a['own'] + $a['post']) / $a['n'] : 0; $sb = $b['n'] ? ($b['own'] + $b['post']) / $b['n'] : 0; if ($sa !== $sb) return $sb > $sa ? 1 : -1; return $b['plays'] - $a['plays']; }
    if ($csort === 'videos') { if ($a['n'] !== $b['n']) return $b['n'] - $a['n']; return $b['plays'] - $a['plays']; }
    if ($csort === 'followers') { if ($a['fol'] !== $b['fol']) return $b['fol'] - $a['fol']; return $b['plays'] - $a['plays']; }
    if ($a['clicks'] !== $b['clicks']) return $b['clicks'] - $a['clicks']; if ($a['plays'] !== $b['plays']) return $b['plays'] - $a['plays']; return $b['fol'] - $a['fol'];
});
foreach ($cAgg as $cid => $a) {
    if ($a['n'] === 0) continue;
    $sp = ($a['own'] + $a['post']) / $a['n'] * 100;
    echo '<tr><td>' . he($cname[$cid]) . '<br><span class="small">フォロワー ' . number_format($a['fol']) . ' ・ 強導線 ' . round($sp) . '%</span></td>'
       . '<td class="num">' . $a['n'] . '</td><td class="num">' . $a['plays'] . '</td><td class="num">' . $a['clicks'] . '</td>'
       . '<td style="min-width:110px"><div class="stack" style="margin:0;height:10px">'
       . '<i style="width:' . round($a['own'] / $a['n'] * 100, 1) . '%;background:#10b981"></i>'
       . '<i style="width:' . round($a['post'] / $a['n'] * 100, 1) . '%;background:#06b6d4"></i>'
       . '<i style="width:' . round($a['profile'] / $a['n'] * 100, 1) . '%;background:#f59e0b"></i>'
       . '<i style="width:' . round($a['direct'] / $a['n'] * 100, 1) . '%;background:#f43f5e"></i></div>'
       . '<span class="small">' . $a['own'] . '/' . $a['post'] . '/' . $a['profile'] . '/' . $a['direct'] . '</span></td></tr>';
}
?>
</table>
<p class="small">内訳の数字は own / post / profile / direct の本数。</p>

<?php if (!empty($_SESSION['admin'])) { ?>
<h2>パスワード変更</h2>
<form method="post" autocomplete="off" style="max-width:360px">
<input type="hidden" name="csrf" value="<?php echo he($csrf); ?>">
<label style="display:block;margin:10px 0 4px;color:#a1a1aa;font-size:13px">現在のパスワード</label>
<input type="password" name="cur_pw" required style="width:100%">
<label style="display:block;margin:10px 0 4px;color:#a1a1aa;font-size:13px">新しいパスワード（8文字以上）</label>
<input type="password" name="new_pw" required style="width:100%">
<label style="display:block;margin:10px 0 4px;color:#a1a1aa;font-size:13px">新しいパスワード（確認）</label>
<input type="password" name="new_pw2" required style="width:100%">
<button type="submit" class="btn" style="margin-top:14px">変更する</button>
</form>
<?php } ?>
</section>
<?php } ?>

<nav>
<a href="?tab=home" class="<?php echo $tab === 'home' ? 'on' : ''; ?>">今日</a>
<a href="?tab=links" class="<?php echo $tab === 'links' ? 'on' : ''; ?>">動画・導線</a>
<a href="?tab=traffic" class="<?php echo $tab === 'traffic' ? 'on' : ''; ?>">流入・SNS</a>
<a href="?tab=rev" class="<?php echo $tab === 'rev' ? 'on' : ''; ?>">収益・人</a>
</nav>
<script>
var CSRF = <?php echo json_encode($csrf); ?>;
function post(data, cb) {
    var body = new URLSearchParams(data);
    fetch(location.pathname, { method: 'POST', body: body, credentials: 'same-origin' })
        .then(function (r) { return r.json(); }).then(function (j) { if (cb) cb(j && j.ok); }).catch(function () { if (cb) cb(false); });
}
function saveVideo(id, el) {
    var row = el.closest('.weak-row');
    var st = row.querySelector('select').value;
    var memo = row.querySelector('.memo').value;
    post({ api: 'video', csrf: CSRF, id: id, status: st, memo: memo }, function (ok) {
        if (ok) { row.setAttribute('data-status', st); row.classList.toggle('done', st === '対応済'); }
        else { alert('保存に失敗しました'); }
    });
}
function toggleZero(btn, kw, on) {
    post({ api: 'zero', csrf: CSRF, kw: kw, on: on }, function (ok) {
        if (ok) { var tr = btn.closest('tr'); tr.classList.toggle('done', on === 1); btn.textContent = on === 1 ? '戻す' : '対応済み'; btn.setAttribute('onclick', "toggleZero(this, '" + kw.replace(/'/g, "\\'") + "', " + (on === 1 ? 0 : 1) + ")"); }
        else { alert('保存に失敗しました'); }
    });
}
function markReportsSeen(ts, btn) {
    post({ api: 'reports_seen', csrf: CSRF, ts: ts }, function (ok) { if (ok) location.reload(); else alert('保存に失敗しました'); });
}
function setStandby(mode, btn) {
  btn.disabled = true; btn.textContent = '送信中…';
  var body = new URLSearchParams(); body.set('api', 'standby'); body.set('mode', mode); body.set('csrf', CSRF);
  fetch(location.pathname, { method: 'POST', body: body }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.ok) { showToast(mode === 'on' ? 'スタンバイを開始しました。30分間、付け替え処理が優先・増量されます' : 'スタンバイを終了しました', true); setTimeout(function () { location.reload(); }, 600); }
    else { showToast('送信に失敗しました。もう一度お試しください', false); btn.disabled = false; }
  }).catch(function () { showToast('送信に失敗しました。もう一度お試しください', false); btn.disabled = false; });
}
function promoAdd(id, btn) {
  btn.disabled = true; btn.textContent = '送信中…';
  var body = new URLSearchParams(); body.set('api', 'promo_add'); body.set('id', id); body.set('csrf', CSRF);
  fetch(location.pathname, { method: 'POST', body: body }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.ok) { var s = document.createElement('span'); s.className = 'reqdone'; s.textContent = '宣伝予約済'; btn.replaceWith(s); showToast('次のX投稿枠で宣伝する予約を入れました', true); }
    else { showToast('予約に失敗しました（上限20件）', false); btn.disabled = false; btn.textContent = '次のX枠で宣伝'; }
  }).catch(function () { showToast('送信に失敗しました。もう一度お試しください', false); btn.disabled = false; btn.textContent = '次のX枠で宣伝'; });
}
function hideVideo(id, btn) {
  if (!confirm('この動画を今すぐ非公開にします。よろしいですか')) return;
  btn.disabled = true; btn.textContent = '処理中…';
  var body = new URLSearchParams(); body.set('api', 'hide_video'); body.set('id', id); body.set('csrf', CSRF);
  fetch(location.pathname, { method: 'POST', body: body }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.ok) { showToast('非公開にしました。後処理（恒久除外とページ再生成）を依頼しました', true); setTimeout(function () { location.reload(); }, 800); }
    else { showToast('非公開化に失敗しました', false); btn.disabled = false; btn.textContent = '非公開にする（緊急退避）'; }
  }).catch(function () { showToast('送信に失敗しました', false); btn.disabled = false; });
}
function saveAlias(kw, sel, btn) {
  if (!sel.value) { showToast('紐づけ先を選んでください', false); return; }
  btn.disabled = true; btn.textContent = '送信中…';
  var body = new URLSearchParams(); body.set('api', 'alias'); body.set('kw', kw); body.set('value', sel.value); body.set('csrf', CSRF);
  fetch(location.pathname, { method: 'POST', body: body }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.ok) { showToast('「' + kw + '」を紐づけました。検索でヒットするようになります', true); setTimeout(function () { location.reload(); }, 800); }
    else { showToast('登録に失敗しました', false); btn.disabled = false; btn.textContent = '登録'; }
  }).catch(function () { showToast('送信に失敗しました', false); btn.disabled = false; btn.textContent = '登録'; });
}
function showToast(msg, ok) {
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = msg;
    t.className = ok ? 'ok' : 'ng';
    t.style.display = 'block';
    clearTimeout(window._tt);
    window._tt = setTimeout(function () { t.style.display = 'none'; }, 5000);
}
function requestFix(type, target, btn) {
    btn.disabled = true; btn.textContent = '送信中…';
    post({ api: 'request', csrf: CSRF, type: type, target: target }, function (ok) {
        if (ok) {
            var s = document.createElement('span'); s.className = 'reqdone'; s.textContent = '依頼済み・対応待ち'; btn.parentNode.replaceChild(s, btn);
            showToast('依頼を受け付けました。進み具合は「今日」タブの「依頼の状況」に出ます', true);
        } else {
            btn.disabled = false; btn.textContent = '失敗・もう一度タップ';
            showToast('送信に失敗しました。もう一度タップしてください', false);
        }
    });
}
var curFilter = 'all';
document.querySelectorAll('.fbtn').forEach(function (b) {
    b.addEventListener('click', function () {
        document.querySelectorAll('.fbtn').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); curFilter = b.getAttribute('data-f'); applyFilter();
    });
});
function applyFilter() {
    var wsEl = document.getElementById('weakSearch');
    var q = (wsEl ? (wsEl.value || '') : '').toLowerCase();
    document.querySelectorAll('.weak-row').forEach(function (row) {
        var link = row.getAttribute('data-link'), st = row.getAttribute('data-status'), txt = row.getAttribute('data-text');
        var show = true;
        if (curFilter === 'profile' && link !== 'profile') show = false;
        if (curFilter === 'direct' && link !== 'direct') show = false;
        if (curFilter === 'open' && (st === '対応済' || st === '保留')) show = false;
        if (curFilter === 'done' && !(st === '対応済' || st === '保留')) show = false;
        if (q && txt.indexOf(q) < 0) show = false;
        row.style.display = show ? '' : 'none';
    });
}
var wsTop = document.getElementById('weakSearch'); if (wsTop) wsTop.addEventListener('input', applyFilter);
</script>
</body></html>
