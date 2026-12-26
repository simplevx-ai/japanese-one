// 하루 일본어 한 문장 — 하루에 새 문장 하나, 듣기·따라 말하기·퀴즈. 기록은 이 폰(localStorage)에만 저장.
const APP_VERSION = '1.0.3';
const KEY = 'jp1-state';
const N = SENTENCES.length;
const $ = (s, r = document) => r.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// 문장 자료 풀기: [후리가나 표시 글, 한글 발음, 뜻, 언제 쓰나, 분류, 단어, 반말]
const ITEMS = SENTENCES.map(([src, pron, ko, when, cat, words, casual]) => ({
  src, pron, ko, when, cat, casual: !!casual,
  ja: JP.surface(src), kana: JP.reading(src), words: JP.parseWords(words),
}));
// 따라 말하기 채점용 [한자, 읽기] 사전(모든 문장에서)
const DICT = []; const seenK = new Set();
ITEMS.forEach((it) => JP.parseRuby(it.src).forEach((x) => { if (x.r && !seenK.has(x.s)) { seenK.add(x.s); DICT.push([x.s, x.r]); } }));

function dayStr(d = new Date()) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function load() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { s = {}; }
  return Object.assign({ seen: [], lastDay: '', cur: -1, done: {}, stars: [], wrong: {}, voice: '', rate: 0.85, hide: false }, s);
}
let S = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 저장 공간이 꽉 차도 화면은 계속 동작 */ } };

// 날이 바뀌면 새 문장 하나를 연다(빠진 날은 쌓이지 않음)
function ensureToday() {
  const t = dayStr();
  if (S.lastDay !== t) { S.seen.push(S.seen.length % N); S.lastDay = t; S.cur = S.seen.length - 1; save(); }
  if (S.cur < 0 || S.cur >= S.seen.length) S.cur = S.seen.length - 1;
}
function oneMore() { S.seen.push(S.seen.length % N); S.cur = S.seen.length - 1; save(); render(); }
const learned = () => [...new Set(S.seen)];

