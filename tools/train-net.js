"use strict";
/* ==========================================================================
   train-net.js — אימון רשת הערכה בשיטת TD(λ) במשחק נגד עצמה
   הרצה:  node tools/train-net.js [games] [hidden]

   הרשת מקודדת את הלוח מנקודת המבט של מי שתורו לשחק ומחזירה את הסתברות
   הניצחון שלו, כך שהערך אנטי-סימטרי מעצם הבנייה — מה שציון pubeval
   החד-צדדי אינו (שם עמדת הפתיחה נותנת 6.841 לשני הצדדים).

   התוצר נשמר כ-js/net-weights.js.
   ========================================================================== */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const src = ["js/rules.js", "js/engine.js"]
  .map(f => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n");
const ctx = { console, Math, Float64Array, Array, JSON };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const { WHITE, BLACK, initialState, generateTurns, uniqueFinalStates,
        isRace, ownCount, pipOf, evaluate } = vm.runInContext(
  `({WHITE,BLACK,initialState,generateTurns,uniqueFinalStates,isRace,ownCount,pipOf,evaluate})`, ctx);

const roll = () => [1 + (Math.random() * 6 | 0), 1 + (Math.random() * 6 | 0)];

const BENCH_EVERY = 20000, BENCH_GAMES = 1000;

/* ---------------- קידוד הלוח ----------------
   לכל אחת מ-24 הנקודות שמונה יחידות: ארבע לחיילים שלי וארבע ליריב,
   בשיטת TD-Gammon — "לפחות אחד", "לפחות שניים", "לפחות שלושה", ועוד
   (n-3)/2 לעודף. הנקודות מסודרות לפי מרחקן מהבית של מי שתורו לשחק,
   ולכן אותו קידוד משרת את שני הצבעים. */
const N_IN = 24 * 8 + 4;                       // 196

function encode(s, c, x) {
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
}

/* ---------------- הרשת ---------------- */
function makeNet(H) {
  const r = () => (Math.random() - 0.5) * 0.2;
  return {
    H,
    w1: Float64Array.from({ length: H * N_IN }, r),
    b1: new Float64Array(H),
    w2: Float64Array.from({ length: H }, r),
    b2: 0,
  };
}

/* טעינת רשת שמורה כדי להמשיך אימון מנקודת עצירה */
function loadNet(file) {
  const txt = fs.readFileSync(file, "utf8");
  const json = txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1);
  const d = JSON.parse(json);
  if (d.inputs !== N_IN) throw new Error(`input size mismatch: ${d.inputs} vs ${N_IN}`);
  return { H: d.hidden, w1: Float64Array.from(d.w1), b1: Float64Array.from(d.b1),
           w2: Float64Array.from(d.w2), b2: d.b2, startedAt: d.games };
}

const sigmoid = z => 1 / (1 + Math.exp(-z));

/* מעבר קדימה. רק כ-30 מ-196 הקלטים שונים מאפס, ולכן עוברים על רשימת
   הפעילים בלבד — פי כמה מהיר ממעבר על כל הווקטור. */
function forward(net, x, nz, h) {
  const { H, w1, b1, w2 } = net;
  let out = net.b2;
  for (let j = 0; j < H; j++) {
    let z = b1[j];
    const row = j * N_IN;
    for (let t = 0; t < nz.length; t++) z += w1[row + nz[t]] * x[nz[t]];
    const hv = sigmoid(z);
    h[j] = hv;
    out += w2[j] * hv;
  }
  return sigmoid(out);
}

function nonzeros(x, nz) {
  nz.length = 0;
  for (let k = 0; k < N_IN; k++) if (x[k] !== 0) nz.push(k);
  return nz;
}

/* הערכה שמחזירה גם את מה שנדרש לגרדיאנט */
function makeEvaluator(net) {
  const x = new Float64Array(N_IN), h = new Float64Array(net.H), nz = [];
  return (s, c) => {
    encode(s, c, x);
    nonzeros(x, nz);
    return { p: forward(net, x, nz, h), x, nz, h };
  };
}

/* ---------------- עקבות זכאות ---------------- */
function makeTraces(H) {
  return { e1: new Float64Array(H * N_IN), eb1: new Float64Array(H),
           e2: new Float64Array(H), eb2: 0 };
}
function resetTraces(t) { t.e1.fill(0); t.eb1.fill(0); t.e2.fill(0); t.eb2 = 0; }

