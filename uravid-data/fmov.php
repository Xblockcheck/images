<?php
$cid = isset($_GET['cid']) ? preg_replace('/[^a-z0-9_]/','',$_GET['cid']) : '';
if (!$cid) { http_response_code(400); exit; }
$a = substr($cid,0,1); $b = substr($cid,0,2);
$url = "https://cc3001.dmm.co.jp/litevideo/freepv/$a/$b/$cid/{$cid}_dmb_w.mp4";
$ch = curl_init($url);
curl_setopt_array($ch, array(CURLOPT_RETURNTRANSFER=>true, CURLOPT_TIMEOUT=>20, CURLOPT_REFERER=>'https://www.dmm.co.jp/', CURLOPT_USERAGENT=>'Mozilla/5.0'));
$data = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
if ($code !== 200) { http_response_code(502); echo $code; exit; }
header('Content-Type: video/mp4'); header('Accept-Ranges: bytes'); echo $data;
