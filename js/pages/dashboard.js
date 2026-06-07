document.addEventListener("DOMContentLoaded", async function () {
  await GWB.initBase("Dashboard");

  GWB.renderSpiritCountdown("graduation-countdown");
  GWB.renderQuote("quote-of-week");
  GWB.renderHeroSpotlight();
  GWB.renderAdminMessages("admin-messages-feed", { skip: 1, hideSectionId: "announcements-section" });

  var featured = GWB.getFeaturedMatch();
  var preview = document.getElementById("featured-match-preview");
  if (preview && featured) {
    preview.innerHTML = GWB.buildMatchCardHTML(featured, true, { showFeaturedBadge: false });
    GWB.startMatchCardCountdowns();
  }

  var list = document.getElementById("upcoming-matches-list");
  if (list) {
    var featuredId = featured ? featured.id : null;
    var matches = GWB.matchesCache()
      .filter(function (m) { return m.id !== featuredId; })
      .slice(0, 3);
    list.innerHTML = matches.map(function (m) { return GWB.buildMatchCardHTML(m, true); }).join("");
    GWB.startMatchCardCountdowns();
  }
});
