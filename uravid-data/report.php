<?php
// uravid problem reports: appends JSON lines to ../uravid_logs/reports.log (outside public_html)
header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo json_encode(array('ok' => false)); exit; }
$raw = file_get_contents('php://input');
$d = json_decode($raw, true);
if (!is_array($d)) { http_response_code(400); echo json_encode(array('ok' => false)); exit; }
$v = isset($d['v']) ? (string)$d['v'] : '';
$reason = isset($d['reason']) ? (string)$d['reason'] : '';
$detail = isset($d['detail']) ? trim(strip_tags((string)$d['detail'])) : '';
$allowed = array('リンク切れ', '情報の間違い', '重複登録', '不適切な掲載', '権利侵害の申告', 'その他');
if (!preg_match('/^v[0-9]+$/', $v) || !in_array($reason, $allowed, true)) {
    http_response_code(400); echo json_encode(array('ok' => false)); exit;
}
if (mb_strlen($detail) > 500) $detail = mb_substr($detail, 0, 500);
$salt = 'uravid-rep-v1';
$u = substr(hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|' . ($_SERVER['HTTP_USER_AGENT'] ?? '') . '|' . gmdate('Y-m-d', time() + 9 * 3600) . '|' . $salt), 0, 16);
$logDir = dirname(__DIR__) . '/uravid_logs';
if (!is_dir($logDir)) mkdir($logDir, 0775, true);
$line = json_encode(array(
    'ts' => gmdate('Y-m-d H:i:s', time() + 9 * 3600),
    'v' => $v, 'reason' => $reason, 'detail' => $detail, 'u' => $u
), JSON_UNESCAPED_UNICODE) . "\n";
$ok = file_put_contents($logDir . '/reports.log', $line, FILE_APPEND | LOCK_EX) !== false;
echo json_encode(array('ok' => $ok));