function streak() {
  let n = 0; const d = new Date();
  if (!S.done[dayStr(d)]) d.setDate(d.getDate() - 1); // 오늘 아직이면 어제부터 셈
  while (S.done[dayStr(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// ── 소리(일본어 목소리) ──
let voices = [];
function loadVoices() { voices = (window.speechSynthesis ? speechSynthesis.getVoices() : []).filter((v) => /^ja([-_]|$)/i.test(v.lang)); }
if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = () => { loadVoices(); if (tab === 'set') render(); }; }
function chooseVoice() {
  if (!voices.length) return null;
  return voices.find((v) => v.name === S.voice) || voices.find((v) => /google/i.test(v.name)) || voices[0];
}
// 목소리 목록이 늦게 잡히는 폰이 있어 잠깐 기다린다(안 기다리면 한국어 목소리로 읽힘)
function waitVoices(ms = 1500) {
  if (voices.length || !window.speechSynthesis) return Promise.resolve();
  const t0 = Date.now();
  return new Promise((res) => { const tick = () => { loadVoices(); if (voices.length || Date.now() - t0 > ms) res(); else setTimeout(tick, 100); }; tick(); });
}
let voiceWarned = false;
const NO_VOICE = '이 기기에 일본어 목소리가 없어요. 폰 설정 → 텍스트 음성 변환(TTS)에서 일본어를 설치해 주세요';
let sayNo = 0;
async function speak(text, rate, times = 1, el) {
  if (!window.speechSynthesis) { toast('이 브라우저는 소리 읽기를 지원하지 않아요'); return; }
  const no = ++sayNo;
  speechSynthesis.cancel();
  await waitVoices();
  if (no !== sayNo) return; // 기다리는 사이 다시 누르거나 화면을 옮김
  if (!voices.length && !voiceWarned) { voiceWarned = true; toast(NO_VOICE); }
  const v = chooseVoice();
  for (let i = 0; i < times; i++) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = v ? v.lang.replace('_', '-') : 'ja-JP'; if (v) u.voice = v; u.rate = rate || S.rate;
    if (el) { u.onstart = () => el.classList.add('now'); u.onend = u.onerror = () => { if (i === times - 1) el.classList.remove('now'); }; }
    speechSynthesis.speak(u);
  }
}
const sayIdx = (idx, rate, times, el) => speak(JP.ttsText(ITEMS[idx].src), rate, times, el);

// ── 후리가나 ──
const rubyHTML = (src) => JP.parseRuby(src).map((x) => (x.r ? `<ruby>${esc(x.s)}<rt>${esc(x.r)}</rt></ruby>` : esc(x.s))).join('');
const jaOpt = (idx) => `<span class="jp" lang="ja">${esc(ITEMS[idx].ja)}</span><span class="kana" lang="ja">${esc(ITEMS[idx].kana)}</span>`;

// 마이크는 하나만: 다시 누르거나 화면을 옮기면 앞 녹음을 멈추고, 앞 녹음의 늦은 결과는 버린다
let micNo = 0, micStop = null;
function micOff() { micNo++; const f = micStop; micStop = null; if (f) try { f(); } catch (e) { /* 이미 끝남 */ } return micNo; }
// ── 따라 말하기(크롬) ──
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function listen(idx, out) {
  if (!SR) { out.innerHTML = '<div class="note">이 브라우저는 따라 말하기를 지원하지 않아요. 폰 <b>크롬</b>에서 열어 주세요.</div>'; return; }
  const it = ITEMS[idx];
  const no = micOff(), rec = new SR(); micStop = () => rec.abort();
  rec.lang = 'ja-JP'; rec.interimResults = false; rec.maxAlternatives = 3;
  out.innerHTML = '<div class="listening">🎤 듣고 있어요… 일본어 문장을 소리 내어 읽어 주세요</div>';
  let got = false;
  rec.onresult = (e) => {
    if (no !== micNo) return;
    got = true;
    let best = null;
    Array.from(e.results[0]).forEach((a) => { const r = JP.scoreSpeech(it.src, a.transcript, DICT); if (!best || r.pct > best.pct) best = Object.assign(r, { said: a.transcript }); });
    const marks = best.marks.map((u) => {
      const cls = u.ok === null ? '' : u.ok ? 'ok' : 'miss';
      return u.r ? `<ruby class="${cls}">${esc(u.s)}<rt>${esc(u.r)}</rt></ruby>` : `<span class="${cls}">${esc(u.s)}</span>`;
    }).join('');
    const msg = best.pct >= 90 ? '🎉 아주 좋아요!' : best.pct >= 60 ? '👍 거의 맞았어요. 빨간 글자만 다시!' : '🙂 한 번 더 해 볼까요? 천천히 듣고 따라 해 보세요.';
    out.innerHTML = `<div class="said"><div class="score">${best.pct}점</div><div>${msg}</div><div class="marks" lang="ja">${marks}</div><div class="muted">들린 말: “<span lang="ja">${esc(best.said)}</span>”</div><div class="muted small">한자로 들려도 읽는 소리(가나)로 맞춰 봐요.</div></div>`;
  };
  rec.onerror = (e) => { if (no !== micNo) return; got = true; out.innerHTML = `<div class="note">${e.error === 'not-allowed' ? '마이크 사용을 허용해 주세요 (주소창 왼쪽 자물쇠 → 마이크).' : e.error === 'no-speech' ? '소리가 들리지 않았어요. 다시 눌러 말해 주세요.' : e.error === 'language-not-supported' ? '이 폰에서 일본어 듣기를 지원하지 않아요.' : e.error === 'audio-capture' ? '마이크를 찾지 못했어요.' : '듣지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.'}</div>`; };
  rec.onend = () => { if (!got && no === micNo) out.innerHTML = '<div class="note">소리가 들리지 않았어요. 다시 눌러 말해 주세요.</div>'; };
  try { rec.start(); } catch (e) { out.innerHTML = '<div class="note">마이크를 열지 못했어요.</div>'; }
}

let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 3200); }

// ── 화면 ──
let tab = 'today';
const view = () => $('#view');

