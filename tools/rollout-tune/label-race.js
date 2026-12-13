const fs = require("fs");
const L = require("../res/lib.js"); const E = L.E;
const [sh, nSh] = process.argv.slice(2).map(Number);
const { sample } = JSON.parse(fs.readFileSync("../res/corpus.json", "utf8"));
const all = sample["race-long"].concat(sample["race-gammonish"]).filter(({ s }) => !E.raceIsExact(JSON.parse(s)));
const out = [];
all.forEach(({ s: ss, c }, i) => {
  if (i % nSh !== sh) return;
  const s = JSON.parse(ss); let w = 0; const N = 1000;
  for (let g = 0; g < N; g++) { L.setSeed(7919 * g + 11 + i); if (L.playout(E.cloneState(s), c, c) > 0) w++; }
  out.push({ s: ss, c, ro: w / N });
});
fs.writeFileSync(`race-lab-${sh}.json`, JSON.stringify(out));
