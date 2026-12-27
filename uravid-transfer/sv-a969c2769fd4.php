<?php
// uravid analytics daily summary (key required)
$KEY = require '/home/uravidco/uravid_config.php';
if (!isset($_GET['k']) || !hash_equals($KEY, (string)$_GET['k'])) { http_response_code(403); exit('forbidden'); }
header('Content-Type: application/json; charset=utf-8');
$day = isset($_GET['d']) ? preg_replace('/[^0-9\-]/', '', (string)$_GET['d']) : gmdate('Y-m-d', time() + 9 * 3600);
$file = dirname(__DIR__) . '/uravid_logs/hits-' . $day . '.log';
$out = array('day' => $day, 'pv' => 0, 'visitors' => 0, 'plays' => 0, 'clicks' => 0, 'fanza_clicks' => 0, 'reel_opens' => 0, 'age_shows' => 0, 'age_passes' => 0,
             'favs' => 0, 'wants' => 0, 'lpv' => 0, 'top_lpv' => array(), 'lpv_medium' => array(), 'lpv_source' => array(), 'lpv_content' => array(), 'clicks_by_creator' => array(), 'plays_by_creator' => array(), 'top_videos' => array(), 'top_faved' => array(), 'top_wanted' => array(), 'top_clicked' => array(),
             'top_searches' => array(), 'zero_searches' => array(),
             'prog' => array('25' => 0, '50' => 0, '75' => 0, '90' => 0),
             'referrers' => array(), 'routes' => array(), 'kaiyu_by_source' => array(), 'kaiyu_ft' => array(), 'unique_clickers' => 0, 'unique_fanza_clickers' => 0, 'unique_clickers_def' => '日次uid（IP+UA+JST日付ハッシュ）で重複排除した当日のユニーククリック者数。管理者Cookie除外済み。クリックイベント数clicks/fanza_clicksとは別指標で、CTR定義は不変', 'clicks_by_linktype' => array(), 'fanza_by' => array(), 'ctr_by' => array(), 'prog_by' => array(), 'fanza_btn_by' => array(), 'clicks_by_source' => array(), 'countries' => array(), 'languages' => array());