function renderToday() {
  ensureToday();
  const idx = S.seen[S.cur];
  const it = ITEMS[idx];
  const t = dayStr();
  const isLatest = S.cur === S.seen.length - 1;
  const star = S.stars.includes(idx);
  const wl = it.words.map((w, i) => `<li><button class="wbtn" data-w="${i}" aria-label="듣기"><b lang="ja">${esc(w.w)}</b>${w.r ? ` <span class="kana" lang="ja">${esc(w.r)}</span>` : ''} <span class="wm">= ${esc(w.m)}</span> <span class="spk">🔊</span></button></li>`).join('');
  view().innerHTML = `
    <div class="stats"><span>🔥 연속 <b>${streak()}</b>일</span><span>📚 배운 문장 <b>${learned().length}</b>개</span></div>
    <div class="card sentence ${S.hide ? 'hide' : ''}">
      <div class="row between"><span><span class="badge c-${it.cat}">${esc(CATS[it.cat])}</span>${it.casual ? ' <span class="badge casual">반말</span>' : ''}</span>
        <span class="muted small">${S.cur + 1}번째 문장${isLatest && S.lastDay === t ? ' · 오늘' : ''}</span></div>
      <div class="ja" id="jaLine" lang="ja">${rubyHTML(it.src)}</div>
      <div class="cover">
        <div class="kana" lang="ja">${esc(it.kana)}</div>
        <div class="pron">🗣 ${esc(it.pron)}</div>
        <div class="ko">${esc(it.ko)}</div>
      </div>
      ${S.hide ? '<div class="hidden-note">읽는 법과 뜻을 가렸어요. 떠올려 본 뒤 👀 버튼을 누르세요</div>' : ''}
      <button class="btn small hidebtn" data-act="hide">${S.hide ? '👀 읽는 법·뜻 보기' : '🙈 읽는 법·뜻 가리고 연습'}</button>
      <div class="when">💡 ${esc(it.when)}</div>
      <div class="btns3">
        <button class="btn primary" data-act="say">🔊 듣기</button>
        <button class="btn" data-act="slow">🐢 천천히</button>
        <button class="btn" data-act="three">🔁 3번</button>
      </div>
      <button class="btn mic block" data-act="mic">🎤 따라 말하기 <small>(점수 보기)</small></button>
      <div id="micOut"></div>
      ${wl ? `<div class="words"><div class="wt">단어 <span class="muted small">눌러서 듣기</span></div><ul>${wl}</ul></div>` : ''}
      <div class="row between nav">
        <button class="btn ghost" data-act="prev" ${S.cur <= 0 ? 'disabled' : ''}>◀ 이전</button>
        <button class="btn ghost star ${star ? 'on' : ''}" data-act="star">${star ? '⭐ 즐겨찾기됨' : '☆ 즐겨찾기'}</button>
        <button class="btn ghost" data-act="next" ${isLatest ? 'disabled' : ''}>다음 ▶</button>
      </div>
    </div>
    ${S.done[t]
      ? `<div class="card done">✅ 오늘 공부 완료! 내일 새 문장이 열려요.<button class="btn block" data-act="more" style="margin-top:10px">➕ 한 문장 더 배우기</button></div>`
      : `<button class="btn big ink block" data-act="finish">✅ 오늘 공부 완료</button>
         <div class="muted small center">듣기 → 따라 말하기 → 퀴즈까지 하면 더 오래 기억나요</div>`}
    <div class="muted small center" style="margin-top:8px">한글 발음은 비슷하게 적은 것이에요. '-'는 길게 소리 내요. 🔊 듣기로 진짜 소리를 확인하세요.</div>
  `;
  const line = $('#jaLine');
  const act = (a) => {
    if (a === 'say') sayIdx(idx, null, 1, line);
    else if (a === 'slow') sayIdx(idx, 0.6, 1, line);
    else if (a === 'three') sayIdx(idx, null, 3, line);
    else if (a === 'mic') { if (window.speechSynthesis) { sayNo++; speechSynthesis.cancel(); } listen(idx, $('#micOut')); }
    else if (a === 'hide') { S.hide = !S.hide; save(); render(); }
    else if (a === 'prev') { S.cur--; save(); render(); }
    else if (a === 'next') { S.cur++; save(); render(); }
    else if (a === 'star') { S.stars = star ? S.stars.filter((x) => x !== idx) : S.stars.concat(idx); save(); render(); }
    else if (a === 'finish') { S.done[t] = true; save(); toast('🔥 연속 ' + streak() + '일째! 잘하셨어요'); render(); }
    else if (a === 'more') { oneMore(); toast('새 문장을 열었어요'); }
  };
  view().querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => act(b.dataset.act)));
  view().querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => { const w = it.words[+b.dataset.w]; speak(w.r || w.w, 0.8, 1, b); }));
}

// ── 퀴즈 ──
let Q = null;
// 빈칸에 쓸 단어: 문장 안에 그대로 나오는 단어만
const blanks = (idx) => ITEMS[idx].words.filter((w) => w.w && ITEMS[idx].ja.includes(w.w));

