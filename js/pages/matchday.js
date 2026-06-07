document.addEventListener("DOMContentLoaded", async function () {
  await GWB.initBase("Matchday");
  var matches = await GWB.loadMatches(true);
  var grid = document.getElementById("matches-grid");
  if (!grid) return;
  if (!matches.length) {
    grid.innerHTML = '<p class="empty-state">No active fixtures — add matches in <a href="' + GWB.getRootPath() + 'admin/">Admin</a>.</p>';
    return;
  }
  grid.innerHTML = matches.map(function (m) { return GWB.buildMatchCardHTML(m, false); }).join("");
  GWB.startMatchCardCountdowns();
});
