document.addEventListener("DOMContentLoaded", async function () {
  await GWB.initBase("Houses");
  var cfg = GWB.appConfig();
  GWB.renderHouseTable("house-leaderboard-body", cfg.house_leaderboard);
});