function makeQuestion(idx) {
  const it = ITEMS[idx];
  const others = shuffle([...Array(N).keys()].filter((i) => i !== idx && ITEMS[i].ja !== it.ja && ITEMS[i].ko !== it.ko));
  const types = ['ko', 'ja', 'blank'];
  if (window.speechSynthesis && voices.length) types.push('listen');
  let type = pick(types);
  const kw = blanks(idx);
  if (type === 'blank' && !kw.length) type = 'ko';
  if (type === 'blank') {
    const ans = pick(kw).w;
    const pool = shuffle([...new Set(others.flatMap((i) => blanks(i).map((w) => w.w)))].filter((w) => w !== ans && !it.ja.includes(w) && !ans.includes(w) && !w.includes(ans))).slice(0, 3);
    const k = it.ja.indexOf(ans);
    return { idx, type, ask: it.ja.slice(0, k) + '＿＿＿' + it.ja.slice(k + ans.length), sub: it.ko, answer: ans, opts: shuffle([ans, ...pool]) };
  }
  const three = others.slice(0, 3);
  if (type === 'ko') return { idx, type, ask: it.ja, answer: it.ko, opts: shuffle([it.ko, ...three.map((i) => ITEMS[i].ko)]) };
  // ja(뜻 보고 일본어 고르기)·listen(듣고 고르기): 보기는 문장 번호
  return { idx, type, ask: type === 'ja' ? it.ko : '', answer: idx, opts: shuffle([idx, ...three]) };
}

function startQuiz(mode) {
  const pool = mode === 'wrong' ? Object.keys(S.wrong).filter((k) => S.wrong[k] > 0).map(Number) : learned();
  if (!pool.length) { toast(mode === 'wrong' ? '틀린 문장이 없어요 👍' : '먼저 오늘 문장을 배워 주세요'); return; }
  const list = shuffle(pool);
  while (list.length < 5 && mode !== 'wrong') list.push(pick(pool));
  Q = { mode, list: list.slice(0, 5), i: 0, right: 0, answered: false, cur: null };
  Q.cur = makeQuestion(Q.list[0]);
  renderQuiz();
}

function renderQuiz() {
  if (!Q) {
    const wrongN = Object.values(S.wrong).filter((v) => v > 0).length;
    view().innerHTML = `
      <div class="card"><h2>🧩 퀴즈</h2>
        <p class="muted">지금까지 배운 문장에서 5문제를 냅니다. 뜻 고르기 · 일본어 고르기 · 듣고 고르기 · 빈칸 채우기가 섞여 나와요.</p>
        <button class="btn primary big block" data-q="all">퀴즈 시작 (배운 문장 ${learned().length}개)</button>
        <button class="btn block" data-q="wrong" style="margin-top:10px" ${wrongN ? '' : 'disabled'}>❌ 틀린 문장만 다시 (${wrongN}개)</button>
      </div>`;
    view().querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => startQuiz(b.dataset.q)));
    return;
  }
  if (Q.i >= Q.list.length) {
    const n = Q.list.length;
    view().innerHTML = `
      <div class="card center"><h2>퀴즈 끝!</h2>
        <div class="bigscore">${Q.right} / ${n}</div>
        <p>${Q.right === n ? '🎉 모두 맞았어요!' : Q.right >= n / 2 ? '👍 잘했어요. 틀린 문장은 따로 모아 두었어요.' : '🙂 틀린 문장은 따로 모아 두었어요. 다시 해 봐요!'}</p>
        <button class="btn primary block" data-q="again">한 번 더</button>
        <button class="btn block" data-q="home" style="margin-top:10px">퀴즈 처음으로</button>
      </div>`;
    view().querySelector('[data-q=again]').onclick = () => startQuiz(Q.mode);
    view().querySelector('[data-q=home]').onclick = () => { Q = null; renderQuiz(); };
    return;
  }
  const q = Q.cur;
  const title = { ko: '이 문장의 뜻은?', ja: '일본어로 맞는 문장은?', blank: '빈칸에 들어갈 말은?', listen: '들리는 문장을 고르세요' }[q.type];
  const optHTML = (o) => (q.type === 'ja' || q.type === 'listen' ? jaOpt(o) : q.type === 'blank' ? `<span class="jp" lang="ja">${esc(o)}</span>` : esc(o));
  view().innerHTML = `
    <div class="card">
      <div class="row between"><b>${Q.i + 1} / ${Q.list.length}</b><span class="muted small">맞힌 문제 ${Q.right}</span></div>
      <div class="qtitle">${title}</div>
      ${q.type === 'listen' ? `<button class="btn primary big block" id="play">🔊 다시 듣기</button>`
        : q.type === 'ko' ? `<div class="qask jp" lang="ja">${rubyHTML(ITEMS[q.idx].src)}</div>`
        : `<div class="qask ${q.type === 'blank' ? 'jp' : ''}" ${q.type === 'blank' ? 'lang="ja"' : ''}>${esc(q.ask)}</div>`}
      ${q.type === 'blank' ? `<div class="muted">뜻: ${esc(q.sub)}</div>` : ''}
      <div class="opts">${q.opts.map((o, i) => `<button class="opt ${q.type === 'ko' ? '' : 'jpopt'}" data-i="${i}">${optHTML(o)}</button>`).join('')}</div>
      <div id="qres"></div>
    </div>`;
  if (q.type === 'listen') { $('#play').onclick = () => sayIdx(q.idx); setTimeout(() => sayIdx(q.idx), 250); }
  view().querySelectorAll('.opt').forEach((b) => (b.onclick = () => answer(b)));
}

