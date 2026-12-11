"use strict";
/* ==========================================================================
   train-gammon.js — אימון רשת הערכה שמכירה מארסים
   הרצה:  node tools/train-gammon.js [games] [hidden] [--resume[=file]]

   הרשת הקודמת ניבאה רק "מי ינצח". נמדד על 1,500 משחקים: 44% מהמשחקים
   נגמרים במארס (36.7%) או במארס טורקי (7.3%), ו-51% מהנקודות מגיעות
   משם — כלומר חצי מהמשחק היה מחוץ לשדה הראייה של המנוע.

   כאן יש חמישה פלטים, כולם מנקודת מבטו של מי שתורו לשחק, בניסוח
   מצטבר (כל אחד "לפחות"):
     o0 = מנצח
     o1 = מנצח במארס או יותר
     o2 = מנצח במארס טורקי
     o3 = מפסיד במארס או יותר
     o4 = מפסיד במארס טורקי

   מכאן השווי בנקודות, שהוא מה שהמשחק באמת משלם:
     E = 2·o0 + o1 + o2 − o3 − o4 − 1
   (ניצחון רגיל 1, מארס 2, מארס טורקי 3, ובסימן הפוך בהפסד.)

   התוצר נשמר כ-js/net-gammon.js.
   ========================================================================== */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const src = ["js/rules.js", "js/engine.js"]
  .map(f => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n");
const ctx = { console, Math, Float64Array, Float32Array, Int8Array, Uint8Array, Int32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const { WHITE, BLACK, initialState, generateTurns, uniqueFinalStates,
        isRace, ownCount, pipOf, winKind, evaluate, netFeatures, NET_FX } = vm.runInContext(
  `({WHITE,BLACK,initialState,generateTurns,uniqueFinalStates,isRace,ownCount,pipOf,winKind,evaluate,netFeatures,NET_FX})`, ctx);

/* רשת המשחק הנוכחית, לשמש יריב במדידה */
let BASE_NET = null;
try {
  const w = fs.readFileSync(path.join(ROOT, "js", "eval-net.js"), "utf8");
  const d = JSON.parse(w.slice(w.indexOf("{"), w.lastIndexOf("}") + 1));
  BASE_NET = { H: d.hidden, w1: Float64Array.from(d.w1), b1: Float64Array.from(d.b1),
               w2: Float64Array.from(d.w2), b2: d.b2, games: d.games };
} catch (_) {}

const roll = () => [1 + (Math.random() * 6 | 0), 1 + (Math.random() * 6 | 0)];

/* פחות מדידות וגדולות יותר. 600 משחקים נותנים ±0.12 נקודות למשחק,
   וזה הסתיר את השיפור האמיתי בריצה הקודמת; 1500 נותנים ±0.077. */
let BENCH_EVERY = 20000, BENCH_GAMES = 1500;

/* ---------------- קידוד הלוח ----------------
   זהה לרשת הקודמת: לכל נקודה שמונה יחידות, בשיטת TD-Gammon, מסודרות
   לפי מרחק מהבית של מי שתורו — ולכן אותו קידוד משרת את שני הצבעים. */
const N_IN = 24 * 8 + 4;                       // 196 — קידוד הלוח
const N_OUT = 5;

/* fx: הרשת מקבלת גם את NET_FX הקלטים המחושבים של netFeatures ב-engine.js */
function encode(s, c, x, fx) {
  x.fill(0);
  for (let i = 0; i < 24; i++) {
    const base = (pipOf(i, c) - 1) * 8;
    const mine = ownCount(s, i, c);
    const theirs = ownCount(s, i, -c);
    if (mine) {
      x[base] = 1;
      if (mine >= 2) x[base + 1] = 1;
      if (mine >= 3) x[base + 2] = 1;
      if (mine > 3) x[base + 3] = (mine - 3) / 2;
    }
    if (theirs) {
      x[base + 4] = 1;
      if (theirs >= 2) x[base + 5] = 1;
      if (theirs >= 3) x[base + 6] = 1;
      if (theirs > 3) x[base + 7] = (theirs - 3) / 2;
    }
  }
  x[192] = s.bar[c] / 2;
  x[193] = s.bar[-c] / 2;
  x[194] = s.off[c] / 15;
  x[195] = s.off[-c] / 15;
  if (fx) netFeatures(s, c, x, N_IN);
}

/* ---------------- הרשת ---------------- */
function makeNet(H, fx) {
  const r = () => (Math.random() - 0.5) * 0.2;
  const nin = fx ? N_IN + NET_FX : N_IN;
  return {
    H, nin, fx: !!fx,
    w1: Float64Array.from({ length: H * nin }, r),
    b1: new Float64Array(H),
    w2: Float64Array.from({ length: N_OUT * H }, r),
    b2: new Float64Array(N_OUT),
  };
}

function loadNet(file) {
  const txt = fs.readFileSync(file, "utf8");
  const d = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1));
  if ((d.inputs !== N_IN && d.inputs !== N_IN + NET_FX) || d.outputs !== N_OUT) throw new Error("shape mismatch");
  return { H: d.hidden, nin: d.inputs, fx: d.inputs > N_IN, w1: Float64Array.from(d.w1), b1: Float64Array.from(d.b1),
           w2: Float64Array.from(d.w2), b2: Float64Array.from(d.b2), startedAt: d.games };
}

