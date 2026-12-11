// 자료·채점 검사: node tools/test.cjs  (문장 수, 빠진 칸, 겹치는 문장, 후리가나, 단어, 따라 말하기 채점)
// 실패가 하나라도 있으면 종료 코드 1. --list 를 붙이면 문장 전체(한자·읽기)를 출력한다.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { window: {}, console };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'data.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'jp.js'), 'utf8').replace("typeof window !== 'undefined' ? window : globalThis", 'window'), ctx);
const { SENTENCES, CATS, JP } = ctx.window;

const fails = []; const fail = (i, m) => fails.push(`#${i + 1} ${m}`);
const KANJI = /[㐀-鿿豈-﫿々]/;
const KANA_OK = /^[ぁ-ゖァ-ヺーー、。？！]+$/;

if (SENTENCES.length < 110) fails.push(`문장 수 ${SENTENCES.length}개 (110개 이상 필요)`);
const seenJa = new Map(), seenKo = new Map();
const dict = [];
SENTENCES.forEach((it) => JP.parseRuby(it[0]).forEach((x) => { if (x.r) dict.push([x.s, x.r]); }));

SENTENCES.forEach((it, i) => {
  if (!Array.isArray(it) || (it.length !== 6 && it.length !== 7)) return fail(i, '칸 수가 6~7개가 아님');
  const [src, pron, ko, when, cat, words, casual] = it;
  [src, pron, ko, when, cat, words].forEach((v, k) => { if (typeof v !== 'string' || !v.trim()) fail(i, `${k}번째 칸이 비었음`); });
  if (it.length === 7 && casual !== 1) fail(i, '7번째 칸은 1(반말)만');
  if (!CATS[cat]) fail(i, `분류 없음: ${cat}`);
  const segs = JP.parseRuby(src);
  if (segs.map((x) => (x.r ? `[${x.s}|${x.r}]` : x.s)).join('') !== src) fail(i, '후리가나 표기가 깨짐');
  segs.forEach((x) => {
    if (/[[\]|]/.test(x.s)) fail(i, `괄호가 남음: ${x.s}`);
    if (x.r && !KANJI.test(x.s)) fail(i, `한자 없는 곳에 후리가나: ${x.s}`);
    if (x.r && !KANA_OK.test(x.r)) fail(i, `읽기에 가나가 아닌 글자: ${x.r}`);
    if (!x.r && KANJI.test(x.s)) fail(i, `읽기 없는 한자: ${x.s}`);
  });
  const ja = JP.surface(src), kana = JP.reading(src);
  if (!KANA_OK.test(kana)) fail(i, `전체 읽기가 가나만이 아님: ${kana}`);
  if (!/[。？！]$/.test(ja)) fail(i, `문장 끝 부호 없음: ${ja}`);
  if (!/^[가-힣\s\-,!?.]+$/.test(pron)) fail(i, `한글 발음에 다른 글자: ${pron}`);
  if (seenJa.has(ja)) fail(i, `겹치는 문장: ${ja} (#${seenJa.get(ja) + 1})`); else seenJa.set(ja, i);
  if (seenKo.has(ko)) fail(i, `겹치는 뜻: ${ko} (#${seenKo.get(ko) + 1})`); else seenKo.set(ko, i);
  const ws = JP.parseWords(words);
  if (!ws.length || ws.length > 3) fail(i, `단어 수 ${ws.length}개 (1~3개)`);
  if (ws.length !== (words.match(/ · /g) || []).length + 1) fail(i, '단어 나누기가 맞지 않음');
  ws.forEach((w) => {
    if (!w.m || /=/.test(w.m)) fail(i, `단어 뜻 이상: ${w.w}=${w.m}`);
    if (!ja.includes(w.w)) fail(i, `단어가 문장에 없음: ${w.w}`);
    if (KANJI.test(w.w) && !w.r) fail(i, `한자 단어에 읽기 없음: ${w.w}`);
    if (w.r && !KANA_OK.test(w.r)) fail(i, `단어 읽기가 가나가 아님: ${w.r}`);
    if (w.r && !JP.normJ(kana).includes(JP.normJ(w.r))) fail(i, `단어 읽기가 문장 읽기와 다름: ${w.w}(${w.r})`);
  });
  // 채점: 한자 그대로·가나만·가타카나만 말해도 100점
  const s1 = JP.scoreSpeech(src, ja, dict).pct, s2 = JP.scoreSpeech(src, kana, dict).pct;
  const s3 = JP.scoreSpeech(src, kana.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60)), dict).pct;
  if (s1 !== 100 || s2 !== 100 || s3 !== 100) fail(i, `자기 문장 채점이 100점이 아님 (한자 ${s1}, 가나 ${s2}, 가타카나 ${s3})`);
  const tts = JP.ttsText(src);
  if (!tts || /[[\]|]/.test(tts)) fail(i, `읽을 글 이상: ${tts}`);
});

// 따라 말하기 채점 예시(음성 인식이 다른 표기로 돌려줄 때)
const find = (ja) => SENTENCES.find((x) => JP.surface(x[0]) === ja)[0];
const cases = [
  ['ありがとうございます。', '有難うございます', 100],
  ['こんにちは。', '今日は', 100],
  ['わかりました。', '分かりました', 100],
  ['とてもおいしいです。', 'とても美味しいです', 100],
  ['[生|なま]ビールを[二|ふた]つください。', '生ビールを2つ下さい', 100],
  ['ワイファイのパスワードを[教|おし]えてください。', 'Wi-Fiのパスワードを教えてください', 100],
  ['[今日|きょう]は[暑|あつ]いですね。', 'きょうはあついですね', 100],
  ['この[薬|くすり]は[一日|いちにち][何回|なんかい][飲|の]みますか。', 'この薬は1日何回飲みますか', 100],
];
cases.forEach(([src, said, want]) => {
  if (!find(JP.surface(src))) return fails.push(`예시 문장이 자료에 없음: ${src}`);
  const r = JP.scoreSpeech(src, said, dict).pct;
  if (r !== want) fails.push(`채점 예시 실패: ${JP.surface(src)} ← "${said}" = ${r}점 (기대 ${want})`);
});
// 엉뚱한 말은 낮은 점수
const low = JP.scoreSpeech('[駅|えき]はどこですか。', 'ありがとうございます', dict).pct;
if (low >= 50) fails.push(`엉뚱한 말 점수가 너무 높음: ${low}`);
const part = JP.scoreSpeech('[駅|えき]はどこですか。', '駅はどこ', dict);
if (!(part.pct > 40 && part.pct < 100) || part.marks.find((u) => u.s === '駅').ok !== true || part.marks.find((u) => u.s === 'か').ok !== false) fails.push(`부분 채점 이상: ${JSON.stringify(part)}`);

const byCat = {}; SENTENCES.forEach((x) => { byCat[x[4]] = (byCat[x[4]] || 0) + 1; });
console.log(`문장 ${SENTENCES.length}개 · 분류별 ${Object.entries(byCat).map(([k, v]) => CATS[k] + ' ' + v).join(', ')} · 반말 ${SENTENCES.filter((x) => x[6] === 1).length}개`);
if (process.argv.includes('--list')) SENTENCES.forEach((x, i) => console.log(`${i + 1}\t${JP.surface(x[0])}\t${JP.reading(x[0])}\t${JP.ttsText(x[0])}\t${x[1]}\t${x[2]}`));
if (fails.length) { console.log('실패 ' + fails.length + '건'); fails.forEach((f) => console.log(' - ' + f)); process.exit(1); }
console.log('모두 통과');
