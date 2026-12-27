<?php
// uravid first-party analytics beacon receiver (no external service, no raw IPs stored)
$raw = file_get_contents('php://input');
$d = json_decode($raw, true);
if (!$d || !isset($d['t'])) { http_response_code(400); exit; }
if (isset($_COOKIE['uravid_admin'])) { http_response_code(204); exit; }
$t = preg_replace('/[^a-z]/', '', (string)$d['t']);
if (!in_array($t, array('pv', 'play', 'click', 'fav', 'prog', 'search', 'lpv', 'want', 'fanzaclick', 'reel', 'ageshow', 'agepass', 'btnview'), true)) { http_response_code(400); exit; }
$q = 0;
if ($t === 'prog' && isset($d['q'])) {
    $qi = (int)$d['q'];
    if (in_array($qi, array(25, 50, 75, 90), true)) $q = $qi;
}
$p = isset($d['p']) ? substr(preg_replace('/[^\x20-\x7E]/', '', (string)$d['p']), 0, 120) : '';
$v = isset($d['v']) ? substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$d['v']), 0, 40) : '';
$ref = '';
if (!empty($d['r'])) {
    $h = parse_url((string)$d['r'], PHP_URL_HOST);
    if ($h) $ref = substr($h, 0, 80);
}
$ip = isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '';
$ua = isset($_SERVER['HTTP_USER_AGENT']) ? $_SERVER['HTTP_USER_AGENT'] : '';
$day = gmdate('Y-m-d', time() + 9 * 3600); // JST
$uid = substr(hash('sha256', $ip . '|' . $ua . '|' . $day . '|uravid-salt'), 0, 16);
$logDir = dirname(__DIR__) . '/uravid_logs';
if (!is_dir($logDir)) { @mkdir($logDir, 0700, true); }
$file = $logDir . '/hits-' . $day . '.log';
$sq = ''; $sn = -1;
if ($t === 'search') {
    $sq = isset($d['s']) ? mb_substr(preg_replace('/[\x00-\x1F\x7F]/', '', (string)$d['s']), 0, 60) : '';
    $sn = isset($d['n']) ? max(0, min(9999, (int)$d['n'])) : -1;
}
$us = ''; $um = ''; $uc = ''; $ucmp=''; $ucon=''; $eid=''; $cta='';
if ($t === 'lpv' || $t === 'click' || $t === 'fanzaclick' || $t === 'btnview' || $t === 'pv') {
    $us = isset($d['us']) ? substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$d['us']), 0, 40) : '';
    $um = isset($d['um']) ? substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$d['um']), 0, 40) : '';
    $uc = isset($d['uc']) ? substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$d['uc']), 0, 60) : '';
    $ucmp = isset($d['ucmp']) ? substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$d['ucmp']), 0, 60) : '';
    $ucon = isset($d['ucon']) ? substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$d['ucon']), 0, 60) : '';
    $cta = isset($d['cta']) ? substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$d['cta']), 0, 20) : '';
    $eid = isset($d['eid']) ? substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$d['eid']), 0, 80) : '';
}
$sv = ''; $fp = '';
$rf=''; if ($t==='click'||$t==='fanzaclick'||$t==='btnview'||$t==='lpv'||$t==='pv') $rf=isset($d['rf'])?substr(preg_replace('/[^A-Za-z0-9_\-\.]/','',(string)$d['rf']),0,60):'';
$dest='';
if ($t === 'btnview') { $dest = (isset($d['d']) && $d['d']==='fanza') ? 'fanza' : 'myfans'; $sv = isset($d['sv']) ? substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$d['sv']), 0, 40) : ''; $fp = isset($d['fp']) ? substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$d['fp']), 0, 60) : ''; if ($v === '' && $sv !== '') $v = $sv; }
if ($t === 'fanzaclick') {
    $sv = isset($d['sv']) ? substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$d['sv']), 0, 40) : '';
    $fp = isset($d['fp']) ? substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$d['fp']), 0, 60) : '';
    if ($v === '' && $sv !== '') $v = $sv;
}
$tg=''; $pg=''; if($t==='btnview'){ $tg=isset($d['tg'])?mb_substr(preg_replace('/[\x00-\x1F\x7F]/','',(string)$d['tg']),0,60):''; $pg=isset($d['pg'])?substr(preg_replace('/[^A-Za-z0-9_\-]/','',(string)$d['pg']),0,20):''; }
// 国・言語集計（2026-12-28 本人承認）: 国コード・言語コードのみ。IPは保存しない
$cc = isset($_SERVER['HTTP_CF_IPCOUNTRY']) ? strtoupper(preg_replace('/[^A-Za-z]/','',(string)$_SERVER['HTTP_CF_IPCOUNTRY'])) : '';
if (!preg_match('/^[A-Z]{2}$/', $cc) || $cc === 'XX' || $cc === 'T1') $cc = '';
$lg = '';
if (!empty($_SERVER['HTTP_ACCEPT_LANGUAGE'])) { $first = explode(',', (string)$_SERVER['HTTP_ACCEPT_LANGUAGE'])[0]; $lg = strtolower(preg_replace('/[^A-Za-z]/','',explode('-', trim($first))[0])); if (!preg_match('/^[a-z]{2,3}$/', $lg)) $lg = ''; }
$dupRisk = 0;
$line = json_encode(array('ts' => time(), 't' => $t, 'p' => $p, 'v' => $v, 'sv' => $sv, 'fp' => $fp, 'r' => $ref, 'u' => $uid, 'q' => $q, 's' => $sq, 'n' => $sn, 'us' => $us, 'um' => $um, 'uc' => $uc, 'ucmp' => $ucmp, 'ucon' => $ucon, 'eid' => $eid, 'cta' => $cta, 'dup_risk' => 0, 'd' => $dest, 'rf' => $rf, 'tg' => $tg, 'pg' => $pg, 'cc' => $cc, 'lg' => $lg)) . "\n";
if ($eid !== '' && ($t === 'click' || $t === 'fanzaclick')) {
    $dedupFile = $logDir . '/dedup-events.log';
    $fp2 = @fopen($dedupFile, 'c+');
    if ($fp2 && flock($fp2, LOCK_EX)) {
        $now = time(); $keep = array(); $found = false;
        rewind($fp2);
        while (($ln = fgets($fp2)) !== false) { $parts = explode(' ', trim($ln)); if (count($parts) === 2 && $now - (int)$parts[1] <= 90000) { $keep[] = $parts; if ($parts[0] === $eid) $found = true; } }
        if (!$found) {
            if (@file_put_contents($file, $line, FILE_APPEND | LOCK_EX) !== false) { $keep[] = array($eid, $now); }
            ftruncate($fp2, 0); rewind($fp2);
            foreach ($keep as $k) fwrite($fp2, $k[0] . ' ' . $k[1] . "\n");
            fflush($fp2);
        }
        flock($fp2, LOCK_UN); fclose($fp2);
    } else {
        if ($fp2) fclose($fp2);
        $line = str_replace('"dup_risk":0', '"dup_risk":1', $line);
        @file_put_contents($file, $line, FILE_APPEND | LOCK_EX);
    }
} else {
    @file_put_contents($file, $line, FILE_APPEND | LOCK_EX);
}
http_response_code(204);
