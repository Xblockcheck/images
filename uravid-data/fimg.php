<?php
$u = isset($_GET['u']) ? $_GET['u'] : '';
if (!preg_match('#^https://pics\.dmm\.co\.jp/#', $u)) { http_response_code(400); exit; }
$ch = curl_init($u);
curl_setopt_array($ch, array(CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_REFERER => 'https://www.dmm.co.jp/'));
$data = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
if ($code !== 200 || $data === false) { http_response_code(502); exit; }
header('Content-Type: image/jpeg');
header('Cache-Control: public, max-age=86400');
echo $data;
