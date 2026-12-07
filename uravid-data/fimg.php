<?php
$u = isset($_GET['u']) ? $_GET['u'] : '';
if (!preg_match('#^https://pics\.dmm\.co\.jp/#', $u)) { http_response_code(400); exit; }
$cacheDir = dirname(__DIR__) . '/uravid_img_cache';
$cacheFile = $cacheDir . '/' . hash('sha256', $u) . '.jpg';
$ttl = 7 * 86400;
function serve($data) {
    header('Content-Type: image/jpeg');
    header('Cache-Control: public, max-age=86400');
    echo $data;
}
if (is_file($cacheFile) && (time() - filemtime($cacheFile)) < $ttl) {
    $data = @file_get_contents($cacheFile);
    if ($data !== false && strlen($data) > 100) { serve($data); exit; }
}
$lock = null;
if (is_dir($cacheDir) || @mkdir($cacheDir, 0700, true)) {
    $lock = @fopen($cacheDir . '/.lock', 'c');
    if ($lock) {
        $waited = 0;
        while (!flock($lock, LOCK_EX | LOCK_NB)) {
            if ($waited >= 2000) break;
            usleep(50000); $waited += 50;
        }
        // another request may have filled the cache while we waited
        if (is_file($cacheFile) && (time() - filemtime($cacheFile)) < $ttl) {
            $data = @file_get_contents($cacheFile);
            if ($data !== false && strlen($data) > 100) { flock($lock, LOCK_UN); fclose($lock); serve($data); exit; }
        }
    }
}
$ch = curl_init($u);
curl_setopt_array($ch, array(CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_REFERER => 'https://www.dmm.co.jp/'));
$data = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
if ($code !== 200 || $data === false || strlen($data) < 100 || substr($data, 0, 2) !== "\xFF\xD8") {
    if ($lock) { flock($lock, LOCK_UN); fclose($lock); }
    http_response_code(502); exit;
}
if (is_dir($cacheDir) && is_writable($cacheDir)) {
    $tmp = $cacheFile . '.tmp' . getmypid();
    if (@file_put_contents($tmp, $data) !== false) { @rename($tmp, $cacheFile); }
    // capacity guard: 1000 files / 100MB, delete oldest first
    $files = glob($cacheDir . '/*.jpg') ?: array();
    if (count($files) > 1000) {
        usort($files, function ($a, $b) { return filemtime($a) - filemtime($b); });
        $total = 0; foreach ($files as $f) $total += filesize($f);
        foreach ($files as $f) {
            if (count($files) <= 1000 && $total <= 100 * 1024 * 1024) break;
            $total -= filesize($f); @unlink($f); array_shift($files);
        }
    }
}
if ($lock) { flock($lock, LOCK_UN); fclose($lock); }
serve($data);
