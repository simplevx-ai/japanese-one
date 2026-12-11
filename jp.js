// 일본어 도우미 — 후리가나 풀기, 가타카나→히라가나, 따라 말하기 채점.
// 화면 없이도 돌아가게 만들어 시험 스크립트(tools/test.cjs)에서도 같은 코드를 쓴다.
(function (G) {
  // '[二人|ふたり]です。' → [{ s: '二人', r: 'ふたり' }, { s: 'です。' }]
  function parseRuby(src) {
    const segs = []; const re = /\[([^\]|]+)\|([^\]]+)\]|([^[]+)/g; let m;
    while ((m = re.exec(String(src)))) segs.push(m[3] != null ? { s: m[3] } : { s: m[1], r: m[2] });
    return segs;
  }
  const surface = (src) => parseRuby(src).map((x) => x.s).join('');
  const reading = (src) => parseRuby(src).map((x) => x.r || x.s).join('');
  const toHira = (t) => String(t).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  // 비교용: 전각→반각, 가타카나→히라가나, 문장부호·띄어쓰기·장음(ー) 빼기
  const normJ = (t) => toHira(String(t).normalize('NFKC')).toLowerCase().replace(/[\s、。，．,.!?！？・「」『』（）()〜~ー…'"-]/g, '');

  // 소리 내어 읽을 글: 읽기가 여러 가지인 한자는 히라가나로 바꿔 기계가 잘못 읽지 않게 한다
  const AMBIG = new Set(['何', '何駅', '一日', '今日', '明日', '生', '辛', '他', '二', '降', '入', '止']);
  const ttsText = (src) => parseRuby(src).map((x) => (x.r && AMBIG.has(x.s) ? x.r : x.s)).join('');

  // 음성 인식 결과에 자주 나오는 다른 표기(한자·숫자) → 가나
  const VARIANTS = [
    ['Wi-Fi', 'ワイファイ'], ['WiFi', 'ワイファイ'], ['wifi', 'ワイファイ'], ['今日は', 'こんにちは'], ['今晩は', 'こんばんは'],
    ['有難う', 'ありがとう'], ['有り難う', 'ありがとう'], ['御座います', 'ございます'], ['下さい', 'ください'], ['宜しく', 'よろしく'],
    ['頂きます', 'いただきます'], ['御馳走様', 'ごちそうさま'], ['ご馳走様', 'ごちそうさま'], ['ご馳走さま', 'ごちそうさま'],
    ['美味しい', 'おいしい'], ['分かりました', 'わかりました'], ['分かりません', 'わかりません'], ['分かります', 'わかります'],
    ['綺麗', 'きれい'], ['凄い', 'すごい'], ['嬉しい', 'うれしい'], ['一寸', 'ちょっと'], ['怪我', 'けが'], ['幾ら', 'いくら'],
    ['何処', 'どこ'], ['此処', 'ここ'], ['真っ直ぐ', 'まっすぐ'], ['真っすぐ', 'まっすぐ'], ['良かった', 'よかった'], ['良い', 'いい'],
    ['御願い', 'おねがい'], ['お勧め', 'おすすめ'], ['お薦め', 'おすすめ'], ['お奨め', 'おすすめ'], ['初めまして', 'はじめまして'],
    ['済みません', 'すみません'], ['要りません', 'いりません'], ['掛かります', 'かかります'], ['どの位', 'どのくらい'],
    ['点きません', 'つきません'], ['無くしました', 'なくしました'], ['失くしました', 'なくしました'], ['又', 'また'],
    ['1つ', 'ひとつ'], ['2つ', 'ふたつ'], ['3つ', 'みっつ'], ['1人', 'ひとり'], ['2人', 'ふたり'], ['1枚', 'いちまい'], ['1泊', 'いっぱく'],
    ['1日', 'いちにち'], ['1番', 'いちばん'], ['1度', 'いちど'], ['1回', 'いっかい'],
  ];

  // 화면 표시 단위: 한자 덩어리는 한 칸, 가나는 글자마다 한 칸. a=읽기에서 시작 위치, n=읽기 글자 수
  function units(src) {
    const out = []; let pos = 0;
    parseRuby(src).forEach((seg) => {
      if (seg.r) { const k = normJ(seg.r).length; out.push({ s: seg.s, r: seg.r, a: pos, n: k }); pos += k; }
      else Array.from(seg.s).forEach((ch) => { const k = normJ(ch).length; out.push({ s: ch, a: pos, n: k }); pos += k; });
    });
    return out;
  }

  // 가장 긴 공통 부분열(LCS)로 목표 글자 중 맞힌 글자를 표시
  function lcsFlags(a, b) {
    const n = a.length, m = b.length, dp = [];
    for (let i = 0; i <= n; i++) dp.push(new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const f = new Array(n).fill(false); let i = 0, j = 0;
    while (i < n && j < m) { if (a[i] === b[j]) { f[i] = true; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
    return f;
  }

  // 들린 말(한자가 섞여 나옴)을 이 문장의 읽기에 맞춰 가나로 바꾼다. dict = 다른 문장들의 [한자, 읽기]
  function kanaize(src, said, dict) {
    const target = normJ(reading(src));
    const own = parseRuby(src).filter((x) => x.r).map((x) => [x.s, x.r]);
    const more = VARIANTS.concat(dict || []).filter(([, r]) => target.includes(normJ(r)));
    let t = String(said).normalize('NFKC');
    const apply = (pairs) => pairs.slice().sort((p, q) => q[0].length - p[0].length).forEach(([s, r]) => { if (s && t.includes(s)) t = t.split(s).join(r); });
    apply(own); apply(more);
    return normJ(t);
  }

  // 채점: 한자로 들리든 가나로 들리든 읽기(가나)로 비교. pct 0~100, marks = 칸마다 맞음(true)/틀림(false)/문장부호(null)
  function scoreSpeech(src, said, dict) {
    const target = normJ(reading(src));
    const got = kanaize(src, said, dict);
    const f = lcsFlags(target, got);
    const hit = f.filter(Boolean).length;
    const marks = units(src).map((u) => {
      if (!u.n) return Object.assign({ ok: null }, u);
      let k = 0; for (let i = u.a; i < u.a + u.n; i++) if (f[i]) k++;
      return Object.assign({ ok: k / u.n >= 0.5 }, u);
    });
    return { pct: target.length ? Math.round((hit / target.length) * 100) : 0, marks, heard: got };
  }

  // '駅(えき)=역 · どこ=어디' → [{ w: '駅', r: 'えき', m: '역' }, ...]
  function parseWords(t) {
    return String(t || '').split(/\s+·\s+/).map((x) => x.trim()).filter(Boolean).map((x) => {
      const m = x.match(/^(.+?)(?:\((.+?)\))?=(.+)$/);
      return m ? { w: m[1].trim(), r: m[2] || '', m: m[3].trim() } : { w: x, r: '', m: '' };
    });
  }

  G.JP = { parseRuby, surface, reading, toHira, normJ, ttsText, units, lcsFlags, kanaize, scoreSpeech, parseWords, VARIANTS };
})(typeof window !== 'undefined' ? window : globalThis);