const sigmoid = z => 1 / (1 + Math.exp(-z));

/* מעבר קדימה. השכבה החבויה משותפת לכל הפלטים, ולכן התוספת על פני
   פלט יחיד היא 4 מכפלות לכל נוירון — זניח מול יצירת המהלכים. */
function forward(net, x, nz, h, out) {
  const { H, w1, b1, w2, b2, nin } = net;
  for (let j = 0; j < H; j++) {
    let z = b1[j];
    const row = j * nin;
    for (let t = 0; t < nz.length; t++) z += w1[row + nz[t]] * x[nz[t]];
    h[j] = sigmoid(z);
  }
  for (let o = 0; o < N_OUT; o++) {
    let z = b2[o];
    const row = o * H;
    for (let j = 0; j < H; j++) z += w2[row + j] * h[j];
    out[o] = sigmoid(z);
  }
  return out;
}

function nonzeros(x, nz) {
  nz.length = 0;
  for (let k = 0; k < x.length; k++) if (x[k] !== 0) nz.push(k);
  return nz;
}

function makeEvaluator(net) {
  const x = new Float64Array(net.nin), h = new Float64Array(net.H),
        out = new Float64Array(N_OUT), nz = [];
  return (s, c) => {
    encode(s, c, x, net.fx);
    nonzeros(x, nz);
    forward(net, x, nz, h, out);
    return { p: out, x, nz, h };
  };
}

/* שווי בנקודות מנקודת מבטו של מי שתורו לשחק */
const equityOf = p => 2 * p[0] + p[1] + p[2] - p[3] - p[4] - 1;

/* הפלטים של הלבן. כשהשחור הוא זה שתורו, ניצחון שלו הוא הפסד של
   הלבן — ולכן זוגות הפלטים מתחלפים והראשון מתהפך. */
function whiteView(p, mover, dst) {
  if (mover === WHITE) { for (let i = 0; i < N_OUT; i++) dst[i] = p[i]; }
  else { dst[0] = 1 - p[0]; dst[1] = p[3]; dst[2] = p[4]; dst[3] = p[1]; dst[4] = p[2]; }
  return dst;
}

/* ---------------- עקבות זכאות ----------------
   עקבה נפרדת לכל אחד מחמשת הפלטים כפי שהם נראים מנקודת מבט הלבן.
   זה קריטי: הפלט הגולמי שמייצג "הלבן מנצח במארס" מתחלף בין תור
   לתור — אצל הלבן זה פלט 1, ואצל השחור זה פלט 3 ("אני מפסיד
   במארס"). לכן העקבה של פלט-לבן o חייבת להחזיק גרדיאנט כלפי
   שורות w2 של יותר מפלט גולמי אחד, ומכאן המימד הנוסף ב-e2.
   e1 (שכבת הקלט) משותף ממילא לכל הפלטים.

   העלות: e2 הוא 5×5×40 מספרים — זניח מול e1 שהוא 5×40×196. */
const SWAP = [0, 3, 4, 1, 2];          // חילוף פלטים כשהתור של היריב

function makeTraces(H, nin) {
  return { e1: new Float64Array(N_OUT * H * nin), eb1: new Float64Array(N_OUT * H),
           e2: new Float64Array(N_OUT * N_OUT * H), eb2: new Float64Array(N_OUT * N_OUT) };
}
function resetTraces(t) { t.e1.fill(0); t.eb1.fill(0); t.e2.fill(0); t.eb2.fill(0); }

