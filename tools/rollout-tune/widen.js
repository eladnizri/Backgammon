"use strict";
/* node widen.js in.js out.js H — מרחיב את רשת המארסים ל-H נוירונים בלי
   לשנות את הפונקציה: הנוירונים הקיימים מועתקים, והחדשים מקבלים משקלי
   קלט קטנים ומשקלי פלט אפס — כך שהרשת המורחבת מעריכה בדיוק כמו המקור,
   והאימון מוסיף רק את מה שחסר. */
const fs = require("fs");
const [inF, outF, Hs] = process.argv.slice(2); const H = +Hs;
const txt = fs.readFileSync(inF, "utf8");
const d = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1));
const H0 = d.hidden, NI = d.inputs, NO = d.outputs;
let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const w1 = new Array(H * NI).fill(0), b1 = new Array(H).fill(0), w2 = new Array(NO * H).fill(0);
for (let j = 0; j < H; j++) {
  for (let i = 0; i < NI; i++) w1[j * NI + i] = j < H0 ? d.w1[j * NI + i] : (rnd() - 0.5) * 0.2;
  b1[j] = j < H0 ? d.b1[j] : 0;
}
for (let o = 0; o < NO; o++) for (let j = 0; j < H0; j++) w2[o * H + j] = d.w2[o * H0 + j];
const body = { ...d, hidden: H, w1, b1, w2 };
fs.writeFileSync(outF, txt.slice(0, txt.indexOf("{")) + JSON.stringify(body) + txt.slice(txt.lastIndexOf("}") + 1));
console.log(`widened ${H0} -> ${H}`);
