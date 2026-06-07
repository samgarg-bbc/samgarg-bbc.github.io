document.addEventListener("DOMContentLoaded", async function () {
  await GWB.initBase("Voting");
  var matches = await GWB.loadMatches(true);
  var tabs = document.getElementById("match-tabs");
  var panel = document.getElementById("voting-panel");
  if (!tabs || !panel || !matches.length) {
    if (panel) panel.innerHTML = '<p class="empty-state">No matches available for voting.</p>';
    return;
  }

  var params = new URLSearchParams(location.search);
  var selectedId = params.get("match") || matches[0].id;

  function playerInitial(name) {
    return (name || "?").charAt(0).toUpperCase();
  }

  function renderVoting(match) {
    var players = match.players || [];
    panel.innerHTML =
      '<section class="card card--potm grid-span-12"><div class="card__stripe"></div><div class="card__header-row"><div class="card__badge">⭐</div><h2 class="card__title">Player of the Match</h2></div>' +
      '<p class="card__subtitle">' + match.title + " vs " + match.opponent + " — one vote per device</p>" +
      '<div class="potm-grid" id="potm-buttons">' +
      players.map(function (p) {
        return '<button type="button" class="potm-card" data-player="' + p.key + '"><div class="potm-card__photo"><span class="potm-card__photo-fallback">' + playerInitial(p.name) + '</span></div><span class="potm-card__name">' + p.name + '</span></button>';
      }).join("") +
      '</div><div class="vote-results vote-results--hidden" id="potm-results">' +
      players.map(function (p, i) {
        var cls = i === 0 ? "bbc" : i === 1 ? "draw" : "rival";
        return '<div class="progress-row"><div class="progress-row__header"><span class="progress-row__label">' + p.name + '</span><span class="progress-row__pct" id="potm-' + p.key + '-pct">0%</span></div><div class="progress-bar"><div class="progress-bar__fill progress-bar__fill--' + cls + '" id="potm-' + p.key + '-bar" style="width:0%"></div></div></div>';
      }).join("") +
      '<p class="vote-status" id="potm-status"></p></div></section>';

    wireVoting(match);
  }

  function showPotmResults(votes, players, vote) {
    document.getElementById("potm-buttons").classList.add("potm-grid--locked");
    document.querySelectorAll("#potm-buttons .potm-card").forEach(function (b) {
      b.disabled = true;
      if (b.dataset.player === vote) b.classList.add("potm-card--selected");
    });
    var keys = players.map(function (p) { return p.key; });
    var pcts = GWB.computePercentages(votes, keys);
    keys.forEach(function (k) {
      var bar = document.getElementById("potm-" + k + "-bar");
      var pct = document.getElementById("potm-" + k + "-pct");
      if (bar) { bar.style.width = "0%"; void bar.offsetWidth; bar.style.width = pcts[k] + "%"; }
      if (pct) pct.textContent = pcts[k] + "%";
    });
    var res = document.getElementById("potm-results");
    res.classList.remove("vote-results--hidden");
    res.classList.add("vote-results--visible");
    if (vote) {
      var chosen = players.find(function (p) { return p.key === vote; });
      document.getElementById("potm-status").textContent = "You voted: " + (chosen ? chosen.name : vote);
    }
  }

  async function wireVoting(match) {
    var potmVote = localStorage.getItem(GWB.STORAGE.potm(match.id));

    document.querySelectorAll("#potm-buttons .potm-card").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var votes = await GWB.castPotm(match.id, btn.dataset.player);
        if (votes) { GWB.triggerConfetti(); showPotmResults(votes, match.players, btn.dataset.player); }
      });
    });

    if (potmVote) {
      var pv = await GWB.fetchPotm(match.id);
      showPotmResults(pv.votes || pv, match.players, potmVote);
    }
  }

  tabs.innerHTML = matches.map(function (m) {
    return '<button type="button" class="match-tab' + (m.id === selectedId ? " is-active" : "") + '" data-match-id="' + m.id + '">' + m.title + " vs " + m.opponent + "</button>";
  }).join("");

  var current = matches.find(function (m) { return m.id === selectedId; }) || matches[0];
  renderVoting(current);

  tabs.querySelectorAll(".match-tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      tabs.querySelectorAll(".match-tab").forEach(function (t) { t.classList.remove("is-active"); });
      tab.classList.add("is-active");
      var m = matches.find(function (x) { return x.id === tab.dataset.matchId; });
      if (m) {
        history.replaceState(null, "", "?match=" + m.id);
        renderVoting(m);
      }
    });
  });
});
