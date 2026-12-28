/* נתוני הדמו של הקרוסלה: פרופיל פיקטיבי "אורי". רץ רק בדפדפן של הצילום
   (localStorage נקי בכל הקשר), ולא נוגע בשום שחקן אמיתי או בשרת. */
module.exports.DEMO = {
  name: "אורי", avatar: "lion",
  rank: { placed: true, d: 4, pts: 73, recent: [12.4, 15.1, 13.2, 14.8, 14.0], shield: 0, pl: [], peak: 5 },  // כסף II, שיא כסף I → 14/47 פרסים
  stats: { games: 38, wins: 23, losses: 15, streak: 3, bestStreak: 5, decisions: 1000, eqLost: 27.8 },   // PR = 27.8/1000×500 = 13.9
};
module.exports.seed = async function seed(p, url) {
  const D = module.exports.DEMO;
  await p.goto(url); await p.waitForTimeout(1200);
  await p.evaluate(D => {
    localStorage.setItem("shesh-besh-rw-intro", "1");
    const P = __bg.Profiles.active(); P.name = D.name; P.avatar = D.avatar; P.look = {};
    Object.assign(P.stats, D.stats, { tutorialDone: true, coachOnboardDone: true, coachTipSeen: true });
    Object.assign(__bg.rankSt(), D.rank);
    delete P.needsName; delete __bg.Profiles.d.pendingWelcome;   // מ-1.0.115 פרופיל חדש מתחיל במסך השם
    __bg.Profiles.save();
  }, D);
  await p.reload(); await p.waitForTimeout(1500);
};