/* e ← λ·e + ∇y, כאשר y הוא הווקטור מנקודת מבט הלבן */
function accumulate(net, tr, ev, mover, lambda) {
  const { H, w2, nin } = net;
  const { e1, eb1, e2, eb2 } = tr;
  const { p, x, nz, h } = ev;
  const white = mover === WHITE;
  for (let o = 0; o < N_OUT; o++) {
    const src = white ? o : SWAP[o];
    const sign = (white || o !== 0) ? 1 : -1;
    const pv = p[src];
    const dOut = sign * pv * (1 - pv);

    /* דעיכה של כל שורות w2 של הפלט הזה, תוספת רק לשורה הפעילה */
    const e2base = o * N_OUT * H, eb2base = o * N_OUT;
    for (let i = 0; i < N_OUT * H; i++) e2[e2base + i] *= lambda;
    for (let i = 0; i < N_OUT; i++) eb2[eb2base + i] *= lambda;
    const e2row = e2base + src * H;
    for (let j = 0; j < H; j++) e2[e2row + j] += dOut * h[j];
    eb2[eb2base + src] += dOut;

    /* המסלול אל השכבה החבויה עובר דרך שורת w2 של הפלט הפעיל */
    const w2row = src * H, eb1row = o * H, e1base = o * H * nin;
    for (let j = 0; j < H; j++) {
      const dh = dOut * w2[w2row + j] * h[j] * (1 - h[j]);
      eb1[eb1row + j] = lambda * eb1[eb1row + j] + dh;
      const row = e1base + j * nin;
      for (let k = 0; k < nin; k++) e1[row + k] *= lambda;
      for (let t = 0; t < nz.length; t++) e1[row + nz[t]] += dh * x[nz[t]];
    }
  }
}

/* w ← w + α·δ·e, כאשר δ הוא הפרש הווקטורים מנקודת מבט הלבן */
function applyUpdate(net, tr, alpha, delta) {
  const { H, w1, b1, w2, b2, nin } = net;
  const { e1, eb1, e2, eb2 } = tr;
  for (let o = 0; o < N_OUT; o++) {
    const step = alpha * delta[o];
    if (step === 0) continue;
    const e2base = o * N_OUT * H, eb2base = o * N_OUT;
    for (let s2 = 0; s2 < N_OUT; s2++) {
      const wrow = s2 * H, erow = e2base + s2 * H;
      for (let j = 0; j < H; j++) w2[wrow + j] += step * e2[erow + j];
      b2[s2] += step * eb2[eb2base + s2];
    }
    const eb1row = o * H, e1base = o * H * nin;
    for (let j = 0; j < H; j++) {
      b1[j] += step * eb1[eb1row + j];
      const row = e1base + j * nin, wrow = j * nin;
      for (let k = 0; k < nin; k++) w1[wrow + k] += step * e1[row + k];
    }
  }
}

/* ---------------- בחירת מהלך ----------------
   אחרי המהלך התור של היריב, ולכן בוחרים את המהלך שממזער את השווי
   שלו. השווי הוא בנקודות — כאן נכנסים המארסים להחלטה. */
function bestMove(finals, c, value) {
  let best = finals[0], bv = Infinity;
  for (const f of finals) {
    const v = f.state.off[c] === 15 ? -3 : equityOf(value(f.state, -c).p);
    if (v < bv) { bv = v; best = f; }
  }
  return best;
}

/* יעד סופי מנקודת מבט הלבן: [מנצח, מארס, מארס טורקי, מפסיד במארס, מפסיד במארס טורקי] */
function terminalTarget(s, winner, dst) {
  const k = winKind(s, winner);               // 1 רגיל, 2 מארס, 3 מארס טורקי
  const w = winner === WHITE;
  dst[0] = w ? 1 : 0;
  dst[1] = w && k >= 2 ? 1 : 0;
  dst[2] = w && k >= 3 ? 1 : 0;
  dst[3] = !w && k >= 2 ? 1 : 0;
  dst[4] = !w && k >= 3 ? 1 : 0;
  return dst;
}