/* e ← λ·e + ∇y, כאשר y היא הסתברות הניצחון של הלבן: ∇y = sign·∇p */
function accumulate(net, tr, ev, sign, lambda) {
  const { H, w2 } = net;
  const { e1, eb1, e2 } = tr;
  const { p, x, nz, h } = ev;
  const dOut = sign * p * (1 - p);
  for (let j = 0; j < H; j++) {
    e2[j] = lambda * e2[j] + dOut * h[j];
    const dh = dOut * w2[j] * h[j] * (1 - h[j]);
    eb1[j] = lambda * eb1[j] + dh;
    const row = j * N_IN;
    for (let k = 0; k < N_IN; k++) e1[row + k] *= lambda;
    for (let t = 0; t < nz.length; t++) e1[row + nz[t]] += dh * x[nz[t]];
  }
  tr.eb2 = lambda * tr.eb2 + dOut;
}

/* w ← w + α·δ·e */
function applyUpdate(net, tr, step) {
  const { H, w1, b1, w2 } = net;
  const { e1, eb1, e2 } = tr;
  for (let j = 0; j < H; j++) {
    w2[j] += step * e2[j];
    b1[j] += step * eb1[j];
    const row = j * N_IN;
    for (let k = 0; k < N_IN; k++) w1[row + k] += step * e1[row + k];
  }
  net.b2 += step * tr.eb2;
}

/* ---------------- בחירת מהלך ----------------
   מי שתורו לשחק רוצה למקסם את סיכוייו, ובעמדה הבאה התור של היריב,
   ולכן הוא ממזער את הערך שהרשת נותנת ליריב שם. */
function bestMove(finals, c, value) {
  let best = finals[0], bv = Infinity;
  for (const f of finals) {
    const v = f.state.off[c] === 15 ? 0 : value(f.state, -c).p;
    if (v < bv) { bv = v; best = f; }
  }
  return best;
}

/* ---------------- אימון ---------------- */
function train(games, H, alpha, lambda, outPath, resumeFrom) {
  const net = resumeFrom ? loadNet(resumeFrom) : makeNet(H);
  const base = net.startedAt || 0;
  if (resumeFrom) console.log(`resuming from ${resumeFrom} (${base} games, ${net.H} hidden)`);
  H = net.H;
  const tr = makeTraces(H);
  const value = makeEvaluator(net);        // לבחירת מהלכים
  const grad = makeEvaluator(net);         // לחישוב הגרדיאנט, בחוצץ נפרד
  const t0 = Date.now();
  const log = [];
  const bestPath = outPath.replace(/\.js$/, "-best.js");
  let bestSmoothed = -1;

  for (let g = 0; g < games; g++) {
    resetTraces(tr);
    let s = initialState(), c = WHITE;

    /* y = הסתברות שהלבן מנצח. הרשת מחזירה את זו של מי שתורו לשחק. */
    let ev = grad(s, c);
    let y = c === WHITE ? ev.p : 1 - ev.p;
    accumulate(net, tr, ev, c === WHITE ? 1 : -1, lambda);

    for (let ply = 0; ply < 800; ply++) {
      const finals = uniqueFinalStates(generateTurns(s, c, roll()));
      if (finals.length) s = bestMove(finals, c, value).state;

      if (s.off[c] === 15) {                       // מי שזה עתה שיחק ניצח
        applyUpdate(net, tr, alpha * ((c === WHITE ? 1 : 0) - y));
        break;
      }

      c = -c;
      ev = grad(s, c);
      const yNext = c === WHITE ? ev.p : 1 - ev.p;
      applyUpdate(net, tr, alpha * (yNext - y));
      y = yNext;
      accumulate(net, tr, ev, c === WHITE ? 1 : -1, lambda);
    }

    /* מדידה נדירה אך רחבה: 300 משחקים נותנים ±5.6% ברמת ביטחון 95%,
       וזה הסתיר שיפור אמיתי מ-57.3% ל-59.2% בין 50 ל-90 אלף משחקים.
       1000 משחקים נותנים ±3% ומאפשרים לקרוא את העקומה. */
    if ((g + 1) % BENCH_EVERY === 0) {
      const total = base + g + 1;
      const wr = benchmark(net, BENCH_GAMES);
      log.push({ games: total, winRate: wr });
      const se = Math.sqrt(wr * (1 - wr) / BENCH_GAMES);
      const mark = wr > bestSmoothed ? "  <- best" : "";
      if (wr > bestSmoothed) { bestSmoothed = wr; save(net, bestPath, total, log); }
      console.log(`${String(total).padStart(7)} games  ${((Date.now() - t0) / 60000).toFixed(1)} min` +
                  `  vs pubeval: ${(100 * wr).toFixed(1)}% ± ${(100 * 1.96 * se).toFixed(1)}%${mark}`);
      save(net, outPath, total, log);
    }
  }
  save(net, outPath, base + games, log);
  return net;
}