function answer(btn) {
  if (Q.answered) return;
  Q.answered = true;
  const q = Q.cur;
  const ok = q.opts[+btn.dataset.i] === q.answer;
  view().querySelectorAll('.opt').forEach((b) => { b.disabled = true; if (q.opts[+b.dataset.i] === q.answer) b.classList.add('right'); });
  if (!ok) btn.classList.add('wrong');
  if (ok) { Q.right++; if (S.wrong[q.idx]) S.wrong[q.idx]--; } else S.wrong[q.idx] = (S.wrong[q.idx] || 0) + 1;
  save();
  const it = ITEMS[q.idx];
  $('#qres').innerHTML = `<div class="qfeed ${ok ? 'good' : 'bad'}">${ok ? '⭕ 정답!' : '❌ 아쉬워요'}</div>
    <div class="answerbox"><div class="small-jp" lang="ja">${rubyHTML(it.src)}</div><div class="pron small">🗣 ${esc(it.pron)}</div><div>${esc(it.ko)}</div></div>
    <div class="row gap"><button class="btn" id="hear">🔊 듣기</button><button class="btn primary grow" id="nextq">${Q.i + 1 < Q.list.length ? '다음 문제 ▶' : '결과 보기'}</button></div>`;
  $('#hear').onclick = () => sayIdx(q.idx);
  $('#nextq').onclick = () => { Q.i++; Q.answered = false; if (Q.i < Q.list.length) Q.cur = makeQuestion(Q.list[Q.i]); renderQuiz(); };
}