function srcLabel($e){$us=isset($e['us'])?$e['us']:'';$um=isset($e['um'])?$e['um']:'';$rf=isset($e['rf'])?$e['rf']:'';if($us==='bluesky'||$us==='bsky'||$um==='promo_bsky'){if($um==='weekly')return 'Bluesky週間';if($um==='profile')return 'Blueskyプロフィール';return 'Bluesky通常';}if($us==='x'){if($um==='weekly')return 'X週間';if($um==='profile')return 'Xプロフィール';if($um==='pin')return 'X固定';if(strpos($um,'promo_')===0&&$um!=='promo_bsky')return 'X枠:'.substr($um,6);return 'X通常';}if($rf==='google')return 'Google';if($rf==='x')return 'Xその他';if($rf==='bluesky')return 'Blueskyその他';if($us!==''||$um!=='')return $us.'/'.$um;if($rf==='direct')return '直接・ブックマーク';if($rf!=='')return $rf;return '判定不能（UTMなし・リファラなし）';}
if (is_file($file)) {
    $users = array(); $plays = array(); $lpvBy = array(); $lpvMed = array(); $lpvSrc = array(); $lpvCon = array(); $refs = array(); $routes = array(); $faved = array(); $wanted = array(); $clicksBy = array(); $fanzaBy = array(); $viewU=array(); $clickU=array(); $fanzaU=array(); $srcClick=array(); $btnU=array(); $fbtnU=array(); $gbtnU=array(); $fclickK=array(); $progU=array(); $fattr=array(); $searches = array(); $zeroS = array();
    $uidPv = array(); $uidCc=array(); $uidLg=array(); $ccPv=array(); $lgPv=array(); $uidSrc = array(); $uniqClick=array(); $uniqFanza=array(); $uidFt=array(); $srcClickU=array();
    $lines = file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $ln) {
        $e = json_decode($ln, true); if($e && isset($e['um']) && $e['um']==='promo_test' && isset($e['ucmp']) && $e['ucmp']==='test') continue; if($e && !empty($e['eid']) && isset($e['t']) && ($e['t']==='click'||$e['t']==='fanzaclick')){ if(isset($GLOBALS['seenEid'][$e['eid']])) continue; $GLOBALS['seenEid'][$e['eid']]=1; }
        if (!$e || !isset($e['t'])) continue;
        if ($e['t'] === 'pv') {
            $out['pv']++;
            if (!empty($e['u'])) {
                $users[$e['u']] = 1;
                $uidPv[$e['u']] = (isset($uidPv[$e['u']]) ? $uidPv[$e['u']] : 0) + 1;
                if (!isset($uidFt[$e['u']])) { $uidFt[$e['u']] = srcLabel($e); }
                if (!empty($e['cc'])) { $ccPv[$e['cc']]=(isset($ccPv[$e['cc']])?$ccPv[$e['cc']]:0)+1; if(!isset($uidCc[$e['u']])) $uidCc[$e['u']]=$e['cc']; }
                if (!empty($e['lg'])) { $lgPv[$e['lg']]=(isset($lgPv[$e['lg']])?$lgPv[$e['lg']]:0)+1; if(!isset($uidLg[$e['u']])) $uidLg[$e['u']]=$e['lg']; }
                if (!isset($uidSrc[$e['u']]) && !empty($e['r'])) {
                    $rh = $e['r'];
                    if (strpos($rh, 'google') !== false) $uidSrc[$e['u']] = 'Google検索';
                    elseif ($rh === 'x.com' || $rh === 'twitter.com' || $rh === 't.co') $uidSrc[$e['u']] = 'X（その他）';
                    elseif (strpos($rh, 'bsky') !== false) $uidSrc[$e['u']] = 'Bluesky';
                    elseif ($rh !== 'uravid.com') $uidSrc[$e['u']] = 'その他サイト';
                }
            }
            if (!empty($e['r'])) $refs[$e['r']] = (isset($refs[$e['r']]) ? $refs[$e['r']] : 0) + 1;
            if (!empty($e['p'])) $routes[$e['p']] = (isset($routes[$e['p']]) ? $routes[$e['p']] : 0) + 1;
        } elseif ($e['t'] === 'lpv' && !empty($e['v']) && !empty($e['u'])) { $viewU[$e['v']][$e['u']]=1; }
        if ($e['t'] === 'play') {
            $out['plays']++;
            if (!empty($e['v'])) $plays[$e['v']] = (isset($plays[$e['v']]) ? $plays[$e['v']] : 0) + 1;
        } elseif ($e['t'] === 'click') {
            $out['clicks']++; $sl=srcLabel($e); if(!isset($srcClick[$sl]))$srcClick[$sl]=array('myfans'=>0,'fanza'=>0); $srcClick[$sl]['myfans']++; if(!empty($e['u'])){ $uniqClick[$e['u']]=1; $srcClickU[$sl]['myfans'][$e['u']]=1; }
            if (!empty($e['v']) && !empty($e['u'])) $clickU[$e['v']][$e['u']]=1; if (!empty($e['v'])) $clicksBy[$e['v']] = (isset($clicksBy[$e['v']]) ? $clicksBy[$e['v']] : 0) + 1;
        } elseif ($e['t'] === 'fanzaclick') {
            $out['fanza_clicks']++; $sl=srcLabel($e); if(!isset($srcClick[$sl]))$srcClick[$sl]=array('myfans'=>0,'fanza'=>0); $srcClick[$sl]['fanza']++; if(!empty($e['u'])){ $uniqFanza[$e['u']]=1; $srcClickU[$sl]['fanza'][$e['u']]=1; }
            if (!empty($e['v']) && !empty($e['u'])) $fanzaU[$e['v']][$e['u']]=1; if (!empty($e['u'])) $fclickK[(isset($e['sv'])?$e['sv']:'').'|'.(isset($e['fp'])?$e['fp']:'')][$e['u']]=1; $fk = !empty($e['fp']) ? $e['fp'] : (!empty($e['v']) ? $e['v'] : ''); if ($fk !== '') $fanzaBy[$fk] = (isset($fanzaBy[$fk]) ? $fanzaBy[$fk] : 0) + 1;
        } elseif ($e['t'] === 'reel') {
            $out['reel_opens']++;
        } elseif ($e['t'] === 'ageshow') {
            $out['age_shows']++;
        } elseif ($e['t'] === 'agepass') {
            $out['age_passes']++;
        } elseif ($e['t'] === 'search') {
            if (!empty($e['s'])) {
                $searches[$e['s']] = (isset($searches[$e['s']]) ? $searches[$e['s']] : 0) + 1;
                if (isset($e['n']) && (int)$e['n'] === 0) $zeroS[$e['s']] = (isset($zeroS[$e['s']]) ? $zeroS[$e['s']] : 0) + 1;
            }
        } elseif ($e['t'] === 'lpv') {
            $out['lpv']++;
            if (!empty($e['u']) && !isset($uidSrc[$e['u']])) {
                $um0 = isset($e['um']) ? $e['um'] : '';
                $us0 = isset($e['us']) ? $e['us'] : '';
                if ($us0 === 'bluesky' || $us0 === 'bsky' || $um0 === 'promo_bsky') $uidSrc[$e['u']] = ($um0 === 'weekly' ? 'Bluesky週間' : ($um0 === 'profile' ? 'Blueskyプロフィール' : 'Bluesky通常'));
                elseif ($us0 === 'x') $uidSrc[$e['u']] = ($um0 === 'weekly' ? 'X週間' : ($um0 === 'profile' ? 'Xプロフィール' : ($um0 === 'pin' ? 'X固定' : (strpos($um0,'promo_')===0 ? 'X枠:'.substr($um0,6) : 'X通常'))));
            }
            if (!empty($e['v'])) $lpvBy[$e['v']] = (isset($lpvBy[$e['v']]) ? $lpvBy[$e['v']] : 0) + 1;
            if (!empty($e['um'])) $lpvMed[$e['um']] = (isset($lpvMed[$e['um']]) ? $lpvMed[$e['um']] : 0) + 1;
            if (!empty($e['us'])) $lpvSrc[$e['us']] = (isset($lpvSrc[$e['us']]) ? $lpvSrc[$e['us']] : 0) + 1;
            if (!empty($e['uc'])) $lpvCon[$e['uc']] = (isset($lpvCon[$e['uc']]) ? $lpvCon[$e['uc']] : 0) + 1;
        } elseif ($e['t'] === 'fav') {
            $out['favs']++;
            if (!empty($e['v'])) $faved[$e['v']] = (isset($faved[$e['v']]) ? $faved[$e['v']] : 0) + 1;
        } elseif ($e['t'] === 'want') {
            $out['wants']++;
            if (!empty($e['v'])) $wanted[$e['v']] = (isset($wanted[$e['v']]) ? $wanted[$e['v']] : 0) + 1;
        } elseif ($e['t'] === 'prog') {
            $qk = isset($e['q']) ? (string)(int)$e['q'] : '';
            if (isset($out['prog'][$qk])) $out['prog'][$qk]++;
            if (!empty($e['v']) && !empty($e['u']) && isset($out['prog'][$qk])) $progU[$e['v']][$qk][$e['u']]=1;
        } elseif ($e['t'] === 'btnview' && !empty($e['u'])) {
            $bd = isset($e['d']) ? $e['d'] : '';
            if ($bd === 'myfans' && !empty($e['v'])) $btnU[$e['v']][$e['u']]=1;
            elseif ($bd === 'fanza') { $bsv=isset($e['sv'])?$e['sv']:''; $bfp=isset($e['fp'])?$e['fp']:''; if($bfp!==''){ $ak=(isset($e['tg'])&&$e['tg']!==''?$e['tg']:'unknown').'|'.(isset($e['pg'])&&$e['pg']!==''?$e['pg']:'unknown').'|'.(isset($e['us'])&&$e['us']!==''?$e['us']:'unknown'); $fattr[$bfp][$ak]=(isset($fattr[$bfp][$ak])?$fattr[$bfp][$ak]:0)+1; } if ($bsv!=='') $fbtnU[$bsv.'|'.$bfp][$e['u']]=1; elseif ($bfp!=='') $gbtnU[$bfp][$e['u']]=1; }
        }
    }
    $out['visitors'] = count($users);
    $out['unique_clickers'] = count($uniqClick); $out['unique_fanza_clickers'] = count($uniqFanza);
    foreach ($srcClick as $sl2 => $sv2) { $srcClick[$sl2]['unique_myfans'] = isset($srcClickU[$sl2]['myfans']) ? count($srcClickU[$sl2]['myfans']) : 0; $srcClick[$sl2]['unique_fanza'] = isset($srcClickU[$sl2]['fanza']) ? count($srcClickU[$sl2]['fanza']) : 0; }
    $out['clicks_by_source']=$srcClick;
    // first-touch訪問者分類（新集計、旧kaiyu_by_sourceと並行出力。2026-12-13 Phase2）
    $kaiyuFt = array();
    foreach ($uidPv as $u => $n) {
        $src = isset($uidFt[$u]) ? $uidFt[$u] : '判定不能（UTMなし・リファラなし）';
        if (!isset($kaiyuFt[$src])) $kaiyuFt[$src] = array('visitors' => 0, 'pv' => 0);
        $kaiyuFt[$src]['visitors']++;
        $kaiyuFt[$src]['pv'] += $n;
    }
    foreach ($kaiyuFt as $src => $kv) { $kaiyuFt[$src]['pv_per_visitor'] = $kv['visitors'] > 0 ? round($kv['pv'] / $kv['visitors'], 2) : 0; }
    uasort($kaiyuFt, function ($a, $b) { return $b['visitors'] - $a['visitors']; });
    $out['kaiyu_ft'] = $kaiyuFt;
    foreach (array(array($uidCc,$ccPv,'countries'),array($uidLg,$lgPv,'languages')) as $pair) { $agg=array(); foreach($pair[0] as $u=>$code){ if(!isset($agg[$code]))$agg[$code]=array('visitors'=>0,'pv'=>0); $agg[$code]['visitors']++; } foreach($pair[1] as $code=>$n){ if(!isset($agg[$code]))$agg[$code]=array('visitors'=>0,'pv'=>0); $agg[$code]['pv']=$n; } uasort($agg,function($a,$b){return $b['visitors']-$a['visitors'];}); $out[$pair[2]]=array_slice($agg,0,20,true); }
    // 流入元別回遊（初回接触の流入元で訪問者を分類し、PV/訪問者を出す。2026-12-06）
    $kaiyu = array();
    foreach ($uidPv as $u => $n) {
        $src = isset($uidSrc[$u]) ? $uidSrc[$u] : '直接/不明';
        if (!isset($kaiyu[$src])) $kaiyu[$src] = array('visitors' => 0, 'pv' => 0);
        $kaiyu[$src]['visitors']++;
        $kaiyu[$src]['pv'] += $n;
    }
    foreach ($kaiyu as $src => $kv) {
        $kaiyu[$src]['pv_per_visitor'] = $kv['visitors'] > 0 ? round($kv['pv'] / $kv['visitors'], 2) : 0;
    }
    uasort($kaiyu, function ($a, $b) { return $b['visitors'] - $a['visitors']; });
    $out['kaiyu_by_source'] = $kaiyu;
    arsort($plays);
    $tv = array();
    foreach ($plays as $id => $cnt) { $tv[] = array('id' => $id, 'count' => $cnt); if (count($tv) >= 10) break; }
    $out['top_videos'] = $tv;
    arsort($faved);
    $tf = array();
    foreach ($faved as $id => $cnt) { $tf[] = array('id' => $id, 'count' => $cnt); if (count($tf) >= 10) break; }
    $out['top_faved'] = $tf;
    arsort($wanted);
    $tw = array();
    foreach ($wanted as $id => $cnt) { $tw[] = array('id' => $id, 'count' => $cnt); if (count($tw) >= 10) break; }
    $out['top_wanted'] = $tw;
    arsort($clicksBy);
    $tc = array();
    foreach ($clicksBy as $id => $cnt) { $tc[] = array('id' => $id, 'count' => $cnt); if (count($tc) >= 10) break; }
    $out['top_clicked'] = $tc;
    arsort($fanzaBy); $out['fanza_by'] = array_slice($fanzaBy, 0, 20, true);
    $ctr=array(); foreach($viewU as $vid=>$us){$vu=count($us);$cu=isset($clickU[$vid])?count($clickU[$vid]):0;$fu=isset($fanzaU[$vid])?count($fanzaU[$vid]):0;$bv=isset($btnU[$vid])?count($btnU[$vid]):0;$bm=0; if(isset($btnU[$vid])&&isset($clickU[$vid])) foreach($btnU[$vid] as $uu=>$one) if(isset($clickU[$vid][$uu])) $bm++; $fbv=array(); $fbm=array(); foreach($fbtnU as $kk=>$uu2){$pp=explode('|',$kk,2); if($pp[0]===$vid){foreach($uu2 as $uu=>$one){$fbv[$uu]=1; if(isset($fclickK[$kk][$uu])) $fbm[$uu]=1;}}} $ctr[] = array('id'=>$vid,'viewers'=>$vu,'myfans_clicks'=>$cu,'fanza_clicks'=>$fu,'myfans_ctr'=>$vu?round($cu/$vu*100,2):0,'fanza_ctr'=>$vu?round($fu/$vu*100,2):0,'btn_viewers'=>$bv,'btn_rate'=>$vu?round($bv/$vu*100,2):0,'viewer_ctr'=>$bv?round($bm/$bv*100,2):0,'fanza_btn_viewers'=>count($fbv),'fanza_viewer_ctr'=>count($fbv)?round(count($fbm)/count($fbv)*100,2):0,'p25'=>isset($progU[$vid]['25'])?count($progU[$vid]['25']):0,'p50'=>isset($progU[$vid]['50'])?count($progU[$vid]['50']):0,'p75'=>isset($progU[$vid]['75'])?count($progU[$vid]['75']):0,'p90'=>isset($progU[$vid]['90'])?count($progU[$vid]['90']):0);} usort($ctr,function($a,$b){return $b['viewers']-$a['viewers'];}); $out['ctr_by']=array_slice($ctr,0,100);
    $pb=array(); foreach($progU as $vid=>$qs2){$pb[]=array('id'=>$vid,'p25'=>isset($qs2['25'])?count($qs2['25']):0,'p50'=>isset($qs2['50'])?count($qs2['50']):0,'p75'=>isset($qs2['75'])?count($qs2['75']):0,'p90'=>isset($qs2['90'])?count($qs2['90']):0);} usort($pb,function($a,$b){return $b['p25']-$a['p25'];}); $out['prog_by']=array_slice($pb,0,100);
    $gb=array(); foreach($gbtnU as $fp2=>$uu2){$gm=0; $gk='|'.$fp2; if(isset($fclickK[$gk])) foreach($uu2 as $uu=>$one) if(isset($fclickK[$gk][$uu])) $gm++; $gb[]=array('fp'=>$fp2,'btn_viewers'=>count($uu2),'viewer_ctr'=>count($uu2)?round($gm/count($uu2)*100,2):0,'attrs'=>isset($fattr[$fp2])?$fattr[$fp2]:array());} $out['fanza_btn_by']=$gb;
    arsort($lpvBy);
    $tl = array();
    foreach ($lpvBy as $id => $cnt) { $tl[] = array('id' => $id, 'count' => $cnt); if (count($tl) >= 10) break; }
    $out['top_lpv'] = $tl;
    arsort($lpvMed); $out['lpv_medium'] = array_slice($lpvMed, 0, 10, true);
    arsort($lpvSrc); $out['lpv_source'] = array_slice($lpvSrc, 0, 10, true);
    arsort($lpvCon); $out['lpv_content'] = array_slice($lpvCon, 0, 10, true);
    $vidsFile = __DIR__ . '/data/videos.json';
    $crsFile = __DIR__ . '/data/creators.json';
    if (is_file($vidsFile) && is_file($crsFile)) {
        $vids = json_decode(file_get_contents($vidsFile), true);
        $crs = json_decode(file_get_contents($crsFile), true);
        $cname = array();
        foreach ((array)$crs as $c) { if (isset($c['id'])) $cname[$c['id']] = isset($c['name']) ? $c['name'] : $c['id']; }
        $v2c = array(); $v2lt = array();
        foreach ((array)$vids as $v) { if (isset($v['id']) && isset($v['creatorId'])) $v2c[$v['id']] = $v['creatorId']; if (isset($v['id'])) $v2lt[$v['id']] = isset($v['linkType']) ? $v['linkType'] : 'unknown'; }
        $ltClicks = array();
        foreach ($clicksBy as $id => $cnt) { $lt = isset($v2lt[$id]) ? $v2lt[$id] : 'unknown'; $ltClicks[$lt] = (isset($ltClicks[$lt]) ? $ltClicks[$lt] : 0) + $cnt; }
        $out['clicks_by_linktype'] = $ltClicks;
        $cClicks = array(); $cPlays = array();
        foreach ($clicksBy as $id => $cnt) { if (isset($v2c[$id])) { $cid = $v2c[$id]; $cClicks[$cid] = (isset($cClicks[$cid]) ? $cClicks[$cid] : 0) + $cnt; } }
        foreach ($plays as $id => $cnt) { if (isset($v2c[$id])) { $cid = $v2c[$id]; $cPlays[$cid] = (isset($cPlays[$cid]) ? $cPlays[$cid] : 0) + $cnt; } }
        arsort($cClicks);
        $cc = array();
        foreach ($cClicks as $cid => $cnt) { $cc[] = array('creator' => isset($cname[$cid]) ? $cname[$cid] : $cid, 'count' => $cnt); if (count($cc) >= 10) break; }
        $out['clicks_by_creator'] = $cc;
        arsort($cPlays);
        $cp = array();
        foreach ($cPlays as $cid => $cnt) { $cp[] = array('creator' => isset($cname[$cid]) ? $cname[$cid] : $cid, 'count' => $cnt); if (count($cp) >= 10) break; }
        $out['plays_by_creator'] = $cp;
    }
    arsort($searches); $out['top_searches'] = array_slice($searches, 0, 10, true);
    arsort($zeroS);    $out['zero_searches'] = array_slice($zeroS, 0, 10, true);
    arsort($refs);   $out['referrers']  = array_slice($refs, 0, 10, true);
    arsort($routes); $out['routes']     = array_slice($routes, 0, 10, true);
}
echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