/* ---------------- מדידה מול pubeval ----------------
   הצבעים מתחלפים בין המשחקים כדי לנטרל את יתרון הפתיחה. */
function benchmark(net, n) {
  const value = makeEvaluator(net);
  let wins = 0, played = 0;
  for (let g = 0; g < n; g++) {
    const netIsWhite = g % 2 === 0;
    let s = initialState(), c = WHITE, winner = null;
    for (let ply = 0; ply < 800; ply++) {
      const finals = uniqueFinalStates(generateTurns(s, c, roll()));
      if (finals.length) {
        if ((c === WHITE) === netIsWhite) {
          s = bestMove(finals, c, value).state;
        } else {
          const race = isRace(s);
          let best = finals[0], bv = -Infinity;
          for (const f of finals) {
            const v = evaluate(f.state, c, race);
            if (v > bv) { bv = v; best = f; }
          }
          s = best.state;
        }
      }
      if (s.off[WHITE] === 15) { winner = WHITE; break; }
      if (s.off[BLACK] === 15) { winner = BLACK; break; }
      c = -c;
    }
    if (winner === null) continue;
    played++;
    if (winner === (netIsWhite ? WHITE : BLACK)) wins++;
  }
  return played ? wins / played : 0;
}

/* ---------------- שמירה ---------------- */
function save(net, outPath, games, log) {
  const r = a => Array.from(a, v => Math.round(v * 1e5) / 1e5);
  const body = {
    inputs: N_IN, hidden: net.H, games,
    w1: r(net.w1), b1: r(net.b1), w2: r(net.w2),
    b2: Math.round(net.b2 * 1e5) / 1e5,
  };
  fs.writeFileSync(outPath,
    `"use strict";\n/* משקולות רשת ההערכה — נוצר ב-tools/train-net.js אחרי ${games}\n` +
    `   משחקי אימון. אין לערוך ביד. */\nconst NET_WEIGHTS = ${JSON.stringify(body)};\n`);
  fs.writeFileSync(outPath.replace(/\.js$/, "-log.json"), JSON.stringify(log, null, 1));
}

/* node tools/train-net.js [games] [hidden]
       [--resume[=file]] [--alpha=0.1] [--lambda=0.7] [--bench=N] [--out=file] */
const arg = (name, dflt) => {
  const a = process.argv.find(v => v.startsWith(`--${name}`));
  if (!a) return dflt;
  const v = a.split("=")[1];
  return v === undefined ? true : v;
};
const games = Number(process.argv[2] || 20000);
const hidden = Number(process.argv[3] || 40);
const out = String(arg("out", path.join(ROOT, "js", "net-weights.js")));
const resumeArg = arg("resume", null);
const resumeFrom = resumeArg === true ? out : resumeArg;
const ALPHA = Number(arg("alpha", 0.1));
const LAMBDA = Number(arg("lambda", 0.7));
const benchOnly = Number(arg("bench", 0));

if (benchOnly) {
  /* מדידה בלבד של רשת שמורה, בלי אימון */
  if (!resumeFrom) throw new Error("--bench requires --resume=<file>");
  const net = loadNet(resumeFrom);
  const wr = benchmark(net, benchOnly);
  const se = Math.sqrt(wr * (1 - wr) / benchOnly);
  console.log(`${resumeFrom}: ${net.games || net.startedAt} games, ${net.H} hidden`);
  console.log(`vs pubeval over ${benchOnly} games: ${(100 * wr).toFixed(1)}% ± ${(100 * 1.96 * se).toFixed(1)}%`);
} else {
  console.log(`training ${games} games, ${hidden} hidden, alpha=${ALPHA}, lambda=${LAMBDA}`);
  train(games, hidden, ALPHA, LAMBDA, out, resumeFrom);
}