/* ---------------- אימון ---------------- */
function train(games, H, alpha, lambda, outPath, resumeFrom, fx) {
  const net = resumeFrom ? loadNet(resumeFrom) : makeNet(H, fx);
  const base = net.startedAt || 0;
  if (resumeFrom) console.log(`resuming from ${resumeFrom} (${base} games, ${net.H} hidden)`);
  H = net.H;
  const tr = makeTraces(H, net.nin);
  const value = makeEvaluator(net);
  const grad = makeEvaluator(net);
  /* עוגן המדידה: עותק מוקפא של הרשת כפי שהיא בתחילת הריצה.
     מדידה מול יריב קבוע וחלש מגיעה לרוויה ומסתירה שיפור אמיתי —
     זה בדיוק מה שקרה כשמדדנו מול הרשת הישנה. */
  const anchor = VS_NET || { H, nin: net.nin, fx: net.fx, w1: net.w1.slice(), b1: net.b1.slice(),
                   w2: net.w2.slice(), b2: net.b2.slice(), outs: N_OUT, games: base };
  const y = new Float64Array(N_OUT), yNext = new Float64Array(N_OUT),
        delta = new Float64Array(N_OUT), target = new Float64Array(N_OUT);
  const t0 = Date.now();
  const log = [];
  const bestPath = outPath.replace(/\.js$/, "-best.js");
  let bestSeen = -Infinity;

  for (let g = 0; g < games; g++) {
    resetTraces(tr);
    let s = initialState(), c = WHITE;

    let ev = grad(s, c);
    whiteView(ev.p, c, y);
    accumulate(net, tr, ev, c, lambda);

    for (let ply = 0; ply < 800; ply++) {
      const finals = uniqueFinalStates(generateTurns(s, c, roll()));
      if (finals.length) s = bestMove(finals, c, value).state;

      if (s.off[c] === 15) {                       // מי שזה עתה שיחק ניצח
        terminalTarget(s, c, target);
        for (let o = 0; o < N_OUT; o++) delta[o] = target[o] - y[o];
        applyUpdate(net, tr, alpha, delta);
        break;
      }

      c = -c;
      ev = grad(s, c);
      whiteView(ev.p, c, yNext);
      for (let o = 0; o < N_OUT; o++) delta[o] = yNext[o] - y[o];
      applyUpdate(net, tr, alpha, delta);
      y.set(yNext);
      accumulate(net, tr, ev, c, lambda);
    }

    if ((g + 1) % BENCH_EVERY === 0) {
      const total = base + g + 1;
      const b = benchmark(net, BENCH_GAMES, anchor);
      log.push({ games: total, winRate: b.winRate, ppg: b.ppg, gammonRate: b.gammonRate });
      const mark = b.ppg > bestSeen ? "  <- best" : "";
      if (b.ppg > bestSeen) { bestSeen = b.ppg; save(net, bestPath, total, log); }
      console.log(`${String(total).padStart(7)} games  ${((Date.now() - t0) / 60000).toFixed(1)} min` +
        `  מול העוגן (${anchor.games}): ${(100 * b.winRate).toFixed(1)}%` +
        `  ·  נקודות למשחק ${b.ppg >= 0 ? "+" : ""}${b.ppg.toFixed(3)} ± ${b.ci.toFixed(3)}` +
        `  ·  מארסים ${(100 * b.gammonRate).toFixed(0)}%${mark}`);
      save(net, outPath, total, log);
    }
  }
  save(net, outPath, base + games, log);
  return net;
}

/* ---------------- מדידה מול הרשת הנוכחית ----------------
   המדד שקובע הוא נקודות למשחק ולא אחוז ניצחון: כל העניין במארסים
   הוא שניצחון אחד שווה לפעמים שתיים או שלוש. */
function baseValue(s, c) {
  const x = new Float64Array(N_IN), h = new Float64Array(BASE_NET.H), nz = [];
  encode(s, c, x, false); nonzeros(x, nz);
  let out = BASE_NET.b2;
  for (let j = 0; j < BASE_NET.H; j++) {
    let z = BASE_NET.b1[j];
    const row = j * N_IN;
    for (let t = 0; t < nz.length; t++) z += BASE_NET.w1[row + nz[t]] * x[nz[t]];
    out += BASE_NET.w2[j] / (1 + Math.exp(-z));
  }
  return 1 / (1 + Math.exp(-out));
}
function basePick(finals, c) {
  let best = finals[0], bv = Infinity;
  for (const f of finals) {
    const v = f.state.off[c] === 15 ? 0 : baseValue(f.state, -c);
    if (v < bv) { bv = v; best = f; }
  }
  return best;
}

