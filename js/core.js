(function (global) {
  "use strict";

  var STORAGE = {
    uuid: "bbc_user_uuid",
    bucketList: "bbc_bucket_list",
    prediction: function (matchId) { return "bbc_prediction_" + matchId; },
    potm: function (matchId) { return "bbc_potm_" + matchId; },
  };

  var DEFAULT_HOUSES = [
    { house: "Birtles", points: 842, rank: 3, colors: ["#0077b6", "#ffffff", "#d4af37"] },
    { house: "Campbell", points: 756, rank: 7, colors: ["#ffd700", "#111111", "#ffffff"] },
    { house: "Cole", points: 910, rank: 1, colors: ["#7b2cbf", "#ffffff"] },
    { house: "Flynn", points: 688, rank: 9, colors: ["#0077b6", "#c62828"] },
    { house: "Hamilton", points: 801, rank: 5, colors: ["#0047ab", "#111111", "#ffffff"] },
    { house: "Knox", points: 874, rank: 2, colors: ["#c62828", "#ffffff", "#111111"] },
    { house: "McKenzie", points: 723, rank: 8, colors: ["#ff6f00", "#111111"] },
    { house: "Rudd", points: 819, rank: 4, colors: ["#d4af37", "#111111", "#006643"] },
    { house: "Wesley", points: 792, rank: 6, colors: ["#64b5f6", "#1565c0", "#ffffff"] },
    { house: "Wheller", points: 645, rank: 10, colors: ["#880e4f", "#111111", "#ffffff"] },
  ];

  var DEFAULT_BUCKET = [
    { id: "spirit-1", label: "Lead the Green-White-Black War Cry at a GPS fixture" },
    { id: "spirit-2", label: "Wear full school colours on matchday" },
    { id: "spirit-3", label: "Cheer for every BBC team — rugby, cricket, rowing & more" },
    { id: "spirit-4", label: "Represent your house at an inter-house event" },
    { id: "spirit-5", label: "Learn the BBC motto: Sit Sine Labe Decus" },
  ];

  var IMAGE_ASSETS = {
    appBg: { file: "app-bg.jpg", selector: "#app-bg-image", mode: "background" },
    heroBanner: { file: "hero-banner.jpg", selector: "#hero-banner", mode: "background" },
    bbcCrest: { file: "bbc-crest.png", selector: "#img-bbc-crest", mode: "img" },
    quoteBg: { file: "quote-bg.jpg", selector: "#quote-bg", mode: "background" },
  };

  var PREDICTION_KEYS = ["bbc_win", "draw", "rival_win"];
  var PREDICTION_LABELS = { bbc_win: "BBC Win", draw: "Draw", rival_win: "Rival Win" };

  var supabase = null;
  var supabaseReady = false;
  var appConfig = null;
  var matchesCache = [];
  var adminMessagesCache = [];
  var rootPath = "./";
  var imagePath = "assets/images/";

  function pad(n) { return String(n).padStart(2, "0"); }

  function getAuthorName(user) {
    if (!user) return "BBC Admin";
    var meta = user.user_metadata || {};
    if (meta.full_name) return meta.full_name;
    if (meta.name) return meta.name;
    if (meta.display_name) return meta.display_name;
    if (user.email) {
      var local = user.email.split("@")[0];
      return local.split(/[._-]+/).filter(Boolean).map(function (w) {
        return w.charAt(0).toUpperCase() + w.slice(1);
      }).join(" ");
    }
    return "BBC Admin";
  }

  function escHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getRootPath() {
    return document.body.getAttribute("data-root") || "./";
  }

  function initSupabase() {
    var cfg = global.GWB_CONFIG || {};
    if (typeof global.supabase === "undefined") return;
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) return;
    supabase = global.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    supabaseReady = true;
  }

  function getOrCreateUUID() {
    var id = localStorage.getItem(STORAGE.uuid);
    if (id) return id;
    id = crypto.randomUUID ? crypto.randomUUID() : "uuid-" + Date.now();
    localStorage.setItem(STORAGE.uuid, id);
    return id;
  }

  function getHighlightEvent() {
    if (!appConfig) return { label: "Next Event", date: new Date().toISOString() };
    return {
      label: appConfig.highlight_event_label || "Next Event",
      date: appConfig.highlight_event_date || appConfig.graduation_date,
    };
  }

  async function loadAppConfig() {
    var defaults = {
      school_year: "2026",
      spirit_tagline: "Green. White. Black. As One.",
      highlight_event_label: "Next GPS Fixture",
      highlight_event_date: "2026-06-14T14:30:00+10:00",
      graduation_date: "2026-11-13T09:00:00+10:00",
      quote_text: "There is no substitute for hard work and school spirit.",
      quote_cite: "BBC War Cry Tradition",
      house_leaderboard: DEFAULT_HOUSES,
      bucket_list: DEFAULT_BUCKET,
    };
    if (!supabaseReady) {
      appConfig = defaults;
      return appConfig;
    }
    var res = await supabase.from("app_config").select("*").eq("id", "main").single();
    if (res.error || !res.data) {
      appConfig = defaults;
    } else {
      appConfig = Object.assign({}, defaults, res.data);
      if (!appConfig.house_leaderboard || !appConfig.house_leaderboard.length) appConfig.house_leaderboard = DEFAULT_HOUSES;
      if (!appConfig.bucket_list || !appConfig.bucket_list.length) appConfig.bucket_list = DEFAULT_BUCKET;
    }
    return appConfig;
  }

  async function loadMatches(activeOnly) {
    if (!supabaseReady) {
      matchesCache = [{
        id: "demo-1",
        title: "First XV",
        opponent: "Nudgee College",
        venue: "Miskin Oval · GPS Round",
        kickoff_at: "2026-06-14T14:30:00+10:00",
        map_url: "https://www.google.com/maps/dir/?api=1&destination=Brisbane+Boys+College,+Toowong,+QLD",
        is_featured: true,
        is_active: true,
        sort_order: 1,
        notes: "",
        players: [
          { key: "player_a", name: "Player A" },
          { key: "player_b", name: "Player B" },
          { key: "player_c", name: "Player C" },
        ],
      }];
      return matchesCache;
    }
    var q = supabase.from("matches").select("*").order("sort_order", { ascending: true });
    if (activeOnly) q = q.eq("is_active", true);
    var res = await q;
    matchesCache = res.data || [];
    return matchesCache;
  }

  function getFeaturedMatch() {
    return matchesCache.find(function (m) { return m.is_featured; }) || matchesCache[0] || null;
  }

  async function loadAdminMessages(limit) {
    if (!supabaseReady) {
      adminMessagesCache = [];
      return adminMessagesCache;
    }
    var q = supabase.from("admin_messages").select("*").order("created_at", { ascending: false });
    if (limit) q = q.limit(limit);
    var res = await q;
    adminMessagesCache = res.data || [];
    return adminMessagesCache;
  }

  function authorInitials(name) {
    return (name || "A").split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) {
      return w.charAt(0).toUpperCase();
    }).join("");
  }

  function getAuthorRole(msg) {
    return (msg.author_role || "").trim();
  }

  function buildAuthorBylineHTML(msg) {
    var role = getAuthorRole(msg);
    var name = (msg.author_name || "").trim();
    if (role && name) {
      return (
        '<span class="author-byline">' +
        '<span class="author-byline__role">' + escHtml(role) + "</span>" +
        '<span class="author-byline__name">' + escHtml(name) + "</span>" +
        "</span>"
      );
    }
    if (role) {
      return '<span class="author-byline"><span class="author-byline__role">' + escHtml(role) + "</span></span>";
    }
    return '<span class="author-byline"><span class="author-byline__name">' + escHtml(name || "BBC Staff") + "</span></span>";
  }

  function avatarLabel(msg) {
    var role = getAuthorRole(msg);
    if (role) return authorInitials(role);
    return authorInitials(msg.author_name);
  }

  function buildHeroSpotlightHTML(msg) {
    var body = escHtml(msg.body).replace(/\n+/g, " ").trim();
    if (body.length > 200) body = body.slice(0, 197) + "…";
    return (
      '<aside class="hero-spotlight">' +
      '<span class="hero-spotlight__badge">Latest</span>' +
      '<h3 class="hero-spotlight__title">' + escHtml(msg.title) + "</h3>" +
      '<p class="hero-spotlight__body">' + body + "</p>" +
      '<div class="hero-spotlight__meta">' + buildAuthorBylineHTML(msg) + "</div>" +
      '<a class="hero-spotlight__link" href="' + rootPath + 'announcements/">View all announcements →</a>' +
      "</aside>"
    );
  }

  function renderHeroSpotlight() {
    var container = document.getElementById("hero-spotlight");
    var panel = document.getElementById("hero-panel");
    if (!container) return;
    var latest = adminMessagesCache[0];
    if (!latest) {
      container.innerHTML = "";
      container.classList.add("is-hidden");
      if (panel) panel.classList.remove("hero-panel--has-spotlight");
      return;
    }
    container.innerHTML = buildHeroSpotlightHTML(latest);
    container.classList.remove("is-hidden");
    if (panel) panel.classList.add("hero-panel--has-spotlight");
  }

  function buildAdminMessageHTML(msg) {
    var date = new Date(msg.created_at).toLocaleDateString("en-AU", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    var bodyHtml = escHtml(msg.body).replace(/\n/g, "<br>");
    return (
      '<article class="admin-message">' +
      '<header class="admin-message__header">' +
      '<h3 class="admin-message__title">' + escHtml(msg.title) + "</h3>" +
      '<p class="admin-message__meta">' + buildAuthorBylineHTML(msg) + " · " + date + "</p>" +
      "</header>" +
      '<div class="admin-message__body">' + bodyHtml + "</div>" +
      "</article>"
    );
  }

  function renderAdminMessages(containerId, opts) {
    opts = opts || {};
    var container = document.getElementById(containerId);
    if (!container) return;
    var list = opts.messages || adminMessagesCache;
    if (opts.skip) list = list.slice(opts.skip);
    var section = opts.hideSectionId ? document.getElementById(opts.hideSectionId) : null;
    if (!list.length) {
      container.innerHTML = "";
      if (section) section.classList.add("is-hidden");
      else if (!opts.skip) container.innerHTML = '<p class="empty-state">No announcements yet — check back soon.</p>';
      return;
    }
    if (section) section.classList.remove("is-hidden");
    container.innerHTML = list.map(buildAdminMessageHTML).join("");
  }

  function feedDateLabel(iso) {
    return new Date(iso).toLocaleDateString("en-AU", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  function feedTimeLabel(iso) {
    return new Date(iso).toLocaleTimeString("en-AU", {
      hour: "numeric",
      minute: "2-digit",
    });
  }

  function buildFeedPostHTML(msg) {
    var bodyHtml = escHtml(msg.body).replace(/\n/g, "<br>");
    return (
      '<article class="feed-post">' +
      '<div class="feed-post__avatar" aria-hidden="true">' + avatarLabel(msg) + "</div>" +
      '<div class="feed-post__content">' +
      '<header class="feed-post__header">' +
      buildAuthorBylineHTML(msg) +
      '<time class="feed-post__time" datetime="' + msg.created_at + '">' + feedTimeLabel(msg.created_at) + "</time>" +
      "</header>" +
      '<h3 class="feed-post__title">' + escHtml(msg.title) + "</h3>" +
      '<div class="feed-post__body">' + bodyHtml + "</div>" +
      "</div></article>"
    );
  }

  function renderAnnouncementsFeed(containerId) {
    var container = document.getElementById(containerId);
    if (!container) return;
    var list = adminMessagesCache.slice();
    if (!list.length) {
      container.innerHTML = '<p class="empty-state">No announcements yet — check back after the next admin post.</p>';
      return;
    }
    var html = [];
    var lastDate = "";
    list.forEach(function (msg) {
      var dateKey = new Date(msg.created_at).toDateString();
      if (dateKey !== lastDate) {
        html.push('<div class="feed-date-divider"><span>' + feedDateLabel(msg.created_at) + "</span></div>");
        lastDate = dateKey;
      }
      html.push(buildFeedPostHTML(msg));
    });
    container.innerHTML = html.join("");
  }

  function getNextKickoffMatch() {
    var now = Date.now();
    var upcoming = matchesCache
      .filter(function (m) { return m.is_active && new Date(m.kickoff_at).getTime() > now; })
      .sort(function (a, b) { return new Date(a.kickoff_at) - new Date(b.kickoff_at); });
    return upcoming[0] || getFeaturedMatch();
  }

  function timeRemaining(isoDate) {
    var diff = new Date(isoDate).getTime() - Date.now();
    if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
    var s = Math.floor(diff / 1000);
    var m = Math.floor(s / 60);
    var h = Math.floor(m / 60);
    var d = Math.floor(h / 24);
    return { days: d, hours: h % 24, minutes: m % 60, seconds: s % 60, expired: false };
  }

  function formatKickoff(iso) {
    var r = timeRemaining(iso);
    var totalH = r.days * 24 + r.hours;
    return pad(totalH) + ":" + pad(r.minutes) + ":" + pad(r.seconds);
  }

  function computePercentages(counts, keys) {
    var total = keys.reduce(function (s, k) { return s + (counts[k] || 0); }, 0);
    if (!total) {
      var z = {};
      keys.forEach(function (k) { z[k] = 0; });
      return z;
    }
    var p = {};
    keys.forEach(function (k) { p[k] = Math.round(((counts[k] || 0) / total) * 100); });
    return p;
  }

  function buildShellNav() {
    var current = document.body.getAttribute("data-page") || "dashboard";
    rootPath = getRootPath();
    var sidebar = document.querySelector(".sidebar-nav");
    var mobile = document.querySelector(".mobile-nav");
    if (!sidebar) return;

    sidebar.innerHTML = "";
    if (mobile) mobile.innerHTML = "";

    global.GWB_NAV.forEach(function (item) {
      var href = rootPath + item.segment;
      var a = document.createElement("a");
      a.href = href;
      a.className = "sidebar-nav__link" + (item.page === current ? " is-active" : "");
      a.innerHTML = '<span class="sidebar-nav__icon">' + item.icon + "</span> " + item.label;
      sidebar.appendChild(a);

      if (mobile) {
        var m = document.createElement("a");
        m.href = href;
        m.className = "mobile-nav__link" + (item.page === current ? " is-active" : "");
        m.innerHTML = "<span>" + item.icon + "</span>" + item.label;
        mobile.appendChild(m);
      }
    });

    var adminLink = document.createElement("a");
    adminLink.href = rootPath + "admin/";
    adminLink.className = "sidebar-nav__link sidebar-nav__link--admin";
    adminLink.innerHTML = '<span class="sidebar-nav__icon">⚙</span> Admin';
    sidebar.appendChild(adminLink);

    initShellToggle();
  }

  function initShellToggle() {
    var sidebar = document.querySelector(".app-sidebar");
    var toggle = document.getElementById("sidebar-toggle");
    var backdrop = document.getElementById("sidebar-backdrop");
    function close() {
      if (sidebar) sidebar.classList.remove("is-open");
      if (backdrop) backdrop.classList.remove("is-visible");
    }
    function open() {
      if (sidebar) sidebar.classList.add("is-open");
      if (backdrop) backdrop.classList.add("is-visible");
    }
    if (toggle) toggle.onclick = function () {
      sidebar && sidebar.classList.contains("is-open") ? close() : open();
    };
    if (backdrop) backdrop.onclick = close;
  }

  function setTopbar(title, subtitle) {
    var el = document.getElementById("topbar-section");
    if (el && title) el.textContent = title;
    var t = document.querySelector(".app-topbar__title");
    if (t && subtitle) t.textContent = subtitle;
  }

  function applyBranding() {
    if (!appConfig) return;
    document.querySelectorAll(".app-sidebar__cohort").forEach(function (el) {
      el.textContent = "BBC Spirit " + (appConfig.school_year || "2026");
    });
    var heroSub = document.querySelector(".hero-panel__sub");
    if (heroSub) heroSub.textContent = "Brisbane Boys' College Spirit Hub";
    var tagline = document.querySelector(".hero-panel__headline");
    if (tagline && appConfig.spirit_tagline) {
      var parts = appConfig.spirit_tagline.split(". ");
      if (parts.length >= 3) {
        tagline.innerHTML = parts.slice(0, 2).join(". ") + ".<br>" + parts.slice(2).join(". ");
      }
    }
  }

  function updateTopbarTimers() {
    if (!appConfig) return;
    var eventEl = document.getElementById("topbar-event-days");
    var kick = document.getElementById("topbar-kickoff");
    var highlight = getHighlightEvent();
    if (eventEl) {
      var er = timeRemaining(highlight.date);
      eventEl.textContent = er.days + "d";
    }
    var next = getNextKickoffMatch();
    if (kick && next) kick.textContent = formatKickoff(next.kickoff_at);
  }

  function initParticles() {
    var c = document.getElementById("particles");
    if (!c) return;
    var colors = ["#006643", "#00a86b", "#ffffff", "#d4af37"];
    for (var i = 0; i < 20; i++) {
      var p = document.createElement("div");
      p.className = "particle";
      p.style.left = Math.random() * 100 + "%";
      p.style.background = colors[Math.floor(Math.random() * colors.length)];
      p.style.animationDuration = 8 + Math.random() * 12 + "s";
      p.style.animationDelay = Math.random() * 10 + "s";
      c.appendChild(p);
    }
  }

  function initImages() {
    imagePath = rootPath + "assets/images/";
    Object.keys(IMAGE_ASSETS).forEach(function (key) {
      var asset = IMAGE_ASSETS[key];
      var el = document.querySelector(asset.selector);
      if (!el) return;
      var path = imagePath + asset.file;
      var img = new Image();
      img.onload = function () {
        if (asset.mode === "background") {
          el.style.backgroundImage = "url('" + path + "')";
          el.classList.add("has-image");
        } else {
          el.src = path;
          el.classList.add("has-image");
          el.classList.remove("is-placeholder");
        }
      };
      img.onerror = function () {
        if (asset.fallback) {
          var fb = new Image();
          fb.onload = function () {
            var fbPath = imagePath + asset.fallback;
            if (asset.mode === "background") {
              el.style.backgroundImage = "url('" + fbPath + "')";
              el.classList.add("has-image");
            } else {
              el.src = fbPath;
              el.classList.add("has-image");
              el.classList.remove("is-placeholder");
            }
          };
          fb.src = imagePath + asset.fallback;
        }
      };
      img.src = path;
    });
  }

  function triggerConfetti() {
    var canvas = document.getElementById("confetti-canvas");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    var colors = ["#006643", "#00a86b", "#ffffff", "#111111", "#d4af37"];
    var pieces = Array.from({ length: 80 }, function () {
      return {
        x: canvas.width / 2 + (Math.random() - 0.5) * 200,
        y: canvas.height / 2,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        vx: (Math.random() - 0.5) * 14,
        vy: -8 - Math.random() * 10,
        rot: Math.random() * 360,
        rv: (Math.random() - 0.5) * 12,
        life: 1,
      };
    });
    var frame = 0;
    (function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      var alive = false;
      pieces.forEach(function (p) {
        if (p.life <= 0) return;
        alive = true;
        p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.rot += p.rv; p.life -= 0.012;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot * Math.PI / 180);
        ctx.globalAlpha = Math.max(p.life, 0);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (alive && frame++ < 120) requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    })();
  }

  function renderSpiritCountdown(containerId) {
    var el = document.getElementById(containerId);
    if (!el || !appConfig) return;
    var highlight = getHighlightEvent();
    function tick() {
      var r = timeRemaining(highlight.date);
      el.querySelector("#grad-days").textContent = pad(r.days);
      el.querySelector("#grad-hours").textContent = pad(r.hours);
      el.querySelector("#grad-minutes").textContent = pad(r.minutes);
      el.querySelector("#grad-seconds").textContent = pad(r.seconds);
      var sub = document.getElementById("graduation-date-label");
      if (sub) {
        sub.textContent = highlight.label + " — " + new Date(highlight.date).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
      }
    }
    tick();
    setInterval(tick, 1000);
  }

  function renderHouseTable(tbodyId, houses) {
    var tbody = document.getElementById(tbodyId);
    if (!tbody) return;
    tbody.innerHTML = "";
    (houses || DEFAULT_HOUSES).forEach(function (entry) {
      var tr = document.createElement("tr");
      if (entry.rank === 1) tr.className = "rank-1";
      tr.innerHTML = "<td>" + entry.rank + "</td><td><span class=\"house-color-dot\" style=\"background:linear-gradient(135deg," + entry.colors.join(",") + ")\"></span>" + entry.house + "</td><td>" + Number(entry.points).toLocaleString() + "</td>";
      tbody.appendChild(tr);
    });
  }

  function renderQuote(blockId) {
    var block = document.getElementById(blockId);
    if (!block || !appConfig) return;
    block.querySelector(".quote-block__text").textContent = appConfig.quote_text;
    block.querySelector(".quote-block__cite").textContent = "— " + appConfig.quote_cite;
  }

  function renderBucketList(containerId, items) {
    var container = document.getElementById(containerId);
    if (!container) return;
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORAGE.bucketList) || "{}"); } catch (e) {}
    container.innerHTML = "";
    (items || DEFAULT_BUCKET).forEach(function (item) {
      var li = document.createElement("li");
      li.className = "bucket-item" + (saved[item.id] ? " bucket-item--checked" : "");
      li.innerHTML = '<input type="checkbox" id="' + item.id + '" ' + (saved[item.id] ? "checked" : "") + '><label class="bucket-item__label" for="' + item.id + '">' + item.label + "</label>";
      li.querySelector("input").addEventListener("change", function (e) {
        saved[item.id] = e.target.checked;
        localStorage.setItem(STORAGE.bucketList, JSON.stringify(saved));
        li.classList.toggle("bucket-item--checked", e.target.checked);
        if (e.target.checked) triggerConfetti();
      });
      container.appendChild(li);
    });
  }

  function buildMatchCardHTML(match, compact, opts) {
    opts = opts || {};
    var showBadge = opts.showFeaturedBadge !== false;
    var r = timeRemaining(match.kickoff_at);
    var totalH = r.days * 24 + r.hours;
    var status = r.expired ? "FULL TIME" : "UPCOMING";
    var notesHtml = match.notes ? '<p class="match-card__notes">' + match.notes + "</p>" : "";
    return (
      '<article class="match-card' + (match.is_featured ? " match-card--featured" : "") + (compact ? " match-card--compact" : "") + '" data-match-id="' + match.id + '">' +
      (match.is_featured && showBadge ? '<span class="match-card__badge">Featured</span>' : "") +
      '<div class="match-card__header"><span class="match-card__title">' + match.title + "</span><span class=\"match-card__status\">" + status + "</span></div>" +
      '<p class="fixture-display"><span class="fixture-display__vs">' + match.title + '</span><span class="fixture-display__divider">vs</span><span class="fixture-display__rival">' + match.opponent + "</span></p>" +
      '<p class="fixture-venue">' + match.venue + "</p>" +
      notesHtml +
      '<div class="match-card__countdown" data-kickoff="' + match.kickoff_at + '">' +
      '<span class="matchday-countdown__value match-card__hours">' + pad(totalH) + '</span>:<span class="matchday-countdown__value match-card__minutes">' + pad(r.minutes) + '</span>:<span class="matchday-countdown__value match-card__seconds">' + pad(r.seconds) + "</span>" +
      "</div>" +
      '<div class="match-card__actions">' +
      '<a class="map-button map-button--sm" href="' + (match.map_url || "#") + '" target="_blank" rel="noopener">📍 Directions</a>' +
      '<a class="btn-secondary" href="' + rootPath + 'voting/?match=' + match.id + '">Vote →</a>' +
      "</div></article>"
    );
  }

  function startMatchCardCountdowns() {
    document.querySelectorAll(".match-card__countdown").forEach(function (el) {
      var iso = el.getAttribute("data-kickoff");
      if (!iso) return;
      function tick() {
        var r = timeRemaining(iso);
        var h = el.querySelector(".match-card__hours");
        var m = el.querySelector(".match-card__minutes");
        var s = el.querySelector(".match-card__seconds");
        if (h) h.textContent = pad(r.days * 24 + r.hours);
        if (m) m.textContent = pad(r.minutes);
        if (s) s.textContent = pad(r.seconds);
      }
      tick();
      setInterval(tick, 1000);
    });
  }

  async function fetchPredictions(matchId) {
    if (!supabaseReady) return { bbc_win: 12, draw: 3, rival_win: 7 };
    var res = await supabase.from("match_predictions").select("*").eq("match_id", matchId).single();
    if (res.error || !res.data) return { bbc_win: 0, draw: 0, rival_win: 0 };
    return res.data;
  }

  async function fetchPotm(matchId) {
    if (!supabaseReady) return { votes: { player_a: 8, player_b: 15, player_c: 6 } };
    var res = await supabase.from("potm_votes").select("*").eq("match_id", matchId).single();
    if (res.error || !res.data) return { votes: {} };
    return res.data;
  }

  async function castPrediction(matchId, field) {
    if (localStorage.getItem(STORAGE.prediction(matchId))) return null;
    if (!supabaseReady) {
      localStorage.setItem(STORAGE.prediction(matchId), field);
      var d = { bbc_win: 12, draw: 3, rival_win: 7 };
      d[field] = (d[field] || 0) + 1;
      return d;
    }
    var row = await fetchPredictions(matchId);
    if (!row.match_id) {
      await supabase.from("match_predictions").insert({ match_id: matchId, bbc_win: 0, draw: 0, rival_win: 0 });
      row = { bbc_win: 0, draw: 0, rival_win: 0 };
    }
    var upd = {};
    upd[field] = (row[field] || 0) + 1;
    upd.updated_at = new Date().toISOString();
    await supabase.from("match_predictions").update(upd).eq("match_id", matchId);
    localStorage.setItem(STORAGE.prediction(matchId), field);
    return fetchPredictions(matchId);
  }

  async function castPotm(matchId, playerKey) {
    if (localStorage.getItem(STORAGE.potm(matchId))) return null;
    if (!supabaseReady) {
      localStorage.setItem(STORAGE.potm(matchId), playerKey);
      var d = { player_a: 8, player_b: 15, player_c: 6 };
      d[playerKey] = (d[playerKey] || 0) + 1;
      return d;
    }
    var row = await fetchPotm(matchId);
    var votes = row.votes || {};
    if (!row.match_id) {
      await supabase.from("potm_votes").insert({ match_id: matchId, votes: {} });
      votes = {};
    }
    votes[playerKey] = (votes[playerKey] || 0) + 1;
    await supabase.from("potm_votes").update({ votes: votes, updated_at: new Date().toISOString() }).eq("match_id", matchId);
    localStorage.setItem(STORAGE.potm(matchId), playerKey);
    var updated = await fetchPotm(matchId);
    return updated.votes || {};
  }

  async function getSession() {
    if (!supabaseReady) return null;
    var res = await supabase.auth.getSession();
    return res.data.session;
  }

  async function signIn(email, password) {
    if (!supabaseReady) throw new Error("Supabase not configured");
    return supabase.auth.signInWithPassword({ email: email, password: password });
  }

  async function signOut() {
    if (!supabaseReady) return;
    return supabase.auth.signOut();
  }

  async function initBase(pageTitle) {
    rootPath = getRootPath();
    getOrCreateUUID();
    initSupabase();
    buildShellNav();
    initParticles();
    initImages();
    await loadAppConfig();
    await loadMatches(true);
    await loadAdminMessages(10);
    applyBranding();
    setTopbar(pageTitle, "The Green, White & Black Hub");
    updateTopbarTimers();
    setInterval(updateTopbarTimers, 1000);
    window.addEventListener("resize", function () {
      var c = document.getElementById("confetti-canvas");
      if (c) { c.width = innerWidth; c.height = innerHeight; }
    });
  }

  global.GWB = {
    initBase: initBase,
    loadMatches: loadMatches,
    loadAppConfig: loadAppConfig,
    getFeaturedMatch: getFeaturedMatch,
    getNextKickoffMatch: getNextKickoffMatch,
    matchesCache: function () { return matchesCache; },
    appConfig: function () { return appConfig; },
    getHighlightEvent: getHighlightEvent,
    renderSpiritCountdown: renderSpiritCountdown,
    renderGraduationCountdown: renderSpiritCountdown,
    renderHouseTable: renderHouseTable,
    renderQuote: renderQuote,
    renderBucketList: renderBucketList,
    buildMatchCardHTML: buildMatchCardHTML,
    getDefaultHouses: function () { return DEFAULT_HOUSES.slice(); },
    startMatchCardCountdowns: startMatchCardCountdowns,
    fetchPredictions: fetchPredictions,
    fetchPotm: fetchPotm,
    castPrediction: castPrediction,
    castPotm: castPotm,
    computePercentages: computePercentages,
    triggerConfetti: triggerConfetti,
    getRootPath: getRootPath,
    PREDICTION_KEYS: PREDICTION_KEYS,
    PREDICTION_LABELS: PREDICTION_LABELS,
    STORAGE: STORAGE,
    supabase: function () { return supabase; },
    supabaseReady: function () { return supabaseReady; },
    getSession: getSession,
    signIn: signIn,
    signOut: signOut,
    getAuthorName: getAuthorName,
    loadAdminMessages: loadAdminMessages,
    adminMessagesCache: function () { return adminMessagesCache; },
    buildAdminMessageHTML: buildAdminMessageHTML,
    buildHeroSpotlightHTML: buildHeroSpotlightHTML,
    renderHeroSpotlight: renderHeroSpotlight,
    renderAnnouncementsFeed: renderAnnouncementsFeed,
    renderAdminMessages: renderAdminMessages,
    timeRemaining: timeRemaining,
    pad: pad,
    formatKickoff: formatKickoff,
  };
})(window);
