/* uravid i18n (2026-12-03): main-app UI only. Content (titles, creator names, tags) stays Japanese.
   Translates DOM text nodes + placeholders + aria-labels via an exact-match dictionary,
   fragment rules, and a few numeric patterns. Originals are kept so switching back to
   Japanese restores the page exactly. Language: localStorage 'uv_lang', else browser language. */
(function () {
  'use strict';
  var ORDER = ['en', 'zh-CN', 'zh-TW', 'ko'];
  // ja -> [en, zh-CN, zh-TW, ko]
  var D = {
    '年齢確認': ['Age verification', '年龄确认', '年齡確認', '연령 확인'],
    'このサイトには成人向けコンテンツへのリンクが含まれます。': ['This site contains links to adult content.', '本站包含成人内容的链接。', '本站包含成人內容的連結。', '이 사이트에는 성인 콘텐츠 링크가 포함되어 있습니다.'],
    '18歳以上の方のみご利用いただけます。': ['You must be 18 or older to use this site.', '仅限18岁以上人士使用。', '僅限18歲以上人士使用。', '만 18세 이상만 이용할 수 있습니다.'],
    'あなたは18歳以上ですか？': ['Are you 18 or older?', '您是否已满18岁？', '您是否已滿18歲？', '만 18세 이상입니까?'],
    '18歳以上です': ['I am 18 or older', '我已满18岁', '我已滿18歲', '만 18세 이상입니다'],
    '18歳未満です': ['I am under 18', '我未满18岁', '我未滿18歲', '만 18세 미만입니다'],
    '「18歳以上です」を押すと、確認済みの状態を30日間このブラウザに保存します（Cookie）。': ['Pressing "I am 18 or older" saves your confirmation in this browser for 30 days (cookie).', '点击“我已满18岁”后，确认状态将在此浏览器中保存30天（Cookie）。', '點選「我已滿18歲」後，確認狀態將在此瀏覽器中保存30天（Cookie）。', '"만 18세 이상입니다"를 누르면 확인 상태가 이 브라우저에 30일간 저장됩니다(쿠키).'],
    'Xで活動するクリエイターの動画': ['Featuring videos by creators active on X:', '正在刊载活跃于X的创作者视频：', '正在刊載活躍於X的創作者影片：', 'X에서 활동하는 크리에이터의 영상:'],
    '1,000本以上': ['1,000+ videos', '1,000+ 部视频', '1,000+ 部影片', '영상 1,000개 이상'],
    'クリエイター80人以上': ['80+ creators', '80+ 位创作者', '80+ 位創作者', '크리에이터 80명 이상'],
    ' を掲載中です（毎日更新）。': [' (updated daily).', '（每日更新）。', '（每日更新）。', ' 게재 중(매일 업데이트).'],
    'おすすめのクリエイター': ['Featured creators', '推荐创作者', '推薦創作者', '추천 크리에이터'],
    'トップへ入る': ['Enter the site', '进入首页', '進入首頁', '메인으로 들어가기'],
    '動画': ['Videos', '视频', '影片', '영상'],
    '動画 ': ['Videos ', '视频 ', '影片 ', '영상 '],
    'クリエイター': ['Creators', '创作者', '創作者', '크리에이터'],
    'クリエイター ': ['Creators ', '创作者 ', '創作者 ', '크리에이터 '],
    'タイトル・クリエイター・タグで検索': ['Search by title, creator or tag', '按标题、创作者或标签搜索', '按標題、創作者或標籤搜尋', '제목·크리에이터·태그로 검색'],
    'メインナビゲーション': ['Main navigation', '主导航', '主導覽', '메인 내비게이션'],
    '下に引っ張るとランダム': ['Pull down for a random pick', '下拉随机推荐', '下拉隨機推薦', '아래로 당기면 랜덤'],
    'ランキング': ['Rankings', '排行榜', '排行榜', '랭킹'],
    '週間': ['Weekly', '每周', '每週', '주간'],
    '月間': ['Monthly', '每月', '每月', '월간'],
    '急上昇': ['Rising', '飙升', '飆升', '급상승'],
    '保存ランキング': ['Most saved', '收藏排行', '收藏排行', '저장 랭킹'],
    '新人クリエイター特集': ['New creators', '新人创作者特辑', '新人創作者特輯', '신인 크리에이터 특집'],
    'おすすめサイト': ['Partner sites', '推荐网站', '推薦網站', '추천 사이트'],
    '公式アカウント': ['Official accounts', '官方账号', '官方帳號', '공식 계정'],
    'Xでシェア': ['Share on X', '分享到X', '分享到X', 'X에 공유'],
    'uravidをホーム画面に追加': ['Add uravid to your home screen', '将uravid添加到主屏幕', '將uravid加入主畫面', 'uravid를 홈 화면에 추가'],
    '削除申請窓口': ['Content removal requests', '删除申请窗口', '刪除申請窗口', '삭제 요청 창구'],
    'プライバシーポリシー': ['Privacy policy', '隐私政策', '隱私政策', '개인정보 처리방침'],
    '利用規約': ['Terms of use', '使用条款', '使用條款', '이용약관'],
    'サイト紹介・掲載について': ['About / get listed', '网站介绍与刊载', '網站介紹與刊載', '사이트 소개·게재 안내'],
    'uravidは、Xで公開されたクリエイターの動画を紹介するサイトです。動画ファイル自体はホストせず、サムネイルとリンクのみを掲載しています。フル版は各クリエイターの販売ページ（myfans等）でご覧いただけます。': ['uravid introduces videos posted by creators on X. We do not host video files - only thumbnails and links. Full versions are available on each creator\'s sales page (myfans etc.).', 'uravid是介绍创作者在X上公开的视频的网站。本站不托管视频文件，仅刊载缩略图和链接。完整版请在各创作者的销售页面（myfans等）观看。', 'uravid是介紹創作者在X上公開的影片的網站。本站不託管影片檔案，僅刊載縮圖和連結。完整版請在各創作者的銷售頁面（myfans等）觀看。', 'uravid는 X에 공개된 크리에이터의 영상을 소개하는 사이트입니다. 영상 파일은 호스팅하지 않으며 썸네일과 링크만 게재합니다. 풀 버전은 각 크리에이터의 판매 페이지(myfans 등)에서 볼 수 있습니다.'],
    'リンクにはアフィリエイト（PR）が含まれます。18歳未満の方はご利用いただけません。': ['Links include affiliate (PR) links. Not for users under 18.', '链接包含联盟营销（PR）。未满18岁者不可使用。', '連結包含聯盟行銷（PR）。未滿18歲者不可使用。', '링크에는 제휴(PR) 링크가 포함됩니다. 만 18세 미만은 이용할 수 없습니다.'],
    'お問い合わせ: ': ['Contact: ', '联系我们：', '聯絡我們：', '문의: '],
    '新着': ['New', '最新', '最新', '최신'],
    '人気': ['Popular', '热门', '熱門', '인기'],
    'リール': ['Reels', '短视频', '短影片', '릴스'],
    'タグ': ['Tags', '标签', '標籤', '태그'],
    'お気に入り': ['Favorites', '收藏', '收藏', '즐겨찾기'],
    '新着通知': ['New video notifications', '新视频通知', '新影片通知', '새 영상 알림'],
    'お気に入りクリエイターの新着動画をプッシュ通知でお知らせします。': ['Get a push notification when your favorite creators post new videos.', '您收藏的创作者发布新视频时将通过推送通知您。', '您收藏的創作者發布新影片時將透過推播通知您。', '즐겨찾기 크리에이터의 새 영상을 푸시 알림으로 알려드립니다.'],
    '通知をオンにする': ['Turn on notifications', '开启通知', '開啟通知', '알림 켜기'],
    '通知オン（タップでオフ）': ['Notifications on (tap to turn off)', '通知已开启（点按关闭）', '通知已開啟（點按關閉）', '알림 켜짐 (탭하여 끄기)'],
    'このブラウザは通知に対応していません。iPhoneの場合はホーム画面に追加してから開いてください。': ['This browser does not support notifications. On iPhone, add uravid to your home screen first.', '此浏览器不支持通知。iPhone用户请先将本站添加到主屏幕。', '此瀏覽器不支援通知。iPhone使用者請先將本站加入主畫面。', '이 브라우저는 알림을 지원하지 않습니다. iPhone에서는 홈 화면에 추가한 뒤 열어주세요.'],
    '通知がブロックされています。ブラウザの設定から許可してください。': ['Notifications are blocked. Please allow them in your browser settings.', '通知已被阻止。请在浏览器设置中允许。', '通知已被封鎖。請在瀏覽器設定中允許。', '알림이 차단되어 있습니다. 브라우저 설정에서 허용해 주세요.'],
    '通知をオンにしました': ['Notifications turned on', '通知已开启', '通知已開啟', '알림을 켰습니다'],
    '通知をオフにしました': ['Notifications turned off', '通知已关闭', '通知已關閉', '알림을 껐습니다'],
    '通知を設定できませんでした': ['Could not set up notifications', '无法设置通知', '無法設定通知', '알림을 설정할 수 없었습니다'],
    '閉じる': ['Close', '关闭', '關閉', '닫기'],
    'お気に入りに登録': ['Add to favorites', '加入收藏', '加入收藏', '즐겨찾기에 추가'],
    'リールを閉じる': ['Close reels', '关闭短视频', '關閉短影片', '릴스 닫기'],
    '音声のオン・オフ': ['Toggle sound', '声音开关', '聲音開關', '소리 켜기/끄기'],
    'myfansで続きを見る': ['Watch more on myfans', '在myfans继续观看', '在myfans繼續觀看', 'myfans에서 계속 보기'],
    'PR：外部サイト myfans の販売ページへ移動します': ['PR: opens the creator\'s sales page on myfans (external site)', 'PR：将跳转到外部网站myfans的销售页面', 'PR：將跳轉到外部網站myfans的銷售頁面', 'PR: 외부 사이트 myfans의 판매 페이지로 이동합니다'],
    '続きが気になる': ['I want to see the rest', '想看后续', '想看後續', '계속 보고 싶어요'],
    'いいね': ['Likes', '点赞', '讚', '좋아요'],
    '再生': ['Views', '播放', '播放', '재생'],
    '投稿': ['Posted', '投稿', '投稿', '게시'],
    'おすすめ動画': ['Recommended videos', '推荐视频', '推薦影片', '추천 영상'],
    'すべて見る': ['See all', '查看全部', '查看全部', '모두 보기'],
    '投稿元（X）で見る': ['View the original post on X', '在X查看原帖', '在X查看原帖', '원본 게시물(X) 보기'],
    '公式X @uravidcom（新着を毎日ポスト）': ['Official X @uravidcom (new posts daily)', '官方X @uravidcom（每日发布新内容）', '官方X @uravidcom（每日發布新內容）', '공식 X @uravidcom(매일 새 소식 게시)'],
    '問題を報告': ['Report a problem', '举报问题', '檢舉問題', '문제 신고'],
    '報告の種類': ['Report type', '举报类型', '檢舉類型', '신고 유형'],
    'リンク切れ・再生できない': ['Broken link / won\'t play', '链接失效・无法播放', '連結失效・無法播放', '링크 오류・재생 불가'],
    'リンク切れ': ['Broken link', '链接失效', '連結失效', '링크 오류'],
    '動画情報の間違い': ['Wrong video info', '视频信息有误', '影片資訊有誤', '영상 정보 오류'],
    '重複登録': ['Duplicate listing', '重复刊载', '重複刊載', '중복 등록'],
    '不適切な掲載': ['Inappropriate listing', '不当刊载', '不當刊載', '부적절한 게재'],
    '権利侵害の申告': ['Copyright / rights claim', '权利侵害申告', '權利侵害申告', '권리 침해 신고'],
    'その他': ['Other', '其他', '其他', '기타'],
    '詳しく書けます（任意）': ['Details (optional)', '可填写详情（可选）', '可填寫詳情（可選）', '자세히 적어 주세요(선택)'],
    '送信する': ['Send', '发送', '傳送', '보내기'],
    '報告を受け付けました。内容を確認します。': ['Report received. We will review it.', '已收到举报，我们会进行确认。', '已收到檢舉，我們會進行確認。', '신고가 접수되었습니다. 내용을 확인하겠습니다.'],
    '人気の動画': ['Popular videos', '热门视频', '熱門影片', '인기 영상'],
    '人気クリエイター': ['Popular creators', '热门创作者', '熱門創作者', '인기 크리에이터'],
    '今日の1本': ['Today\'s pick', '今日推荐', '今日推薦', '오늘의 영상'],
    '今週投稿の人気Top3': ['Top 3 new this week', '本周投稿热门Top3', '本週投稿熱門Top3', '이번 주 인기 Top3'],
    'お気に入りクリエイター': ['Favorite creators', '收藏的创作者', '收藏的創作者', '즐겨찾는 크리에이터'],
    '最近見た動画': ['Recently watched', '最近观看', '最近觀看', '최근 본 영상'],
    '似ているクリエイター': ['Similar creators', '相似的创作者', '相似的創作者', '비슷한 크리에이터'],
    'このタグのクリエイター': ['Creators with this tag', '该标签的创作者', '該標籤的創作者', '이 태그의 크리에이터'],
    '登録クリエイターの一覧です': ['All listed creators', '已登记的创作者一览', '已登記的創作者一覽', '등록된 크리에이터 목록입니다'],
    '人気ハッシュタグ': ['Popular hashtags', '热门标签', '熱門標籤', '인기 해시태그'],
    'タグごとの人気ランキングです': ['Popularity ranking by tag', '按标签的人气排行', '按標籤的人氣排行', '태그별 인기 랭킹입니다'],
    '再生数が多い順に表示しています': ['Sorted by most views', '按播放量从多到少显示', '按播放量從多到少顯示', '재생 수가 많은 순으로 표시합니다'],
    '新着動画': ['New videos', '最新视频', '最新影片', '최신 영상'],
    '最新の投稿から表示しています': ['Showing the latest posts first', '从最新投稿开始显示', '從最新投稿開始顯示', '최신 게시물부터 표시합니다'],
    '検索結果': ['Search results', '搜索结果', '搜尋結果', '검색 결과'],
    '条件をクリア': ['Clear filters', '清除条件', '清除條件', '조건 초기화'],
    '追加する': ['Add', '添加', '加入', '추가하기'],
    '共有ボタンから「ホーム画面に追加」を選ぶと、アプリのように開けます': ['Use the share button and choose "Add to Home Screen" to open it like an app', '从分享按钮选择“添加到主屏幕”，即可像应用一样打开', '從分享按鈕選擇「加入主畫面」，即可像應用一樣開啟', '공유 버튼에서 "홈 화면에 추가"를 선택하면 앱처럼 열 수 있습니다'],
    'まだお気に入りがありません。': ['No favorites yet.', '还没有收藏。', '還沒有收藏。', '아직 즐겨찾기가 없습니다.'],
    '気になる動画のハートを押すと、ここに保存されます。': ['Tap the heart on a video you like and it will be saved here.', '点击喜欢的视频的心形图标，就会保存到这里。', '點選喜歡的影片的心形圖示，就會保存到這裡。', '관심 있는 영상의 하트를 누르면 여기에 저장됩니다.'],
    '人気動画を見にいく': ['See popular videos', '去看热门视频', '去看熱門影片', '인기 영상 보러 가기'],
    '条件に合う動画がありません。': ['No videos match these filters.', '没有符合条件的视频。', '沒有符合條件的影片。', '조건에 맞는 영상이 없습니다.'],
    '絞り込み条件を変えてみてください。': ['Try changing the filters.', '请试着更改筛选条件。', '請試著更改篩選條件。', '필터 조건을 바꿔 보세요.'],
    '見つかりませんでした。': ['Nothing found.', '没有找到。', '沒有找到。', '찾을 수 없습니다.'],
    '別の言葉で試すか、タグから探してみてください。': ['Try different words, or browse by tag.', '请换个词试试，或从标签中查找。', '請換個詞試試，或從標籤中查找。', '다른 단어로 시도하거나 태그에서 찾아보세요.'],
    'タグ一覧へ': ['Go to tags', '前往标签一览', '前往標籤一覽', '태그 목록으로'],
    'クリエイター一覧へ': ['Go to creators', '前往创作者一览', '前往創作者一覽', '크리에이터 목록으로'],
    '‹ クリエイター一覧へ': ['‹ Back to creators', '‹ 返回创作者一览', '‹ 返回創作者一覽', '‹ 크리에이터 목록으로'],
    '‹ タグ一覧へ': ['‹ Back to tags', '‹ 返回标签一览', '‹ 返回標籤一覽', '‹ 태그 목록으로'],
    'このタグのクリエイターはいません。': ['No creators with this tag.', '该标签下没有创作者。', '該標籤下沒有創作者。', '이 태그의 크리에이터가 없습니다.'],
    'クリエイターが見つかりませんでした。': ['No creators found.', '没有找到创作者。', '沒有找到創作者。', '크리에이터를 찾을 수 없습니다.'],
    '動画がまだありません。': ['No videos yet.', '还没有视频。', '還沒有影片。', '아직 영상이 없습니다.'],
    'データの読み込みに失敗しました': ['Failed to load data', '数据加载失败', '資料載入失敗', '데이터를 불러오지 못했습니다'],
    '動画を読み込めませんでした。同じクリエイターの他の動画も下にあります': ['Could not load this video. More from this creator below.', '视频加载失败。下方有该创作者的其他视频。', '影片載入失敗。下方有該創作者的其他影片。', '영상을 불러오지 못했습니다. 아래에 같은 크리에이터의 다른 영상이 있습니다'],
    'お気に入りに登録しました': ['Added to favorites', '已加入收藏', '已加入收藏', '즐겨찾기에 추가했습니다'],
    'お気に入りから外しました': ['Removed from favorites', '已取消收藏', '已取消收藏', '즐겨찾기에서 제거했습니다'],
    'お気に入りクリエイターに登録しました': ['Following this creator', '已关注该创作者', '已關注該創作者', '크리에이터를 팔로우했습니다'],
    'お気に入りクリエイターから外しました': ['Unfollowed this creator', '已取消关注该创作者', '已取消關注該創作者', '크리에이터 팔로우를 취소했습니다'],
    'お気に入りクリエイターに登録': ['Follow this creator', '关注该创作者', '關注該創作者', '크리에이터 팔로우'],
    'お気に入りクリエイター登録済み（タップで解除）': ['Following (tap to unfollow)', '已关注（点击取消）', '已關注（點選取消）', '팔로우 중(탭하면 취소)'],
    '報告を受け付けました': ['Report received', '已收到举报', '已收到檢舉', '신고가 접수되었습니다'],
    'ランダムに並び替えました': ['Shuffled randomly', '已随机排序', '已隨機排序', '랜덤으로 섞었습니다'],
    'ランダムに切り替えました': ['Switched to a random video', '已切换到随机视频', '已切換到隨機影片', '랜덤 영상으로 전환했습니다'],
    'フル動画を見る': ['Watch the full video', '观看完整视频', '觀看完整影片', '풀 버전 보기'],
    'Xで見る': ['View on X', '在X查看', '在X查看', 'X에서 보기'],
    'シェア': ['Share', '分享', '分享', '공유'],
    'この動画の本編（フル）ページへ移動します': ['Opens the full version of this video', '将跳转到该视频的完整版页面', '將跳轉到該影片的完整版頁面', '이 영상의 풀 버전 페이지로 이동합니다'],
    'このクリエイターの販売ページへ移動します': ['Opens this creator\'s sales page', '将跳转到该创作者的销售页面', '將跳轉到該創作者的銷售頁面', '이 크리에이터의 판매 페이지로 이동합니다'],
    'このクリエイターのmyfansトップページへ移動します': ['Opens this creator\'s myfans top page', '将跳转到该创作者的myfans主页', '將跳轉到該創作者的myfans主頁', '이 크리에이터의 myfans 메인 페이지로 이동합니다'],
    'このクリエイターのmyfansページへ移動します': ['Opens this creator\'s myfans page', '将跳转到该创作者的myfans页面', '將跳轉到該創作者的myfans頁面', '이 크리에이터의 myfans 페이지로 이동합니다'],
    'myfansで公開中': ['On myfans', '在myfans公开中', '在myfans公開中', 'myfans에서 공개 중'],
    '動画はmyfansで公開中': ['Videos are on myfans', '视频在myfans公开中', '影片在myfans公開中', '영상은 myfans에서 공개 중'],
    '18歳未満の方はご利用いただけません': ['Not for users under 18', '未满18岁者不可使用', '未滿18歲者不可使用', '만 18세 미만은 이용할 수 없습니다'],
    '期間': ['Period', '期间', '期間', '기간'],
    '長さ': ['Length', '时长', '時長', '길이'],
    '人気順': ['Most popular', '按人气', '按人氣', '인기순'],
    '新着順': ['Newest first', '按最新', '按最新', '최신순'],
    'いいね順': ['Most liked', '按点赞数', '按讚數', '좋아요순'],
    '表示形式の切替': ['Switch view', '切换视图', '切換視圖', '보기 방식 전환'],
    'フォロワー数順': ['By followers', '按关注者数', '按關注者數', '팔로워순'],
    '動画数順': ['By video count', '按视频数', '按影片數', '영상 수순'],
    '最新投稿順': ['Latest post first', '按最新投稿', '按最新投稿', '최근 게시순'],
    'クリエイター: すべて': ['Creator: all', '创作者：全部', '創作者：全部', '크리에이터: 전체'],
    'すべて': ['All', '全部', '全部', '전체'],
    '〜1分': ['Up to 1 min', '〜1分钟', '〜1分鐘', '〜1분'],
    '1〜10分': ['1-10 min', '1〜10分钟', '1〜10分鐘', '1〜10분'],
    '10分〜': ['10+ min', '10分钟〜', '10分鐘〜', '10분〜'],
    '今週': ['This week', '本周', '本週', '이번 주'],
    '今月': ['This month', '本月', '本月', '이번 달'],
    '新着多め': ['Posts often', '更新频繁', '更新頻繁', '업데이트 활발'],
    '更新停止中': ['Inactive', '已停止更新', '已停止更新', '업데이트 중단'],
    '前回の訪問から': ['Since your last visit,', '自上次访问以来，', '自上次造訪以來，', '지난 방문 이후,'],
    ' 本の新着が追加されました': [' new videos were added', ' 部新视频已添加', ' 部新影片已加入', '개의 새 영상이 추가되었습니다'],
    'フォロワー': ['Followers', '关注者', '關注者', '팔로워'],
    'フォロワー ': ['Followers ', '关注者 ', '關注者 ', '팔로워 '],
    ' ・ フォロワー ': [' · Followers ', ' ・ 关注者 ', ' ・ 關注者 ', ' · 팔로워 '],
    ' ・ 再生 ': [' · Views ', ' ・ 播放 ', ' ・ 播放 ', ' · 재생 '],
    ' ・ 直近7日で ': [' · in the last 7 days: ', ' ・ 最近7天 ', ' ・ 最近7天 ', ' · 최근 7일 '],
    'の検索結果': [' - search results', ' 的搜索结果', ' 的搜尋結果', ' 검색 결과'],
    'の動画まとめ | uravid': [' videos | uravid', ' 的视频合集 | uravid', ' 的影片合集 | uravid', '의 영상 모음 | uravid'],
    'uravid - 動画まとめ': ['uravid - video collection', 'uravid - 视频合集', 'uravid - 影片合集', 'uravid - 영상 모음'],
    '人が今見ています': [' people are watching now', ' 人正在观看', ' 人正在觀看', '명이 지금 보고 있습니다'],
    '件中、絞り込みで ': [' total, filtered to ', ' 条，筛选后 ', ' 條，篩選後 ', '건 중 필터로 '],
    ' 件': [' items', ' 条', ' 條', '건'],
    ' 本 ・ 総再生数 ': [' videos · total views ', ' 部 ・ 总播放 ', ' 部 ・ 總播放 ', '개 · 총 재생 '],
    ' 本投稿': [' videos posted', ' 部投稿', ' 部投稿', '개 게시'],
    'に投稿': [' posted', ' 投稿', ' 投稿', '에 게시']
  };
  // Tag names (content taxonomy, translated for display only; search/data stay Japanese)
  var TAGS = {
    'M男': ['Submissive man', 'M男', 'M男', 'M 성향 남성'],
    'お姉さん': ['Older-sister type', '姐姐', '姊姊', '누나'],
    'ご褒美': ['Reward', '奖励', '獎勵', '보상'],
    'インスタグラマー': ['Instagrammer', 'Instagram网红', 'Instagram網紅', '인스타그래머'],
    'オイル': ['Oil', '精油', '精油', '오일'],
    'オナニー': ['Masturbation', '自慰', '自慰', '자위'],
    'ギャル': ['Gal', '辣妹', '辣妹', '갸루'],
    'コスプレ': ['Cosplay', '角色扮演', '角色扮演', '코스프레'],
    'コンカフェ': ['Concept café', '女仆咖啡馆', '女僕咖啡館', '콘카페'],
    'サキュバス': ['Succubus', '魅魔', '魅魔', '서큐버스'],
    'スナップ': ['Street photography', '街拍', '街拍', '스냅'],
    'ソロ': ['Solo', '单人', '單人', '솔로'],
    'ダンス部': ['Dance club', '舞蹈部', '舞蹈部', '댄스부'],
    'ドM': ['Masochist', '抖M', '抖M', '마조히스트'],
    'ドS': ['Sadist', '抖S', '抖S', '사디스트'],
    'ナンパ': ['Street pickup', '搭讪', '搭訕', '헌팅'],
    'ニート': ['NEET', '尼特族', '尼特族', '니트'],
    'ハメ撮り': ['Gonzo POV', '第一视角拍摄', '第一視角拍攝', '하메도리'],
    'パイズリ': ['Titjob', '乳交', '乳交', '파이즈리'],
    'フェラ': ['Blowjob', '口交', '口交', '펠라'],
    'メイド': ['Maid', '女仆', '女僕', '메이드'],
    'メスガキ': ['Bratty girl', '雌小鬼', '雌小鬼', '메스가키'],
    'モデル': ['Model', '模特', '模特', '모델'],
    'ローション': ['Lotion', '润滑液', '潤滑液', '로션'],
    '中出し': ['Creampie', '内射', '內射', '질내사정'],
    '人妻': ['Married woman', '人妻', '人妻', '유부녀'],
    '処女': ['Virgin', '处女', '處女', '처녀'],
    '制服': ['Uniform', '制服', '制服', '제복'],
    '声かけ': ['Approaching', '搭话', '搭話', '말 걸기'],
    '大学生': ['College student', '大学生', '大學生', '대학생'],
    '太もも': ['Thighs', '大腿', '大腿', '허벅지'],
    '女子大生': ['Female college student', '女大学生', '女大學生', '여대생'],
    '学生': ['Student', '学生', '學生', '학생'],
    '寝取り': ['Cuckold', '寝取', '寢取', '네토리'],
    '巨乳': ['Big breasts', '巨乳', '巨乳', '거유'],
    '手コキ': ['Handjob', '手交', '手交', '핸드잡'],
    '新体操': ['Rhythmic gymnastics', '艺术体操', '藝術體操', '리듬체조'],
    '汗': ['Sweat', '汗水', '汗水', '땀'],
    '清楚': ['Pure-looking', '清纯', '清純', '청순'],
    '温泉': ['Hot spring', '温泉', '溫泉', '온천'],
    '潮吹き': ['Squirting', '潮吹', '潮吹', '시오후키'],
    '爆乳': ['Huge breasts', '爆乳', '爆乳', '폭유'],
    '生ハメ': ['Raw sex', '无套', '無套', '무콘돔 섹스'],
    '目隠し': ['Blindfold', '蒙眼', '蒙眼', '눈가리개'],
    '素人': ['Amateur', '素人', '素人', '아마추어'],
    '美女': ['Beauty', '美女', '美女', '미녀'],
    '美少女': ['Beautiful girl', '美少女', '美少女', '미소녀'],
    '耳舐め': ['Ear licking', '舔耳', '舔耳', '귀 핥기'],
    '脚': ['Legs', '美腿', '美腿', '다리'],
    '複数プレイ': ['Group play', '多人', '多人', '다수 플레이'],
    '調教': ['Training', '调教', '調教', '조교'],
    '貧乳': ['Small breasts', '贫乳', '貧乳', '빈유'],
    '車内': ['In the car', '车内', '車內', '차 안'],
    '軟体': ['Flexible body', '柔韧身体', '柔韌身體', '유연한 몸'],
    '首輪': ['Collar', '项圈', '項圈', '목줄'],
    '騎乗位': ['Cowgirl', '骑乘位', '騎乘位', '기승위'],
    '彼女': ['Girlfriend', '女友', '女友', '여자친구'],
    'カップル': ['Couple', '情侣', '情侶', '커플'],
    '夫婦': ['Married couple', '夫妻', '夫妻', '부부'],
    '痴女': ['Seductress', '痴女', '痴女', '색녀'],
    '野外': ['Outdoor', '野外', '野外', '야외'],
    '露出': ['Exhibitionism', '露出', '露出', '노출'],
    '拘束': ['Bondage', '拘束', '拘束', '구속'],
    'アナル': ['Anal', '肛交', '肛交', '애널'],
    'バイブ': ['Vibrator', '振动棒', '振動棒', '바이브'],
    '電マ': ['Electric massager', '电动按摩棒', '電動按摩棒', '전동 마사지기'],
    '絶頂': ['Climax', '高潮', '高潮', '절정'],
    '巨根': ['Huge cock', '巨根', '巨根', '거근'],
    '浮気': ['Cheating', '出轨', '出軌', '바람'],
    '不倫': ['Affair', '不伦', '不倫', '불륜'],
    '媚薬': ['Aphrodisiac', '春药', '春藥', '최음제'],
    'フェチ': ['Fetish', '恋物癖', '戀物癖', '페티시'],
    '泥酔': ['Drunk', '醉酒', '醉酒', '만취'],
    'スパンキング': ['Spanking', '打屁股', '打屁股', '스팽킹'],
    '浣腸': ['Enema', '灌肠', '灌腸', '관장'],
    '緊縛': ['Rope bondage', '紧缚', '緊縛', '긴박'],
    '羞恥': ['Shame play', '羞耻', '羞恥', '수치'],
    'レズ': ['Lesbian', '女同', '女同', '레즈'],
    '熟女': ['Mature woman', '熟女', '熟女', '숙녀'],
    '2穴': ['Double penetration', '双洞', '雙洞', '2구멍'],
    'スレンダー': ['Slender', '苗条', '苗條', '슬렌더'],
    '美乳': ['Beautiful breasts', '美乳', '美乳', '미유'],
    'キス': ['Kiss', '接吻', '接吻', '키스'],
    '白目': ['Eyes rolling back', '翻白眼', '翻白眼', '흰자위'],
    'デート': ['Date', '约会', '約會', '데이트'],
    'ホテル': ['Hotel', '酒店', '酒店', '호텔'],
    '旅行': ['Trip', '旅行', '旅行', '여행'],
    '淫乱': ['Lewd', '淫乱', '淫亂', '음란'],
    'おっぱい': ['Boobs', '胸部', '胸部', '가슴'],
    '金髪': ['Blonde', '金发', '金髮', '금발'],
    'OL': ['Office lady', 'OL', 'OL', 'OL'],
    'キャバ嬢': ['Hostess', '陪酒女', '陪酒女', '캬바녀'],
    '風俗': ['Sex industry', '风俗', '風俗', '풍속'],
    'マッサージ': ['Massage', '按摩', '按摩', '마사지'],
    '汗だく': ['Sweaty', '满身汗', '滿身汗', '땀범벅'],
    'お風呂': ['Bath', '浴室', '浴室', '욕실'],
    'トイレ': ['Toilet', '厕所', '廁所', '화장실'],
    'セフレ': ['Friends with benefits', '炮友', '炮友', '섹프'],
    '後輩': ['Junior', '后辈', '後輩', '후배'],
    'アイドル': ['Idol', '偶像', '偶像', '아이돌'],
    '女優': ['Actress', '女优', '女優', '여배우'],
    'バック': ['Doggy style', '后入', '後入', '백'],
    'ローター': ['Rotor vibrator', '跳蛋', '跳蛋', '로터'],
    '乳首': ['Nipples', '乳头', '乳頭', '유두'],
    '痙攣': ['Convulsing', '痉挛', '痙攣', '경련'],
    '可愛い': ['Cute', '可爱', '可愛', '귀여움'],
    '変態': ['Pervert', '变态', '變態', '변태'],
    '搾精': ['Milking', '榨精', '榨精', '착정'],
    'ペット': ['Pet play', '宠物', '寵物', '펫'],
    'アヘ顔': ['Ahegao', '阿黑颜', '阿黑顏', '아헤가오'],
    'デカ尻': ['Big ass', '大屁股', '大屁股', '큰 엉덩이'],
    'シャワー': ['Shower', '淋浴', '淋浴', '샤워'],
    'ママ': ['Mama', '妈妈', '媽媽', '마마'],
    '寸止め': ['Edging', '寸止', '寸止', '촌도메'],
    '童貞': ['Virgin man', '处男', '處男', '동정'],
    'ぶっかけ': ['Bukkake', '颜射群射', '顏射群射', '붓카케'],
    '種付け': ['Breeding', '配种', '配種', '씨뿌리기'],
    '色白': ['Fair skin', '白皙', '白皙', '하얀 피부'],
    '焦らし': ['Teasing', '挑逗', '挑逗', '애태우기'],
    'チア': ['Cheerleader', '拉拉队', '啦啦隊', '치어리더'],
    '看護師': ['Nurse', '护士', '護士', '간호사'],
    '元カノ': ['Ex-girlfriend', '前女友', '前女友', '전 여친'],
    'ごっくん': ['Swallowing', '吞精', '吞精', '꿀꺽'],
    '水着': ['Swimsuit', '泳装', '泳裝', '수영복'],
    '学校': ['School', '学校', '學校', '학교'],
    '口内射精': ['Cum in mouth', '口内射精', '口內射精', '입안 사정'],
    '顔射': ['Facial', '颜射', '顏射', '얼굴 사정'],
    '射精管理': ['Orgasm control', '射精管理', '射精管理', '사정 관리'],
    '若妻': ['Young wife', '年轻妻子', '年輕妻子', '젊은 아내'],
    '女王様': ['Dominatrix', '女王', '女王', '여왕님'],
    '保育士': ['Nursery teacher', '保育员', '保育員', '보육교사'],
    'クンニ': ['Cunnilingus', '舔阴', '舔陰', '커닐링구스'],
    'スク水': ['School swimsuit', '学校泳装', '學校泳裝', '스쿨미즈'],
    '新婚': ['Newlywed', '新婚', '新婚', '신혼'],
    '初体験': ['First time', '初体验', '初體驗', '첫 경험'],
    '専門学生': ['Vocational student', '专门学校学生', '專門學校學生', '전문학교생'],
    '店員': ['Shop staff', '店员', '店員', '점원']
  };
  for (var tk in TAGS) { if (!Object.prototype.hasOwnProperty.call(D, tk)) D[tk] = TAGS[tk]; }
  var TITLE_D = {};
  var PATTERNS = [
    { re: /^([\d.]+)万回再生$/, f: [
      function (m) { var v = parseFloat(m[1]) * 10000; return v >= 1e6 ? (Math.round(v / 1e5) / 10) + 'M views' : v >= 1e3 ? (Math.round(v / 100) / 10) + 'k views' : v + ' views'; },
      function (m) { return m[1] + '万次播放'; },
      function (m) { return m[1] + '萬次播放'; },
      function (m) { return '조회수 ' + m[1] + '만 회'; } ] },
    { re: /^([\d,]+)回再生$/, f: [
      function (m) { return m[1] + ' views'; },
      function (m) { return m[1] + '次播放'; },
      function (m) { return m[1] + '次播放'; },
      function (m) { return '조회수 ' + m[1] + '회'; } ] },
    { re: /^フォロワー ([\d,]+)人$/, f: [
      function (m) { return 'Followers ' + m[1]; },
      function (m) { return '关注者 ' + m[1]; },
      function (m) { return '關注者 ' + m[1]; },
      function (m) { return '팔로워 ' + m[1] + '명'; } ] },
    { re: /^(\d+)分前$/, f: [
      function (m) { return m[1] + 'm ago'; }, function (m) { return m[1] + '分钟前'; },
      function (m) { return m[1] + '分鐘前'; }, function (m) { return m[1] + '분 전'; } ] },
    { re: /^(\d+)時間前$/, f: [
      function (m) { return m[1] + 'h ago'; }, function (m) { return m[1] + '小时前'; },
      function (m) { return m[1] + '小時前'; }, function (m) { return m[1] + '시간 전'; } ] },
    { re: /^(\d+)日前$/, f: [
      function (m) { return m[1] + 'd ago'; }, function (m) { return m[1] + '天前'; },
      function (m) { return m[1] + '天前'; }, function (m) { return m[1] + '일 전'; } ] },
    { re: /^(\d+)か月前$/, f: [
      function (m) { return m[1] + 'mo ago'; }, function (m) { return m[1] + '个月前'; },
      function (m) { return m[1] + '個月前'; }, function (m) { return m[1] + '개월 전'; } ] },
    { re: /^(\d+)年前$/, f: [
      function (m) { return m[1] + 'y ago'; }, function (m) { return m[1] + '年前'; },
      function (m) { return m[1] + '年前'; }, function (m) { return m[1] + '년 전'; } ] },
    { re: /^(.+)の他の動画$/, f: [
      function (m) { return 'More from ' + m[1]; }, function (m) { return m[1] + '的其他视频'; },
      function (m) { return m[1] + '的其他影片'; }, function (m) { return m[1] + '의 다른 영상'; } ] },
    { re: /^(.+)の人気動画Top5$/, f: [
      function (m) { return m[1] + '\'s Top 5 popular videos'; }, function (m) { return m[1] + '的热门视频Top5'; },
      function (m) { return m[1] + '的熱門影片Top5'; }, function (m) { return m[1] + '의 인기 영상 Top5'; } ] },
    { re: /^([\d.]+)万回再生 ・ (\d+)(分前|時間前|日前|週間前|か月前|年前)$/, f: [
      function (m) { return fmtManEn(m[1]) + ' views · ' + relStr(m[2], m[3], 0); },
      function (m) { return m[1] + '万次播放 ・ ' + relStr(m[2], m[3], 1); },
      function (m) { return m[1] + '萬次播放 ・ ' + relStr(m[2], m[3], 2); },
      function (m) { return '조회수 ' + m[1] + '만 회 · ' + relStr(m[2], m[3], 3); } ] },
    { re: /^([\d.]+)万人$/, f: [
      function (m) { return fmtManEn(m[1]); }, function (m) { return m[1] + '万人'; },
      function (m) { return m[1] + '萬人'; }, function (m) { return m[1] + '만명'; } ] },
    { re: /^フォロワー ([\d.]+)万人$/, f: [
      function (m) { return 'Followers ' + fmtManEn(m[1]); }, function (m) { return '关注者 ' + m[1] + '万人'; },
      function (m) { return '關注者 ' + m[1] + '萬人'; }, function (m) { return '팔로워 ' + m[1] + '만명'; } ] },
    { re: /^([\d,]+)人が今見ています$/, f: [
      function (m) { return m[1] + ' watching now'; }, function (m) { return m[1] + '人正在观看'; },
      function (m) { return m[1] + '人正在觀看'; }, function (m) { return m[1] + '명이 지금 보고 있습니다'; } ] },
    { re: /^(.+) (\d+)(分前|時間前|日前|週間前|か月前|年前)に投稿$/, f: [
      function (m) { return m[1] + ' · posted ' + relStr(m[2], m[3], 0); },
      function (m) { return m[1] + ' · ' + relStr(m[2], m[3], 1) + '投稿'; },
      function (m) { return m[1] + ' · ' + relStr(m[2], m[3], 2) + '投稿'; },
      function (m) { return m[1] + ' · ' + relStr(m[2], m[3], 3) + ' 게시'; } ] },
    { re: /^動画 ([\d,]+) 本 ・ 総再生数 ([\d.]+)万 回$/, f: [
      function (m) { return 'Videos ' + m[1] + ' · Total views ' + fmtManEn(m[2]); },
      function (m) { return '视频 ' + m[1] + ' 部 ・ 总播放 ' + m[2] + '万次'; },
      function (m) { return '影片 ' + m[1] + ' 部 ・ 總播放 ' + m[2] + '萬次'; },
      function (m) { return '영상 ' + m[1] + '개 · 총 재생 ' + m[2] + '만 회'; } ] },
    { re: /^動画 ([\d,]+)本 総再生 ([\d.]+)万回$/, f: [
      function (m) { return 'Videos ' + m[1] + ' · Total views ' + fmtManEn(m[2]); },
      function (m) { return '视频 ' + m[1] + ' 部 ・ 总播放 ' + m[2] + '万次'; },
      function (m) { return '影片 ' + m[1] + ' 部 ・ 總播放 ' + m[2] + '萬次'; },
      function (m) { return '영상 ' + m[1] + '개 · 총 재생 ' + m[2] + '만 회'; } ] },
    { re: /^(\d+)(分前|時間前|日前|週間前|か月前|年前)$/, f: [
      function (m) { return relStr(m[1], m[2], 0); }, function (m) { return relStr(m[1], m[2], 1); },
      function (m) { return relStr(m[1], m[2], 2); }, function (m) { return relStr(m[1], m[2], 3); } ] },
    { re: /^動画 ([\d,]+)本$/, f: [
      function (m) { return 'Videos ' + m[1]; }, function (m) { return '视频 ' + m[1] + ' 部'; },
      function (m) { return '影片 ' + m[1] + ' 部'; }, function (m) { return '영상 ' + m[1] + '개'; } ] },
    { re: /^総再生 ([\d.]+)万回$/, f: [
      function (m) { return 'Total views ' + fmtManEn(m[1]); }, function (m) { return '总播放 ' + m[1] + '万次'; },
      function (m) { return '總播放 ' + m[1] + '萬次'; }, function (m) { return '총 재생 ' + m[1] + '만 회'; } ] },
    { re: /^総再生 ([\d,]+)回$/, f: [
      function (m) { return 'Total views ' + m[1]; }, function (m) { return '总播放 ' + m[1] + '次'; },
      function (m) { return '總播放 ' + m[1] + '次'; }, function (m) { return '총 재생 ' + m[1] + '회'; } ] },
    { re: /^(\d+)(分前|時間前|日前|週間前|か月前|年前)に投稿$/, f: [
      function (m) { return 'posted ' + relStr(m[1], m[2], 0); },
      function (m) { return relStr(m[1], m[2], 1) + '投稿'; },
      function (m) { return relStr(m[1], m[2], 2) + '投稿'; },
      function (m) { return relStr(m[1], m[2], 3) + ' 게시'; } ] },
    { re: /^最新投稿 (\d+)(分前|時間前|日前|週間前|か月前|年前)$/, f: [
      function (m) { return 'Latest post ' + relStr(m[1], m[2], 0); },
      function (m) { return '最新帖子 ' + relStr(m[1], m[2], 1); },
      function (m) { return '最新帖子 ' + relStr(m[1], m[2], 2); },
      function (m) { return '최근 게시 ' + relStr(m[1], m[2], 3); } ] },
    { re: /^([\d.]+)万$/, f: [
      function (m) { return fmtManEn(m[1]); }, function (m) { return m[1] + '万'; },
      function (m) { return m[1] + '萬'; }, function (m) { return m[1] + '만'; } ] },
    { re: /^(.+)の動画まとめ \| uravid$/, f: [
      function (m) { return m[1] + ' videos | uravid'; }, function (m) { return m[1] + '的视频合集 | uravid'; },
      function (m) { return m[1] + '的影片合集 | uravid'; }, function (m) { return m[1] + '의 영상 모음 | uravid'; } ] }
  ];

  function detect() {
    try {
      var saved = localStorage.getItem('uv_lang');
      if (saved && (saved === 'ja' || ORDER.indexOf(saved) >= 0)) return saved;
    } catch (e) {}
    var nav = (navigator.language || 'ja').toLowerCase();
    if (nav.indexOf('zh-tw') === 0 || nav.indexOf('zh-hk') === 0) return 'zh-TW';
    if (nav.indexOf('zh') === 0) return 'zh-CN';
    if (nav.indexOf('ko') === 0) return 'ko';
    if (nav.indexOf('en') === 0) return 'en';
    return 'ja';
  }
  var lang = detect();
  var originals = new WeakMap();

  function fmtManEn(x) {
    var v = parseFloat(x) * 10000;
    if (v >= 1e6) return (Math.round(v / 1e5) / 10) + 'M';
    if (v >= 1e3) return (Math.round(v / 100) / 10) + 'k';
    return '' + v;
  }
  function relStr(num, unit, idx) {
    var table = {
      '分前': [num + 'm ago', num + '分钟前', num + '分鐘前', num + '분 전'],
      '時間前': [num + 'h ago', num + '小时前', num + '小時前', num + '시간 전'],
      '日前': [num + 'd ago', num + '天前', num + '天前', num + '일 전'],
      '週間前': [num + 'w ago', num + '周前', num + '週前', num + '주 전'],
      'か月前': [num + 'mo ago', num + '个月前', num + '個月前', num + '개월 전'],
      '年前': [num + 'y ago', num + '年前', num + '年前', num + '년 전']
    };
    return table[unit] ? table[unit][idx] : null;
  }
  function lookup(t, idx) {
    if (Object.prototype.hasOwnProperty.call(TITLE_D, t)) return TITLE_D[t][idx];
    if (Object.prototype.hasOwnProperty.call(D, t)) return D[t][idx];
    if (t.charAt(0) === '#') {
      var inner = lookup(t.slice(1), idx);
      if (inner !== null) return '#' + inner;
    }
    for (var i = 0; i < PATTERNS.length; i++) {
      var m = PATTERNS[i].re.exec(t);
      if (m) return PATTERNS[i].f[idx](m);
    }
    return null;
  }
  function tr(text) {
    if (lang === 'ja' || text === null || text === undefined) return null;
    var idx = ORDER.indexOf(lang);
    var t = String(text).replace(/^\s+|\s+$/g, '');
    if (!t) return null;
    var lead = /^\s*/.exec(text)[0], tail = /\s*$/.exec(text)[0];
    var out = lookup(t, idx);
    return out === null ? null : lead + out + tail;
  }
  var produced = new WeakMap();
  function applyNode(node) {
    var v = node.nodeValue;
    if (!v) return;
    if (produced.get(node) !== v) originals.set(node, v);
    var src = originals.get(node);
    var out = lang === 'ja' ? src : tr(src);
    if (out === null || out === undefined) out = src;
    if (out !== v) node.nodeValue = out;
    produced.set(node, out);
  }
  var attrOriginals = new WeakMap();
  function applyAttr(el, attr) {
    var v = el.getAttribute(attr);
    if (!v) return;
    var store = attrOriginals.get(el);
    if (!store) { store = {}; attrOriginals.set(el, store); }
    var rec = store[attr];
    if (!rec || rec.out !== v) { rec = { src: v, out: v }; store[attr] = rec; }
    var out = lang === 'ja' ? rec.src : tr(rec.src);
    if (out === null || out === undefined) out = rec.src;
    if (out !== v) el.setAttribute(attr, out);
    rec.out = out;
  }
  var titleSrc = null, titleOut = null;
  function applyTitle() {
    var t = document.title;
    if (titleOut !== t) { titleSrc = t; titleOut = t; }
    var out = lang === 'ja' ? titleSrc : tr(titleSrc);
    if (out && out !== t) { document.title = out; titleOut = out; }
  }
  function applyAll() {
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        var tag = p.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [], n;
    while ((n = walker.nextNode())) nodes.push(n);
    for (var i = 0; i < nodes.length; i++) applyNode(nodes[i]);
    var els = document.querySelectorAll('[placeholder], [aria-label]');
    for (var j = 0; j < els.length; j++) { applyAttr(els[j], 'placeholder'); applyAttr(els[j], 'aria-label'); }
    applyTitle();
    document.documentElement.setAttribute('lang', lang === 'ja' ? 'ja' : lang);
    var sels = document.querySelectorAll('.lang-select');
    for (var k = 0; k < sels.length; k++) sels[k].value = lang;
  }
  var timer = null;
  function schedule() {
    if (timer) return;
    timer = setTimeout(function () { timer = null; applyAll(); }, 60);
  }
  function setLang(next) {
    lang = next;
    try { localStorage.setItem('uv_lang', next); } catch (e) {}
    applyAll();
  }
  function buildSwitcher() {
    var style = document.createElement('style');
    style.textContent = '.lang-select{background:#17171f;color:#e8e8ef;border:1px solid #33333f;border-radius:8px;padding:4px 6px;font-size:12px;max-width:108px}' +
      '.age-lang-row{display:flex;justify-content:flex-end;margin-bottom:10px}.header-lang{margin-left:10px;display:flex;align-items:center}';
    document.head.appendChild(style);
    var opts = [['ja', '日本語'], ['en', 'English'], ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'], ['ko', '한국어']];
    function make(cls) {
      var wrap = document.createElement('div');
      wrap.className = cls;
      var sel = document.createElement('select');
      sel.className = 'lang-select';
      sel.setAttribute('aria-label', 'Language');
      for (var i = 0; i < opts.length; i++) {
        var o = document.createElement('option');
        o.value = opts[i][0]; o.textContent = opts[i][1];
        sel.appendChild(o);
      }
      sel.value = lang;
      sel.addEventListener('change', function () { setLang(sel.value); });
      wrap.appendChild(sel);
      return wrap;
    }
    var header = document.querySelector('.site-header');
    if (header) header.appendChild(make('header-lang'));
    var card = document.querySelector('.age-card');
    if (card) card.insertBefore(make('age-lang-row'), card.firstChild);
  }
  function init() {
    buildSwitcher();
    applyAll();
    try {
      fetch('data/title-i18n.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (j) {
        TITLE_D = j || {};
        applyAll();
      }).catch(function () {});
    } catch (e) {}
    var obs = new MutationObserver(schedule);
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'aria-label'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
