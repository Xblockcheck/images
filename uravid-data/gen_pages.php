<?php
// uravid SEO static page generator (key-gated). Reads data/*.json, writes /v/*.html, /c/*.html, sitemap.xml, robots.txt
if (($_GET['k'] ?? '') !== '8b383b15c5be9b144c398fd4') { http_response_code(403); exit('forbidden'); }
$base = __DIR__;
$creators = json_decode(file_get_contents($base . '/data/creators.json'), true);
$videos = json_decode(file_get_contents($base . '/data/videos.json'), true);
if (!$creators || !$videos) { http_response_code(500); exit('data error'); }
$cmap = array();
foreach ($creators as $c) { $cmap[$c['id']] = $c; }
if (!is_dir($base . '/v')) mkdir($base . '/v', 0755, true);
if (!is_dir($base . '/c')) mkdir($base . '/c', 0755, true);
if (!is_dir($base . '/t')) mkdir($base . '/t', 0755, true);
function e($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
function dur($s) { $s = (int)$s; return sprintf('%d:%02d', intdiv($s, 60), $s % 60); }
$css = 'body{margin:0;background:#050508;color:#f2f2f5;font-family:sans-serif;line-height:1.7}'
  . '.wrap{max-width:720px;margin:0 auto;padding:20px 16px 48px}'
  . 'a{color:#ff5c7a}.brand{font-weight:700;font-size:20px;color:#fff;text-decoration:none}'
  . '.thumb{width:100%;border-radius:12px;display:block}'
  . 'h1{font-size:20px;line-height:1.5;margin:14px 0 8px}'
  . '.meta{color:#9a9aa5;font-size:13px}'
  . '.btn{display:block;text-align:center;background:linear-gradient(90deg,#ff2d55,#8a3ffc);color:#fff;text-decoration:none;font-weight:700;padding:14px;border-radius:12px;margin:16px 0 8px}'
  . '.btn2{display:block;text-align:center;background:#17171f;color:#fff;text-decoration:none;font-weight:700;padding:13px;border-radius:12px;margin:8px 0;border:1px solid #2a2a35}'
  . '.tag{display:inline-block;background:#17171f;border:1px solid #2a2a35;border-radius:999px;padding:3px 11px;margin:3px 3px 0 0;font-size:12px;color:#cfcfd8;text-decoration:none}'
  . '.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}'
  . '.cell a{color:#f2f2f5;text-decoration:none;font-size:13px}'
  . '.cell img{width:100%;border-radius:8px;display:block}'
  . '.note{color:#9a9aa5;font-size:11px;margin-top:6px}'
  . '.warn{color:#ff8fa3;font-size:12px;border:1px solid #3a1f28;background:#170b0f;border-radius:8px;padding:8px 12px}';
$keep_v = array(); $keep_c = array(); $urls = array('https://uravid.com/');
foreach ($videos as $v) {
  $c = $cmap[$v['creatorId']] ?? array('name' => '', 'id' => $v['creatorId']);
  $title = $v['title']; $cname = $c['name'];
  $pageTitle = $title . '｜' . $cname . '｜uravid';
  $desc = $cname . 'の動画「' . $title . '」。再生数' . number_format($v['views']) . '回。uravidで紹介中。';
  $tags = array_slice($v['tags'] ?? array(), 0, 6);
  $tagLinks = '';
  foreach ($tags as $t) { $tagLinks .= '<a class="tag" href="https://uravid.com/#/tag/' . e(urlencode($t)) . '">' . e($t) . '</a>'; }
  $ld = array('@context' => 'https://schema.org', '@type' => 'VideoObject', 'name' => $title,
    'description' => $desc, 'thumbnailUrl' => array($v['thumb']), 'uploadDate' => $v['postedAt'],
    'interactionStatistic' => array('@type' => 'InteractionCounter', 'interactionType' => 'https://schema.org/WatchAction', 'userInteractionCount' => (int)$v['views']));
  $same = array();
  foreach ($videos as $o) { if ($o['creatorId'] === $v['creatorId'] && $o['id'] !== $v['id']) { $same[] = $o; } }
  usort($same, function ($a, $b) { return $b['views'] - $a['views']; });
  $rel = '';
  foreach (array_slice($same, 0, 6) as $o) {
    $rel .= '<div class="cell"><a href="/v/' . e($o['id']) . '.html"><img src="' . e($o['thumb']) . '" alt="' . e($o['title']) . '" loading="lazy">' . e($o['title']) . '</a></div>';
  }
  $watch = '';
  if (!empty($v['watchUrl'])) {
    $watch = '<a class="btn2" href="' . e($v['watchUrl']) . '" rel="sponsored noopener" target="_blank">フル動画を見る</a><p class="note">PR: リンク先はクリエイターの公式販売ページです</p>';
  }
  $html = '<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">'
    . '<meta name="viewport" content="width=device-width, initial-scale=1">'
    . '<title>' . e($pageTitle) . '</title>'
    . '<meta name="description" content="' . e($desc) . '">'
    . '<link rel="canonical" href="https://uravid.com/v/' . e($v['id']) . '.html">'
    . '<meta property="og:type" content="video.other">'
    . '<meta property="og:title" content="' . e($pageTitle) . '">'
    . '<meta property="og:description" content="' . e($desc) . '">'
    . '<meta property="og:image" content="' . e($v['thumb']) . '">'
    . '<meta property="og:url" content="https://uravid.com/v/' . e($v['id']) . '.html">'
    . '<meta name="twitter:card" content="summary_large_image">'
    . '<meta name="referrer" content="no-referrer">'
    . '<script type="application/ld+json">' . json_encode($ld, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . '</script>'
    . '<style>' . $css . '</style></head><body><div class="wrap">'
    . '<a class="brand" href="https://uravid.com/">uravid</a>'
    . '<p class="warn">このページは成人向けコンテンツの紹介です。18歳未満の方はご覧になれません。</p>'
    . '<img class="thumb" src="' . e($v['thumb']) . '" alt="' . e($title) . '">'
    . '<h1>' . e($title) . '</h1>'
    . '<p class="meta">クリエイター: <a href="/c/' . e($c['id']) . '.html">' . e($cname) . '</a>（' . e($c['handle'] ?? '') . '）</p>'
    . '<p class="meta">再生数 ' . number_format($v['views']) . '回 / いいね ' . number_format($v['likes']) . ' / 長さ ' . dur($v['duration']) . ' / 投稿日 ' . e(substr($v['postedAt'], 0, 10)) . '</p>'
    . '<div>' . $tagLinks . '</div>'
    . '<a class="btn" href="https://uravid.com/#/video/' . e($v['id']) . '">uravidで動画を見る</a>'
    . $watch
    . ($rel ? '<h2 style="font-size:16px;margin-top:28px">' . e($cname) . 'の他の動画</h2><div class="grid">' . $rel . '</div>' : '')
    . '<p class="note">出典: X（' . e($c['handle'] ?? '') . '）の投稿を紹介しています。動画の権利は各クリエイターに帰属します。</p>'
    . '</div></body></html>';
  file_put_contents($base . '/v/' . $v['id'] . '.html', $html);
  $keep_v[$v['id'] . '.html'] = true;
  $urls[] = 'https://uravid.com/v/' . $v['id'] . '.html';
}
foreach ($creators as $c) {
  $mine = array();
  foreach ($videos as $v) { if ($v['creatorId'] === $c['id']) { $mine[] = $v; } }
  usort($mine, function ($a, $b) { return $b['views'] - $a['views']; });
  $total = 0; foreach ($mine as $v) { $total += $v['views']; }
  $dates = array(); foreach ($mine as $v) { $dates[] = $v['postedAt']; } sort($dates);
  $firstD = substr($dates[0], 0, 10); $lastD = substr(end($dates), 0, 10);
  $months = max(1, (strtotime($lastD) - strtotime($firstD)) / 2592000);
  $pace = round(count($mine) / $months, 1);
  $active = (time() - strtotime($lastD)) < 2592000 ? '活動中' : '更新停止中';
  $pageTitle = $c['name'] . '（' . $c['handle'] . '）の動画一覧｜uravid';
  $desc = $c['name'] . 'の動画' . count($mine) . '本をuravidで紹介中。総再生数' . number_format($total) . '回。';
  $cells = '';
  foreach ($mine as $v) {
    $cells .= '<div class="cell"><a href="/v/' . e($v['id']) . '.html"><img src="' . e($v['thumb']) . '" alt="' . e($v['title']) . '" loading="lazy">' . e($v['title']) . '</a></div>';
  }
  $tagLinks = '';
  foreach (array_slice($c['tags'] ?? array(), 0, 7) as $t) { $tagLinks .= '<span class="tag">' . e($t) . '</span>'; }
  $html = '<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">'
    . '<meta name="viewport" content="width=device-width, initial-scale=1">'
    . '<title>' . e($pageTitle) . '</title>'
    . '<meta name="description" content="' . e($desc) . '">'
    . '<link rel="canonical" href="https://uravid.com/c/' . e($c['id']) . '.html">'
    . '<meta property="og:type" content="profile">'
    . '<meta property="og:title" content="' . e($pageTitle) . '">'
    . '<meta property="og:description" content="' . e($desc) . '">'
    . '<meta property="og:image" content="' . e($c['avatar']) . '">'
    . '<meta property="og:url" content="https://uravid.com/c/' . e($c['id']) . '.html">'
    . '<meta name="twitter:card" content="summary">'
    . '<meta name="referrer" content="no-referrer">'
    . '<style>' . $css . '</style></head><body><div class="wrap">'
    . '<a class="brand" href="https://uravid.com/">uravid</a>'
    . '<p class="warn">このページは成人向けコンテンツの紹介です。18歳未満の方はご覧になれません。</p>'
    . '<h1>' . e($c['name']) . '（' . e($c['handle']) . '）</h1>'
    . '<p class="meta">フォロワー ' . number_format($c['followers']) . '人 / 動画 ' . count($mine) . '本 / 総再生数 ' . number_format($total) . '回</p>'
    . '<p class="meta">初投稿 ' . $firstD . ' / 最終投稿 ' . $lastD . ' / 投稿ペース 月約' . $pace . '本 / ' . $active . '</p>'
    . '<div>' . $tagLinks . '</div>'
    . '<a class="btn" href="https://uravid.com/#/creator/' . e($c['id']) . '">uravidで見る</a>'
    . '<div class="grid">' . $cells . '</div>'
    . '</div></body></html>';
  file_put_contents($base . '/c/' . $c['id'] . '.html', $html);
  $keep_c[$c['id'] . '.html'] = true;
  $urls[] = 'https://uravid.com/c/' . $c['id'] . '.html';
}
$tagExclude = array('学生', '女子校生', '処女', '新体操', 'ダンス部', '売り子');
$tagMap = array();
foreach ($videos as $v) { foreach (($v['tags'] ?? array()) as $t) { if (!in_array($t, $tagExclude, true)) { $tagMap[$t][] = $v; } } }
$keep_t = array();
foreach ($tagMap as $t => $list) {
  usort($list, function ($a, $b) { return $b['views'] - $a['views']; });
  $ttotal = 0; foreach ($list as $v) { $ttotal += $v['views']; }
  $pageTitle = $t . 'の動画一覧｜uravid';
  $desc = $t . 'の動画' . count($list) . '本をuravidで紹介中。総再生数' . number_format($ttotal) . '回。';
  $cells = '';
  foreach (array_slice($list, 0, 60) as $v) {
    $cells .= '<div class="cell"><a href="/v/' . e($v['id']) . '.html"><img src="' . e($v['thumb']) . '" alt="' . e($v['title']) . '" loading="lazy">' . e($v['title']) . '</a></div>';
  }
  $enc = urlencode($t);
  $html = '<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">'
    . '<meta name="viewport" content="width=device-width, initial-scale=1">'
    . '<title>' . e($pageTitle) . '</title>'
    . '<meta name="description" content="' . e($desc) . '">'
    . '<link rel="canonical" href="https://uravid.com/t/' . $enc . '.html">'
    . '<meta property="og:type" content="website">'
    . '<meta property="og:title" content="' . e($pageTitle) . '">'
    . '<meta property="og:description" content="' . e($desc) . '">'
    . '<meta property="og:url" content="https://uravid.com/t/' . $enc . '.html">'
    . '<meta name="twitter:card" content="summary">'
    . '<meta name="referrer" content="no-referrer">'
    . '<style>' . $css . '</style></head><body><div class="wrap">'
    . '<a class="brand" href="https://uravid.com/">uravid</a>'
    . '<p class="warn">このページは成人向けコンテンツの紹介です。18歳未満の方はご覧になれません。</p>'
    . '<h1>' . e($t) . 'の動画</h1>'
    . '<p class="meta">動画 ' . count($list) . '本 / 総再生数 ' . number_format($ttotal) . '回</p>'
    . '<a class="btn" href="https://uravid.com/#/tag/' . $enc . '">uravidで見る</a>'
    . '<div class="grid">' . $cells . '</div>'
    . '</div></body></html>';
  file_put_contents($base . '/t/' . $t . '.html', $html);
  $keep_t[$t . '.html'] = true;
  $urls[] = 'https://uravid.com/t/' . $enc . '.html';
}
$tagLinksIdx = '';
$sortedTags = array_keys($tagMap);
usort($sortedTags, function ($a, $b) use ($tagMap) { return count($tagMap[$b]) - count($tagMap[$a]); });
foreach ($sortedTags as $t) { $tagLinksIdx .= '<a class="tag" href="/t/' . urlencode($t) . '.html">' . e($t) . '（' . count($tagMap[$t]) . '）</a>'; }
$idxHtml = '<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">'
  . '<meta name="viewport" content="width=device-width, initial-scale=1">'
  . '<title>タグ一覧｜uravid</title>'
  . '<meta name="description" content="uravidのタグ一覧。気になるタグから動画を探せます。">'
  . '<link rel="canonical" href="https://uravid.com/tags.html">'
  . '<meta name="referrer" content="no-referrer">'
  . '<style>' . $css . '</style></head><body><div class="wrap">'
  . '<a class="brand" href="https://uravid.com/">uravid</a>'
  . '<p class="warn">このページは成人向けコンテンツの紹介です。18歳未満の方はご覧になれません。</p>'
  . '<h1>タグ一覧</h1><div>' . $tagLinksIdx . '</div>'
  . '</div></body></html>';
file_put_contents($base . '/tags.html', $idxHtml);
$urls[] = 'https://uravid.com/tags.html';
foreach (glob($base . '/v/*.html') as $f) { if (!isset($keep_v[basename($f)])) unlink($f); }
foreach (glob($base . '/c/*.html') as $f) { if (!isset($keep_c[basename($f)])) unlink($f); }
foreach (glob($base . '/t/*.html') as $f) { if (!isset($keep_t[basename($f)])) unlink($f); }
$sm = '<?xml version="1.0" encoding="UTF-8"?>' . "\n" . '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
foreach ($urls as $u) { $sm .= '<url><loc>' . e($u) . '</loc></url>' . "\n"; }
$sm .= '</urlset>';
file_put_contents($base . '/sitemap.xml', $sm);
file_put_contents($base . '/robots.txt', "User-agent: *\nAllow: /\nSitemap: https://uravid.com/sitemap.xml\n");
header('Content-Type: application/json');
echo json_encode(array('videos' => count($keep_v), 'creators' => count($keep_c), 'tags' => count($keep_t), 'sitemap_urls' => count($urls)));