function benchmark(net, n, opp) {
  const value = makeEvaluator(net);
  const oppValue = opp ? makeEvaluator(opp) : null;
  let wins = 0, played = 0, pts = 0, sq = 0, gammons = 0;
  for (let g = 0; g < n; g++) {
    const netIsWhite = g % 2 === 0;
    let s = initialState(), c = WHITE, winner = null;
    for (let ply = 0; ply < 800; ply++) {
      const finals = uniqueFinalStates(generateTurns(s, c, roll()));
      if (finals.length) {
        s = ((c === WHITE) === netIsWhite) ? bestMove(finals, c, value).state
          : (oppValue ? bestMove(finals, c, oppValue).state
            : BASE_NET ? basePick(finals, c).state : pubevalPick(finals, c, s));
      }
      if (s.off[WHITE] === 15) { winner = WHITE; break; }
      if (s.off[BLACK] === 15) { winner = BLACK; break; }
      c = -c;
    }
    if (winner === null) continue;
    played++;
    const k = winKind(s, winner);
    if (k >= 2) gammons++;
    const netWon = winner === (netIsWhite ? WHITE : BLACK);
    const p = netWon ? k : -k;
    if (netWon) wins++;
    pts += p; sq += p * p;
  }
  const ppg = played ? pts / played : 0;
  const sd = played ? Math.sqrt(Math.max(0, sq / played - ppg * ppg)) : 0;
  return { winRate: played ? wins / played : 0, ppg,
           ci: played ? 1.96 * sd / Math.sqrt(played) : 0,
           gammonRate: played ? gammons / played : 0 };
}
function pubevalPick(finals, c, from) {
  const race = isRace(from);
  let best = finals[0], bv = -Infinity;
  for (const f of finals) { const v = evaluate(f.state, c, race); if (v > bv) { bv = v; best = f; } }
  return best;
}

/* ---------------- שמירה ---------------- */
function save(net, outPath, games, log) {
  const r = a => Array.from(a, v => Math.round(v * 1e5) / 1e5);
  const body = {
    inputs: net.nin, outputs: N_OUT, hidden: net.H, games,
    w1: r(net.w1), b1: r(net.b1), w2: r(net.w2), b2: r(net.b2),
  };
  fs.writeFileSync(outPath,
    `"use strict";\n/* משקולות רשת המארסים — נוצר ב-tools/train-gammon.js אחרי ${games}\n` +
    `   משחקי אימון. חמישה פלטים מצטברים. אין לערוך ביד. */\nvar NET_GAMMON = ${JSON.stringify(body)};\n`);
  fs.writeFileSync(outPath.replace(/\.js$/, "-log.json"), JSON.stringify(log, null, 1));
}

/* node tools/train-gammon.js [games] [hidden] [--resume[=file]] [--alpha=] [--lambda=] [--bench=N] [--out=] */
const arg = (name, dflt) => {
  const a = process.argv.find(v => v.startsWith(`--${name}`));
  if (!a) return dflt;
  const v = a.split("=")[1];
  return v === undefined ? true : v;
};
const games = Number(process.argv[2] || 20000);
const hidden = Number(process.argv[3] || 40);
const out = String(arg("out", path.join(ROOT, "js", "net-gammon.js")));
const resumeArg = arg("resume", null);
const resumeFrom = resumeArg === true ? out : resumeArg;
const ALPHA = Number(arg("alpha", 0.1));
const LAMBDA = Number(arg("lambda", 0.7));
const benchOnly = Number(arg("bench", 0));
const FX = !!arg("fx", false);
BENCH_EVERY = Number(arg("every", BENCH_EVERY));
BENCH_GAMES = Number(arg("probe", BENCH_GAMES));
/* יריב המדידה: רשת המארסים שנשלחת היום באפליקציה (או --vs=קובץ) */
const vsArg = arg("vs", path.join(ROOT, "js", "eval-gammon.js"));
let VS_NET = null;
if (vsArg !== "none") {
  try { VS_NET = loadNet(String(vsArg)); VS_NET.games = VS_NET.startedAt; } catch (_) {}
}

if (benchOnly) {
  if (!resumeFrom) throw new Error("--bench requires --resume=<file>");
  const net = loadNet(resumeFrom);
  const b = benchmark(net, benchOnly, VS_NET);
  const se = Math.sqrt(b.winRate * (1 - b.winRate) / benchOnly);
  console.log(`${resumeFrom}: ${net.startedAt} games, ${net.H} hidden`);
  console.log(`מול הרשת הנוכחית על ${benchOnly} משחקים: ${(100 * b.winRate).toFixed(1)}% ± ` +
    `${(100 * 1.96 * se).toFixed(1)}%  ·  נקודות למשחק ${b.ppg >= 0 ? "+" : ""}${b.ppg.toFixed(3)}` +
    `  ·  מארסים ${(100 * b.gammonRate).toFixed(1)}%`);
} else {
  console.log(`training ${games} games, ${hidden} hidden, alpha=${ALPHA}, lambda=${LAMBDA}, features=${FX}` +
    (VS_NET ? `  (יריב המדידה: ${vsArg}, ${VS_NET.H} נוירונים)` : "  (יריב המדידה: עוגן קפוא)"));
  train(games, hidden, ALPHA, LAMBDA, out, resumeFrom, FX);
}
