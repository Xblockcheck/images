<?php
// uravid Bluesky custom feed generator: getFeedSkeleton + key-protected upload.
// The URI list is precomputed locally (bsky_feed_build.py) and uploaded here;
// no credentials live on this server.
header('Content-Type: application/json');
$STORE = '/home/uravidco/uravid_feed_skeleton.json';

if (isset($_GET['api']) && $_GET['api'] === 'upload') {
    $KEY = require '/home/uravidco/uravid_config.php';
    if (!isset($_GET['k']) || !hash_equals($KEY, (string)$_GET['k'])) {
        http_response_code(403);
        echo json_encode(array('ok' => false, 'error' => 'bad key'));
        exit;
    }
    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    if (!is_array($data) || !isset($data['feed']) || !is_array($data['feed'])) {
        http_response_code(400);
        echo json_encode(array('ok' => false, 'error' => 'bad payload'));
        exit;
    }
    $tmp = $STORE . '.tmp';
    file_put_contents($tmp, json_encode($data), LOCK_EX);
    rename($tmp, $STORE);
    echo json_encode(array('ok' => true, 'count' => count($data['feed'])));
    exit;
}

$limit = isset($_GET['limit']) ? intval($_GET['limit']) : 50;
if ($limit < 1) $limit = 1;
if ($limit > 100) $limit = 100;
$offset = isset($_GET['cursor']) ? intval($_GET['cursor']) : 0;
if ($offset < 0) $offset = 0;

$feed = array();
if (is_readable($STORE)) {
    $data = json_decode(file_get_contents($STORE), true);
    if (is_array($data) && isset($data['feed']) && is_array($data['feed'])) {
        $feed = $data['feed'];
    }
}
$slice = array_slice($feed, $offset, $limit);
$out = array('feed' => array());
foreach ($slice as $uri) {
    $out['feed'][] = array('post' => $uri);
}
$next = $offset + count($slice);
if ($next < count($feed)) {
    $out['cursor'] = (string)$next;
}
echo json_encode($out);
