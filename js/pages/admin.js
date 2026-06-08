document.addEventListener("DOMContentLoaded", async function () {

  await GWB.initBase("Admin");

  var loginView = document.getElementById("admin-login");
  var deniedView = document.getElementById("admin-denied");
  var panelView = document.getElementById("admin-panel");
  var session = await GWB.getSession();
  var cachedMatches = [];
  var cachedConfig = null;
  var cachedUsers = [];

  var HOUSE_COLORS = {
    Birtles: ["#0077b6", "#ffffff", "#d4af37"],
    Campbell: ["#ffd700", "#111111", "#ffffff"],
    Cole: ["#7b2cbf", "#ffffff"],
    Flynn: ["#0077b6", "#c62828"],
    Hamilton: ["#0047ab", "#111111", "#ffffff"],
    Knox: ["#c62828", "#ffffff", "#111111"],
    McKenzie: ["#ff6f00", "#111111"],
    Rudd: ["#d4af37", "#111111", "#006643"],
    Wesley: ["#64b5f6", "#1565c0", "#ffffff"],
    Wheller: ["#880e4f", "#111111", "#ffffff"],
  };

  function toast(msg, isError) {
    var el = document.getElementById("admin-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle("admin-toast--error", !!isError);
    el.classList.remove("is-hidden");
    clearTimeout(el._timer);
    el._timer = setTimeout(function () { el.classList.add("is-hidden"); }, 3200);
  }

  function showPanel() {
    loginView.classList.add("is-hidden");
    deniedView.classList.add("is-hidden");
    panelView.classList.remove("is-hidden");
    document.getElementById("admin-logout").classList.remove("is-hidden");
    var badge = document.getElementById("admin-user-email");
    if (session && session.user && badge) {
      badge.textContent = session.user.email;
      badge.classList.remove("is-hidden");
    }
    updateAuthorPreview();
    loadAdminData();
  }

  function showLogin() {
    loginView.classList.remove("is-hidden");
    deniedView.classList.add("is-hidden");
    panelView.classList.add("is-hidden");
    document.getElementById("admin-logout").classList.add("is-hidden");
    document.getElementById("admin-user-email").classList.add("is-hidden");
  }

  function showDenied() {
    loginView.classList.add("is-hidden");
    deniedView.classList.remove("is-hidden");
    panelView.classList.add("is-hidden");
    document.getElementById("admin-logout").classList.remove("is-hidden");
    var badge = document.getElementById("admin-user-email");
    if (session && session.user && badge) {
      badge.textContent = session.user.email;
      badge.classList.remove("is-hidden");
    }
  }

  async function resolveAdminView() {
    if (!session) {
      showLogin();
      return;
    }
    await GWB.ensureUserProfile(session.user);
    if (await GWB.isCurrentUserAdmin()) showPanel();
    else showDenied();
  }

  await resolveAdminView();

  document.getElementById("admin-login-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var email = document.getElementById("admin-email").value.trim();
    var password = document.getElementById("admin-password").value;
    var errEl = document.getElementById("admin-login-error");
    errEl.textContent = "";
    try {
      var res = await GWB.signIn(email, password);
      if (res.error) throw res.error;
      session = res.data.session;
      await GWB.ensureUserProfile(session.user);
      if (await GWB.isCurrentUserAdmin()) {
        showPanel();
        GWB.buildShellAdminLink();
      } else {
        showDenied();
      }
    } catch (err) {
      errEl.textContent = err.message || "Login failed";
    }
  });

  document.getElementById("admin-logout").addEventListener("click", async function () {
    await GWB.signOut();
    session = null;
    showLogin();
    GWB.buildShellAdminLink();
  });

  document.getElementById("admin-denied-logout").addEventListener("click", async function () {
    await GWB.signOut();
    session = null;
    showLogin();
    GWB.buildShellAdminLink();
  });

  document.querySelectorAll(".admin-tab").forEach(function (tab) {
    tab.addEventListener("click", function () { switchTab(tab.dataset.tab); });
  });

  document.querySelectorAll("[data-goto]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      switchTab(btn.dataset.goto);
      if (btn.dataset.action === "add-match") openMatchForm(null);
    });
  });

  document.getElementById("save-config-btn").addEventListener("click", saveConfig);
  document.getElementById("save-houses-btn").addEventListener("click", saveHouses);
  document.getElementById("add-house-btn").addEventListener("click", addHouseRow);
  document.getElementById("add-match-btn").addEventListener("click", function () { openMatchForm(null); });
  document.getElementById("match-form").addEventListener("submit", saveMatch);
  document.getElementById("match-form-cancel").addEventListener("click", function () {
    document.getElementById("match-form-wrap").classList.add("is-hidden");
  });
  document.getElementById("add-player-btn").addEventListener("click", function () { addPlayerRow(); });
  document.getElementById("message-form").addEventListener("submit", postMessage);
  document.getElementById("invite-form").addEventListener("submit", inviteUser);
  document.getElementById("users-search").addEventListener("input", function () {
    renderUsersEditor(cachedUsers);
  });

  function updateAuthorPreview() {
    var el = document.getElementById("message-author-preview");
    if (!el) return;
    el.textContent = session && session.user ? GWB.getAuthorName(session.user) : "—";
  }

  function switchTab(name) {
    document.querySelectorAll(".admin-tab").forEach(function (t) {
      t.classList.toggle("is-active", t.dataset.tab === name);
    });
    document.querySelectorAll(".admin-tab-panel").forEach(function (p) {
      p.classList.toggle("is-active", p.id === "tab-" + name);
    });
  }

  function toLocalInput(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }

  function parseDateInput(value, fallbackIso) {
    if (!value) return fallbackIso || null;
    var d = new Date(value);
    if (isNaN(d.getTime())) return null;
    return d.toISOString();
  }

  function slugKey(name, index) {
    var base = (name || "player").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    return base || "player_" + (index + 1);
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  }

  function getHousesForEditor(data) {
    if (data && data.length) return data;
    return GWB.getDefaultHouses();
  }

  function addPlayerRow(data) {
    var container = document.getElementById("players-editor");
    var row = document.createElement("div");
    row.className = "admin-repeat-row admin-repeat-row--player";
    row.innerHTML =
      '<label class="admin-label admin-label--full">Name<input type="text" class="player-name" value="' + esc(data && data.name || "") + '" placeholder="Player name"></label>' +
      '<button type="button" class="btn-danger btn-sm admin-repeat-row__remove" aria-label="Remove player">✕</button>';
    row.querySelector(".admin-repeat-row__remove").onclick = function () { row.remove(); };
    container.appendChild(row);
  }

  function collectPlayers() {
    var rows = document.querySelectorAll("#players-editor .admin-repeat-row");
    var keys = {};
    return Array.from(rows).map(function (row, i) {
      var name = row.querySelector(".player-name").value.trim();
      if (!name) return null;
      var key = slugKey(name, i);
      var n = 1;
      while (keys[key]) { key = slugKey(name, i) + "_" + n++; }
      keys[key] = true;
      return { key: key, name: name };
    }).filter(Boolean);
  }

  function renderPlayersEditor(players) {
    var container = document.getElementById("players-editor");
    container.innerHTML = "";
    (players && players.length ? players : [{ name: "" }]).forEach(addPlayerRow);
  }

  function addHouseRow(data) {
    var tbody = document.getElementById("houses-editor");
    var tr = document.createElement("tr");
    var colors = (data && data.colors) || ["#006643", "#ffffff"];
    tr.dataset.colors = JSON.stringify(colors);
    var style = GWB.getHouseStyle(data || { house: "", colors: colors });
    tr.innerHTML =
      '<td class="house-rank">—</td>' +
      '<td><input type="text" class="house-name-input" value="' + esc(data && data.house || "") + '" placeholder="House name"></td>' +
      '<td><input type="number" class="house-points-input" value="' + (data ? data.points : 0) + '" min="0" step="0.5"></td>' +
      '<td><input type="text" class="house-logo-input" value="' + esc(data && data.logo || "") + '" placeholder="e.g. hamilton.png"></td>' +
      '<td><span class="admin-house-colors" style="background:' + style.bg + ';color:' + style.text + ';padding:4px 10px;border-radius:6px">' + style.bg + '</span></td>' +
      '<td><button type="button" class="btn-danger btn-sm house-remove-btn" aria-label="Remove house">✕</button></td>';
    tr.querySelector(".house-remove-btn").onclick = function () { tr.remove(); };
    tbody.appendChild(tr);
  }

  function renderHousesEditor(houses) {
    var tbody = document.getElementById("houses-editor");
    tbody.innerHTML = "";
    getHousesForEditor(houses).forEach(addHouseRow);
  }

  async function loadAdminData() {
    var sb = GWB.supabase();
    if (!sb) return;

    var cfgRes = await sb.from("app_config").select("*").eq("id", "main").single();
    if (cfgRes.data) {
      cachedConfig = cfgRes.data;
      document.getElementById("cfg-school-year").value = cfgRes.data.school_year || "2026";
      document.getElementById("cfg-tagline").value = cfgRes.data.spirit_tagline || "";
      document.getElementById("cfg-event-label").value = cfgRes.data.highlight_event_label || "";
      document.getElementById("cfg-event-date").value = toLocalInput(cfgRes.data.highlight_event_date);
      document.getElementById("cfg-quote-text").value = cfgRes.data.quote_text || "";
      document.getElementById("cfg-quote-cite").value = cfgRes.data.quote_cite || "";
      renderHousesEditor(cfgRes.data.house_leaderboard);
    } else {
      renderHousesEditor([]);
    }

    var matchRes = await sb.from("matches").select("*").order("sort_order");
    cachedMatches = matchRes.data || [];
    renderMatchList(cachedMatches);
    renderOverview(cachedMatches);
    await renderMessageList();
    await renderUsersEditor();
  }

  function filterUsers(users, query) {
    if (!query) return users;
    var q = query.toLowerCase();
    return users.filter(function (u) {
      return (u.display_name || "").toLowerCase().indexOf(q) !== -1 ||
        (u.email || "").toLowerCase().indexOf(q) !== -1;
    });
  }

  function formatMemberDate(iso) {
    if (!iso) return "—";
    return new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
  }

  async function renderUsersEditor(users) {
    var container = document.getElementById("users-editor");
    if (!container) return;
    if (!users) {
      cachedUsers = await GWB.fetchUserProfiles();
      users = cachedUsers;
    } else {
      cachedUsers = users;
    }
    var searchEl = document.getElementById("users-search");
    var filtered = filterUsers(users, searchEl ? searchEl.value.trim() : "");
    if (!users.length) {
      container.innerHTML = '<p class="empty-state">No members yet — create an account above or have them sign up on the login page.</p>';
      return;
    }
    if (!filtered.length) {
      container.innerHTML = '<p class="empty-state">No members match your search.</p>';
      return;
    }
    var currentUserId = session && session.user ? session.user.id : null;
    container.innerHTML =
      '<div class="table-wrapper"><table class="data-table admin-users-table"><thead><tr>' +
      "<th>Display Name</th><th>Email</th><th>Role</th><th>Tip Points</th><th>Joined</th><th></th>" +
      "</tr></thead><tbody>" +
      filtered.map(function (u) {
        var isAdmin = !!u.is_admin;
        var roleBadge = isAdmin
          ? '<span class="admin-role-badge admin-role-badge--admin">Admin</span>'
          : '<span class="admin-role-badge">Member</span>';
        var roleBtnLabel = isAdmin ? "Remove Admin" : "Make Admin";
        var roleBtnClass = isAdmin ? "btn-secondary btn-sm toggle-admin-btn toggle-admin-btn--revoke" : "btn-secondary btn-sm toggle-admin-btn";
        return (
          '<tr data-user-id="' + u.id + '" data-is-admin="' + isAdmin + '">' +
          '<td><input type="text" class="user-display-input" value="' + esc(u.display_name || "") + '"></td>' +
          '<td>' + esc(u.email || "—") + "</td>" +
          "<td>" + roleBadge + ' <button type="button" class="' + roleBtnClass + '">' + roleBtnLabel + "</button></td>" +
          '<td><input type="number" class="user-points-input" min="0" step="1" value="' + (u.tip_points || 0) + '"></td>' +
          "<td>" + formatMemberDate(u.created_at) + "</td>" +
          '<td class="admin-users-table__actions"><button type="button" class="btn-secondary btn-sm save-user-btn">Save</button></td>' +
          "</tr>"
        );
      }).join("") +
      "</tbody></table></div>";

    container.querySelectorAll(".save-user-btn").forEach(function (btn) {
      btn.onclick = async function () {
        var row = btn.closest("tr");
        var name = row.querySelector(".user-display-input").value.trim();
        var points = parseInt(row.querySelector(".user-points-input").value, 10);
        if (!name) return;
        if (isNaN(points) || points < 0) {
          toast("Tip points must be zero or greater", true);
          return;
        }
        var res = await GWB.updateUserProfile(row.dataset.userId, {
          display_name: name,
          tip_points: points,
        });
        if (res.error) toast(res.error.message, true);
        else {
          toast("Member updated");
          renderUsersEditor();
        }
      };
    });

    container.querySelectorAll(".toggle-admin-btn").forEach(function (btn) {
      btn.onclick = async function () {
        var row = btn.closest("tr");
        var userId = row.dataset.userId;
        var currentlyAdmin = row.dataset.isAdmin === "true";
        if (currentlyAdmin && userId === currentUserId) {
          var adminCount = await GWB.countAdmins();
          if (adminCount <= 1) {
            toast("You are the last admin — promote someone else first", true);
            return;
          }
        }
        var res = await GWB.setUserAdmin(userId, !currentlyAdmin);
        if (res.error) toast(res.error.message, true);
        else {
          toast(currentlyAdmin ? "Admin access removed" : "Admin access granted");
          renderUsersEditor();
        }
      };
    });
  }

  async function inviteUser(e) {
    e.preventDefault();
    var name = document.getElementById("invite-name").value.trim();
    var email = document.getElementById("invite-email").value.trim();
    var password = document.getElementById("invite-password").value;
    var makeAdmin = document.getElementById("invite-admin").checked;
    if (!name || !email || !password) return;
    var adminSession = session;
    try {
      var res = await GWB.signUp(email, password, name);
      if (res.error) throw res.error;
      var newUserId = res.data.user && res.data.user.id;
      var sessionSwitched = res.data.session && adminSession &&
        res.data.session.user.id !== adminSession.user.id;
      if (sessionSwitched) {
        await GWB.signOut();
        session = null;
        showLogin();
        toast("Account created — sign in again to continue.", false);
        document.getElementById("invite-form").reset();
        return;
      }
      if (newUserId && makeAdmin) {
        var adminRes = await GWB.setUserAdmin(newUserId, true);
        if (adminRes.error) throw adminRes.error;
      }
      toast(makeAdmin ? "Admin account created for " + email : "Member account created for " + email);
      document.getElementById("invite-form").reset();
      renderUsersEditor();
    } catch (err) {
      toast(err.message || "Could not create account", true);
    }
  }

  async function renderMessageList() {
    var list = document.getElementById("admin-message-list");
    if (!list) return;
    var messages = await GWB.loadAdminMessages();
    if (!messages.length) {
      list.innerHTML = '<p class="empty-state">No messages yet. Post your first announcement above.</p>';
      return;
    }
    list.innerHTML = messages.map(function (msg) {
      return (
        '<div class="admin-message-row" data-id="' + msg.id + '">' +
        GWB.buildAdminMessageHTML(msg) +
        '<div class="admin-message-row__actions">' +
        '<button type="button" class="btn-danger btn-sm" data-action="delete-msg">Delete</button>' +
        "</div></div>"
      );
    }).join("");

    list.querySelectorAll("[data-action=\"delete-msg\"]").forEach(function (btn) {
      btn.onclick = function () {
        var id = btn.closest(".admin-message-row").dataset.id;
        if (confirm("Delete this announcement?")) deleteMessage(id);
      };
    });
  }

  async function postMessage(e) {
    e.preventDefault();
    if (!session || !session.user) {
      toast("You must be signed in to post", true);
      return;
    }
    var sb = GWB.supabase();
    var title = document.getElementById("msg-title").value.trim();
    var role = document.getElementById("msg-role").value.trim();
    var body = document.getElementById("msg-body").value.trim();
    if (!role || !title || !body) {
      toast("Role, title and message are required", true);
      return;
    }
    var res = await sb.from("admin_messages").insert({
      title: title,
      body: body,
      author_name: GWB.getAuthorName(session.user),
      author_role: role,
      author_id: session.user.id,
    });
    if (res.error) {
      toast(res.error.message, true);
      return;
    }
    document.getElementById("msg-role").value = "";
    document.getElementById("msg-title").value = "";
    document.getElementById("msg-body").value = "";
    toast("Message published");
    renderMessageList();
  }

  async function deleteMessage(id) {
    var res = await GWB.supabase().from("admin_messages").delete().eq("id", id);
    if (res.error) {
      toast(res.error.message, true);
      return;
    }
    toast("Message deleted");
    renderMessageList();
  }

  async function renderOverview(matches) {
    var sb = GWB.supabase();
    var statsEl = document.getElementById("admin-stats");
    var active = matches.filter(function (m) { return m.is_active; });
    var featured = matches.find(function (m) { return m.is_featured; });
    var totalPotm = 0;

    if (sb && matches.length) {
      var potmRes = await sb.from("potm_votes").select("*");
      (potmRes.data || []).forEach(function (p) {
        Object.keys(p.votes || {}).forEach(function (k) { totalPotm += p.votes[k] || 0; });
      });
    }

    statsEl.innerHTML =
      '<div class="admin-stat-card"><span class="admin-stat-card__value">' + matches.length + '</span><span class="admin-stat-card__label">Total Fixtures</span></div>' +
      '<div class="admin-stat-card"><span class="admin-stat-card__value">' + active.length + '</span><span class="admin-stat-card__label">Active Fixtures</span></div>' +
      '<div class="admin-stat-card"><span class="admin-stat-card__value">' + totalPotm + '</span><span class="admin-stat-card__label">POTM Votes</span></div>' +
      (featured ? '<div class="admin-stat-card admin-stat-card--wide"><span class="admin-stat-card__label">Featured</span><span class="admin-stat-card__value admin-stat-card__value--sm">' + GWB.getMatchTitle(featured) + " — " + GWB.getMatchTeamName(featured) + " vs " + featured.opponent + '</span></div>' : "");
  }

  function renderMatchList(matches) {
    var list = document.getElementById("admin-match-list");
    if (!matches.length) {
      list.innerHTML = '<p class="empty-state">No matches yet. Click <strong>+ Add Match</strong> to create your first fixture.</p>';
      return;
    }
    list.innerHTML = matches.map(function (m) {
      var playerCount = (m.players || []).length;
      return (
        '<div class="admin-match-row" data-id="' + m.id + '">' +
        '<div class="admin-match-row__info">' +
        '<strong>' + GWB.getMatchTitle(m) + " — " + GWB.getMatchTeamName(m) + " vs " + m.opponent + "</strong>" +
        (m.result ? '<span class="admin-tag admin-tag--green">Result: ' + m.result + "</span>" : "") +
        '<span>' + new Date(m.kickoff_at).toLocaleString("en-AU") + " · " + m.venue + "</span>" +
        '<span class="admin-match-row__meta">' + playerCount + " player" + (playerCount !== 1 ? "s" : "") + " · Order " + m.sort_order + "</span>" +
        '<span class="admin-tags">' +
        (m.is_featured ? '<span class="admin-tag admin-tag--gold">Featured</span>' : "") +
        (m.is_active ? '<span class="admin-tag admin-tag--green">Active</span>' : '<span class="admin-tag">Inactive</span>') +
        "</span></div>" +
        '<div class="admin-match-row__actions">' +
        '<button type="button" class="btn-secondary btn-sm" data-action="duplicate">Duplicate</button>' +
        '<button type="button" class="btn-secondary btn-sm" data-action="edit">Edit</button>' +
        '<button type="button" class="btn-secondary btn-sm" data-action="reset-votes">Reset Votes</button>' +
        '<button type="button" class="btn-danger btn-sm" data-action="delete">Delete</button>' +
        "</div></div>"
      );
    }).join("");

    list.querySelectorAll(".admin-match-row").forEach(function (row) {
      var id = row.dataset.id;
      row.querySelector('[data-action="edit"]').onclick = function () {
        sbFetchMatch(id).then(openMatchForm);
      };
      row.querySelector('[data-action="duplicate"]').onclick = function () {
        sbFetchMatch(id).then(function (m) {
          if (!m) return;
          var copy = Object.assign({}, m, { id: null, title: m.title + " (Copy)", is_featured: false });
          openMatchForm(copy);
        });
      };
      row.querySelector('[data-action="delete"]').onclick = function () {
        if (confirm("Delete this match and all its votes?")) deleteMatch(id);
      };
      row.querySelector('[data-action="reset-votes"]').onclick = function () {
        if (confirm("Reset all POTM votes for this match?")) resetVotes(id);
      };
    });
  }

  async function sbFetchMatch(id) {
    var res = await GWB.supabase().from("matches").select("*").eq("id", id).single();
    return res.data;
  }

  function openMatchForm(match) {
    var wrap = document.getElementById("match-form-wrap");
    var isNew = !match || !match.id;
    wrap.classList.remove("is-hidden");
    switchTab("matches");
    wrap.scrollIntoView({ behavior: "smooth", block: "start" });

    document.getElementById("match-form-title").textContent = isNew ? "Add Match" : "Edit Match";
    document.getElementById("mf-id").value = isNew ? "" : match.id;
    document.getElementById("mf-title").value = match ? match.title : "";
    document.getElementById("mf-team-name").value = match ? (match.team_name || match.title) : "";
    document.getElementById("mf-opponent").value = match ? match.opponent : "";
    document.getElementById("mf-result").value = match && match.result ? match.result : "";
    document.getElementById("mf-venue").value = match ? match.venue : "";
    document.getElementById("mf-kickoff").value = match && match.kickoff_at ? toLocalInput(match.kickoff_at) : "";
    document.getElementById("mf-notes").value = match ? (match.notes || "") : "";
    document.getElementById("mf-map").value = match ? match.map_url : "";
    document.getElementById("mf-featured").checked = match ? match.is_featured : false;
    document.getElementById("mf-active").checked = match ? match.is_active : true;
    document.getElementById("mf-order").value = match ? match.sort_order : (cachedMatches.length + 1);

    var defaultPlayers = [
      { name: "Player A" },
      { name: "Player B" },
      { name: "Player C" },
    ];
    renderPlayersEditor(match && match.players && match.players.length ? match.players : defaultPlayers);
  }

  async function saveMatch(e) {
    e.preventDefault();
    var sb = GWB.supabase();
    var id = document.getElementById("mf-id").value;
    var players = collectPlayers();
    if (!players.length) {
      toast("Add at least one player for POTM voting", true);
      return;
    }

    var kickoffVal = document.getElementById("mf-kickoff").value;
    var kickoffIso = parseDateInput(kickoffVal);
    if (!kickoffIso) {
      toast("Please enter a valid kickoff date and time", true);
      return;
    }

    var resultVal = document.getElementById("mf-result").value;
    var payload = {
      title: document.getElementById("mf-title").value.trim(),
      team_name: document.getElementById("mf-team-name").value.trim(),
      opponent: document.getElementById("mf-opponent").value.trim(),
      result: resultVal || null,
      venue: document.getElementById("mf-venue").value.trim(),
      kickoff_at: kickoffIso,
      notes: document.getElementById("mf-notes").value.trim(),
      map_url: document.getElementById("mf-map").value.trim(),
      is_featured: document.getElementById("mf-featured").checked,
      is_active: document.getElementById("mf-active").checked,
      sort_order: parseInt(document.getElementById("mf-order").value, 10) || 0,
      players: players,
      updated_at: new Date().toISOString(),
    };

    if (payload.is_featured) {
      await sb.from("matches").update({ is_featured: false }).neq("id", id || "00000000-0000-0000-0000-000000000000");
    }

    var res;
    if (id) {
      res = await sb.from("matches").update(payload).eq("id", id);
    } else {
      res = await sb.from("matches").insert(payload).select().single();
      if (res.data) {
        await sb.from("potm_votes").insert({ match_id: res.data.id, votes: {} });
        await sb.from("match_predictions").insert({ match_id: res.data.id, bbc_win: 0, draw: 0, rival_win: 0 });
      }
    }
    if (res.error) {
      toast(res.error.message, true);
      return;
    }
    var matchId = id || (res.data && res.data.id);
    if (matchId && resultVal) {
      await GWB.awardTipPointsForMatch(matchId, resultVal);
    }
    document.getElementById("match-form-wrap").classList.add("is-hidden");
    toast(resultVal ? "Match saved — tip points awarded" : "Match saved");
    loadAdminData();
  }

  async function deleteMatch(id) {
    await GWB.supabase().from("matches").delete().eq("id", id);
    toast("Match deleted");
    loadAdminData();
  }

  async function resetVotes(id) {
    var sb = GWB.supabase();
    await sb.from("potm_votes").update({ votes: {} }).eq("match_id", id);
    toast("POTM votes reset");
    loadAdminData();
  }

  async function saveConfig() {
    var sb = GWB.supabase();
    var dateInput = document.getElementById("cfg-event-date").value;
    var highlightDate = parseDateInput(dateInput, cachedConfig && cachedConfig.highlight_event_date);
    if (!highlightDate) {
      toast(dateInput ? "Invalid highlight event date" : "Please set a highlight event date", true);
      return;
    }

    var res = await sb.from("app_config").update({
      school_year: document.getElementById("cfg-school-year").value.trim(),
      spirit_tagline: document.getElementById("cfg-tagline").value.trim(),
      highlight_event_label: document.getElementById("cfg-event-label").value.trim(),
      highlight_event_date: highlightDate,
      quote_text: document.getElementById("cfg-quote-text").value,
      quote_cite: document.getElementById("cfg-quote-cite").value,
      updated_at: new Date().toISOString(),
    }).eq("id", "main");
    if (res.error) toast(res.error.message, true);
    else {
      if (cachedConfig) cachedConfig.highlight_event_date = highlightDate;
      toast("Site settings saved");
    }
  }

  async function saveHouses() {
    var sb = GWB.supabase();
    var rows = Array.from(document.querySelectorAll("#houses-editor tr"));
    if (!rows.length) {
      toast("Add at least one house", true);
      return;
    }

    var houses = rows.map(function (tr) {
      var name = tr.querySelector(".house-name-input").value.trim();
      var storedColors = JSON.parse(tr.dataset.colors || "[]");
      var colors = storedColors.length ? storedColors : (HOUSE_COLORS[name] || ["#006643", "#ffffff"]);
      var logoInput = tr.querySelector(".house-logo-input");
      var logo = logoInput ? logoInput.value.trim() : "";
      var style = GWB.getHouseStyle({ house: name, colors: colors });
      return {
        house: name,
        points: parseFloat(tr.querySelector(".house-points-input").value) || 0,
        colors: colors.length ? colors : [style.bg],
        textColor: style.text,
        logo: logo,
        rank: 0,
      };
    }).filter(function (h) { return h.house; });

    if (!houses.length) {
      toast("Each house needs a name", true);
      return;
    }

    houses.sort(function (a, b) { return b.points - a.points; });
    var rank = 1;
    houses.forEach(function (h, i) {
      if (i > 0 && h.points < houses[i - 1].points) rank = i + 1;
      h.rank = rank;
    });

    var res = await sb.from("app_config").update({
      house_leaderboard: houses,
      updated_at: new Date().toISOString(),
    }).eq("id", "main");
    if (res.error) toast(res.error.message, true);
    else {
      renderHousesEditor(houses);
      toast("House points saved — ranks updated");
    }
  }
});
