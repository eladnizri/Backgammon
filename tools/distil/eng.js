"use strict";
/* טוען את המנוע של האפליקציה לארגז חול. NET=file מחליף את קובץ הרשת. */
const fs = require("fs"), path = require("path"), vm = require("vm");
const R = path.join(__dirname, "..", "..");
const files = ["js/eval-net.js", "js/eval-gammon.js", "js/rules.js", "js/engine.js"];
const src = files.map(f => (f === "js/eval-gammon.js" && process.env.NET) ? fs.readFileSync(process.env.NET, "utf8") : fs.readFileSync(path.join(R, f), "utf8")).join("\n");
const ctx = { console, Math, Float64Array, Float32Array, Int8Array, Uint8Array, Int32Array, Uint16Array, Uint32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx); vm.runInContext(src, ctx);
const E = vm.runInContext(`({ WHITE, BLACK, initialState, generateTurns, uniqueFinalStates, evaluate, isRace, winner, ownCount, pipOf, warmBearoff })`, ctx);
while (E.warmBearoff(5000) < 1) {}
E.ctx = ctx;
module.exports = E;
