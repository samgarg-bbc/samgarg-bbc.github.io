document.addEventListener("DOMContentLoaded", async function () {
  await GWB.initBase("Tipping");
  var matches = await GWB.loadMatches(true);
  var tabs = document.getElementById("match-tabs");
  var panel = document.getElementById("voting-panel");
  if (!tabs || !panel || !matches.length) {
    if (panel) panel.innerHTML = '<p class="empty-state">No matches available for voting.</p>';
    return;
  }

  var params = new URLSearchParams(location.search);
  var selectedId = params.get("match") || matches[0].id;
  var session = await GWB.getSession();

  function playerInitial(name) {
    return (name || "?").charAt(0).toUpperCase();
  }

  function matchLabel(m) {
    return GWB.getMatchTitle(m) + " — " + GWB.getMatchTeamName(m) + " vs " + m.opponent;
  }

  async function renderLadderHTML() {
    var ladder = await GWB.fetchTippingLadder(10);
    if (!ladder.length) {
      return '<section class="card card--ladder grid-span-4"><div class="card__stripe"></div><h2 class="card__title">Tipping Ladder</h2><p class="empty-state">No tips yet — be the first!</p></section>';
    }
    return (
      '<section class="card card--ladder grid-span-4"><div class="card__stripe"></div>' +
      '<div class="card__header-row"><h2 class="card__title">Tipping Ladder</h2></div>' +
      '<p class="card__subtitle">' + GWB.TIP_POINTS_CORRECT + ' pts per correct tip</p>' +
      '<ol class="tipping-ladder">' +
      ladder.map(function (u, i) {
        return '<li class="tipping-ladder__row"><span class="tipping-ladder__rank">' + (i + 1) + '</span><span class="tipping-ladder__name">' + u.display_name + '</span><span class="tipping-ladder__pts">' + (u.tip_points || 0) + '</span></li>';
      }).join("") +
      "</ol></section>"
    );
  }

  async function renderVoting(match) {
    session = await GWB.getSession();
    var userTip = session ? await GWB.fetchUserTip(match.id, session.user.id) : null;
    var predictions = await GWB.fetchPredictions(match.id);
    var potmVote = localStorage.getItem(GWB.STORAGE.potm(match.id));
    var players = match.players || [];
    var teamName = GWB.getMatchTeamName(match);
    var locked = !!match.result;
    var loginPrompt = !session ? '<p class="tip-login-prompt"><a href="../login/?redirect=' + encodeURIComponent(location.pathname + "?match=" + match.id) + '">Sign in</a> to tip and earn ladder points</p>' : "";

    panel.innerHTML =
      (await renderLadderHTML()) +
      '<section class="card card--tipping grid-span-8"><div class="card__stripe"></div>' +
      '<div class="card__header-row"><h2 class="card__title">Match Tipping</h2></div>' +
      '<p class="card__subtitle">' + GWB.getMatchTitle(match) + " — " + teamName + " vs " + match.opponent + "</p>" +
      loginPrompt +
      '<div class="vote-buttons' + (userTip || locked ? " vote-buttons--locked" : "") + '" id="tip-buttons">' +
      GWB.PREDICTION_KEYS.map(function (key) {
        var label = key === "bbc_win" ? teamName + " Win" : GWB.PREDICTION_LABELS[key];
        var cls = key === "bbc_win" ? "bbc" : key === "draw" ? "draw" : "rival";
        var selected = userTip && userTip.prediction === key ? " vote-btn--selected" : "";
        return '<button type="button" class="vote-btn vote-btn--' + cls + selected + '" data-prediction="' + key + '" ' + ((!session || userTip || locked) ? "disabled" : "") + ">" + label + "</button>";
      }).join("") +
      "</div>" +
      '<div class="vote-results' + (userTip ? " vote-results--visible" : " vote-results--hidden") + '" id="tip-results">' +
      GWB.PREDICTION_KEYS.map(function (key) {
        var label = key === "bbc_win" ? teamName : GWB.PREDICTION_LABELS[key];
        var cls = key === "bbc_win" ? "bbc" : key === "draw" ? "draw" : "rival";
        return '<div class="progress-row"><div class="progress-row__header"><span class="progress-row__label">' + label + '</span><span class="progress-row__pct" id="tip-' + key + '-pct">0%</span></div><div class="progress-bar"><div class="progress-bar__fill progress-bar__fill--' + cls + '" id="tip-' + key + '-bar" style="width:0%"></div></div></div>';
      }).join("") +
      '<p class="vote-status" id="tip-status"></p></div>' +
      (locked ? '<p class="vote-status vote-status--scored">Result: ' + (match.result === "bbc_win" ? teamName + " Win" : GWB.PREDICTION_LABELS[match.result]) + "</p>" : "") +
      "</section>" +
      '<section class="card card--potm grid-span-12"><div class="card__stripe"></div><div class="card__header-row"><h2 class="card__title">Player of the Match</h2></div>' +
      '<p class="card__subtitle">' + teamName + " vs " + match.opponent + " — one vote per device</p>" +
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

    wireTipping(match, predictions, userTip);
    wirePotm(match, potmVote);
  }

  function showTipResults(match, counts, userTip) {
    var teamName = GWB.getMatchTeamName(match);
    var pcts = GWB.computePercentages(counts, GWB.PREDICTION_KEYS);
    GWB.PREDICTION_KEYS.forEach(function (k) {
      var bar = document.getElementById("tip-" + k + "-bar");
      var pct = document.getElementById("tip-" + k + "-pct");
      if (bar) { bar.style.width = "0%"; void bar.offsetWidth; bar.style.width = pcts[k] + "%"; }
      if (pct) pct.textContent = pcts[k] + "%";
    });
    var res = document.getElementById("tip-results");
    if (res) { res.classList.remove("vote-results--hidden"); res.classList.add("vote-results--visible"); }
    if (userTip) {
      var tipLabel = userTip.prediction === "bbc_win" ? teamName + " Win" : GWB.PREDICTION_LABELS[userTip.prediction];
      var status = document.getElementById("tip-status");
      if (status) {
        status.textContent = "Your tip: " + tipLabel +
          (userTip.points_earned ? " — +" + userTip.points_earned + " pts!" : "");
      }
      document.querySelectorAll("#tip-buttons .vote-btn").forEach(function (b) {
        if (b.dataset.prediction === userTip.prediction) b.classList.add("vote-btn--selected");
      });
    }
  }

  function wireTipping(match, predictions, userTip) {
    var m = match;
    document.querySelectorAll("#tip-buttons .vote-btn").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var result = await GWB.castUserTip(match.id, btn.dataset.prediction);
        if (result.error === "login_required") {
          location.href = "../login/?redirect=" + encodeURIComponent(location.pathname + "?match=" + match.id);
          return;
        }
        if (result.error === "already_tipped") return;
        if (result.tip) {
          GWB.triggerConfetti();
          var counts = await GWB.incrementPrediction(match.id, btn.dataset.prediction);
          if (counts) showTipResults(match, counts, result.tip);
          document.getElementById("tip-buttons").classList.add("vote-buttons--locked");
          document.querySelectorAll("#tip-buttons .vote-btn").forEach(function (b) { b.disabled = true; });
        }
      });
    });
    if (userTip || predictions) {
      showTipResults(m, predictions, userTip);
    }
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

  async function wirePotm(match, potmVote) {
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
    return '<button type="button" class="match-tab' + (m.id === selectedId ? " is-active" : "") + '" data-match-id="' + m.id + '">' + matchLabel(m) + "</button>";
  }).join("");

  var current = matches.find(function (m) { return m.id === selectedId; }) || matches[0];
  await renderVoting(current);

  tabs.querySelectorAll(".match-tab").forEach(function (tab) {
    tab.addEventListener("click", async function () {
      tabs.querySelectorAll(".match-tab").forEach(function (t) { t.classList.remove("is-active"); });
      tab.classList.add("is-active");
      var m = matches.find(function (x) { return x.id === tab.dataset.matchId; });
      if (m) {
        history.replaceState(null, "", "?match=" + m.id);
        await renderVoting(m);
      }
    });
  });
});
