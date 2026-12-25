<?php
// uravid SEO static page generator (key-gated). Reads data/*.json, writes /v/*.html, /c/*.html, sitemap.xml, robots.txt
if (($_GET['k'] ?? '') !== require '/home/uravidco/uravid_config.php') { http_response_code(403); exit('forbidden'); }
$base = __DIR__;
$creators = json_decode(file_get_contents($base . '/data/creators.json'), true);
$videos = json_decode(file_get_contents($base . '/data/videos.json'), true);
$ctexts = array();
if (file_exists($base . '/data/creator-texts.json')) { $ctd = json_decode(file_get_contents($base . '/data/creator-texts.json'), true); if (is_array($ctd)) $ctexts = $ctd; }
if (!$creators || !$videos) { http_response_code(500); exit('data error'); }
// トップdescriptionの掲載数を実数から自動更新（2026-12-25 Googlebot点検対応）
(function () use ($base, $videos, $creators) {
  $vc = intdiv(count($videos), 100) * 100;
  $cc = intdiv(count($creators), 10) * 10;
  foreach (array('/index.html', '/press.html') as $f) {
    $path = $base . $f;
    if (!is_file($path) || !is_writable($path)) continue;
    $h = file_get_contents($path);
    $h2 = preg_replace('/動画[0-9,]+本以上・クリエイター[0-9]+人以上/u',
      '動画' . number_format($vc) . '本以上・クリエイター' . $cc . '人以上', $h);
    if ($h2 !== null && $h2 !== $h) file_put_contents($path, $h2);
  }
})();
$cmap = array();
foreach ($creators as $c) { $cmap[$c['id']] = $c; }
if (!is_dir($base . '/v')) mkdir($base . '/v', 0755, true);
if (!is_dir($base . '/c')) mkdir($base . '/c', 0755, true);
if (!is_dir($base . '/t')) mkdir($base . '/t', 0755, true);
if (!is_dir($base . '/tp')) mkdir($base . '/tp', 0755, true);
function e($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
function dur($s) { $s = (int)$s; return sprintf('%d:%02d', intdiv($s, 60), $s % 60); }
function isoDur($s) { $s = (int)$s; if ($s <= 0) return ''; $h = intdiv($s, 3600); $m = intdiv($s % 3600, 60); $sec = $s % 60; return 'PT' . ($h ? $h . 'H' : '') . ($m ? $m . 'M' : '') . ($sec || (!$h && !$m) ? $sec . 'S' : ''); }
function crumbLd($items) { $el = array(); $i = 0; foreach ($items as $it) { $i++; $el[] = array('@type' => 'ListItem', 'position' => $i, 'name' => $it[0], 'item' => $it[1]); } return array('@type' => 'BreadcrumbList', 'itemListElement' => $el); }
function faqLd($qa) { $el = array(); foreach ($qa as $q) { $el[] = array('@type' => 'Question', 'name' => $q[0], 'acceptedAnswer' => array('@type' => 'Answer', 'text' => $q[1])); } return array('@type' => 'FAQPage', 'mainEntity' => $el); }
function crumbNav($items) { $h = '<nav aria-label="パンくずリスト" class="meta">'; $i = 0; foreach ($items as $it) { if ($i) $h .= ' &gt; '; $i++; $h .= ($i < count($items)) ? '<a href="' . e($it[1]) . '">' . e($it[0]) . '</a>' : e($it[0]); } return $h . '</nav>'; }
function ldScript($graph) { return '<script type="application/ld+json">' . json_encode(array('@context' => 'https://schema.org', '@graph' => $graph), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . '</script>'; }
$lm = array(); $smImg = array(); $smVideo = array();
function rankList($list, $cmap) {
  $h = ''; $i = 0;
  foreach ($list as $v) {
    $i++;
    $cn = $cmap[$v['creatorId']]['name'] ?? '';
    $h .= '<div class="rk"><span class="rk-n">' . $i . '</span><a href="/v/' . e($v['id']) . '.html"><img src="' . e($v['thumb']) . '" alt="' . e($v['title'] . '｜' . ($cmap[$v['creatorId']]['name'] ?? '')) . '"' . (!empty($v['width']) && !empty($v['height']) ? ' width="' . (int)$v['width'] . '" height="' . (int)$v['height'] . '"' : '') . ' loading="lazy"></a><div class="rk-b"><a href="/v/' . e($v['id']) . '.html">' . e($v['title']) . '</a><span class="meta">' . e($cn) . ' / 再生数 ' . number_format($v['views']) . '回 / ' . e(substr($v['postedAt'], 0, 10)) . '</span></div></div>';
  }
  return $h;
}
function rankPage($title, $desc, $body, $css, $path) {
  $nav = '<p class="meta"><a href="/ranking/weekly.html">週間ランキング</a> ／ <a href="/ranking/monthly.html">月間ランキング</a> ／ <a href="/ranking/rising.html">急上昇</a> ／ <a href="/ranking/saved.html">保存ランキング</a> ／ <a href="/ranking/new.html">新人クリエイター特集</a> ／ <a href="/tags.html">タグ一覧</a> ／ <a href="/platform/myfans.html">myfansクリエイター一覧</a> ／ <a href="/guide/shiroto.html">素人動画の探し方</a></p>';
  $crumbName = preg_replace('/｜uravid$/u', '', $title);
  $crumbItems = (strpos($path, '/ranking/') === 0)
    ? array(array('uravid', 'https://uravid.com/'), array('ランキング', 'https://uravid.com/ranking/weekly.html'), array($crumbName, 'https://uravid.com' . $path))
    : array(array('uravid', 'https://uravid.com/'), array($crumbName, 'https://uravid.com' . $path));
  return '<!DOCTYPE html><html lang="ja"><head><script src="/js/uv-src.js?v=20261211a"></script><meta charset="utf-8"><meta name="rating" content="RTA-5042-1996-1400-1577-RTA">'
    . '<meta name="viewport" content="width=device-width, initial-scale=1">'
    . '<title>' . e($title) . '</title>'
    . '<meta name="description" content="' . e($desc) . '">'
    . '<link rel="canonical" href="https://uravid.com' . $path . '">'
    . '<meta property="og:type" content="website"><meta property="og:site_name" content="uravid"><meta property="og:locale" content="ja_JP">'
    . '<meta property="og:title" content="' . e($title) . '">'
    . '<meta property="og:description" content="' . e($desc) . '">'
    . '<meta property="og:image" content="https://uravid.com/img/ranking-podium.jpg">'
    . '<meta property="og:url" content="https://uravid.com' . $path . '">'
    . '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@uravidcom">'
    . '<meta name="twitter:title" content="' . e($title) . '">'
    . '<meta name="twitter:description" content="' . e($desc) . '">'
    . '<meta name="twitter:image" content="https://uravid.com/img/ranking-podium.jpg">'
    . '<meta name="referrer" content="no-referrer">'
    . '<link rel="alternate" type="application/rss+xml" title="uravid 新着動画" href="https://uravid.com/feed.xml">'
    . ldScript(array(crumbLd($crumbItems)))
    . '<style>' . $css . '</style></head><body><div class="wrap">'
    . '<a class="brand" href="https://uravid.com/">uravid</a>'
    . '<p class="warn">このページは成人向けコンテンツの紹介です。18歳未満の方はご覧になれません。</p>'
    . crumbNav($crumbItems)
    . $nav . $body
    . '<h2 style="font-size:16px;margin-top:28px">おすすめサイト</h2><p><a href="https://mtmx18.jp/" target="_blank" rel="noopener">まとめくすアンテナR18</a> ／ <a href="http://avdougamg.blog.jp/" target="_blank" rel="noopener">アダルト動画総合マガジン</a> ／ <a href="https://erois-art.com/" target="_blank" rel="noopener">エロISアート</a> ／ <a href="https://h-douga.xyz/" target="_blank" rel="noopener">エロいね！アダルトアンテナ</a> ／ <a href="http://undermind.doorblog.jp/" target="_blank" rel="noopener">アンダーマインド-下心-あんてな</a> ／ <a href="https://adlt18antenna.xyz/" target="_blank" rel="noopener">アダルト18あんてな</a> ／ <a href="https://0matome.com/" target="_blank" rel="noopener">おまとめ</a> ／ <a href="https://x.com/uravidcom" target="_blank" rel="noopener">公式X @uravidcom</a> ／ <a href="https://bsky.app/profile/uravid14.bsky.social" target="_blank" rel="noopener">公式Bluesky</a></p>'
    . '</div></body></html>';
}
function plainPage($title, $desc, $body, $css, $path) {
  // FAQ構造化データ（2026-12-20追加）。本文の内容と一致するQ&Aのみ。可視セクションも同じ配列から生成する
  $faqMap = array(
    '/guide/missav.html' => array(
      array('MissAVが見れなくなった原因は何ですか？', 'よくある原因は、ドメイン（URL）の変更、プロバイダやネットワーク側の制限、サイト側のサーバー障害の3つです。'),
      array('MissAVの新しいドメインを名乗るサイトは安全ですか？', '検索結果に出てくる「新しいドメイン」をうたうサイトには偽サイトや広告だらけのミラーサイトも多く、安易なアクセスはおすすめできません。'),
      array('安全に動画を見る代替方法はありますか？', '出演者・クリエイターが公式に販売しているページ（myfansやFANZAなど）なら画質も安定していて安全です。uravidではプレビューを無料で見られます。')),
    '/guide/thisav.html' => array(
      array('ThisAVはなぜ見れないのですか？', 'ThisAVは2023年に閉鎖されました。現在は以前のURLにアクセスしてもサイトは表示されません。'),
      array('ThisAVを名乗るサイトは本物ですか？', '検索結果に出てくる「ThisAV」を名乗るサイトは無関係のミラーサイト等なので、利用はおすすめできません。'),
      array('代わりに安全に見る方法はありますか？', 'クリエイターが公式に販売しているページ（myfansやFANZAなど）で視聴できます。uravidではプレビューを無料で紹介しています。')),
    '/guide/uraaka-toha.html' => array(
      array('裏垢とは何ですか？', '表向きの本アカウントとは別に作る、もう一つのアカウントのことです。成人向けの文脈では、Xの裏アカウントでプレビュー動画を投稿しフル動画を販売ページで公開するクリエイターを指すことが多くなっています。'),
      array('裏垢女子はどこで動画を公開していますか？', 'Xの裏垢で無料のプレビュー動画や写真を投稿し、フル動画はmyfansやFANZAなどの販売ページで公開しているのが一般的です。'),
      array('裏垢を探すときの注意点は何ですか？', '人気クリエイターの名前や写真を使うなりすましアカウントや無断転載アカウントが存在します。フル動画はプロフィールから辿れる公式の販売ページを使うのが安全です。')),
    '/guide/myfans-hajimekata.html' => array(
      array('myfansとは何ですか？', '日本のクリエイターがファン向けに動画や写真を販売できるプラットフォームです。Xの裏アカウントで活動する素人クリエイターの販売先として使われることが多いです。'),
      array('myfansの料金の仕組みはどうなっていますか？', '主な形は、加入中はプラン投稿が見放題になる月額プランと、動画ごとに買う単品購入の2つです。価格はクリエイターごとに決まります。'),
      array('myfansの始め方を教えてください。', '無料登録して、気になるクリエイターのプラン内容と単品動画の価格を確認し、プラン加入か単品購入を選ぶ、という3ステップです。')),
    '/guide/x-search.html' => array(
      array('Xで動画だけに絞って検索するにはどうすればいいですか？', '検索窓にキーワードと一緒に「filter:video」を入れると、動画の投稿だけに絞れます。'),
      array('Xで人気の投稿だけに絞る検索コマンドはありますか？', '「min_faves:1000」のようにいいね数の条件を付けると、すでに評価されている投稿に絞れます。'),
      array('検索コマンドを使わずに人気動画を探す方法はありますか？', 'uravidではXで活動する素人クリエイター本人が投稿した動画を毎日収集し、再生数順のランキングとタグ別の一覧で紹介しています。')),
    '/guide/anzen.html' => array(
      array('無断転載サイトのリスクは何ですか？', '悪質な広告や偽の警告画面への誘導、画質の悪さ、クリエイター本人に収入が入らないこと、サイトの突然の閉鎖などが挙げられます。'),
      array('公式販売ページが安全な理由は何ですか？', 'myfansやFANZAなどクリエイター本人が販売している公式ページなら、決済も視聴も安定していて画質も元のままです。'),
      array('uravidは動画ファイルを置いていますか？', '置いていません。uravidはクリエイター本人がXに投稿したプレビュー動画を紹介し、公式販売ページへのリンクをまとめているサイトです。')),
    '/guide/shiroto.html' => array(
      array('素人動画はどこで探すのが効率的ですか？', 'X発のクリエイター、投稿サイト、販売サイトの3つを使い分けるのが効率的です。'),
      array('ジャンル別に素人動画を探せますか？', 'はい。uravidのタグページから、ハメ撮りやソロなどジャンル別に人気動画を探せます。')),
    '/guide/hamedori.html' => array(
      array('ハメ撮り動画のプレビューは無料で見られますか？', 'はい。uravidではクリエイター本人がXに投稿したプレビューを無料で見られます。'),
      array('ハメ撮りのフル動画はどこで見られますか？', '各クリエイターの公式販売ページ（myfansなど）で視聴できます。')),
    '/guide/uraaka.html' => array(
      array('裏垢女子はどうやって見つけられますか？', 'Xのプロフィールに販売ページへのリンクを置いていることが多いですが、一つずつ探すのは大変です。uravidでは再生数順のランキングやクリエイター一覧でまとめて紹介しています。'),
      array('気になるクリエイターの新着を知る方法はありますか？', 'uravidでお気に入り登録しておくと、新着が分かりやすくなります。')),
    '/guide/xvideos.html' => array(
      array('XVideosで日本人の素人動画を探すコツは何ですか？', '検索窓に日本語のキーワード（素人、ハメ撮り、個人撮影、カップルなど）を入れると日本の投稿者の動画に絞れます。'),
      array('XVideos以外で日本人クリエイターを探す方法はありますか？', '日本の素人クリエイターはXとmyfansの組み合わせで活動する人が増えています。uravidでは本人が投稿した動画を毎日紹介しています。')),
    '/guide/pornhub.html' => array(
      array('Pornhubで日本人の動画を探すにはどうすればいいですか？', '英語検索が基本で、「japanese」カテゴリやタグから入り、「amateur」「homemade」などのタグを組み合わせると個人投稿に絞れます。'),
      array('日本人クリエイターはPornhubで活動していますか？', '日本の素人クリエイターはPornhubよりもXとmyfansの組み合わせで活動している人が多いのが実情です。')),
    '/platform/fanza.html' => array(
      array('FANZA同人とは何ですか？', 'DMMが運営する同人・素人作品の販売プラットフォームで、個人クリエイターが自分で撮影・編集した作品を販売しています。'),
      array('FANZA同人で素人動画を探すコツは何ですか？', 'ジャンル検索で「素人」「投稿」「ハメ撮り」などを組み合わせ、新着順でチェックすると個人クリエイターの新作が見つかりやすいです。')),
    '/platform/myfans.html' => array(
      array('myfansとは何ですか？', 'Xで活動する素人クリエイターがフル動画を販売しているプラットフォームです。'),
      array('myfansクリエイターのプレビューは無料で見られますか？', 'はい。各クリエイターのuravidページから、Xに投稿されたプレビュー動画を無料で見られます。')),
  );
  $faq = $faqMap[$path] ?? null;
  $faqHtml = '';
  if ($faq) {
    $faqHtml = '<h2 style="font-size:16px;margin-top:28px">よくある質問</h2>';
    foreach ($faq as $q) { $faqHtml .= '<h3 style="font-size:15px;margin-top:18px">' . e($q[0]) . '</h3><p>' . e($q[1]) . '</p>'; }
  }
  $crumbName = preg_replace('/｜uravid$/u', '', $title);
  $crumbMid = (strpos($path, '/guide/') === 0) ? array('ガイド', 'https://uravid.com/guide/shiroto.html')
    : ((strpos($path, '/platform/') === 0) ? array('プラットフォーム', 'https://uravid.com/platform/myfans.html') : null);
  $crumbItems = array(array('uravid', 'https://uravid.com/'));
  if ($crumbMid) $crumbItems[] = $crumbMid;
  $crumbItems[] = array($crumbName, 'https://uravid.com' . $path);
  $ldGraph = array(crumbLd($crumbItems));
  if ($faq) $ldGraph[] = faqLd($faq);
  $canonSkip = array('/removal.html', '/privacy.html', '/terms.html');
  $canon = in_array($path, $canonSkip, true) ? '' : '<link rel="canonical" href="https://uravid.com' . $path . '">';
  return '<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="rating" content="RTA-5042-1996-1400-1577-RTA">'
    . '<meta name="viewport" content="width=device-width, initial-scale=1">'
    . '<title>' . e($title) . '</title>'
    . '<meta name="description" content="' . e($desc) . '">'
    . $canon
    . '<meta property="og:type" content="website"><meta property="og:site_name" content="uravid"><meta property="og:locale" content="ja_JP">'
    . '<meta property="og:title" content="' . e($title) . '">'
    . '<meta property="og:description" content="' . e($desc) . '">'
    . '<meta property="og:image" content="https://uravid.com/img/brand-card.jpg">'
    . '<meta property="og:url" content="https://uravid.com' . $path . '">'
    . '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@uravidcom">'
    . '<meta name="twitter:title" content="' . e($title) . '">'
    . '<meta name="twitter:description" content="' . e($desc) . '">'
    . '<meta name="twitter:image" content="https://uravid.com/img/brand-card.jpg">'
    . '<meta name="referrer" content="no-referrer">'
    . '<link rel="alternate" type="application/rss+xml" title="uravid 新着動画" href="https://uravid.com/feed.xml">'
    . ldScript($ldGraph)
    . '<style>' . $css . '</style></head><body><div class="wrap">'
    . '<a class="brand" href="https://uravid.com/">uravid</a>'
    . '<p class="warn">このページは成人向けコンテンツの紹介です。18歳未満の方はご覧になれません。</p>'
    . crumbNav($crumbItems)
    . $body . $faqHtml
    . '<h2 style="font-size:16px;margin-top:28px">ガイド・特集</h2><p><a href="/guide/shiroto.html">素人動画の探し方</a> ／ <a href="/guide/hamedori.html">ハメ撮り動画の探し方</a> ／ <a href="/guide/uraaka.html">裏垢女子の探し方</a> ／ <a href="/guide/missav.html">MissAVが見れないとき</a> ／ <a href="/guide/xvideos.html">XVideosで探す方法</a> ／ <a href="/guide/pornhub.html">Pornhubで探す方法</a> ／ <a href="/guide/thisav.html">ThisAVについて</a> ／ <a href="/platform/fanza.html">FANZA同人の探し方</a> ／ <a href="/platform/myfans.html">myfansクリエイター一覧</a> ／ <a href="/list/short.html">短い動画</a> ／ <a href="/list/long.html">長めの動画</a> ／ <a href="/list/classics.html">懐かしの人気動画</a> ／ <a href="/guide/uraaka-toha.html">裏垢とは</a> ／ <a href="/guide/myfans-hajimekata.html">myfansの始め方</a> ／ <a href="/guide/x-search.html">Xの検索コマンド</a> ／ <a href="/guide/anzen.html">安全な見方</a> ／ <a href="/ranking/weekly.html">週間ランキング</a> ／ <a href="/tags.html">タグ一覧</a> ／ <a href="/press.html">サイト紹介・掲載について</a></p>'
    . '<p class="meta"><a href="/removal.html">削除申請窓口</a> ／ <a href="/privacy.html">プライバシーポリシー</a> ／ <a href="/terms.html">利用規約</a></p>'
    . '<h2 style="font-size:16px;margin-top:28px">おすすめサイト</h2><p><a href="https://mtmx18.jp/" target="_blank" rel="noopener">まとめくすアンテナR18</a> ／ <a href="http://avdougamg.blog.jp/" target="_blank" rel="noopener">アダルト動画総合マガジン</a> ／ <a href="https://erois-art.com/" target="_blank" rel="noopener">エロISアート</a> ／ <a href="https://h-douga.xyz/" target="_blank" rel="noopener">エロいね！アダルトアンテナ</a> ／ <a href="http://undermind.doorblog.jp/" target="_blank" rel="noopener">アンダーマインド-下心-あんてな</a> ／ <a href="https://adlt18antenna.xyz/" target="_blank" rel="noopener">アダルト18あんてな</a> ／ <a href="https://0matome.com/" target="_blank" rel="noopener">おまとめ</a> ／ <a href="https://x.com/uravidcom" target="_blank" rel="noopener">公式X @uravidcom</a> ／ <a href="https://bsky.app/profile/uravid14.bsky.social" target="_blank" rel="noopener">公式Bluesky</a></p>'
    . '</div></body></html>';
}
$css = 'body{margin:0;background:#050508;color:#f2f2f5;font-family:sans-serif;line-height:1.7}'
  . '.wrap{max-width:720px;margin:0 auto;padding:20px 16px 48px}'
  . 'a{color:#ff5c7a}.brand{font-weight:700;font-size:20px;color:#fff;text-decoration:none}'
  . '.thumb{width:100%;height:auto;border-radius:12px;display:block}'
  . 'h1{font-size:20px;line-height:1.5;margin:14px 0 8px}'
  . '.meta{color:#9a9aa5;font-size:13px}'
  . '.btn{display:block;text-align:center;background:linear-gradient(90deg,#ff2d55,#8a3ffc);color:#fff;text-decoration:none;font-weight:700;padding:14px;border-radius:12px;margin:16px 0 8px}'
  . '.btn2{display:block;text-align:center;background:#17171f;color:#fff;text-decoration:none;font-weight:700;padding:13px;border-radius:12px;margin:8px 0;border:1px solid #2a2a35}'
  . '.tag{display:inline-block;background:#17171f;border:1px solid #2a2a35;border-radius:999px;padding:3px 11px;margin:3px 3px 0 0;font-size:12px;color:#cfcfd8;text-decoration:none}'
  . '.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}'
  . '.cell a{color:#f2f2f5;text-decoration:none;font-size:13px}'
  . '.cell img{width:100%;height:auto;border-radius:8px;display:block}'
  . '.note{color:#9a9aa5;font-size:11px;margin-top:6px}'
  . '.rk{display:flex;gap:10px;align-items:center;margin:12px 0}'
  . '.rk img{width:118px;height:auto;border-radius:8px;display:block}'
  . '.rk-n{font-weight:700;color:#ff5c7a;font-size:18px;min-width:26px;text-align:center}'
  . '.rk-b a{color:#f2f2f5;text-decoration:none;font-size:14px}'
  . '.rk-b .meta{display:block;margin-top:2px}'
  . '.warn{color:#ff8fa3;font-size:12px;border:1px solid #3a1f28;background:#170b0f;border-radius:8px;padding:8px 12px}';
$keep_v = array(); $keep_c = array(); $urls = array('https://uravid.com/');
// 今週の人気（直近7日投稿・再生数順）。動画ページの回遊セクション用に事前計算（2026-12-06）
$weekAgo = date('Y-m-d', strtotime('-7 days'));
$weeklyTop = array();
foreach ($videos as $wv) { if (substr($wv['postedAt'], 0, 10) >= $weekAgo) { $weeklyTop[] = $wv; } }
// direct（アフィリンク発行不可）は収益面で優先度を下げる。完全排除はしない（2026-12-06）
usort($weeklyTop, function ($a, $b) {
  $sa = $a['views'] * ((($a['linkType'] ?? '') === 'direct') ? 0.5 : 1);
  $sb = $b['views'] * ((($b['linkType'] ?? '') === 'direct') ? 0.5 : 1);
  return $sb <=> $sa;
});
$weeklyTop = array_slice($weeklyTop, 0, 24);
$tagNoPage = array('学生', '女子校生', '処女', '新体操', 'ダンス部', '売り子');
// タグ掛け合わせ（3本以上）の件数表。動画ページから /tp/ へ内部リンクを張るため事前計算（2026-12-06）
$pairCounts = array();
foreach ($videos as $pv) {
  $vt = array();
  foreach (($pv['tags'] ?? array()) as $t) { if (!in_array($t, $tagNoPage, true) && $t !== 'myfans') { $vt[$t] = true; } }
  $vt = array_keys($vt); sort($vt);
  $nv = count($vt);
  for ($i = 0; $i < $nv; $i++) { for ($j = $i + 1; $j < $nv; $j++) { $k = $vt[$i] . '×' . $vt[$j]; $pairCounts[$k] = ($pairCounts[$k] ?? 0) + 1; } }
}
foreach ($pairCounts as $k => $cnt) { if ($cnt < 3) unset($pairCounts[$k]); }
foreach ($videos as $v) {
  $c = $cmap[$v['creatorId']] ?? array('name' => '', 'id' => $v['creatorId']);
  $title = $v['title']; $cname = $c['name'];
  $pageTitle = $title . '｜' . $cname . '｜uravid';
  $tagStr = implode('・', array_slice(array_values(array_filter($v['tags'] ?? array(), function ($t) { return $t !== 'myfans' && $t !== 'CandFans'; })), 0, 4));
  $desc = $cname . 'の動画「' . $title . '」。再生数' . number_format($v['views']) . '回 / 長さ ' . dur($v['duration']) . ($tagStr !== '' ? ' / タグ: ' . $tagStr : '') . '。本編はmyfansで公開中。uravidでサンプル動画とリンクを紹介しています。Japanese amateur creator videos, updated daily on uravid.';
  $seoTestIds = array('v865'=>1,'v901'=>1,'v458'=>1,'v885'=>1,'v054'=>1,'v018'=>1,'v456'=>1,'v862'=>1,'v1112'=>1,'v1076'=>1,'v1138'=>1,'v190'=>1,'v797'=>1,'v1012'=>1,'v237'=>1,'v1150'=>1,'v1190'=>1,'v1157'=>1,'v1205'=>1,'v1173'=>1);
  if (isset($seoTestIds[$v['id']])) {
    $tags3 = array_slice(array_values(array_filter($v['tags'] ?? array(), function ($t) { return $t !== 'myfans' && $t !== 'CandFans'; })), 0, 3);
    $dateStr = !empty($v['postedAt']) ? date('Y年n月j日', strtotime($v['postedAt'])) : '';
    $desc = $cname . 'が' . ($dateStr !== '' ? $dateStr . 'に' : '') . '投稿した' . dur($v['duration']) . 'の動画' . (mb_strlen($title) <= 40 ? '「' . $title . '」' : '') . '。' . (count($tags3) ? implode('・', $tags3) . 'などのタグで紹介中。' : '') . '本編はmyfansで公開されています。';
  }
  $cmax = 0; foreach ($videos as $vv) { if ($vv['creatorId'] === $v['creatorId'] && $vv['views'] > $cmax) $cmax = $vv['views']; }
  $above = 0; foreach ($videos as $vv) { if ($vv['views'] > $v['views']) $above++; }
  $popParts = array();
  if ($cmax > 0 && $v['views'] >= $cmax) $popParts[] = $cname . 'で一番再生されている動画です';
  if ($above < count($videos) * 0.1) $popParts[] = 'uravid全体で上位10%の再生数です';
  $popLabel = $popParts ? '<p class="meta">' . implode('。', $popParts) . '</p>' : '';
  $tags = array_slice($v['tags'] ?? array(), 0, 6);
  $tagLinks = '';
  foreach ($tags as $t) {
    $tagLinks .= in_array($t, $tagNoPage, true)
      ? '<a class="tag" href="https://uravid.com/#/tag/' . e(urlencode($t)) . '">' . e($t) . '</a>'
      : '<a class="tag" href="/t/' . e(urlencode($t)) . '.html">' . e($t) . '</a>';
  }
  $pairLinksV = '';
  $vtV = array();
  foreach (($v['tags'] ?? array()) as $t) { if (!in_array($t, $tagNoPage, true) && $t !== 'myfans') { $vtV[$t] = true; } }
  $vtV = array_keys($vtV); sort($vtV);
  $myPairV = array();
  $nvV = count($vtV);
  for ($i = 0; $i < $nvV; $i++) { for ($j = $i + 1; $j < $nvV; $j++) { $k = $vtV[$i] . '×' . $vtV[$j]; if (isset($pairCounts[$k])) $myPairV[$k] = $pairCounts[$k]; } }
  arsort($myPairV);
  foreach (array_slice($myPairV, 0, 3, true) as $pk => $cnt) { $pairLinksV .= '<a class="tag" href="/tp/' . urlencode($pk) . '.html">' . e($pk) . '（' . $cnt . '本）</a>'; }
  $ldVideo = array('@type' => 'VideoObject', 'name' => $title,
    'description' => $desc, 'thumbnailUrl' => array($v['thumb']), 'uploadDate' => $v['postedAt'],
    'url' => 'https://uravid.com/v/' . $v['id'] . '.html',
    'embedUrl' => 'https://uravid.com/v/' . $v['id'] . '.html',
    'inLanguage' => 'ja', 'isFamilyFriendly' => false,
    'author' => array('@type' => 'Person', 'name' => $cname, 'url' => 'https://uravid.com/c/' . $c['id'] . '.html'),
    'publisher' => array('@type' => 'Organization', 'name' => 'uravid', 'url' => 'https://uravid.com/', 'logo' => array('@type' => 'ImageObject', 'url' => 'https://uravid.com/img/brand-card.jpg')),
    'interactionStatistic' => array('@type' => 'InteractionCounter', 'interactionType' => 'https://schema.org/WatchAction', 'userInteractionCount' => (int)$v['views']));
  if (!empty($v['previewUrl'])) $ldVideo['contentUrl'] = $v['previewUrl'];
  if (isoDur($v['duration'] ?? 0) !== '') $ldVideo['duration'] = isoDur($v['duration']);
  $ld = array('@context' => 'https://schema.org', '@graph' => array($ldVideo,
    crumbLd(array(array('uravid', 'https://uravid.com/'), array($cname . 'の動画', 'https://uravid.com/c/' . $c['id'] . '.html'), array($title, 'https://uravid.com/v/' . $v['id'] . '.html')))));
  $same = array();
  foreach ($videos as $o) { if ($o['creatorId'] === $v['creatorId'] && $o['id'] !== $v['id']) { $same[] = $o; } }
  usort($same, function ($a, $b) { return $b['views'] - $a['views']; });
  $rel = '';
  $shown = array($v['id'] => true);
  foreach (array_slice($same, 0, 6) as $o) {
    $shown[$o['id']] = true;
    $rel .= '<div class="cell"><a href="/v/' . e($o['id']) . '.html"><img src="' . e($o['thumb']) . '" alt="' . e($o['title'] . '｜' . ($cmap[$o['creatorId']]['name'] ?? '')) . '"' . (!empty($o['width']) && !empty($o['height']) ? ' width="' . (int)$o['width'] . '" height="' . (int)$o['height'] . '"' : '') . ' loading="lazy">' . e($o['title']) . '</a></div>';
  }
  // 同じタグの人気動画（他クリエイター優先・タグ一致数→再生数）。回遊導線（2026-12-06）
  $myTags = array();
  foreach (($v['tags'] ?? array()) as $t) { if ($t !== 'myfans' && $t !== 'CandFans') { $myTags[$t] = true; } }
  $tagRel = '';
  if ($myTags) {
    $cand = array();
    foreach ($videos as $o) {
      if (isset($shown[$o['id']]) || $o['creatorId'] === $v['creatorId']) continue;
      $hit = 0;
      foreach (($o['tags'] ?? array()) as $t) { if (isset($myTags[$t])) $hit++; }
      if ($hit > 0) { $cand[] = array($hit, $o); }
    }
    usort($cand, function ($a, $b) { return $a[0] !== $b[0] ? $b[0] - $a[0] : $b[1]['views'] - $a[1]['views']; });
    foreach (array_slice($cand, 0, 6) as $co) {
      $o = $co[1]; $shown[$o['id']] = true;
      $tagRel .= '<div class="cell"><a href="/v/' . e($o['id']) . '.html"><img src="' . e($o['thumb']) . '" alt="' . e($o['title'] . '｜' . ($cmap[$o['creatorId']]['name'] ?? '')) . '"' . (!empty($o['width']) && !empty($o['height']) ? ' width="' . (int)$o['width'] . '" height="' . (int)$o['height'] . '"' : '') . ' loading="lazy">' . e($o['title']) . '</a></div>';
    }
  }
  // 今週の人気動画（表示済みを除く上位6本）
  $weekRel = '';
  $wn = 0;
  $weekLimit = max(6, 12 - (count($shown) - 1));
  foreach ($weeklyTop as $o) {
    if ($wn >= $weekLimit) break;
    if (isset($shown[$o['id']])) continue;
    $wn++;
    $weekRel .= '<div class="cell"><a href="/v/' . e($o['id']) . '.html"><img src="' . e($o['thumb']) . '" alt="' . e($o['title'] . '｜' . ($cmap[$o['creatorId']]['name'] ?? '')) . '"' . (!empty($o['width']) && !empty($o['height']) ? ' width="' . (int)$o['width'] . '" height="' . (int)$o['height'] . '"' : '') . ' loading="lazy">' . e($o['title']) . '</a></div>';
  }
  $ogimg = file_exists(__DIR__ . '/img/og/' . $v['id'] . '.jpg')
    ? 'https://uravid.com/img/og/' . $v['id'] . '.jpg'
    : $v['thumb'];
  $watch = '';
  if (!empty($v['watchUrl'])) {
    $notes = array(
      'own' => 'この動画の本編（フル）ページへ移動します',
      'post' => 'このクリエイターの販売ページへ移動します',
      'profile' => 'このクリエイターのmyfansトップページへ移動します',
      'direct' => 'このクリエイターのmyfansページへ移動します',
    );
    $lt = isset($v['linkType']) ? $v['linkType'] : '';
    $noteHtml = isset($notes[$lt]) ? '<p class="note">' . $notes[$lt] . '</p>' : '';
    $watch = '<a class="btn2" href="' . e($v['watchUrl']) . '" rel="sponsored noopener" target="_blank">myfansで続きを見る</a><p class="note">PR: 外部サイト myfans の販売ページへ移動します</p>' . $noteHtml;
  }
  $html = '<!DOCTYPE html><html lang="ja"><head><script src="/js/uv-src.js?v=20261211a"></script><meta charset="utf-8"><meta name="rating" content="RTA-5042-1996-1400-1577-RTA">'
    . '<meta name="viewport" content="width=device-width, initial-scale=1">'
    . '<title>' . e($pageTitle) . '</title>'
    . '<meta name="description" content="' . e($desc) . '">'
    . '<link rel="canonical" href="https://uravid.com/v/' . e($v['id']) . '.html">'
    . '<meta property="og:type" content="website"><meta property="og:site_name" content="uravid"><meta property="og:locale" content="ja_JP">'
    . '<meta property="og:title" content="' . e($pageTitle) . '">'
    . '<meta property="og:description" content="' . e($desc) . '">'
    . '<meta property="og:image" content="' . e($ogimg) . '">'
    . '<meta property="og:url" content="https://uravid.com/v/' . e($v['id']) . '.html">'
    . '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@uravidcom">'
    . '<meta name="twitter:image" content="' . e($ogimg) . '">'
    . '<meta name="referrer" content="no-referrer">' . '<link rel="alternate" type="application/rss+xml" title="uravid 新着動画" href="https://uravid.com/feed.xml">'
    . '<script type="application/ld+json">' . json_encode($ld, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . '</script>'
    . '<style>' . $css . '</style></head><body><div class="wrap">'
    . '<a class="brand" href="https://uravid.com/">uravid</a>'
    . '<p class="warn">このページは成人向けコンテンツの紹介です。18歳未満の方はご覧になれません。</p>'
    . crumbNav(array(array('uravid', 'https://uravid.com/'), array($cname . 'の動画', 'https://uravid.com/c/' . $c['id'] . '.html'), array($title, 'https://uravid.com/v/' . $v['id'] . '.html')))
    . (!empty($v['previewUrl']) ? '<video class="thumb" controls preload="none" playsinline poster="' . e($v['thumb']) . '"' . (!empty($v['width']) && !empty($v['height']) ? ' width="' . (int)$v['width'] . '" height="' . (int)$v['height'] . '"' : '') . '><source src="' . e($v['previewUrl']) . '" type="video/mp4"></video>' : '<img class="thumb" src="' . e($v['thumb']) . '" alt="' . e($title . '｜' . $cname) . '"' . (!empty($v['width']) && !empty($v['height']) ? ' width="' . (int)$v['width'] . '" height="' . (int)$v['height'] . '"' : '') . ' fetchpriority="high">')
    . '<h1>' . e($title) . '</h1>'
    . '<p class="meta">クリエイター: <a href="/c/' . e($c['id']) . '.html">' . e($cname) . '</a>（' . e($c['handle'] ?? '') . '）</p>'
    . '<p class="meta">再生数 ' . number_format($v['views']) . '回 / いいね ' . number_format($v['likes']) . ' / 長さ ' . dur($v['duration']) . ' / 投稿日 ' . e(substr($v['postedAt'], 0, 10)) . '</p>'
    . $popLabel
    . '<div>' . $tagLinks . '</div>'
    . '<a class="btn" href="https://uravid.com/#/video/' . e($v['id']) . '">uravidで動画を見る</a>'
    . $watch
    . ($pairLinksV ? '<div>' . $pairLinksV . '</div>' : '')
    . ($rel ? '<h2 style="font-size:16px;margin-top:28px">' . e($cname) . 'の他の動画</h2><div class="grid">' . $rel . '</div>' : '')
    . ($tagRel ? '<h2 style="font-size:16px;margin-top:28px">同じタグの人気動画</h2><div class="grid">' . $tagRel . '</div>' : '')
    . ($weekRel ? '<h2 style="font-size:16px;margin-top:28px">今週の人気動画</h2><div class="grid">' . $weekRel . '</div><p class="meta"><a href="/ranking/weekly.html">週間ランキングをもっと見る</a></p>' : '')
    . '<p class="note">出典: X（' . e($c['handle'] ?? '') . '）の投稿を紹介しています。動画の権利は各クリエイターに帰属します。</p>'
    . $watch
    . '<script src="/js/lpv.js?v=20261211a" data-v="' . e($v['id']) . '" defer></script>'
    . '<h2 style="font-size:16px;margin-top:28px">おすすめサイト</h2><p><a href="https://mtmx18.jp/" target="_blank" rel="noopener">まとめくすアンテナR18</a> ／ <a href="http://avdougamg.blog.jp/" target="_blank" rel="noopener">アダルト動画総合マガジン</a> ／ <a href="https://erois-art.com/" target="_blank" rel="noopener">エロISアート</a> ／ <a href="https://h-douga.xyz/" target="_blank" rel="noopener">エロいね！アダルトアンテナ</a> ／ <a href="http://undermind.doorblog.jp/" target="_blank" rel="noopener">アンダーマインド-下心-あんてな</a> ／ <a href="https://adlt18antenna.xyz/" target="_blank" rel="noopener">アダルト18あんてな</a> ／ <a href="https://0matome.com/" target="_blank" rel="noopener">おまとめ</a> ／ <a href="https://x.com/uravidcom" target="_blank" rel="noopener">公式X @uravidcom</a> ／ <a href="https://bsky.app/profile/uravid14.bsky.social" target="_blank" rel="noopener">公式Bluesky</a></p>'
    . '</div></body></html>';
  file_put_contents($base . '/v/' . $v['id'] . '.html', $html);
  $keep_v[$v['id'] . '.html'] = true;
  $urls[] = 'https://uravid.com/v/' . $v['id'] . '.html'; $lm['https://uravid.com/v/' . $v['id'] . '.html'] = substr($v['postedAt'], 0, 10);
  $smImg['https://uravid.com/v/' . $v['id'] . '.html'] = array($v['thumb'], $title . '｜' . $cname);
  $smVideo['https://uravid.com/v/' . $v['id'] . '.html'] = array(
    'thumb' => $v['thumb'], 'title' => $title,
    'desc' => $cname . 'の動画「' . $title . '」。uravidでプレビューを紹介しています。フル動画はクリエイターの公式販売ページで視聴できます。',
    'content' => $v['previewUrl'] ?? '', 'player' => 'https://uravid.com/v/' . $v['id'] . '.html',
    'duration' => (int)($v['duration'] ?? 0), 'date' => $v['postedAt'], 'views' => (int)$v['views'],
    'tags' => array_slice(array_values(array_filter($v['tags'] ?? array(), function ($t) { return $t !== 'myfans' && $t !== 'CandFans'; })), 0, 10),
    'uploader' => $cname, 'uploaderUrl' => 'https://uravid.com/c/' . $c['id'] . '.html');
}
foreach ($creators as $c) {
  $mine = array();
  foreach ($videos as $v) { if ($v['creatorId'] === $c['id']) { $mine[] = $v; } }
  usort($mine, function ($a, $b) { return $b['views'] - $a['views']; });
  $total = 0; foreach ($mine as $v) { $total += $v['views']; }
  $dates = array(); foreach ($mine as $v) { $dates[] = $v['postedAt']; } sort($dates);
  if (count($mine)) {
    $firstD = substr($dates[0], 0, 10); $lastD = substr(end($dates), 0, 10);
    $months = max(1, (strtotime($lastD) - strtotime($firstD)) / 2592000);
    $pace = round(count($mine) / $months, 1);
    $active = (time() - strtotime($lastD)) < 2592000 ? '活動中' : '更新停止中';
  } else {
    $firstD = ''; $lastD = ''; $pace = 0; $active = '';
  }
  $pageTitle = $c['name'] . '（' . $c['handle'] . '）のmyfans動画まとめ｜uravid';
  $desc = count($mine)
    ? $c['name'] . 'の動画' . count($mine) . '本をuravidで紹介中。各動画にmyfansへのリンク付き。総再生数' . number_format($total) . '回。Watch Japanese amateur creators on uravid.'
    : $c['name'] . 'の動画はmyfansで公開中。uravidではプロフィールを紹介しています。Watch Japanese amateur creators on uravid.';
  $cells = '';
  foreach ($mine as $v) {
    $cells .= '<div class="cell"><a href="/v/' . e($v['id']) . '.html"><img src="' . e($v['thumb']) . '" alt="' . e($v['title'] . '｜' . ($cmap[$v['creatorId']]['name'] ?? '')) . '"' . (!empty($v['width']) && !empty($v['height']) ? ' width="' . (int)$v['width'] . '" height="' . (int)$v['height'] . '"' : '') . ' loading="lazy">' . e($v['title']) . '</a></div>';
  }
  $tagLinks = '';
  foreach (array_slice($c['tags'] ?? array(), 0, 7) as $t) { $tagLinks .= in_array($t, $tagNoPage, true) ? '<span class="tag">' . e($t) . '</span>' : '<a class="tag" href="/t/' . urlencode($t) . '.html">' . e($t) . 'の動画</a>'; }
  $myTagsC = $c['tags'] ?? array();
  $simScored = array();
  foreach ($creators as $oc) {
    if ($oc['id'] === $c['id']) continue;
    $shared = count(array_intersect($myTagsC, $oc['tags'] ?? array()));
    if ($shared > 0) $simScored[] = array('c' => $oc, 's' => $shared);
  }
  usort($simScored, function ($a, $b) { return ($b['s'] - $a['s']) ?: (($b['c']['followers'] ?? 0) - ($a['c']['followers'] ?? 0)); });
  $simLinks = '';
  foreach (array_slice($simScored, 0, 6) as $r) { $simLinks .= '<a class="tag" href="/c/' . e($r['c']['id']) . '.html">' . e($r['c']['name']) . '</a>'; }
  $ldItemsC = array(); $posC = 0;
  foreach (array_slice($mine, 0, 20) as $mv) { $posC++; $ldItemsC[] = array('@type' => 'ListItem', 'position' => $posC, 'url' => 'https://uravid.com/v/' . $mv['id'] . '.html', 'name' => $mv['title']); }
  $ldCreator = array('@context' => 'https://schema.org', '@graph' => array(
    array('@type' => 'ItemList', 'name' => $c['name'] . 'の動画一覧', 'numberOfItems' => count($mine), 'itemListElement' => $ldItemsC),
    crumbLd(array(array('uravid', 'https://uravid.com/'), array($c['name'] . 'の動画まとめ', 'https://uravid.com/c/' . $c['id'] . '.html')))));
  $html = '<!DOCTYPE html><html lang="ja"><head><script src="/js/uv-src.js?v=20261211a"></script><meta charset="utf-8"><meta name="rating" content="RTA-5042-1996-1400-1577-RTA">'
    . '<meta name="viewport" content="width=device-width, initial-scale=1">'
    . '<title>' . e($pageTitle) . '</title>'
    . '<meta name="description" content="' . e($desc) . '">'
    . '<link rel="canonical" href="https://uravid.com/c/' . e($c['id']) . '.html">'
    . '<script type="application/ld+json">' . json_encode($ldCreator, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . '</script>'
    . ((count($mine) === 0 && $c['id'] !== 'kuzu_v0') ? '<meta name="robots" content="noindex">' : '')
    . '<meta property="og:type" content="profile"><meta property="og:site_name" content="uravid"><meta property="og:locale" content="ja_JP">'
    . '<meta property="og:title" content="' . e($pageTitle) . '">'
    . '<meta property="og:description" content="' . e($desc) . '">'
    . '<meta property="og:image" content="' . e($c['avatar']) . '">'
    . '<meta property="og:url" content="https://uravid.com/c/' . e($c['id']) . '.html">'
    . '<meta name="twitter:card" content="summary"><meta name="twitter:site" content="@uravidcom">'
    . '<meta name="twitter:title" content="' . e($pageTitle) . '">'
    . '<meta name="twitter:description" content="' . e($desc) . '">'
    . '<meta name="twitter:image" content="' . e($c['avatar']) . '">'
    . (count($mine) ? '<link rel="alternate" type="application/rss+xml" title="' . e($c['name']) . 'の新着動画" href="https://uravid.com/feed/creator-' . e($c['id']) . '.xml">' : '')
    . '<meta name="referrer" content="no-referrer">' . '<link rel="alternate" type="application/rss+xml" title="uravid 新着動画" href="https://uravid.com/feed.xml">'
    . '<style>' . $css . '</style></head><body><div class="wrap">'
    . '<a class="brand" href="https://uravid.com/">uravid</a>'
    . '<p class="warn">このページは成人向けコンテンツの紹介です。18歳未満の方はご覧になれません。</p>'
    . crumbNav(array(array('uravid', 'https://uravid.com/'), array($c['name'] . 'の動画まとめ', 'https://uravid.com/c/' . $c['id'] . '.html')))
    . '<h1>' . e($c['name']) . '（' . e($c['handle']) . '）の動画まとめ</h1>'
    . '<p class="meta">フォロワー ' . number_format($c['followers']) . '人 / 動画 ' . count($mine) . '本 / 総再生数 ' . number_format($total) . '回</p>'
    . (count($mine)
      ? '<p class="meta">初投稿 ' . $firstD . ' / 最終投稿 ' . $lastD . ' / 投稿ペース 月約' . $pace . '本 / ' . $active . '</p>'
      : '<p class="meta">動画はmyfansで公開中です</p>')
    . '<div>' . $tagLinks . '</div>'
    . '<a class="btn" href="https://uravid.com/#/creator/' . e($c['id']) . '">uravidで見る</a>'
    . (!empty($c['linkUrl']) ? '<a class="btn" href="' . e($c['linkUrl']) . '" target="_blank" rel="noopener sponsored">myfansで続きを見る</a><p class="note">PR：外部サイト myfans の販売ページへ移動します</p>' : '')
    . (isset($ctexts[$c['id']]) ? '<h2 style="font-size:16px;margin-top:28px">' . e($c['name']) . ' とは？</h2><p>' . e($ctexts[$c['id']]['intro']) . '</p><h2 style="font-size:16px;margin-top:28px">' . e($c['name']) . ' の動画の魅力</h2><p>' . e($ctexts[$c['id']]['charm']) . '</p>' . (isset($ctexts[$c['id']]['micro']) ? '<p class="note" style="font-size:14px">' . e($ctexts[$c['id']]['micro']) . '</p>' : '') : '')
    . '<div class="grid">' . $cells . '</div>'
    . ($simLinks ? '<h2 style="font-size:16px;margin-top:28px">似ているクリエイター</h2><div>' . $simLinks . '</div>' : '')
    . '<p class="meta"><a href="/ranking/weekly.html">週間ランキング</a> ／ <a href="/tags.html">タグ一覧</a> ／ <a href="/platform/myfans.html">myfansクリエイター一覧</a></p>'
    . '<h2 style="font-size:16px;margin-top:28px">おすすめサイト</h2><p><a href="https://mtmx18.jp/" target="_blank" rel="noopener">まとめくすアンテナR18</a> ／ <a href="http://avdougamg.blog.jp/" target="_blank" rel="noopener">アダルト動画総合マガジン</a> ／ <a href="https://erois-art.com/" target="_blank" rel="noopener">エロISアート</a> ／ <a href="https://h-douga.xyz/" target="_blank" rel="noopener">エロいね！アダルトアンテナ</a> ／ <a href="http://undermind.doorblog.jp/" target="_blank" rel="noopener">アンダーマインド-下心-あんてな</a> ／ <a href="https://adlt18antenna.xyz/" target="_blank" rel="noopener">アダルト18あんてな</a> ／ <a href="https://0matome.com/" target="_blank" rel="noopener">おまとめ</a> ／ <a href="https://x.com/uravidcom" target="_blank" rel="noopener">公式X @uravidcom</a> ／ <a href="https://bsky.app/profile/uravid14.bsky.social" target="_blank" rel="noopener">公式Bluesky</a></p>'
    . '</div></body></html>';
  file_put_contents($base . '/c/' . $c['id'] . '.html', $html);
  $keep_c[$c['id'] . '.html'] = true;
  if (count($mine) > 0 || $c['id'] === 'kuzu_v0') { $urls[] = 'https://uravid.com/c/' . $c['id'] . '.html'; if ($lastD !== '') $lm['https://uravid.com/c/' . $c['id'] . '.html'] = $lastD; if (!empty($c['avatar'])) $smImg['https://uravid.com/c/' . $c['id'] . '.html'] = array($c['avatar'], $c['name']); }
}
$tagExclude = array('学生', '女子校生', '処女', '新体操', 'ダンス部', '売り子');
$tagMap = array();
foreach ($videos as $v) { foreach (($v['tags'] ?? array()) as $t) { if (!in_array($t, $tagExclude, true)) { $tagMap[$t][] = $v; } } }
$keep_t = array();
// タグ掛け合わせ（2語）の集計。5本以上ある組み合わせだけページ化する（2026-12-04）
$pairMap = array();
foreach ($videos as $v) {
  $vt = array();
  foreach (($v['tags'] ?? array()) as $t) { if (!in_array($t, $tagExclude, true) && $t !== 'myfans') { $vt[$t] = true; } }
  $vt = array_keys($vt); sort($vt);
  $nv = count($vt);
  for ($i = 0; $i < $nv; $i++) { for ($j = $i + 1; $j < $nv; $j++) { $pairMap[$vt[$i] . '×' . $vt[$j]][] = $v; } }
}
$pairOk = array();
foreach ($pairMap as $pk => $pl) { if (count($pl) >= 3) { $pairOk[$pk] = $pl; } }
foreach ($tagMap as $t => $list) {
  usort($list, function ($a, $b) { return $b['views'] - $a['views']; });
  $ttotal = 0; foreach ($list as $v) { $ttotal += $v['views']; }
  $pageTitle = $t . 'の裏垢・個人撮影動画一覧｜uravid';
  $desc = $t . 'の裏垢・個人撮影動画' . count($list) . '本をuravidで紹介中。総再生数' . number_format($ttotal) . '回。プレビュー無料、フル動画は公式販売ページで。';
  $noindexTag = count($list) < 5;
  $cells = '';
  foreach (array_slice($list, 0, 60) as $v) {
    $cells .= '<div class="cell"><a href="/v/' . e($v['id']) . '.html"><img src="' . e($v['thumb']) . '" alt="' . e($v['title'] . '｜' . ($cmap[$v['creatorId']]['name'] ?? '')) . '"' . (!empty($v['width']) && !empty($v['height']) ? ' width="' . (int)$v['width'] . '" height="' . (int)$v['height'] . '"' : '') . ' loading="lazy">' . e($v['title']) . '</a></div>';
  }
  $enc = urlencode($t);
  $perCreator = array();
  foreach ($list as $v) { $perCreator[$v['creatorId']] = ($perCreator[$v['creatorId']] ?? 0) + 1; }
  arsort($perCreator);
  $relCreators = '';
  $relNames = array();
  foreach (array_slice($perCreator, 0, 5, true) as $cid => $cnt) {
    $cc = $cmap[$cid] ?? null;
    if ($cc) { $relCreators .= '<a class="tag" href="/c/' . e($cid) . '.html">' . e($cc['name']) . '（' . $cnt . '本）</a>'; $relNames[] = $cc['name']; }
  }
  $latestD = '';
  foreach ($list as $v) { if ($v['postedAt'] > $latestD) $latestD = $v['postedAt']; }
  $intro = 'uravidでは「' . $t . '」の動画を' . count($list) . '本紹介しています。総再生数は' . number_format($ttotal) . '回で、'
    . ($relNames ? implode('、', array_slice($relNames, 0, 3)) . 'などのクリエイターが投稿しています。' : '')
    . '最新の投稿は' . substr($latestD, 0, 10) . 'です。各動画はuravidでプレビューを無料で見られて、フル動画はクリエイターの公式販売ページで視聴できます。';
  // SEO入口強化（2026-12-04）: 特徴文・人気動画テキスト・共起タグをデータから生成
  $durSum = 0; foreach ($list as $v) { $durSum += (int)($v['duration'] ?? 0); }
  $avgMin = max(1, (int)round(($durSum / max(1, count($list))) / 60));
  $pat = abs(crc32($t)) % 3;
  if ($pat === 0) { $feat = 'このタグの動画は' . count($perCreator) . '人のクリエイターが投稿していて、1本の平均の長さは約' . $avgMin . '分です。再生数の多い順に並んでいるので、人気の動画から順にチェックできます。'; }
  elseif ($pat === 1) { $feat = count($perCreator) . '人のクリエイターがこのタグで投稿しています。動画の平均の長さは約' . $avgMin . '分です。新着は毎朝追加されるので、最新の投稿もあわせて確認できます。'; }
  else { $feat = '投稿しているクリエイターは' . count($perCreator) . '人で、動画の平均の長さは約' . $avgMin . '分です。気になる動画はプレビューで雰囲気を確かめてから、公式販売ページでフル動画を見られます。'; }
  $coTags = array();
  foreach ($list as $v) { foreach (($v['tags'] ?? array()) as $t2) { if ($t2 !== $t && !in_array($t2, $tagExclude, true)) { $coTags[$t2] = ($coTags[$t2] ?? 0) + 1; } } }
  arsort($coTags);
  $coNames = array_slice(array_keys($coTags), 0, 8);
  if ($coNames) { $feat .= 'よく一緒に付けられるタグは' . implode('、', array_slice($coNames, 0, 3)) . 'です。'; }
  $coLinks = '';
  foreach ($coNames as $ct) { $coLinks .= '<a class="tag" href="/t/' . urlencode($ct) . '.html">' . e($ct) . '</a>'; }
  $topTxt = '';
  $rk = 0;
  foreach (array_slice($list, 0, 3) as $v) {
    $rk++;
    if ($rk === 1) { $topTxt .= '<h2 style="font-size:16px;margin-top:28px">' . e($t) . 'の人気動画</h2>'; }
    $topTxt .= '<p>' . $rk . '位 <a href="/v/' . e($v['id']) . '.html">' . e($v['title']) . '</a>（' . e($cmap[$v['creatorId']]['name'] ?? '') . ' / ' . number_format($v['views']) . '回再生）</p>';
  }
  $pairLinks = '';
  $myPairs = array();
  foreach ($pairOk as $pk => $pl) { $pp = explode('×', $pk); if ($pp[0] === $t || $pp[1] === $t) { $myPairs[$pk] = count($pl); } }
  arsort($myPairs);
  foreach (array_slice($myPairs, 0, 8, true) as $pk => $cnt) { $pairLinks .= '<a class="tag" href="/tp/' . urlencode($pk) . '.html">' . e($pk) . '（' . $cnt . '本）</a>'; }
  $ldItems = array();
  $pos = 0;
  foreach (array_slice($list, 0, 20) as $v) {
    $pos++;
    $ldItems[] = array('@type' => 'ListItem', 'position' => $pos, 'url' => 'https://uravid.com/v/' . $v['id'] . '.html', 'name' => $v['title']);
  }
  $ldTag = array('@context' => 'https://schema.org', '@graph' => array(
    array('@type' => 'ItemList', 'name' => $t . 'の動画一覧', 'numberOfItems' => count($list), 'itemListElement' => $ldItems),
    crumbLd(array(array('uravid', 'https://uravid.com/'), array('タグ一覧', 'https://uravid.com/tags.html'), array($t . 'の動画', 'https://uravid.com/t/' . $enc . '.html')))));
  $guideMap = array('ハメ撮り' => array('/guide/hamedori.html', 'ハメ撮り動画の探し方'), '素人' => array('/guide/shiroto.html', '素人動画の探し方'), '裏垢' => array('/guide/uraaka.html', '裏垢女子の探し方'), 'myfans' => array('/guide/myfans-hajimekata.html', 'myfansの始め方'));
  $guideLink = isset($guideMap[$t]) ? '<p class="meta">関連ガイド: <a href="' . $guideMap[$t][0] . '">' . $guideMap[$t][1] . '</a></p>' : '';
  $html = '<!DOCTYPE html><html lang="ja"><head><script src="/js/uv-src.js?v=20261211a"></script><meta charset="utf-8"><meta name="rating" content="RTA-5042-1996-1400-1577-RTA">'
    . '<meta name="viewport" content="width=device-width, initial-scale=1">'
    . '<title>' . e($pageTitle) . '</title>'
    . ($noindexTag ? '<meta name="robots" content="noindex,follow">' : '')
    . '<meta name="description" content="' . e($desc) . '">'
    . '<link rel="canonical" href="https://uravid.com/t/' . $enc . '.html">'
    . '<meta property="og:type" content="website"><meta property="og:site_name" content="uravid"><meta property="og:locale" content="ja_JP">'
    . '<meta property="og:title" content="' . e($pageTitle) . '">'
    . '<meta property="og:description" content="' . e($desc) . '">'
    . '<meta property="og:url" content="https://uravid.com/t/' . $enc . '.html">'
    . '<meta property="og:image" content="https://uravid.com/img/brand-card.jpg">'
    . '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@uravidcom">'
    . '<meta name="twitter:title" content="' . e($pageTitle) . '">'
    . '<meta name="twitter:description" content="' . e($desc) . '">'
    . '<meta name="twitter:image" content="https://uravid.com/img/brand-card.jpg">'
    . '<link rel="alternate" type="application/rss+xml" title="' . e($t) . 'の新着動画" href="https://uravid.com/feed/tag-' . $enc . '.xml">'
    . '<meta name="referrer" content="no-referrer">' . '<link rel="alternate" type="application/rss+xml" title="uravid 新着動画" href="https://uravid.com/feed.xml">'
    . '<script type="application/ld+json">' . json_encode($ldTag, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . '</script>'
    . '<style>' . $css . '</style></head><body><div class="wrap">'
    . '<a class="brand" href="https://uravid.com/">uravid</a>'
    . '<p class="warn">このページは成人向けコンテンツの紹介です。18歳未満の方はご覧になれません。</p>'
    . crumbNav(array(array('uravid', 'https://uravid.com/'), array('タグ一覧', 'https://uravid.com/tags.html'), array($t . 'の動画', 'https://uravid.com/t/' . $enc . '.html')))
    . '<h1>' . e($t) . 'の動画</h1>'
    . '<p class="meta">動画 ' . count($list) . '本 / 総再生数 ' . number_format($ttotal) . '回</p>'
    . '<p>' . e($intro) . '</p>' . '<p>' . e($feat) . '</p>' . $guideLink
    . '<a class="btn" href="https://uravid.com/#/tag/' . $enc . '">uravidで見る</a>'
    . '<div class="grid">' . $cells . '</div>'
    . $topTxt . ($relCreators ? '<h2 style="font-size:16px;margin-top:28px">' . e($t) . 'の人気クリエイター</h2><div>' . $relCreators . '</div>' : '')
    . ($coLinks ? '<h2 style="font-size:16px;margin-top:28px">関連タグ</h2><div>' . $coLinks . '</div>' : '')
    . ($pairLinks ? '<h2 style="font-size:16px;margin-top:28px">組み合わせで探す</h2><div>' . $pairLinks . '</div>' : '')
    . '<h2 style="font-size:16px;margin-top:28px">おすすめサイト</h2><p><a href="https://mtmx18.jp/" target="_blank" rel="noopener">まとめくすアンテナR18</a> ／ <a href="http://avdougamg.blog.jp/" target="_blank" rel="noopener">アダルト動画総合マガジン</a> ／ <a href="https://erois-art.com/" target="_blank" rel="noopener">エロISアート</a> ／ <a href="https://h-douga.xyz/" target="_blank" rel="noopener">エロいね！アダルトアンテナ</a> ／ <a href="http://undermind.doorblog.jp/" target="_blank" rel="noopener">アンダーマインド-下心-あんてな</a> ／ <a href="https://adlt18antenna.xyz/" target="_blank" rel="noopener">アダルト18あんてな</a> ／ <a href="https://0matome.com/" target="_blank" rel="noopener">おまとめ</a> ／ <a href="https://x.com/uravidcom" target="_blank" rel="noopener">公式X @uravidcom</a> ／ <a href="https://bsky.app/profile/uravid14.bsky.social" target="_blank" rel="noopener">公式Bluesky</a></p>'
    . '</div></body></html>';
  file_put_contents($base . '/t/' . $t . '.html', $html);
  $keep_t[$t . '.html'] = true;
  if (!$noindexTag) { $urls[] = 'https://uravid.com/t/' . $enc . '.html'; $lm['https://uravid.com/t/' . $enc . '.html'] = substr($latestD, 0, 10); if (!empty($list[0]['thumb'])) $smImg['https://uravid.com/t/' . $enc . '.html'] = array($list[0]['thumb'], $t . 'の動画'); }
}
// タグ掛け合わせページ生成（2026-12-04。2語クエリの入口）
$keep_tp = array();
foreach ($pairOk as $pk => $list) {
  usort($list, function ($a, $b) { return $b['views'] - $a['views']; });
  $ptotal = 0; foreach ($list as $v) { $ptotal += $v['views']; }
  $pp = explode('×', $pk);
  $pageTitle = $pk . 'の裏垢・個人撮影動画一覧｜uravid';
  $desc = $pk . 'の裏垢・個人撮影動画' . count($list) . '本をuravidで紹介中。総再生数' . number_format($ptotal) . '回。プレビュー無料、フル動画は公式販売ページで。';
  $cells = '';
  foreach (array_slice($list, 0, 60) as $v) {
    $cells .= '<div class="cell"><a href="/v/' . e($v['id']) . '.html"><img src="' . e($v['thumb']) . '" alt="' . e($v['title'] . '｜' . ($cmap[$v['creatorId']]['name'] ?? '')) . '"' . (!empty($v['width']) && !empty($v['height']) ? ' width="' . (int)$v['width'] . '" height="' . (int)$v['height'] . '"' : '') . ' loading="lazy">' . e($v['title']) . '</a></div>';
  }
  $encP = urlencode($pk);
  $perCreatorP = array();
  foreach ($list as $v) { $perCreatorP[$v['creatorId']] = ($perCreatorP[$v['creatorId']] ?? 0) + 1; }
  arsort($perCreatorP);
  $relCreatorsP = ''; $relNamesP = array();
  foreach (array_slice($perCreatorP, 0, 5, true) as $cid => $cnt) {
    $cc = $cmap[$cid] ?? null;
    if ($cc) { $relCreatorsP .= '<a class="tag" href="/c/' . e($cid) . '.html">' . e($cc['name']) . '（' . $cnt . '本）</a>'; $relNamesP[] = $cc['name']; }
  }
  $latestDP = '';
  foreach ($list as $v) { if ($v['postedAt'] > $latestDP) $latestDP = $v['postedAt']; }
  $introP = 'uravidでは「' . $pk . '」の動画を' . count($list) . '本紹介しています。総再生数は' . number_format($ptotal) . '回で、'
    . ($relNamesP ? implode('、', array_slice($relNamesP, 0, 3)) . 'などのクリエイターが投稿しています。' : '')
    . '最新の投稿は' . substr($latestDP, 0, 10) . 'です。各動画はuravidでプレビューを無料で見られて、フル動画はクリエイターの公式販売ページで視聴できます。';
  $durSumP = 0; foreach ($list as $v) { $durSumP += (int)($v['duration'] ?? 0); }
  $avgMinP = max(1, (int)round(($durSumP / max(1, count($list))) / 60));
  $featP = '「' . $pp[0] . '」と「' . $pp[1] . '」の両方に当てはまる動画だけを集めたページです。投稿しているクリエイターは' . count($perCreatorP) . '人で、1本の平均の長さは約' . $avgMinP . '分です。再生数の多い順に並んでいるので、人気の動画から順にチェックできます。新着は毎朝追加されます。';
  $topTxtP = ''; $rkP = 0;
  foreach (array_slice($list, 0, 3) as $v) {
    $rkP++;
    if ($rkP === 1) { $topTxtP .= '<h2 style="font-size:16px;margin-top:28px">' . e($pk) . 'の人気動画</h2>'; }
    $topTxtP .= '<p>' . $rkP . '位 <a href="/v/' . e($v['id']) . '.html">' . e($v['title']) . '</a>（' . e($cmap[$v['creatorId']]['name'] ?? '') . ' / ' . number_format($v['views']) . '回再生）</p>';
  }
  $singleLinks = '<a class="tag" href="/t/' . urlencode($pp[0]) . '.html">' . e($pp[0]) . 'の動画一覧</a><a class="tag" href="/t/' . urlencode($pp[1]) . '.html">' . e($pp[1]) . 'の動画一覧</a>';
  $sib = array();
  foreach ($pairOk as $pk2 => $pl2) { if ($pk2 === $pk) continue; $pp2 = explode('×', $pk2); if ($pp2[0] === $pp[0] || $pp2[1] === $pp[0] || $pp2[0] === $pp[1] || $pp2[1] === $pp[1]) { $sib[$pk2] = count($pl2); } }
  arsort($sib);
  $sibLinks = '';
  foreach (array_slice($sib, 0, 5, true) as $pk2 => $cnt2) { $sibLinks .= '<a class="tag" href="/tp/' . urlencode($pk2) . '.html">' . e($pk2) . '（' . $cnt2 . '本）</a>'; }
  $ldItemsP = array(); $posP = 0;
  foreach (array_slice($list, 0, 20) as $pv2) { $posP++; $ldItemsP[] = array('@type' => 'ListItem', 'position' => $posP, 'url' => 'https://uravid.com/v/' . $pv2['id'] . '.html', 'name' => $pv2['title']); }
  $ldPair = array('@context' => 'https://schema.org', '@graph' => array(
    array('@type' => 'ItemList', 'name' => $pk . 'の動画一覧', 'numberOfItems' => count($list), 'itemListElement' => $ldItemsP),
    crumbLd(array(array('uravid', 'https://uravid.com/'), array('タグ一覧', 'https://uravid.com/tags.html'), array($pk . 'の動画', 'https://uravid.com/tp/' . $encP . '.html')))));
  $htmlP = '<!DOCTYPE html><html lang="ja"><head><script src="/js/uv-src.js?v=20261211a"></script><meta charset="utf-8"><meta name="rating" content="RTA-5042-1996-1400-1577-RTA">'
    . '<meta name="viewport" content="width=device-width, initial-scale=1">'
    . '<title>' . e($pageTitle) . '</title>'
    . '<meta name="description" content="' . e($desc) . '">'
    . '<link rel="canonical" href="https://uravid.com/tp/' . $encP . '.html">'
    . '<meta property="og:type" content="website"><meta property="og:site_name" content="uravid"><meta property="og:locale" content="ja_JP">'
    . '<meta property="og:title" content="' . e($pageTitle) . '">'
    . '<meta property="og:description" content="' . e($desc) . '">'
    . '<meta property="og:url" content="https://uravid.com/tp/' . $encP . '.html">'
    . '<meta property="og:image" content="https://uravid.com/img/brand-card.jpg">'
    . '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@uravidcom">'
    . '<meta name="twitter:title" content="' . e($pageTitle) . '">'
    . '<meta name="twitter:description" content="' . e($desc) . '">'
    . '<meta name="twitter:image" content="https://uravid.com/img/brand-card.jpg">'
    . '<meta name="referrer" content="no-referrer">'
    . '<link rel="alternate" type="application/rss+xml" title="uravid 新着動画" href="https://uravid.com/feed.xml">'
    . '<script type="application/ld+json">' . json_encode($ldPair, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . '</script>'
    . '<style>' . $css . '</style></head><body><div class="wrap">'
    . '<a class="brand" href="https://uravid.com/">uravid</a>'
    . '<p class="warn">このページは成人向けコンテンツの紹介です。18歳未満の方はご覧になれません。</p>'
    . crumbNav(array(array('uravid', 'https://uravid.com/'), array('タグ一覧', 'https://uravid.com/tags.html'), array($pk . 'の動画', 'https://uravid.com/tp/' . $encP . '.html')))
    . '<h1>' . e($pk) . 'の動画</h1>'
    . '<p class="meta">動画 ' . count($list) . '本 / 総再生数 ' . number_format($ptotal) . '回</p>'
    . '<p>' . e($introP) . '</p><p>' . e($featP) . '</p>'
    . '<a class="btn" href="https://uravid.com/#/tag/' . urlencode($pp[0]) . '">uravidで見る</a>'
    . '<div class="grid">' . $cells . '</div>'
    . $topTxtP
    . ($relCreatorsP ? '<h2 style="font-size:16px;margin-top:28px">' . e($pk) . 'の人気クリエイター</h2><div>' . $relCreatorsP . '</div>' : '')
    . '<h2 style="font-size:16px;margin-top:28px">それぞれのタグで探す</h2><div>' . $singleLinks . '</div>'
    . ($sibLinks ? '<h2 style="font-size:16px;margin-top:28px">ほかの組み合わせ</h2><div>' . $sibLinks . '</div>' : '')
    . '<h2 style="font-size:16px;margin-top:28px">おすすめサイト</h2><p><a href="https://mtmx18.jp/" target="_blank" rel="noopener">まとめくすアンテナR18</a> ／ <a href="http://avdougamg.blog.jp/" target="_blank" rel="noopener">アダルト動画総合マガジン</a> ／ <a href="https://erois-art.com/" target="_blank" rel="noopener">エロISアート</a> ／ <a href="https://h-douga.xyz/" target="_blank" rel="noopener">エロいね！アダルトアンテナ</a> ／ <a href="http://undermind.doorblog.jp/" target="_blank" rel="noopener">アンダーマインド-下心-あんてな</a> ／ <a href="https://adlt18antenna.xyz/" target="_blank" rel="noopener">アダルト18あんてな</a> ／ <a href="https://0matome.com/" target="_blank" rel="noopener">おまとめ</a> ／ <a href="https://x.com/uravidcom" target="_blank" rel="noopener">公式X @uravidcom</a> ／ <a href="https://bsky.app/profile/uravid14.bsky.social" target="_blank" rel="noopener">公式Bluesky</a></p>'
    . '</div></body></html>';
  file_put_contents($base . '/tp/' . $pk . '.html', $htmlP);
  $keep_tp[$pk . '.html'] = true;
  $urls[] = 'https://uravid.com/tp/' . $encP . '.html'; $lm['https://uravid.com/tp/' . $encP . '.html'] = substr($latestDP, 0, 10); if (!empty($list[0]['thumb'])) $smImg['https://uravid.com/tp/' . $encP . '.html'] = array($list[0]['thumb'], $pk . 'の動画');
}
foreach (glob($base . '/tp/*.html') as $f) { if (!isset($keep_tp[basename($f)])) unlink($f); }
$tagLinksIdx = '';
$sortedTags = array_keys($tagMap);
usort($sortedTags, function ($a, $b) use ($tagMap) { return count($tagMap[$b]) - count($tagMap[$a]); });
$rankTags = array_values(array_filter($sortedTags, function ($t) { return $t !== 'myfans'; }));
// タグ一覧のグループ表示（2026-12-06 競合サイトのカテゴリ分類を参考）
$tagGroups = array(
  'プレイ' => array('ハメ撮り','中出し','生ハメ','フェラ','手コキ','パイズリ','騎乗位','オナニー','潮吹き','絶頂','アナル','2穴','レズ','複数プレイ','バイブ','電マ','ローション','オイル','媚薬','巨根','キス','白目','マッサージ','バック','ローター'),
  '属性' => array('美女','お姉さん','人妻','ギャル','清楚','彼女','カップル','夫婦','痴女','ドS','ドM','M男','素人','モデル','インスタグラマー','コンカフェ','サキュバス','メスガキ','ニート','熟女','美少女','大学生','女子大生','学生','OL','キャバ嬢','アイドル','女優','後輩','セフレ','淫乱'),
  '体型・フェチ' => array('巨乳','爆乳','貧乳','脚','太もも','汗','軟体','フェチ','耳舐め','スレンダー','美乳','おっぱい','金髪','汗だく'),
  'シチュエーション' => array('野外','露出','羞恥','拘束','調教','首輪','目隠し','緊縛','スパンキング','浣腸','寝取り','NTR','浮気','不倫','ナンパ','声かけ','スナップ','温泉','車内','泥酔','ご褒美','言葉責め','デート','ホテル','旅行','風俗','お風呂','トイレ'),
  'コスプレ・その他' => array('コスプレ','メイド','制服','ASMR','TikTok','ソロ'),
);
$grouped = array();
foreach ($tagGroups as $gname => $gtags) {
  $links = '';
  foreach ($rankTags as $t) {
    if (in_array($t, $gtags, true)) { $links .= '<a class="tag" href="/t/' . urlencode($t) . '.html">' . e($t) . '（' . count($tagMap[$t]) . '）</a>'; $grouped[$t] = true; }
  }
  if ($links !== '') $tagLinksIdx .= '<h2 style="font-size:16px;margin-top:28px">' . e($gname) . '</h2><div>' . $links . '</div>';
}
$restLinks = '';
foreach ($rankTags as $t) {
  if (!isset($grouped[$t])) $restLinks .= '<a class="tag" href="/t/' . urlencode($t) . '.html">' . e($t) . '（' . count($tagMap[$t]) . '）</a>';
}
if ($restLinks !== '') $tagLinksIdx .= '<h2 style="font-size:16px;margin-top:28px">その他</h2><div>' . $restLinks . '</div>';
$pairIdx = array();
foreach ($pairOk as $pk => $pl) { $pairIdx[$pk] = count($pl); }
arsort($pairIdx);
$pairLinksIdx = '';
foreach (array_slice($pairIdx, 0, 40, true) as $pk => $cnt) { $pairLinksIdx .= '<a class="tag" href="/tp/' . urlencode($pk) . '.html">' . e($pk) . '（' . $cnt . '本）</a>'; }
$idxHtml = '<!DOCTYPE html><html lang="ja"><head><script src="/js/uv-src.js?v=20261211a"></script><meta charset="utf-8"><meta name="rating" content="RTA-5042-1996-1400-1577-RTA">'
  . '<meta name="viewport" content="width=device-width, initial-scale=1">'
  . '<title>タグ一覧｜uravid</title>'
  . '<meta name="description" content="uravidのタグ一覧。気になるタグから動画を探せます。">'
  . '<meta property="og:type" content="website"><meta property="og:site_name" content="uravid"><meta property="og:locale" content="ja_JP">'
  . '<meta property="og:title" content="タグ一覧｜uravid">'
  . '<meta property="og:description" content="uravidのタグ一覧。気になるタグから動画を探せます。">'
  . '<meta property="og:image" content="https://uravid.com/img/brand-card.jpg">'
  . '<meta property="og:url" content="https://uravid.com/tags.html">'
  . '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@uravidcom">'
  . '<meta name="twitter:title" content="タグ一覧｜uravid">'
  . '<meta name="twitter:description" content="uravidのタグ一覧。気になるタグから動画を探せます。">'
  . '<meta name="twitter:image" content="https://uravid.com/img/brand-card.jpg">'
  . '<link rel="canonical" href="https://uravid.com/tags.html">'
  . '<meta name="referrer" content="no-referrer">' . '<link rel="alternate" type="application/rss+xml" title="uravid 新着動画" href="https://uravid.com/feed.xml">'
  . ldScript(array(crumbLd(array(array('uravid', 'https://uravid.com/'), array('タグ一覧', 'https://uravid.com/tags.html')))))
  . '<style>' . $css . '</style></head><body><div class="wrap">'
  . '<a class="brand" href="https://uravid.com/">uravid</a>'
  . '<p class="warn">このページは成人向けコンテンツの紹介です。18歳未満の方はご覧になれません。</p>'
  . crumbNav(array(array('uravid', 'https://uravid.com/'), array('タグ一覧', 'https://uravid.com/tags.html')))
  . '<h1>タグ一覧</h1>' . $tagLinksIdx
  . ($pairLinksIdx ? '<h2 style="font-size:16px;margin-top:28px">組み合わせで探す</h2><div>' . $pairLinksIdx . '</div>' : '')
  . '<h2 style="font-size:16px;margin-top:28px">おすすめサイト</h2><p><a href="https://mtmx18.jp/" target="_blank" rel="noopener">まとめくすアンテナR18</a> ／ <a href="http://avdougamg.blog.jp/" target="_blank" rel="noopener">アダルト動画総合マガジン</a> ／ <a href="https://erois-art.com/" target="_blank" rel="noopener">エロISアート</a> ／ <a href="https://h-douga.xyz/" target="_blank" rel="noopener">エロいね！アダルトアンテナ</a> ／ <a href="http://undermind.doorblog.jp/" target="_blank" rel="noopener">アンダーマインド-下心-あんてな</a> ／ <a href="https://adlt18antenna.xyz/" target="_blank" rel="noopener">アダルト18あんてな</a> ／ <a href="https://0matome.com/" target="_blank" rel="noopener">おまとめ</a> ／ <a href="https://x.com/uravidcom" target="_blank" rel="noopener">公式X @uravidcom</a> ／ <a href="https://bsky.app/profile/uravid14.bsky.social" target="_blank" rel="noopener">公式Bluesky</a></p>'
    . '</div></body></html>';
file_put_contents($base . '/tags.html', $idxHtml);
$urls[] = 'https://uravid.com/tags.html';
$popV = $videos;
usort($popV, function ($a, $b) { return $b['views'] - $a['views']; });
$enCells = '';
foreach (array_slice($popV, 0, 24) as $v) {
  $enCells .= '<div class="cell"><a href="/v/' . e($v['id']) . '.html"><img src="' . e($v['thumb']) . '" alt="' . e($v['title'] . '｜' . ($cmap[$v['creatorId']]['name'] ?? '')) . '"' . (!empty($v['width']) && !empty($v['height']) ? ' width="' . (int)$v['width'] . '" height="' . (int)$v['height'] . '"' : '') . ' loading="lazy">' . e($v['title']) . '</a></div>';
}
$popC = $creators;
usort($popC, function ($a, $b) { return ($b['followers'] ?? 0) - ($a['followers'] ?? 0); });
$enCreators = '';
foreach (array_slice($popC, 0, 12) as $c) {
  $enCreators .= '<a class="tag" href="/c/' . e($c['id']) . '.html">' . e($c['name']) . '</a>';
}
$enHtml = '<!DOCTYPE html><html lang="en"><head><script src="/js/uv-src.js?v=20261211a"></script><meta charset="utf-8"><meta name="rating" content="RTA-5042-1996-1400-1577-RTA">'
  . '<meta name="viewport" content="width=device-width, initial-scale=1">'
  . '<title>Japanese Girls Amateur Videos - Updated Daily | uravid</title>'
  . '<meta name="description" content="Discover videos posted by Japanese amateur creators themselves. New Japanese girls videos added every day. Watch previews free on uravid.">'
  . '<link rel="canonical" href="https://uravid.com/en.html">'
  . '<meta property="og:type" content="website"><meta property="og:site_name" content="uravid"><meta property="og:locale" content="en_US">'
  . '<meta property="og:title" content="Japanese Girls Amateur Videos - Updated Daily | uravid">'
  . '<meta property="og:description" content="New videos from Japanese amateur creators, added daily.">'
  . '<meta property="og:image" content="https://uravid.com/img/brand-card.jpg">'
  . '<meta property="og:url" content="https://uravid.com/en.html">'
  . '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@uravidcom">'
  . '<meta name="twitter:title" content="Japanese Girls Amateur Videos - Updated Daily | uravid">'
  . '<meta name="twitter:description" content="New videos from Japanese amateur creators, added daily.">'
  . '<meta name="twitter:image" content="https://uravid.com/img/brand-card.jpg">'
  . '<meta name="referrer" content="no-referrer">'
  . '<link rel="alternate" type="application/rss+xml" title="uravid latest videos" href="https://uravid.com/feed.xml">'
  . ldScript(array(crumbLd(array(array('uravid', 'https://uravid.com/'), array('English', 'https://uravid.com/en.html')))))
  . '<style>' . $css . '</style></head><body><div class="wrap">'
  . '<a class="brand" href="https://uravid.com/">uravid</a>'
  . '<p class="warn">Adults only. This site introduces adult content. You must be 18 or older to enter.</p>'
  . '<h1>Japanese Girls Amateur Videos, Updated Daily</h1>'
  . '<p>uravid collects videos that Japanese amateur creators post themselves on X. Watch previews here for free, and see the full videos on each creator\'s official page. New videos are added every morning.</p>'
  . '<a class="btn" href="https://uravid.com/">Enter uravid</a>'
  . '<h2 style="font-size:16px;margin-top:28px">Popular creators</h2><div>' . $enCreators . '</div>'
  . '<h2 style="font-size:16px;margin-top:28px">Most watched</h2><div class="grid">' . $enCells . '</div>'
  . '<h2 style="font-size:16px;margin-top:28px">Recommended</h2><p><a href="https://mtmx18.jp/" target="_blank" rel="noopener">まとめくすアンテナR18</a> ／ <a href="http://avdougamg.blog.jp/" target="_blank" rel="noopener">アダルト動画総合マガジン</a> ／ <a href="https://erois-art.com/" target="_blank" rel="noopener">エロISアート</a> ／ <a href="https://h-douga.xyz/" target="_blank" rel="noopener">エロいね！アダルトアンテナ</a> ／ <a href="http://undermind.doorblog.jp/" target="_blank" rel="noopener">アンダーマインド-下心-あんてな</a> ／ <a href="https://adlt18antenna.xyz/" target="_blank" rel="noopener">アダルト18あんてな</a> ／ <a href="https://0matome.com/" target="_blank" rel="noopener">おまとめ</a> ／ <a href="https://x.com/uravidcom" target="_blank" rel="noopener">公式X @uravidcom</a> ／ <a href="https://bsky.app/profile/uravid14.bsky.social" target="_blank" rel="noopener">公式Bluesky</a></p>'
  . '</div></body></html>';
file_put_contents($base . '/en.html', $enHtml);
$urls[] = 'https://uravid.com/en.html';
if (!is_dir($base . '/ranking')) mkdir($base . '/ranking', 0755, true);
$nowT = time();
$inRange = function ($v, $days) use ($nowT) { return (strtotime($v['postedAt']) >= $nowT - $days * 86400); };
$weekList = array_values(array_filter($videos, function ($v) use ($inRange) { return $inRange($v, 7); }));
usort($weekList, function ($a, $b) { return $b['views'] - $a['views']; });
$monthList = array_values(array_filter($videos, function ($v) use ($inRange) { return $inRange($v, 30); }));
usort($monthList, function ($a, $b) { return $b['views'] - $a['views']; });
$riseList = $monthList;
usort($riseList, function ($a, $b) use ($nowT) {
  $sa = $a['views'] / max(1, ($nowT - strtotime($a['postedAt'])) / 86400);
  $sb = $b['views'] / max(1, ($nowT - strtotime($b['postedAt'])) / 86400);
  return $sb <=> $sa;
});
$periodW = date('Y年n月j日', $nowT - 7 * 86400) . '〜' . date('Y年n月j日', $nowT);
$archLinks = '';
foreach (glob($base . '/ranking/snapshots/weekly-*.json') ?: array() as $sf) {
  if (preg_match('/(\d{4}-\d{2}-\d{2})/', basename($sf), $mm)) {
    $archLinks .= '<a href="/ranking/weekly-' . $mm[1] . '.html">' . date('Y年n月j日', strtotime($mm[1])) . 'のランキング</a> ／ ';
  }
}
if ($archLinks !== '') $archLinks = '<h2 style="font-size:16px;margin-top:28px">過去の週間ランキング</h2><p class="meta">' . rtrim($archLinks, ' ／') . '</p>';
$periodM = date('Y年n月j日', $nowT - 30 * 86400) . '〜' . date('Y年n月j日', $nowT);
$wkHtml = rankPage('週間人気動画ランキング｜uravid',
  '直近7日に投稿された動画の再生数ランキング。' . $periodW . '。',
  '<h1>週間人気動画ランキング</h1><p class="meta">対象期間: ' . $periodW . ' / 対象 ' . count($weekList) . '本</p>'
  . '<p>直近7日に投稿された動画の中から、再生数が多い順に並べたランキングです。毎日自動で更新されます。</p>'
  . rankList(array_slice($weekList, 0, 30), $cmap) . $archLinks, $css, '/ranking/weekly.html');
file_put_contents($base . '/ranking/weekly.html', $wkHtml);
$urls[] = 'https://uravid.com/ranking/weekly.html';
$moHtml = rankPage('月間人気動画ランキング｜uravid',
  '直近30日に投稿された動画の再生数ランキング。' . $periodM . '。',
  '<h1>月間人気動画ランキング</h1><p class="meta">対象期間: ' . $periodM . ' / 対象 ' . count($monthList) . '本</p>'
  . '<p>直近30日に投稿された動画の中から、再生数が多い順に並べたランキングです。毎日自動で更新されます。</p>'
  . rankList(array_slice($monthList, 0, 30), $cmap), $css, '/ranking/monthly.html');
file_put_contents($base . '/ranking/monthly.html', $moHtml);
$urls[] = 'https://uravid.com/ranking/monthly.html';
$riHtml = rankPage('急上昇動画ランキング｜uravid',
  '投稿からの日数あたり再生数で見る急上昇ランキング。',
  '<h1>急上昇動画ランキング</h1><p class="meta">対象: 直近30日の投稿 / 並び: 1日あたりの再生数</p>'
  . '<p>投稿されてからの日数で再生数を割った「1日あたりの伸び」で並べたランキングです。投稿直後に一気に伸びている動画が分かります。</p>'
  . rankList(array_slice($riseList, 0, 30), $cmap), $css, '/ranking/rising.html');
file_put_contents($base . '/ranking/rising.html', $riHtml);
$urls[] = 'https://uravid.com/ranking/rising.html';
$savedList = $videos;
usort($savedList, function ($a, $b) {
  $sa = ($a['views'] ?? 0) + ($a['likes'] ?? 0) * 40;
  $sb = ($b['views'] ?? 0) + ($b['likes'] ?? 0) * 40;
  return $sb <=> $sa;
});
$svHtml = rankPage('X動画保存ランキング｜みんなが保存する人気動画TOP30｜uravid',
  'X（旧Twitter）の裏垢動画で「保存される」人気動画をランキング。再生数といいね数から集計した、保存したくなるエロ動画TOP30です。',
  '<h1>X動画 保存ランキング</h1><p class="meta">集計: 全' . count($videos) . '本 / 再生数といいね数から算出</p>'
  . '<p>Xで投稿された裏垢動画の中から、「あとで見返したくて保存される」タイプの人気動画をランキングにしました。再生数といいね数の合計から集計しています。uravidでは動画のダウンロード保存はできませんが、各動画はそのままプレビュー再生できて、気に入った動画はお気に入りに保存して自分のリストで見返せます。フル動画はクリエイターの公式販売ページで視聴できます。</p>'
  . rankList(array_slice($savedList, 0, 30), $cmap), $css, '/ranking/saved.html');
file_put_contents($base . '/ranking/saved.html', $svHtml);
$urls[] = 'https://uravid.com/ranking/saved.html';
if (!is_dir($base . '/platform')) mkdir($base . '/platform', 0755, true);
if (!is_dir($base . '/guide')) mkdir($base . '/guide', 0755, true);
$mfCreators = array();
foreach ($creators as $c) {
  $mine = array();
  foreach ($videos as $v) { if ($v['creatorId'] === $c['id']) { $mine[] = $v; } }
  $hasMf = false;
  foreach ($mine as $v) { if (!empty($v['watchUrl']) && (strpos($v['watchUrl'], 'myfans') !== false || strpos($v['watchUrl'], 'mfco.link') !== false)) { $hasMf = true; break; } }
  if ($hasMf) {
    $tot = 0; foreach ($mine as $v) { $tot += $v['views']; }
    $mfCreators[] = array('c' => $c, 'n' => count($mine), 'total' => $tot);
  }
}
usort($mfCreators, function ($a, $b) { return ($b['c']['followers'] ?? 0) - ($a['c']['followers'] ?? 0); });
$mfBody = '<h1>myfansで人気の裏垢クリエイター</h1><p class="meta">uravidで紹介中のmyfansクリエイター ' . count($mfCreators) . '人</p>'
  . '<p>myfansは、Xで活動する素人クリエイターがフル動画を販売しているプラットフォームです。uravidでは、myfansで動画を販売しているクリエイターをフォロワー数の多い順に紹介しています。各クリエイターのページから、Xに投稿されたプレビュー動画を無料で見られます。</p>';
foreach (array_slice($mfCreators, 0, 30) as $mc) {
  $cc = $mc['c'];
  $mfBody .= '<p><a href="/c/' . e($cc['id']) . '.html">' . e($cc['name']) . '</a> <span class="meta">フォロワー ' . number_format($cc['followers']) . '人 / 動画 ' . $mc['n'] . '本 / 総再生数 ' . number_format($mc['total']) . '回</span></p>';
}
$mfHtml = plainPage('myfansの人気クリエイター一覧｜裏垢女子・素人クリエイター紹介｜uravid',
  'myfansでフル動画を販売している人気裏垢クリエイターの一覧。フォロワー数順に紹介。プレビューはuravidで無料で見られます。', $mfBody, $css, '/platform/myfans.html');
file_put_contents($base . '/platform/myfans.html', $mfHtml);
$urls[] = 'https://uravid.com/platform/myfans.html';
$gdBody = '<h1>MissAVが見れない・開けないときの原因と対処法</h1>'
  . '<p class="meta">最終更新: ' . date('Y年n月j日', $nowT) . '</p>'
  . '<p>MissAVが突然見れなくなった場合、よくある原因は次の3つです。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">1. ドメインの変更</h2><p>MissAVはドメイン（URL）が頻繁に変わることで知られています。以前のURLをブックマークしていると、そのままでは開けません。ただし、検索結果に出てくる「新しいドメイン」をうたうサイトには偽サイトや広告だらけのミラーサイトも多く、安易にアクセスするのはおすすめできません。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">2. 接続先のブロックや障害</h2><p>プロバイダやネットワーク側の制限、サイト側のサーバー障害でも開けなくなります。時間をおいても直らない場合は、サイト側の問題の可能性が高いです。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">3. 安全に見るための代替方法</h2><p>見たい動画の出演者・クリエイターが公式に販売しているページ（myfansやFANZAなど）なら、画質も安定していて安全です。uravidでは、Xで活動する素人クリエイター本人が投稿した動画を毎日紹介していて、プレビューを無料で見られます。フル動画は各クリエイターの公式販売ページへのリンクから視聴できます。</p>'
  . '<p><a class="btn" href="/ranking/weekly.html">人気動画ランキングを見る</a></p>'
  . '<p class="note">uravidはMissAVとは関係のない独立したサイトです。このページは一般的な原因と対処法の解説です。</p>';
$gdHtml = plainPage('MissAVが見れない・開けないときの原因と対処法｜uravid',
  'MissAVが見れない、開けないときのよくある原因（ドメイン変更・ブロック・障害）と、安全な代替の見方を解説します。', $gdBody, $css, '/guide/missav.html');
file_put_contents($base . '/guide/missav.html', $gdHtml);
$urls[] = 'https://uravid.com/guide/missav.html';
$fzBody = '<h1>FANZA同人で素人動画を探す方法</h1>'
  . '<p>FANZA同人は、DMMが運営する同人・素人作品の販売プラットフォームです。プロのAVとは違い、個人のクリエイターが自分で撮影・編集した作品を販売しているのが特徴で、X（旧Twitter）で活動している裏垢クリエイターが販売先として使うことも多いジャンルです。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">探し方のコツ</h2>'
  . '<p>1. ジャンル検索で「素人」「投稿」「ハメ撮り」などのキーワードを組み合わせる<br>2. 新着順でチェックすると、個人クリエイターの新作が見つかりやすい<br>3. セール（半額キャンペーンなど）が頻繁にあるので、気になる作品はお気に入りに入れて待つのも手</p>'
  . '<h2 style="font-size:16px;margin-top:24px">買う前にプレビューで確かめる</h2>'
  . '<p>FANZA同人の作品ページのサンプルは短めです。uravidでは、Xで活動する素人クリエイター本人が投稿したプレビュー動画を毎日紹介しています。気になるクリエイターの雰囲気を先に確かめてから、公式の販売ページでフル動画を買う、という使い方がおすすめです。</p>'
  . '<p><a class="btn" href="/platform/myfans.html">myfansの人気クリエイター一覧</a></p>'
  . '<p><a class="btn" href="/ranking/weekly.html">人気動画ランキングを見る</a></p>';
$fzHtml = plainPage('FANZA同人の探し方｜素人・同人動画のおすすめ検索方法｜uravid',
  'FANZA同人で素人動画を探す方法を解説。ジャンル検索のコツと、買う前にXのプレビューで確かめる方法を紹介します。', $fzBody, $css, '/platform/fanza.html');
file_put_contents($base . '/platform/fanza.html', $fzHtml);
$urls[] = 'https://uravid.com/platform/fanza.html';
$xvBody = '<h1>XVideosで日本人の素人動画を探す方法</h1>'
  . '<p>XVideosは世界最大級の動画投稿サイトですが、日本語でそのまま検索しても海外の動画ばかりが表示されがちです。日本人の素人動画を探すには、探し方にコツがあります。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">日本語キーワードで探す</h2>'
  . '<p>検索窓に日本語のキーワード（例: 素人、ハメ撮り、個人撮影、カップル）を入れると、日本の投稿者の動画に絞れます。ローマ字（amateur、japanese）との組み合わせも有効です。新着順に切り替えると、最近投稿された動画から探せます。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">X発のクリエイターという選択肢</h2>'
  . '<p>最近は、X（旧Twitter）の裏アカウントで活動する素人クリエイターが増えています。短いプレビュー動画をXに投稿し、フル動画はmyfansなどの公式ページで販売するスタイルです。uravidでは、そうしたクリエイター本人がXに投稿した動画を毎日まとめて紹介しています。日本人クリエイターだけを効率よく探したい場合は、こちらが近道です。</p>'
  . '<p><a class="btn" href="/ranking/weekly.html">人気動画ランキングを見る</a></p>'
  . '<p class="note">uravidはXVideosとは関係のない独立したサイトです。</p>';
$xvHtml = plainPage('XVideosで日本人の素人動画を探す方法｜検索のコツ｜uravid',
  'XVideosで日本人の素人動画を探す方法を解説。日本語キーワード検索のコツと、X発の裏垢クリエイターという選択肢を紹介します。', $xvBody, $css, '/guide/xvideos.html');
file_put_contents($base . '/guide/xvideos.html', $xvHtml);
$urls[] = 'https://uravid.com/guide/xvideos.html';
$phBody = '<h1>Pornhubで日本人の動画を探す方法</h1>'
  . '<p>Pornhubで日本人の動画を探すときは、英語検索が基本になります。「japanese」のカテゴリやタグから入るのが確実で、さらに「amateur」「homemade」などのタグを組み合わせると個人投稿の動画に絞れます。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">認証済みモデルを探す</h2>'
  . '<p>Pornhubには本人が運営する認証済みモデルのチャンネルがあります。チャンネルページから投稿動画を時系列で追えるので、気に入った投稿者を見つけたらチャンネル登録しておくと新作を見逃しません。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">日本人クリエイターはX発が増えている</h2>'
  . '<p>日本の素人クリエイターは、PornhubよりもX（旧Twitter）とmyfansの組み合わせで活動している人が多いのが実情です。uravidでは、Xで活動する素人クリエイター本人が投稿した動画を毎日紹介しています。日本人の個人撮影動画を探している場合は、あわせてチェックしてみてください。</p>'
  . '<p><a class="btn" href="/platform/myfans.html">myfansの人気クリエイター一覧</a></p>'
  . '<p class="note">uravidはPornhubとは関係のない独立したサイトです。</p>';
$phHtml = plainPage('Pornhubで日本人の動画を探す方法｜タグと認証モデルの使い方｜uravid',
  'Pornhubで日本人の動画を探す方法を解説。japaneseカテゴリとamateurタグの使い方、認証済みモデルの探し方を紹介します。', $phBody, $css, '/guide/pornhub.html');
file_put_contents($base . '/guide/pornhub.html', $phHtml);
$urls[] = 'https://uravid.com/guide/pornhub.html';
$taBody = '<h1>ThisAVが見れない理由と代わりの見方</h1>'
  . '<p class="meta">最終更新: ' . date('Y年n月j日', $nowT) . '</p>'
  . '<p>ThisAVは2023年に閉鎖されました。現在、以前のURLにアクセスしてもサイトは表示されません（ドメインは現在、FANZAを運営するDMM側が保有しています）。検索結果に出てくる「ThisAV」を名乗るサイトは無関係のミラーサイト等なので、利用はおすすめできません。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">代わりに見る方法</h2>'
  . '<p>見たい動画の出演者・クリエイターが公式に販売しているページ（myfansやFANZAなど）なら、安全に視聴できます。uravidでは、Xで活動する素人クリエイター本人が投稿した動画を毎日紹介していて、プレビューを無料で見られます。フル動画は各クリエイターの公式販売ページへのリンクから視聴できます。</p>'
  . '<p><a class="btn" href="/ranking/weekly.html">人気動画ランキングを見る</a></p>'
  . '<p class="note">uravidはThisAVとは関係のない独立したサイトです。</p>';
$taHtml = plainPage('ThisAVが見れない理由と代わりの見方｜uravid',
  'ThisAVが見れない理由（2023年に閉鎖）と、安全な代替の見方を解説します。公式販売ページとuravidの紹介動画への案内です。', $taBody, $css, '/guide/thisav.html');
file_put_contents($base . '/guide/thisav.html', $taHtml);
$urls[] = 'https://uravid.com/guide/thisav.html';
$siBody = '<h1>素人動画の探し方｜ジャンル別おすすめの見方</h1>'
  . '<p>素人動画を探すときは、見る場所ごとに得意なジャンルが違います。X（旧Twitter）発のクリエイター、投稿サイト、販売サイトの3つを使い分けるのが効率的です。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">X発の素人クリエイター</h2><p>いま増えているのは、Xの裏アカウントで短いプレビューを投稿し、フル動画をmyfansなどで販売するクリエイターです。uravidでは本人が投稿した動画を毎日まとめて紹介しています。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">ジャンルから探す</h2><p>ハメ撮り、ソロ、複数プレイなど、ジャンルごとに人気動画が変わります。タグページからジャンル別に探せます。</p>'
  . '<p><a class="btn" href="/tags.html">タグ一覧から探す</a></p>'
  . '<p><a class="btn" href="/ranking/weekly.html">人気動画ランキングを見る</a></p>';
$siHtml = plainPage('素人動画の探し方｜ジャンル別のおすすめの見方｜uravid',
  '素人動画の探し方を解説。X発クリエイター、投稿サイト、販売サイトの使い分けと、ジャンル別の探し方を紹介します。', $siBody, $css, '/guide/shiroto.html');
file_put_contents($base . '/guide/shiroto.html', $siHtml);
$urls[] = 'https://uravid.com/guide/shiroto.html';
$hmBody = '<h1>ハメ撮り動画の探し方と人気クリエイター</h1>'
  . '<p>ハメ撮りは素人動画の中でも特に人気のジャンルです。uravidで紹介している動画の多くがハメ撮りで、クリエイター本人がXに投稿したプレビューを無料で見られます。</p>'
  . '<p><a class="btn" href="/t/ハメ撮り.html">ハメ撮りの動画一覧を見る</a></p>'
  . '<p><a class="btn" href="/ranking/weekly.html">人気動画ランキングを見る</a></p>'
  . '<p class="note">フル動画は各クリエイターの公式販売ページ（myfansなど）で視聴できます。</p>';
$hmHtml = plainPage('ハメ撮り動画の探し方｜人気クリエイター紹介｜uravid',
  'ハメ撮り動画の探し方を解説。Xで活動する素人クリエイターのハメ撮り動画を、プレビュー無料で紹介しています。', $hmBody, $css, '/guide/hamedori.html');
file_put_contents($base . '/guide/hamedori.html', $hmHtml);
$urls[] = 'https://uravid.com/guide/hamedori.html';
$uaBody = '<h1>裏垢女子の探し方｜Xで活動するクリエイターの見つけ方</h1>'
  . '<p>X（旧Twitter）の裏アカウントで活動するクリエイターは、プロフィールに販売ページ（myfansなど）へのリンクを置いていることが多く、投稿される短い動画がプレビューになっています。ただし、フォロワー数の多いアカウントを一つずつ探すのは大変です。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">uravidでまとめて探す</h2><p>uravidでは、Xで活動する素人クリエイター本人が投稿した動画を毎日収集して、再生数順のランキングやクリエイター一覧で紹介しています。気になるクリエイターはお気に入り登録しておくと、新着が分かりやすくなります。</p>'
  . '<p><a class="btn" href="/platform/myfans.html">myfansの人気クリエイター一覧</a></p>'
  . '<p><a class="btn" href="/ranking/new.html">新人クリエイター特集を見る</a></p>';
$uaHtml = plainPage('裏垢女子の探し方｜Xで活動するクリエイターの見つけ方｜uravid',
  '裏垢女子・Xで活動する素人クリエイターの探し方を解説。フォロワー順・再生数順でまとめて探せるuravidの使い方を紹介します。', $uaBody, $css, '/guide/uraaka.html');
file_put_contents($base . '/guide/uraaka.html', $uaHtml);
$urls[] = 'https://uravid.com/guide/uraaka.html';
// 疑問系コラム（2026-12-04追加。検索の入口を増やす施策）
$utBody = '<h1>裏垢とは？Xの裏垢女子・裏垢男子の意味と見つけ方</h1>'
  . '<p class="meta">最終更新: ' . date('Y年n月j日', $nowT) . '</p>'
  . '<p>裏垢（うらあか）とは、表向きの本アカウントとは別に作る、もう一つのアカウントのことです。成人向けの文脈では、X（旧Twitter）の裏アカウントで本人が短いプレビュー動画を投稿し、フル動画は販売ページで公開しているクリエイターのことを「裏垢女子」「裏垢男子」と呼ぶことが多くなっています。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">裏垢では何をしているのか</h2><p>多くのクリエイターは、Xの裏垢で数十秒〜数分のプレビュー動画や写真を投稿して、プロフィールに置いた販売ページ（myfansやFANZAなど）へ案内しています。Xの投稿は無料で見られるものがほとんどで、気に入ったら販売ページでフル動画を買う、という流れが一般的です。フォロワーとの交流の場としても使われていて、新作のお知らせも裏垢で先に出ることが多いです。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">裏垢の見つけ方</h2><p>Xの検索で「裏垢」「ハメ撮り」などの言葉と一緒に動画だけに絞って探す方法がありますが、人気のアカウントを効率よく見つけるのは意外と大変です。uravidでは、Xで活動する素人クリエイター本人が投稿した動画を毎日収集し、再生数順のランキングやクリエイター一覧で紹介しています。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">注意点</h2><p>人気クリエイターの名前や写真を勝手に使う「なりすまし」アカウントや、本人の動画を無断で転載するアカウントも存在します。フル動画を見るときは、プロフィールから辿れる公式の販売ページを使うのが安全です。また、成人向けの内容なので18歳未満の方は閲覧できません。</p>'
  . '<p><a class="btn" href="/guide/uraaka.html">裏垢女子の探し方を見る</a></p>'
  . '<p><a class="btn" href="/ranking/weekly.html">人気動画ランキングを見る</a></p>'
  . '<p class="note">このページは「裏垢」という言葉の意味と一般的な活動形態の解説です。</p>';
$utHtml = plainPage('裏垢とは？Xの裏垢女子・裏垢男子の意味と見つけ方｜uravid',
  '裏垢（うらあか）の意味を解説。Xの裏アカウントで活動する素人クリエイターの仕組み、見つけ方、なりすまし等の注意点をまとめました。', $utBody, $css, '/guide/uraaka-toha.html');
file_put_contents($base . '/guide/uraaka-toha.html', $utHtml);
$urls[] = 'https://uravid.com/guide/uraaka-toha.html';
$mhBody = '<h1>myfansとは？料金の仕組みと始め方</h1>'
  . '<p class="meta">最終更新: ' . date('Y年n月j日', $nowT) . '</p>'
  . '<p>myfansは、日本のクリエイターがファン向けに動画や写真を販売できるプラットフォームです。X（旧Twitter）の裏アカウントで活動する素人クリエイターの販売先として使われることが多く、月額プランへの加入や、動画ごとの単品購入でフル動画を見られます。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">料金の仕組み</h2><p>料金はクリエイターごとに決まります。主な形は次の2つです。<br>1. 月額プラン: 加入している間、そのクリエイターのプラン投稿が見放題になる形。価格も特典もクリエイターごとに違います。<br>2. 単品購入: 動画ごとに価格が付いていて、買った動画だけを繰り返し見られる形。<br>どちらも支払いはクレジットカードなど登録した方法から行います。まずは無料登録して、気になるクリエイターをフォローし、公開されている投稿や価格を見てから選ぶのがおすすめです。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">始め方（3ステップ）</h2><p>1. myfansに無料登録する<br>2. 気になるクリエイターのページで、プラン内容と単品動画の価格を確認する<br>3. プランに加入するか、見たい動画を単品で買う</p>'
  . '<h2 style="font-size:16px;margin-top:24px">買う前にプレビューで確かめる</h2><p>クリエイターの雰囲気は、Xに投稿されるプレビュー動画で先に確かめられます。uravidでは、Xで活動する素人クリエイター本人が投稿したプレビューを毎日紹介していて、人気のクリエイターをフォロワー順・再生数順で探せます。</p>'
  . '<p><a class="btn" href="/platform/myfans.html">myfansの人気クリエイター一覧</a></p>'
  . '<p><a class="btn" href="/ranking/weekly.html">人気動画ランキングを見る</a></p>'
  . '<p class="note">uravidはmyfansの紹介ページです。料金やプラン内容は各クリエイターの公式ページでご確認ください。</p>';
$mhHtml = plainPage('myfansとは？料金の仕組み・プランと単品購入・始め方｜uravid',
  'myfansの料金の仕組み（月額プランと単品購入）、無料登録からの始め方を解説。買う前にXのプレビューで確かめる方法も紹介します。', $mhBody, $css, '/guide/myfans-hajimekata.html');
file_put_contents($base . '/guide/myfans-hajimekata.html', $mhHtml);
$urls[] = 'https://uravid.com/guide/myfans-hajimekata.html';
$xsBody = '<h1>X（Twitter）で動画を探す検索コマンドまとめ</h1>'
  . '<p class="meta">最終更新: ' . date('Y年n月j日', $nowT) . '</p>'
  . '<p>Xの検索は、言葉だけだと画像や文章の投稿も混ざってきます。検索コマンド（演算子）を組み合わせると、動画だけ・人気の投稿だけに絞れます。よく使うものをまとめました。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">基本のコマンド</h2><p>・filter:video … 動画の投稿だけに絞る<br>・filter:media … 画像・動画を含む投稿に絞る<br>・min_faves:1000 … いいねが1,000以上の投稿だけ<br>・lang:ja … 日本語の投稿だけ<br>・from:ユーザー名 … 特定のアカウントの投稿だけ<br>・-filter:retweets … リポストを除く<br>・since:2026-01-01 / until:2026-02-01 … 期間を指定する</p>'
  . '<h2 style="font-size:16px;margin-top:24px">組み合わせの例</h2><p>「ハメ撮り filter:video min_faves:500」のように、キーワードの後ろにコマンドを並べるだけです。いいね数の条件を付けると、すでに評価されている投稿に絞れるので、初めて探すときの近道になります。なお、センシティブな内容を含む投稿は、Xの設定で表示が制限されることがあります。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">コマンドを使わずに探す方法</h2><p>uravidでは、Xで活動する素人クリエイター本人が投稿した動画を毎日収集して、再生数順のランキングとタグ別の一覧で紹介しています。コマンドを覚えなくても、人気の動画から効率よく探せます。</p>'
  . '<p><a class="btn" href="/tags.html">タグ一覧から探す</a></p>'
  . '<p><a class="btn" href="/ranking/weekly.html">人気動画ランキングを見る</a></p>'
  . '<p class="note">検索コマンドの仕様はX側の変更で変わることがあります。</p>';
$xsHtml = plainPage('X（Twitter）で動画を探す検索コマンドまとめ｜filter:video・min_favesの使い方｜uravid',
  'Xで動画を探すための検索コマンド（filter:video、min_faves、lang:ja等）の使い方と組み合わせ例を解説。コマンドなしで探せる方法も紹介します。', $xsBody, $css, '/guide/x-search.html');
file_put_contents($base . '/guide/x-search.html', $xsHtml);
$urls[] = 'https://uravid.com/guide/x-search.html';
$azBody = '<h1>素人動画を安全に見る方法｜無断転載サイトのリスクと公式ページのすすめ</h1>'
  . '<p class="meta">最終更新: ' . date('Y年n月j日', $nowT) . '</p>'
  . '<p>素人動画を探すと、本人の許可なく動画を載せている無断転載サイトやミラーサイトが検索結果に出てくることがあります。無料で見られるように見えても、利用にはいくつかリスクがあります。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">無断転載サイトのリスク</h2><p>・悪質な広告や偽の警告画面（フィッシング）に誘導されることがある<br>・画質が悪く、途中で切れている動画も多い<br>・クリエイター本人には1円も入らないので、新作が出なくなる原因になる<br>・サイト自体が突然閉鎖されて、ブックマークが無駄になる</p>'
  . '<h2 style="font-size:16px;margin-top:24px">公式販売ページが安全な理由</h2><p>myfansやFANZAなど、クリエイター本人が販売している公式ページなら、決済も視聴も安定していて、画質も元のままです。支払った分は本人の収入になるので、活動の応援にもなります。多くのクリエイターはXの裏アカウントで無料のプレビューを出しているので、先に雰囲気を確かめてから買えます。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">uravidの位置づけ</h2><p>uravidは、クリエイター本人がXに投稿したプレビュー動画を紹介し、公式販売ページへのリンクをまとめているサイトです。動画ファイル自体をuravidに置くことはしていません。気になる動画はプレビューで確認して、フル動画は公式ページで見る、という使い方を想定しています。</p>'
  . '<p><a class="btn" href="/ranking/weekly.html">人気動画ランキングを見る</a></p>'
  . '<p><a class="btn" href="/platform/myfans.html">myfansの人気クリエイター一覧</a></p>';
$azHtml = plainPage('素人動画を安全に見る方法｜無断転載サイトのリスクと公式ページのすすめ｜uravid',
  '素人動画を安全に見る方法を解説。無断転載・ミラーサイトのリスクと、クリエイター本人の公式販売ページ（myfans・FANZA）を使う理由をまとめました。', $azBody, $css, '/guide/anzen.html');
file_put_contents($base . '/guide/anzen.html', $azHtml);
$urls[] = 'https://uravid.com/guide/anzen.html';
$newCs = array();
foreach ($creators as $c) {
  $mine = array();
  foreach ($videos as $v) { if ($v['creatorId'] === $c['id']) { $mine[] = $v; } }
  if (!$mine) continue;
  $ds = array(); foreach ($mine as $v) { $ds[] = $v['postedAt']; } sort($ds);
  if (strtotime($ds[0]) >= $nowT - 45 * 86400) {
    $tot = 0; foreach ($mine as $v) { $tot += $v['views']; }
    usort($mine, function ($a, $b) { return $b['views'] - $a['views']; });
    $newCs[] = array('c' => $c, 'mine' => $mine, 'total' => $tot, 'first' => substr($ds[0], 0, 10));
  }
}
usort($newCs, function ($a, $b) { return $b['total'] - $a['total']; });
$newBody = '<h1>新人クリエイター特集</h1><p class="meta">初投稿が直近45日以内のクリエイター ' . count($newCs) . '人</p>'
  . '<p>最近uravidで紹介を始めたクリエイターの特集です。総再生数の多い順に並べています。</p>';
foreach ($newCs as $nc) {
  $cc = $nc['c'];
  $newBody .= '<h2 style="font-size:16px;margin-top:26px"><a href="/c/' . e($cc['id']) . '.html">' . e($cc['name']) . '</a></h2>'
    . '<p class="meta">フォロワー ' . number_format($cc['followers']) . '人 / 動画 ' . count($nc['mine']) . '本 / 総再生数 ' . number_format($nc['total']) . '回 / 初投稿 ' . $nc['first'] . '</p>'
    . '<div class="grid">';
  foreach (array_slice($nc['mine'], 0, 4) as $v) {
    $newBody .= '<div class="cell"><a href="/v/' . e($v['id']) . '.html"><img src="' . e($v['thumb']) . '" alt="' . e($v['title'] . '｜' . ($cmap[$v['creatorId']]['name'] ?? '')) . '"' . (!empty($v['width']) && !empty($v['height']) ? ' width="' . (int)$v['width'] . '" height="' . (int)$v['height'] . '"' : '') . ' loading="lazy">' . e($v['title']) . '</a></div>';
  }
  $newBody .= '</div>';
}
$nwHtml = rankPage('新人クリエイター特集｜uravid', '初投稿が直近45日以内の新人クリエイター特集。', $newBody, $css, '/ranking/new.html');
file_put_contents($base . '/ranking/new.html', $nwHtml);
$urls[] = 'https://uravid.com/ranking/new.html';
$snapDir = $base . '/ranking/snapshots';
if (!is_dir($snapDir)) mkdir($snapDir, 0755, true);
$snapFiles = glob($snapDir . '/weekly-*.json') ?: array();
sort($snapFiles);
$needSnap = true;
if ($snapFiles) {
  if (preg_match('/(\d{4}-\d{2}-\d{2})/', basename(end($snapFiles)), $mm) && ($nowT - strtotime($mm[1])) < 6 * 86400) $needSnap = false;
}
if ($needSnap) {
  $snap = array('date' => date('Y-m-d', $nowT),
    'weekly_top' => array_map(function ($v) { return array('id' => $v['id'], 'views' => $v['views']); }, array_slice($weekList, 0, 50)),
    'monthly_top' => array_map(function ($v) { return array('id' => $v['id'], 'views' => $v['views']); }, array_slice($monthList, 0, 50)),
    'creators' => array_map(function ($c) { return array('id' => $c['id'], 'followers' => $c['followers'] ?? 0); }, array_slice($popC, 0, 20)));
  file_put_contents($snapDir . '/weekly-' . date('Y-m-d', $nowT) . '.json', json_encode($snap, JSON_UNESCAPED_UNICODE));
}
// 週間ランキング アーカイブ（スナップショットから過去週ページを生成。2026-12-06 試験公開）
$vmap = array();
foreach ($videos as $v) { $vmap[$v['id']] = $v; }
$snapFiles = glob($snapDir . '/weekly-*.json') ?: array();
sort($snapFiles);
$archDates = array();
foreach ($snapFiles as $sf) {
  if (preg_match('/(\d{4}-\d{2}-\d{2})/', basename($sf), $mm)) $archDates[] = $mm[1];
}
foreach ($archDates as $ai => $ad) {
  $snap = json_decode(file_get_contents($snapDir . '/weekly-' . $ad . '.json'), true);
  if (!$snap || empty($snap['weekly_top'])) continue;
  $alist = array();
  foreach ($snap['weekly_top'] as $row) {
    if (isset($vmap[$row['id']])) {
      $vv = $vmap[$row['id']];
      $vv['views'] = $row['views'];
      $alist[] = $vv;
    }
    if (count($alist) >= 30) break;
  }
  if (count($alist) < 5) continue;
  $periodA = date('Y年n月j日', strtotime($ad) - 7 * 86400) . '〜' . date('Y年n月j日', strtotime($ad));
  $prevNext = '<p class="meta">';
  if ($ai > 0) $prevNext .= '<a href="/ranking/weekly-' . $archDates[$ai - 1] . '.html">前の週のランキング</a> ／ ';
  $prevNext .= '<a href="/ranking/weekly.html">最新の週間ランキング</a>';
  if ($ai < count($archDates) - 1) $prevNext .= ' ／ <a href="/ranking/weekly-' . $archDates[$ai + 1] . '.html">次の週のランキング</a>';
  $prevNext .= '</p>';
  $aHtml = rankPage(date('Y年n月j日', strtotime($ad)) . 'の週間人気動画ランキング｜uravid',
    $periodA . 'に投稿された動画の再生数ランキング（' . $ad . '集計）。',
    '<h1>' . date('Y年n月j日', strtotime($ad)) . 'の週間人気動画ランキング</h1>'
    . '<p class="meta">集計期間: ' . $periodA . ' / 集計基準: 期間内に投稿された動画の再生数（集計日時点）</p>'
    . '<p>この週に投稿された動画の中で、再生数が多かった順のランキングです。過去の週の記録として保存しています。</p>'
    . $prevNext
    . rankList($alist, $cmap)
    . $prevNext, $css, '/ranking/weekly-' . $ad . '.html');
  file_put_contents($base . '/ranking/weekly-' . $ad . '.html', $aHtml);
  $urls[] = 'https://uravid.com/ranking/weekly-' . $ad . '.html';
}
foreach (glob($base . '/v/*.html') as $f) { if (!isset($keep_v[basename($f)])) unlink($f); }
foreach (glob($base . '/c/*.html') as $f) { if (!isset($keep_c[basename($f)])) unlink($f); }
foreach (glob($base . '/t/*.html') as $f) { if (!isset($keep_t[basename($f)])) unlink($f); }
$byDate = $videos;
usort($byDate, function ($a, $b) { return strcmp($b['postedAt'], $a['postedAt']); });
$feed = '<?xml version="1.0" encoding="UTF-8"?>' . "\n"
  . '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">' . "\n<channel>\n"
  . '<title>uravid 新着動画</title>' . "\n"
  . '<link>https://uravid.com/</link>' . "\n"
  . '<description>【18禁・成人向け】X裏垢クリエイターの新着動画を毎日紹介。フル動画はクリエイターの公式販売ページで。18歳未満の方はご利用いただけません。</description>' . "\n"
  . '<language>ja</language>' . "\n"
  . '<atom:link href="https://uravid.com/feed.xml" rel="self" type="application/rss+xml"/>' . "\n";
foreach (array_slice($byDate, 0, 50) as $v) {
  $fc = $cmap[$v['creatorId']] ?? array('name' => '');
  $feed .= '<item><title>' . e($v['title']) . '｜' . e($fc['name']) . '</title>'
    . '<link>https://uravid.com/v/' . e($v['id']) . '.html</link>'
    . '<guid isPermaLink="true">https://uravid.com/v/' . e($v['id']) . '.html</guid>'
    . '<pubDate>' . date('r', strtotime($v['postedAt'])) . '</pubDate>'
    . '<description>' . e($fc['name'] . 'の動画。再生数' . number_format($v['views']) . '回。') . '</description>'
    . '<enclosure url="' . e($v['thumb']) . '" type="image/jpeg"/><media:thumbnail url="' . e($v['thumb']) . '"/><media:content url="' . e($v['thumb']) . '" type="image/jpeg" medium="image"/></item>' . "\n";
}
$feed .= "</channel>\n</rss>";
file_put_contents($base . '/feed.xml', $feed);
$weekTop = array();
foreach (array_slice($weekList, 0, 3) as $v) {
  $fc = $cmap[$v['creatorId']] ?? array('name' => '');
  $weekTop[] = array('id' => $v['id'], 'title' => $v['title'], 'creator' => $fc['name'], 'views' => $v['views'], 'url' => 'https://uravid.com/v/' . $v['id'] . '.html');
}
$newWeek = 0;
foreach ($videos as $v) { if (strtotime($v['postedAt']) >= $nowT - 7 * 86400) $newWeek++; }
$weekly = array('site' => 'uravid', 'url' => 'https://uravid.com/', 'generated' => date('c', $nowT),
  'videos_total' => count($videos), 'creators_total' => count($creators),
  'videos_new_last_7d' => $newWeek, 'weekly_top3' => $weekTop,
  'rss' => 'https://uravid.com/feed.xml', 'note' => '18+ adults only.');
file_put_contents($base . '/weekly.json', json_encode($weekly, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));
if (!is_dir($base . '/feed')) mkdir($base . '/feed', 0755, true);
$keep_feed = array();
$mkFeed = function ($chTitle, $chLink, $chDesc, $items) use ($cmap) {
  $x = '<?xml version="1.0" encoding="UTF-8"?>' . "\n"
    . '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">' . "\n<channel>\n"
    . '<title>' . e($chTitle) . '</title>' . "\n"
    . '<link>' . e($chLink) . '</link>' . "\n"
    . '<description>' . e($chDesc) . '</description>' . "\n"
    . '<language>ja</language>' . "\n";
  foreach ($items as $v) {
    $fc = $cmap[$v['creatorId']] ?? array('name' => '');
    $x .= '<item><title>' . e($v['title']) . '｜' . e($fc['name']) . '</title>'
      . '<link>https://uravid.com/v/' . e($v['id']) . '.html</link>'
      . '<guid isPermaLink="true">https://uravid.com/v/' . e($v['id']) . '.html</guid>'
      . '<pubDate>' . date('r', strtotime($v['postedAt'])) . '</pubDate>'
      . '<description>' . e($fc['name'] . 'の動画。再生数' . number_format($v['views']) . '回。') . '</description>'
      . '<enclosure url="' . e($v['thumb']) . '" type="image/jpeg"/><media:thumbnail url="' . e($v['thumb']) . '"/></item>' . "\n";
  }
  return $x . "</channel>\n</rss>";
};
$byDateAll = $videos;
usort($byDateAll, function ($a, $b) { return strcmp($b['postedAt'], $a['postedAt']); });
foreach ($creators as $c) {
  $mine = array();
  foreach ($byDateAll as $v) { if ($v['creatorId'] === $c['id']) { $mine[] = $v; if (count($mine) >= 20) break; } }
  if (!$mine) continue;
  $fn = 'creator-' . $c['id'] . '.xml';
  file_put_contents($base . '/feed/' . $fn, $mkFeed('uravid ' . $c['name'] . ' の新着動画', 'https://uravid.com/c/' . $c['id'] . '.html', '【18禁・成人向け】' . $c['name'] . 'の新着動画フィード', $mine));
  $keep_feed[$fn] = true;
}
foreach ($tagMap as $t => $list) {
  $tl = $list;
  usort($tl, function ($a, $b) { return strcmp($b['postedAt'], $a['postedAt']); });
  $fn = 'tag-' . $t . '.xml';
  file_put_contents($base . '/feed/' . $fn, $mkFeed('uravid ' . $t . ' の新着動画', 'https://uravid.com/t/' . urlencode($t) . '.html', '【18禁・成人向け】' . $t . 'の新着動画フィード', array_slice($tl, 0, 20)));
  $keep_feed[$fn] = true;
}
foreach (glob($base . '/feed/*.xml') as $f) { if (!isset($keep_feed[basename($f)])) unlink($f); }
if (!is_dir($base . '/list')) mkdir($base . '/list', 0755, true);
$short = array(); $long = array();
foreach ($videos as $v) { if (($v['duration'] ?? 0) > 0 && $v['duration'] <= 60) $short[] = $v; if (($v['duration'] ?? 0) >= 600) $long[] = $v; }
usort($short, function ($a, $b) { return $b['views'] - $a['views']; });
usort($long, function ($a, $b) { return $b['views'] - $a['views']; });
$shBody = '<h1>短い動画（1分以内）の人気一覧</h1><p class="meta">1分以内の短い動画 ' . count($short) . '本から再生数順に紹介</p>' . rankList(array_slice($short, 0, 30), $cmap);
file_put_contents($base . '/list/short.html', rankPage('短い動画（1分以内）人気一覧｜uravid', '1分以内で見られる短い素人動画の人気一覧。再生数順に30本紹介します。', $shBody, $css, '/list/short.html'));
$urls[] = 'https://uravid.com/list/short.html';
$loBody = '<h1>長めの動画（10分以上）の人気一覧</h1><p class="meta">10分以上の動画 ' . count($long) . '本から再生数順に紹介</p>' . rankList(array_slice($long, 0, 30), $cmap);
file_put_contents($base . '/list/long.html', rankPage('長めの動画（10分以上）人気一覧｜uravid', '10分以上の長めの素人動画の人気一覧。再生数順に30本紹介します。', $loBody, $css, '/list/long.html'));
$urls[] = 'https://uravid.com/list/long.html';
$classics = array();
$cutoff = date('Y-m-d', time() - 30 * 86400);
foreach ($videos as $v) { if (substr($v['postedAt'], 0, 10) <= $cutoff) $classics[] = $v; }
usort($classics, function ($a, $b) { return $b['views'] - $a['views']; });
$clBody = '<h1>懐かしの人気動画（公開から30日以上）</h1><p class="meta">公開から30日以上たった動画 ' . count($classics) . '本から再生数順に紹介</p>' . rankList(array_slice($classics, 0, 30), $cmap);
file_put_contents($base . '/list/classics.html', rankPage('懐かしの人気動画（公開から30日以上）｜uravid', '公開から30日以上たっても再生され続けている素人動画の人気一覧。再生数順に30本紹介します。', $clBody, $css, '/list/classics.html'));
$urls[] = 'https://uravid.com/list/classics.html';
$rmBody = '<h1>削除申請窓口（権利者の方へ）</h1>'
  . '<p>uravidは、クリエイター本人がX（旧Twitter）に投稿した動画へのリンクとサムネイルのみを掲載しており、動画ファイル自体は保持していません。掲載内容について、権利者ご本人または代理人の方から削除のご要望がある場合は、下記の方法でご連絡ください。確認のうえ、速やかに対応します。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">ご連絡方法</h2>'
  . '<p>メール: neco2@muse.ai<br>件名に「削除申請」と記載し、次の情報をお知らせください。</p>'
  . '<p>1. 対象ページのURL（uravid.com 内のURL）<br>2. 申請者のお名前と、権利者との関係<br>3. 削除を求める理由</p>'
  . '<p class="note">ご本人確認ができない場合や、権利関係が確認できない場合は、対応できないことがあります。削除済みのURLは再登録防止リストに記録し、再掲載を防止します。</p>';
file_put_contents($base . '/removal.html', plainPage('削除申請窓口（権利者の方へ）｜uravid', 'uravidへの削除申請窓口。権利者の方からの掲載削除のご要望を受け付けています。', $rmBody, $css, '/removal.html'));
$urls[] = 'https://uravid.com/removal.html';
$pvBody = '<h1>プライバシーポリシー</h1>'
  . '<p>uravid（以下「当サイト」）は、利用者のプライバシーを尊重し、個人情報の収集を最小限にしています。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">アクセス解析について</h2><p>当サイトは、サイト改善のために独自のアクセス解析を行っています。記録するのは閲覧ページ、再生・クリック等の操作種別、流入元のドメイン名、日替わりで変わる匿名の識別子のみで、IPアドレスそのものは保存しません。個人を特定する目的では使用しません。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">お気に入り等の保存について</h2><p>お気に入り、視聴履歴、年齢確認の状態は、利用者の端末内（localStorage / Cookie）にのみ保存され、サーバーには送信されません。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">外部リンクについて</h2><p>当サイトから外部サイト（myfans、Xなど）へ移動した場合の個人情報の取り扱いは、各サイトのポリシーをご確認ください。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">お問い合わせ</h2><p>メール: neco2@muse.ai</p>';
file_put_contents($base . '/privacy.html', plainPage('プライバシーポリシー｜uravid', 'uravidのプライバシーポリシー。アクセス解析と個人情報の取り扱いについて。', $pvBody, $css, '/privacy.html'));
$urls[] = 'https://uravid.com/privacy.html';
$tmBody = '<h1>利用規約</h1>'
  . '<p>この利用規約は、uravid（以下「当サイト」）の利用条件を定めるものです。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">年齢制限</h2><p>当サイトは成人向けコンテンツへのリンクを含みます。18歳未満の方は利用できません。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">コンテンツについて</h2><p>当サイトは動画ファイルを保持せず、各プラットフォームへのリンクとサムネイルのみを掲載しています。動画の視聴・購入はリンク先の各サービスの規約に従ってください。当サイトのリンクの一部にはアフィリエイト（PR）が含まれます。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">禁止事項</h2><p>当サイトのコンテンツの無断転載、自動化された手段による大量アクセス、その他法令に違反する行為を禁止します。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">免責</h2><p>リンク先の内容・サービスについて当サイトは責任を負いません。掲載情報の正確性には努めますが、完全性を保証するものではありません。</p>'
  . '<h2 style="font-size:16px;margin-top:24px">権利者の方へ</h2><p>掲載の削除をご希望の場合は<a href="/removal.html">削除申請窓口</a>からご連絡ください。</p>';
file_put_contents($base . '/terms.html', plainPage('利用規約｜uravid', 'uravidの利用規約。年齢制限、コンテンツ、禁止事項について。', $tmBody, $css, '/terms.html'));
$urls[] = 'https://uravid.com/terms.html';
// Round7: per-video completion rates from analytics logs (last 30 days) -> data/completion.json
$compPlays = array(); $comp90 = array();
$logDir = dirname(__DIR__) . '/uravid_logs';
for ($i = 0; $i < 30; $i++) {
  $lf = $logDir . '/hits-' . gmdate('Y-m-d', time() + 9 * 3600 - $i * 86400) . '.log';
  if (!file_exists($lf)) continue;
  foreach (file($lf, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
    $e2 = json_decode($line, true);
    if (!$e2 || empty($e2['v'])) continue;
    if ($e2['t'] === 'play') $compPlays[$e2['v']] = (isset($compPlays[$e2['v']]) ? $compPlays[$e2['v']] : 0) + 1;
    elseif ($e2['t'] === 'prog' && (int)($e2['q'] ?? 0) === 90) $comp90[$e2['v']] = (isset($comp90[$e2['v']]) ? $comp90[$e2['v']] : 0) + 1;
  }
}
$comp = array();
foreach ($compPlays as $vid => $n) { if ($n >= 3) $comp[$vid] = round((isset($comp90[$vid]) ? $comp90[$vid] : 0) / $n, 3); }
file_put_contents($base . '/data/completion.json', json_encode($comp, JSON_UNESCAPED_UNICODE));
// Round6: internal-link block (popular tags) injected into all generated pages
$tagNavLinks = array();
foreach (array_slice($rankTags, 0, 8) as $tn) { $tagNavLinks[] = '<a href="/t/' . urlencode($tn) . '.html">' . e($tn) . '</a>'; }
$tagNavHtml = '<h2 style="font-size:16px;margin-top:28px">人気タグ</h2><p>' . implode(' ／ ', $tagNavLinks) . '</p>';
$injectFiles = array($base . '/tags.html', $base . '/removal.html', $base . '/privacy.html', $base . '/terms.html');
foreach (array('/v/*.html', '/c/*.html', '/t/*.html', '/tp/*.html', '/ranking/*.html', '/guide/*.html', '/platform/*.html', '/list/*.html') as $pat) {
  foreach (glob($base . $pat) as $f) { $injectFiles[] = $f; }
}
foreach ($injectFiles as $f) {
  $h = file_get_contents($f);
  if ($h === false || strpos($h, '人気タグ') !== false) continue;
  $cnt = 0;
  $h2 = str_replace('<h2 style="font-size:16px;margin-top:28px">おすすめサイト</h2>', $tagNavHtml . '<h2 style="font-size:16px;margin-top:28px">おすすめサイト</h2>', $h, $cnt);
  if ($cnt) file_put_contents($f, $h2);
}
// sitemap lastmod正確化（2026-12-20）: データ駆動ページは生成日/最新投稿日、静的ガイドは付けない（毎日更新と偽らない）
$latestPosted = '';
foreach ($videos as $v) { $d = substr($v['postedAt'], 0, 10); if ($d > $latestPosted) $latestPosted = $d; }
$today = date('Y-m-d', $nowT);
if ($latestPosted !== '') {
  $lm['https://uravid.com/'] = $latestPosted;
  $lm['https://uravid.com/tags.html'] = $latestPosted;
  $lm['https://uravid.com/en.html'] = $latestPosted;
  $lm['https://uravid.com/platform/myfans.html'] = $latestPosted;
}
foreach (array('weekly', 'monthly', 'rising', 'saved', 'new') as $rk2) { $lm['https://uravid.com/ranking/' . $rk2 . '.html'] = $today; }
foreach (array('short', 'long', 'classics') as $lk2) { $lm['https://uravid.com/list/' . $lk2 . '.html'] = $today; }
foreach ($urls as $u) { if (preg_match('#/ranking/weekly-(\d{4}-\d{2}-\d{2})\.html$#', $u, $mm2)) $lm[$u] = $mm2[1]; }
if (file_exists($base . '/press.html')) {
  $urls[] = 'https://uravid.com/press.html';
  $lm['https://uravid.com/press.html'] = date('Y-m-d', filemtime($base . '/press.html'));
}
$urls = array_values(array_unique($urls));
$sm = '<?xml version="1.0" encoding="UTF-8"?>' . "\n" . '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">' . "\n";
foreach ($urls as $u) {
  $pr = '0.5';
  if ($u === 'https://uravid.com/') $pr = '1.0';
  elseif (strpos($u, '/ranking/') !== false) $pr = '0.9';
  elseif (strpos($u, '/t/') !== false || strpos($u, '/platform/') !== false || strpos($u, '/guide/') !== false || strpos($u, '/list/') !== false || $u === 'https://uravid.com/tags.html') $pr = '0.8';
  elseif (strpos($u, '/tp/') !== false || strpos($u, '/c/') !== false || $u === 'https://uravid.com/en.html') $pr = '0.7';
  elseif (strpos($u, '/v/') !== false) $pr = '0.6';
  $cf = ($u === 'https://uravid.com/' || strpos($u, '/ranking/') !== false || $u === 'https://uravid.com/tags.html') ? '<changefreq>daily</changefreq>' : '';
  $img = '';
  if (isset($smImg[$u])) $img = '<image:image><image:loc>' . e($smImg[$u][0]) . '</image:loc><image:title>' . e($smImg[$u][1]) . '</image:title></image:image>';
  $vid = '';
  if (isset($smVideo[$u])) {
    $sv = $smVideo[$u];
    $vid = '<video:video><video:thumbnail_loc>' . e($sv['thumb']) . '</video:thumbnail_loc>'
      . '<video:title>' . e($sv['title']) . '</video:title>'
      . '<video:description>' . e($sv['desc']) . '</video:description>'
      . ($sv['content'] !== '' ? '<video:content_loc>' . e($sv['content']) . '</video:content_loc>' : '')
      . '<video:player_loc>' . e($sv['player']) . '</video:player_loc>'
      . ($sv['duration'] > 0 ? '<video:duration>' . $sv['duration'] . '</video:duration>' : '')
      . '<video:publication_date>' . e($sv['date']) . '</video:publication_date>'
      . '<video:view_count>' . $sv['views'] . '</video:view_count>'
      . '<video:family_friendly>no</video:family_friendly>';
    foreach ($sv['tags'] as $tg) { $vid .= '<video:tag>' . e($tg) . '</video:tag>'; }
    $vid .= '<video:uploader info="' . e($sv['uploaderUrl']) . '">' . e($sv['uploader']) . '</video:uploader></video:video>';
  }
  $sm .= '<url><loc>' . e($u) . '</loc>' . (isset($lm[$u]) && $lm[$u] !== '' ? '<lastmod>' . $lm[$u] . '</lastmod>' : '') . $cf . '<priority>' . $pr . '</priority>' . $img . $vid . '</url>' . "\n";
}
$sm .= '</urlset>';
file_put_contents($base . '/sitemap.xml', $sm);
file_put_contents($base . '/robots.txt', "User-agent: Googlebot\nDisallow: /feed/\nAllow: /\n\nUser-agent: Bingbot\nDisallow: /feed/\nAllow: /\n\nUser-agent: DuckDuckBot\nDisallow: /feed/\nAllow: /\n\nUser-agent: YandexBot\nDisallow: /feed/\nAllow: /\n\nUser-agent: Baiduspider\nDisallow: /feed/\nAllow: /\n\nUser-agent: Applebot\nDisallow: /feed/\nAllow: /\n\nUser-agent: *\nAllow: /\n\nSitemap: https://uravid.com/sitemap.xml\n");
header('Content-Type: application/json');
echo json_encode(array('videos' => count($keep_v), 'creators' => count($keep_c), 'tags' => count($keep_t), 'ranking' => 5, 'sitemap_urls' => count($urls), 'feed_items' => min(50, count($videos))));