// ── 문장 목록 ──
let listFilter = 'all', listSearch = '';
function renderList() {
  let items = learned().reverse();
  if (listFilter === 'star') items = items.filter((i) => S.stars.includes(i));
  if (listFilter === 'wrong') items = items.filter((i) => S.wrong[i] > 0);
  const q = listSearch.trim().toLowerCase();
  if (q) { const qk = JP.normJ(q); items = items.filter((i) => { const it = ITEMS[i]; return (it.ja + ' ' + it.ko + ' ' + it.pron).toLowerCase().includes(q) || (qk && JP.normJ(it.kana).includes(qk)); }); }
  view().innerHTML = `
    <div class="card">
      <div class="seg">${[['all', '전체'], ['star', '⭐ 즐겨찾기'], ['wrong', '❌ 틀린 것']].map(([k, l]) => `<button class="${listFilter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
      <input id="srch" class="input" placeholder="일본어·한글 뜻·발음으로 찾기" value="${esc(listSearch)}">
    </div>
    ${items.length ? items.map((i) => { const it = ITEMS[i]; return `
      <div class="item"><div class="grow"><div class="small-jp" lang="ja">${rubyHTML(it.src)}</div><div class="muted">${esc(it.ko)} <span class="badge c-${it.cat} tiny">${esc(CATS[it.cat])}</span></div></div>
        <button class="icon" data-say="${i}" aria-label="듣기">🔊</button>
        <button class="icon" data-star="${i}" aria-label="즐겨찾기">${S.stars.includes(i) ? '⭐' : '☆'}</button></div>`; }).join('')
      : '<div class="card muted center">아직 해당하는 문장이 없어요</div>'}
    <div class="muted small center">전체 문장 ${N}개 중 ${learned().length}개를 배웠어요</div>`;
  view().querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { listFilter = b.dataset.f; renderList(); }));
  const s = $('#srch');
  s.oninput = () => { listSearch = s.value; const pos = s.selectionStart; renderList(); const n = $('#srch'); n.focus(); n.setSelectionRange(pos, pos); };
  view().querySelectorAll('[data-say]').forEach((b) => (b.onclick = () => sayIdx(+b.dataset.say)));
  view().querySelectorAll('[data-star]').forEach((b) => (b.onclick = () => { const i = +b.dataset.star; S.stars = S.stars.includes(i) ? S.stars.filter((x) => x !== i) : S.stars.concat(i); save(); renderList(); }));
}

// ── 설정 ──
function renderSet() {
  const cur = chooseVoice();
  const days = Object.keys(S.done).length;
  view().innerHTML = `
    <div class="card"><h2>🔊 일본어 목소리</h2>
      ${voices.length ? `<select id="voice" class="input">${voices.map((v) => `<option ${cur && v.name === cur.name ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>`
        : `<div class="note">${esc(NO_VOICE)}. 그래도 🔊 버튼을 누르면 폰이 일본어로 읽어 보려고 해요.</div>`}
      <label class="lbl">빠르기 <b id="rv">${S.rate.toFixed(2)}</b></label>
      <input id="rate" type="range" min="0.5" max="1.2" step="0.05" value="${S.rate}">
      <button class="btn block" id="test">🔊 들어 보기</button>
      <div class="muted small" style="margin-top:8px">🎤 따라 말하기: ${SR ? '이 브라우저에서 됩니다 (인터넷 필요)' : '이 브라우저는 안 돼요 (폰 크롬에서 됩니다)'}</div>
    </div>
    <div class="card"><h2>👁 읽는 법 가리기</h2>
      <label class="check"><input type="checkbox" id="hide" ${S.hide ? 'checked' : ''}> 후리가나·히라가나·한글 발음·뜻을 가리고 연습하기</label>
    </div>
    <div class="card"><h2>📈 내 기록</h2>
      <div class="kv"><span>배운 문장</span><b>${learned().length}개 / ${N}개</b></div>
      <div class="kv"><span>공부한 날</span><b>${days}일</b></div>
      <div class="kv"><span>연속 공부</span><b>${streak()}일</b></div>
      <div class="kv"><span>틀린 문장</span><b>${Object.values(S.wrong).filter((v) => v > 0).length}개</b></div>
      <button class="btn danger block" id="reset" style="margin-top:10px">기록 모두 지우기</button>
    </div>
    <div class="card"><h2>앱 정보</h2>
      <div class="muted">하루 일본어 한 문장 v${APP_VERSION}<br>여행·식당·쇼핑·병원에서 바로 쓰는 문장 ${N}개<br>기록은 이 폰에만 저장됩니다.<br>폰 홈 화면에 추가: 크롬 ⋮ → '홈 화면에 추가' 또는 '앱 설치'</div>
      ${window.updButton ? updButton(APP_VERSION) : ''}
    </div>`;
  const vs = $('#voice'); if (vs) vs.onchange = () => { S.voice = vs.value; save(); speak('こんにちは。'); };
  const r = $('#rate'); r.oninput = () => { S.rate = +r.value; $('#rv').textContent = S.rate.toFixed(2); save(); };
  $('#test').onclick = () => speak('はじめまして。よろしくお願いします。');
  $('#hide').onchange = (e) => { S.hide = e.target.checked; save(); };
  $('#reset').onclick = () => { if (confirm('배운 문장·연속 기록·즐겨찾기·틀린 문장을 모두 지울까요? 되돌릴 수 없어요.')) { localStorage.removeItem(KEY); S = load(); Q = null; ensureToday(); toast('기록을 지웠어요'); render(); } };
}

function render() {
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  if (window.speechSynthesis && tab !== 'quiz') { sayNo++; speechSynthesis.cancel(); }
  micOff();
  ({ today: renderToday, quiz: renderQuiz, list: renderList, set: renderSet })[tab]();
  window.scrollTo(0, 0);
}
document.querySelectorAll('.tabbar button').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; render(); }));
// 앱을 켜 둔 채 날짜가 바뀌면 돌아왔을 때 새 문장
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.lastDay !== dayStr() && tab === 'today') render(); });
render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
