<?php
// uravid admin dashboard (key required) - aggregates first-party logs
$KEY = require '/home/uravidco/uravid_config.php';
if (!isset($_GET['k']) || !hash_equals($KEY, (string)$_GET['k'])) { http_response_code(403); exit('forbidden'); }
header('Content-Type: text/html; charset=utf-8');
$logDir = dirname(__DIR__) . '/uravid_logs';
$vids = json_decode(file_get_contents(__DIR__ . '/data/videos.json'), true);
$crs = json_decode(file_get_contents(__DIR__ . '/data/creators.json'), true);
$title = array(); $cname = array();
foreach ($vids as $v) { $title[$v['id']] = $v['title']; }
foreach ($crs as $c) { $cname[$c['id']] = $c['name']; }
function he($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
function dayAgg($logDir, $day) {
    $a = array('pv' => 0, 'plays' => 0, 'clicks' => 0, 'favs' => 0, 'lpv' => 0, 'users' => array(),
               'playsBy' => array(), 'clicksBy' => array(), 'favsBy' => array(),
               'refs' => array(), 'searches' => array(), 'zero' => array(),
               'prog' => array(25 => 0, 50 => 0, 75 => 0, 90 => 0));
    $f = $logDir . '/hits-' . $day . '.log';
    if (!is_file($f)) return $a;
    foreach (file($f, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $ln) {
        $e = json_decode($ln, true);
        if (!$e || !isset($e['t'])) continue;
        switch ($e['t']) {
            case 'pv':
                $a['pv']++;
                if (!empty($e['u'])) $a['users'][$e['u']] = 1;
                if (!empty($e['r'])) $a['refs'][$e['r']] = (isset($a['refs'][$e['r']]) ? $a['refs'][$e['r']] : 0) + 1;
                break;
            case 'play':
                $a['plays']++;
                if (!empty($e['v'])) $a['playsBy'][$e['v']] = (isset($a['playsBy'][$e['v']]) ? $a['playsBy'][$e['v']] : 0) + 1;
                break;
            case 'click':
                $a['clicks']++;
                if (!empty($e['v'])) $a['clicksBy'][$e['v']] = (isset($a['clicksBy'][$e['v']]) ? $a['clicksBy'][$e['v']] : 0) + 1;
                break;
            case 'lpv':
                $a['lpv']++;
                break;
            case 'fav':
                $a['favs']++;
                if (!empty($e['v'])) $a['favsBy'][$e['v']] = (isset($a['favsBy'][$e['v']]) ? $a['favsBy'][$e['v']] : 0) + 1;
                break;
            case 'prog':
                $qk = isset($e['q']) ? (int)$e['q'] : 0;
                if (isset($a['prog'][$qk])) $a['prog'][$qk]++;
                break;
            case 'search':
                if (!empty($e['s'])) {
                    $a['searches'][$e['s']] = (isset($a['searches'][$e['s']]) ? $a['searches'][$e['s']] : 0) + 1;
                    if (isset($e['n']) && (int)$e['n'] === 0) $a['zero'][$e['s']] = (isset($a['zero'][$e['s']]) ? $a['zero'][$e['s']] : 0) + 1;
                }
                break;
        }
    }
    return $a;
}
$today = gmdate('Y-m-d', time() + 9 * 3600);
$days = array();
for ($i = 29; $i >= 0; $i--) { $days[] = gmdate('Y-m-d', time() + 9 * 3600 - $i * 86400); }
$daily = array();
foreach ($days as $d) { $daily[$d] = dayAgg($logDir, $d); }
$week = dayAgg($logDir, $today);
foreach (array_slice($days, -7, 6) as $d) {
    $w = $daily[$d];
    $week['pv'] += $w['pv']; $week['plays'] += $w['plays']; $week['clicks'] += $w['clicks']; $week['favs'] += $w['favs']; $week['lpv'] += $w['lpv'];
    foreach (array('playsBy', 'clicksBy', 'favsBy', 'refs', 'searches', 'zero') as $k) {
        foreach ($w[$k] as $kk => $vv) { $week[$k][$kk] = (isset($week[$k][$kk]) ? $week[$k][$kk] : 0) + $vv; }
    }
    foreach ($w['prog'] as $qk => $qv) { $week['prog'][$qk] += $qv; }
}
$t = $daily[$today];
$maxPv = 1;
foreach ($daily as $a) { if ($a['pv'] > $maxPv) $maxPv = $a['pv']; }
?><!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>uravid 管理ダッシュボード</title>
<style>
body{background:#0b0b10;color:#e8e8ee;font-family:sans-serif;margin:0;padding:16px;font-size:14px}
h1{font-size:18px} h2{font-size:15px;margin-top:28px;color:#ff5c8a}
table{border-collapse:collapse;width:100%;margin-top:8px}
td,th{border-bottom:1px solid #26262e;padding:5px 6px;text-align:left;vertical-align:top}
.num{text-align:right;font-variant-numeric:tabular-nums}
.cards{display:flex;gap:10px;flex-wrap:wrap}
.card{background:#15151d;border:1px solid #26262e;border-radius:10px;padding:10px 14px;min-width:100px}
.card b{font-size:20px;display:block}
.bar{height:8px;background:#26262e;border-radius:4px;overflow:hidden}
.bar i{display:block;height:100%;background:linear-gradient(90deg,#ff2d55,#8a3ffc)}
a{color:#7ab8ff}
.small{color:#9a9aa5;font-size:12px}
</style></head><body>
<h1>uravid 管理ダッシュボード</h1>
<p class="small">生成: <?php echo he(gmdate('Y-m-d H:i', time() + 9 * 3600)); ?> JST / 動画 <?php echo count($vids); ?> 本 / クリエイター <?php echo count($crs); ?> 人</p>
<div class="cards">
<div class="card">今日のPV<b><?php echo $t['pv']; ?></b></div>
<div class="card">今日の訪問者<b><?php echo count($t['users']); ?></b></div>
<div class="card">今日の再生<b><?php echo $t['plays']; ?></b></div>
<div class="card">今日のクリック<b><?php echo $t['clicks']; ?></b></div>
<div class="card">今日の個別ページ着地<b><?php echo $t['lpv']; ?></b></div>
<div class="card">今日のお気に入り<b><?php echo $t['favs']; ?></b></div>
<div class="card">直近7日のPV<b><?php echo $week['pv']; ?></b></div>
<div class="card">直近7日のクリック<b><?php echo $week['clicks']; ?></b></div>
<div class="card">直近7日の個別ページ着地<b><?php echo $week['lpv']; ?></b></div>
</div>
<h2>日別推移（30日）</h2>
<table><tr><th>日付</th><th class="num">PV</th><th></th><th class="num">訪問者</th><th class="num">再生</th><th class="num">クリック</th><th class="num">お気に入り</th></tr>
<?php foreach (array_reverse($days) as $d) { $a = $daily[$d]; ?>
<tr><td><?php echo he($d); ?></td><td class="num"><?php echo $a['pv']; ?></td>
<td style="width:30%"><div class="bar"><i style="width:<?php echo round($a['pv'] / $maxPv * 100); ?>%"></i></div></td>
<td class="num"><?php echo count($a['users']); ?></td><td class="num"><?php echo $a['plays']; ?></td>
<td class="num"><?php echo $a['clicks']; ?></td><td class="num"><?php echo $a['favs']; ?></td></tr>
<?php } ?>
</table>
<h2>動画別パフォーマンス（直近7日・再生数順 Top20）</h2>
<table><tr><th>動画</th><th class="num">再生</th><th class="num">クリック</th><th class="num">CTR</th><th class="num">お気に入り</th></tr>
<?php
$rows = $week['playsBy']; arsort($rows); $rows = array_slice($rows, 0, 20, true);
foreach ($rows as $id => $pc) {
    $cc = isset($week['clicksBy'][$id]) ? $week['clicksBy'][$id] : 0;
    $fc = isset($week['favsBy'][$id]) ? $week['favsBy'][$id] : 0;
    $ctr = $pc > 0 ? round($cc / $pc * 100, 1) : 0;
    echo '<tr><td><a href="https://uravid.com/v/' . he($id) . '.html">' . he(isset($title[$id]) ? $title[$id] : $id) . '</a></td>'
       . '<td class="num">' . $pc . '</td><td class="num">' . $cc . '</td><td class="num">' . $ctr . '%</td><td class="num">' . $fc . '</td></tr>';
}
?>
</table>
<h2>流入元（直近7日）</h2>
<table><tr><th>参照元</th><th class="num">セッション</th></tr>
<?php $rr = $week['refs']; arsort($rr); foreach (array_slice($rr, 0, 15, true) as $h => $n) { echo '<tr><td>' . he($h) . '</td><td class="num">' . $n . '</td></tr>'; } if (!$rr) echo '<tr><td colspan="2" class="small">データなし</td></tr>'; ?>
</table>
<h2>検索キーワード（直近7日）</h2>
<table><tr><th>キーワード</th><th class="num">回数</th></tr>
<?php $ss = $week['searches']; arsort($ss); foreach (array_slice($ss, 0, 15, true) as $w2 => $n) { echo '<tr><td>' . he($w2) . '</td><td class="num">' . $n . '</td></tr>'; } if (!$ss) echo '<tr><td colspan="2" class="small">データなし</td></tr>'; ?>
</table>
<h2>検索結果0件のキーワード（直近7日）</h2>
<table><tr><th>キーワード</th><th class="num">回数</th></tr>
<?php $zz = $week['zero']; arsort($zz); foreach (array_slice($zz, 0, 15, true) as $w2 => $n) { echo '<tr><td>' . he($w2) . '</td><td class="num">' . $n . '</td></tr>'; } if (!$zz) echo '<tr><td colspan="2" class="small">データなし</td></tr>'; ?>
</table>
<h2>視聴完了率（直近7日）</h2>
<p>25%: <?php echo $week['prog'][25]; ?> / 50%: <?php echo $week['prog'][50]; ?> / 75%: <?php echo $week['prog'][75]; ?> / 90%: <?php echo $week['prog'][90]; ?></p>
<h2>問題報告（最新20件）</h2>
<?php
$repFile = $logDir . '/reports.log';
$reps = array();
if (is_file($repFile)) {
    $lines = file($repFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach (array_reverse(array_slice($lines, -20)) as $ln) {
        $e = json_decode($ln, true);
        if ($e && isset($e['v'])) $reps[] = $e;
    }
}
if ($reps) {
    echo '<table><tr><th>日時</th><th>動画</th><th>種類</th><th>内容</th></tr>';
    foreach ($reps as $e) {
        $t2 = isset($title[$e['v']]) ? $title[$e['v']] : '';
        echo '<tr><td>' . he($e['ts']) . '</td><td><a href="/v/' . he($e['v']) . '.html">' . he($e['v']) . '</a> ' . he(mb_substr($t2, 0, 24)) . '</td><td>' . he($e['reason']) . '</td><td>' . he(mb_substr(isset($e['detail']) ? $e['detail'] : '', 0, 80)) . '</td></tr>';
    }
    echo '</table>';
} else {
    echo '<p class="small">まだ報告はありません</p>';
}
?>
</body></html>
