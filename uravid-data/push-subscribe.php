<?php
/* uravid Web Push subscription endpoint (2026-12-06).
   Public POST: subscribe / update / unsubscribe (anonymous push endpoint + favorite creator ids).
   Keyed GET ?api=subs&k=KEY: list subscriptions for the sender script.
   Keyed POST ?api=prune&k=KEY: remove dead endpoints.
   Storage outside public_html: /home/uravidco/uravid_push_subs.json */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$STORE = '/home/uravidco/uravid_push_subs.json';
$CONFIG = '/home/uravidco/uravid_config.php';
$MAX_SUBS = 5000;
$PUSH_HOSTS = array(
    'fcm.googleapis.com',
    'updates.push.services.mozilla.com',
    'web.push.apple.com',
    'wns.windows.com',
);

function load_subs($store) {
    if (!file_exists($store)) return array();
    $raw = @file_get_contents($store);
    $data = json_decode($raw, true);
    return is_array($data) ? $data : array();
}
function save_subs($store, $subs) {
    $tmp = $store . '.tmp';
    file_put_contents($tmp, json_encode(array_values($subs), JSON_UNESCAPED_UNICODE), LOCK_EX);
    rename($tmp, $store);
}
function check_key($config) {
    if (!file_exists($config)) return false;
    $key = require $config;
    return is_string($key) && $key !== '' && isset($_GET['k']) && hash_equals($key, (string)$_GET['k']);
}
function clean_favorites($v) {
    if (!is_array($v)) return array();
    $out = array();
    foreach ($v as $id) {
        if (is_string($id) && preg_match('/^[A-Za-z0-9_-]{1,64}$/', $id)) $out[] = $id;
        if (count($out) >= 200) break;
    }
    return array_values(array_unique($out));
}

$api = isset($_GET['api']) ? $_GET['api'] : '';

if ($api === 'subs') {
    if (!check_key($CONFIG)) { http_response_code(403); echo '{"ok":false}'; exit; }
    echo json_encode(array('ok' => true, 'subs' => load_subs($STORE)), JSON_UNESCAPED_UNICODE);
    exit;
}

$body = json_decode(file_get_contents('php://input'), true);
if (!is_array($body)) { http_response_code(400); echo '{"ok":false}'; exit; }

if ($api === 'prune') {
    if (!check_key($CONFIG)) { http_response_code(403); echo '{"ok":false}'; exit; }
    $dead = isset($body['endpoints']) && is_array($body['endpoints']) ? $body['endpoints'] : array();
    $subs = load_subs($STORE);
    $before = count($subs);
    $subs = array_filter($subs, function ($s) use ($dead) {
        return !in_array($s['endpoint'], $dead, true);
    });
    save_subs($STORE, $subs);
    echo json_encode(array('ok' => true, 'removed' => $before - count($subs)));
    exit;
}

$action = isset($body['action']) ? $body['action'] : '';
$subs = load_subs($STORE);

if ($action === 'subscribe' || $action === 'update') {
    $sub = isset($body['subscription']) && is_array($body['subscription']) ? $body['subscription'] : array();
    $endpoint = isset($sub['endpoint']) ? (string)$sub['endpoint'] : '';
    $keys = isset($sub['keys']) && is_array($sub['keys']) ? $sub['keys'] : array();
    $host = parse_url($endpoint, PHP_URL_HOST);
    $host_ok = false;
    foreach ($PUSH_HOSTS as $h) {
        if ($host === $h || (is_string($host) && substr($host, -strlen('.' . $h)) === '.' . $h)) { $host_ok = true; break; }
    }
    if (strpos($endpoint, 'https://') !== 0 || !$host_ok
        || empty($keys['p256dh']) || empty($keys['auth'])
        || strlen($endpoint) > 1024) {
        http_response_code(400); echo '{"ok":false}'; exit;
    }
    $favorites = clean_favorites(isset($body['favorites']) ? $body['favorites'] : array());
    $lang = isset($body['lang']) && is_string($body['lang']) ? substr($body['lang'], 0, 10) : 'ja';
    $found = false;
    foreach ($subs as $i => $s) {
        if ($s['endpoint'] === $endpoint) {
            $subs[$i]['keys'] = array('p256dh' => (string)$keys['p256dh'], 'auth' => (string)$keys['auth']);
            $subs[$i]['favorites'] = $favorites;
            $subs[$i]['lang'] = $lang;
            $subs[$i]['updated_at'] = date('c');
            $found = true;
            break;
        }
    }
    if (!$found) {
        if (count($subs) >= $MAX_SUBS) { http_response_code(429); echo '{"ok":false}'; exit; }
        $subs[] = array(
            'endpoint' => $endpoint,
            'keys' => array('p256dh' => (string)$keys['p256dh'], 'auth' => (string)$keys['auth']),
            'favorites' => $favorites,
            'lang' => $lang,
            'created_at' => date('c'),
            'updated_at' => date('c'),
        );
    }
    save_subs($STORE, $subs);
    echo '{"ok":true}';
    exit;
}

if ($action === 'unsubscribe') {
    $endpoint = isset($body['endpoint']) ? (string)$body['endpoint'] : '';
    $subs = array_filter($subs, function ($s) use ($endpoint) {
        return $s['endpoint'] !== $endpoint;
    });
    save_subs($STORE, $subs);
    echo '{"ok":true}';
    exit;
}

http_response_code(400);
echo '{"ok":false}';
