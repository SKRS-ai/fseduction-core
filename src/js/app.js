/* FSeduction — age gate, mobile nav, tube filters, search (overhaul Dec 31, 2026) */
(function () {
  "use strict";
  /* ---- analytics data layer ----
     Lightweight event record: every tracked event lands in window.FSD_ANALYTICS
     and window.dataLayer (if a tag manager ever provides one), and is mirrored
     to a capped localStorage log (fsd_analytics_log) so events survive page
     loads until a real analytics endpoint is connected. */
  window.FSD_ANALYTICS = window.FSD_ANALYTICS || [];
  function fsdTrack(event, data) {
    var rec = { event: event, ts: new Date().toISOString(), data: data || {} };
    window.FSD_ANALYTICS.push(rec);
    if (window.dataLayer) window.dataLayer.push(rec);
    try {
      var log = JSON.parse(localStorage.getItem("fsd_analytics_log") || "[]");
      log.push(rec); if (log.length > 200) log = log.slice(-200);
      localStorage.setItem("fsd_analytics_log", JSON.stringify(log));
    } catch (e) {}
  }
  window.fsdTrack = fsdTrack;

  var KEY = "fsd_age_ack_v1";
  function acked() { try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; } }
  function setAck() { try { localStorage.setItem(KEY, "1"); } catch (e) {} }
  /* Age confirmation is ONE AND DONE: a single click on the 18+ gate stores
     the confirmation (localStorage, inherited by every page and every later
     visit — the gate never re-appears) and records the verification event in
     the analytics layer. No repeat warnings, no per-page popups. */
  function confirmAge(method) {
    setAck();
    var rec = { confirmed_at: new Date().toISOString(), method: method };
    try { localStorage.setItem("fsd_age_verified", JSON.stringify(rec)); } catch (e) {}
    fsdTrack("age_verified", rec);
  }
  var gate = document.getElementById("ageGate");
  if (gate) {
    if (!acked()) { gate.hidden = false; document.body.style.overflow = "hidden"; }
    var enter = document.getElementById("ageEnter");
    if (enter) enter.addEventListener("click", function () {
      confirmAge("gate-click"); gate.hidden = true; document.body.style.overflow = "";
    });
  }
  var pageEnter = document.getElementById("ageEnterPage");
  if (pageEnter) pageEnter.addEventListener("click", function () { confirmAge("age-gate-page"); });

  var btn = document.getElementById("menuBtn"), mnav = document.getElementById("mobileNav");
  if (btn && mnav) btn.addEventListener("click", function () {
    var open = mnav.classList.toggle("open");
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  });

  /* ---- tube filters (videos pages) ---- */
  var grid = document.getElementById("videoGrid");
  if (grid) {
    var state = { cat: "all", dur: "all", acc: "all" };
    var cards = Array.prototype.slice.call(grid.querySelectorAll(".video-card"));
    var count = document.getElementById("resultCount"), empty = document.getElementById("emptyNote");
    function apply() {
      var shown = 0;
      cards.forEach(function (c) {
        var ok = (state.cat === "all" || (c.dataset.cats || "").split(" ").indexOf(state.cat) > -1)
          && (state.dur === "all" || c.dataset.dur === state.dur)
          && (state.acc === "all" || c.dataset.acc === state.acc);
        c.style.display = ok ? "" : "none"; if (ok) shown++;
      });
      if (count) count.textContent = shown + " of " + cards.length + " videos on this page match";
      if (empty) empty.hidden = shown !== 0;
    }
    function wire(attr, key) {
      document.querySelectorAll("[data-" + attr + "]").forEach(function (b) {
        b.addEventListener("click", function () {
          document.querySelectorAll("[data-" + attr + "]").forEach(function (x) { x.classList.remove("active"); });
          b.classList.add("active"); state[key] = b.getAttribute("data-" + attr); apply();
        });
      });
    }
    wire("filter-cat", "cat"); wire("filter-dur", "dur"); wire("filter-acc", "acc");
    var sort = document.getElementById("sortSelect");
    if (sort) sort.addEventListener("change", function () {
      var v = sort.value;
      var sorted = cards.slice().sort(function (a, b) {
        if (v === "long") return (+b.dataset.secs) - (+a.dataset.secs);
        if (v === "short") return (+a.dataset.secs) - (+b.dataset.secs);
        if (v === "az") return a.dataset.title.localeCompare(b.dataset.title);
        return 0;
      });
      sorted.forEach(function (c) { grid.appendChild(c); });
      cards = sorted; apply();
    });
    apply();
  }

  /* ---- search page ---- */
  var form = document.getElementById("searchForm");
  if (form && window.FSD_CATALOG) {
    var input = document.getElementById("searchInput"), results = document.getElementById("searchResults"), scount = document.getElementById("searchCount");
    function render(q) {
      q = (q || "").trim().toLowerCase();
      var hits = window.FSD_CATALOG.filter(function (it) {
        if (!q) return true;
        var hay = (it.title + " " + it.source_name + " " + it.categories.join(" ") + " " + it.source_tags.join(" ") + " " + it.performers.join(" ")).toLowerCase();
        return q.split(/\s+/).every(function (w) { return hay.indexOf(w) > -1; });
      });
      results.innerHTML = hits.map(function (it) {
        return '<article class="video-card"><a href="watch/' + it.slug + '.html"><div class="video-thumb">'
          + '<img src="' + it.thumbnail + '" alt="" loading="lazy"><span class="video-duration">' + it.duration + '</span><span class="badge-free">FREE</span></div>'
          + '<div class="video-info"><h3>' + it.title.replace(/</g, "&lt;") + '</h3>'
          + '<div class="video-meta"><span class="tag">' + it.primary_category + '</span><span>•</span><span>' + it.source_name + '</span></div></div></a></article>';
      }).join("");
      scount.textContent = hits.length + " result" + (hits.length === 1 ? "" : "s") + (q ? " for “" + q + "”" : " — the full free catalog");
    }
    form.addEventListener("submit", function (e) { e.preventDefault(); render(input.value); });
    input.addEventListener("input", function () { render(input.value); });
    var qs = new URLSearchParams(location.search).get("q");
    if (qs) { input.value = qs; }
    render(qs || "");
  }

  /* ---- directory: affiliate link builder ----
     Single choke point for outbound directory links. A profile's JOIN target
     resolves as: affiliate_join_url (already tracked, used verbatim) >
     join_url wrapped in the profile's affiliate program tracking_template
     (the {url} placeholder) via fsdOut > join_url > website_url. Programs
     live in window.FSD_PROFILES.affiliates.programs (directory-profiles.json);
     until a program is registered every template is null and links pass
     through unchanged. */
  function fsdOut(url, programId) {
    if (!url) return url;
    var aff = window.FSD_PROFILES && window.FSD_PROFILES.affiliates;
    if (programId && aff && aff.programs) {
      for (var i = 0; i < aff.programs.length; i++) {
        var pr = aff.programs[i];
        if (pr.id === programId && pr.tracking_template) {
          return pr.tracking_template.replace("{url}", encodeURIComponent(url));
        }
      }
    }
    return url;
  }
  window.fsdOut = fsdOut;
  function profileJoin(p) {
    if (p.affiliate_join_url) return { url: p.affiliate_join_url, tracked: true };
    if (p.join_url) return { url: fsdOut(p.join_url, p.affiliate_program), tracked: !!p.affiliate_program };
    if (p.website_url) return { url: p.website_url, tracked: false };
    return { url: "", tracked: false };
  }
  /* Route server-rendered JOIN anchors (grid cards, profile pages) through
     the same builder, keyed by the data-fsd-join slug. */
  if (window.FSD_PROFILES) {
    var bySlug = {};
    window.FSD_PROFILES.profiles.forEach(function (p) { bySlug[p.slug] = p; });
    document.querySelectorAll("[data-fsd-join]").forEach(function (a) {
      var p = bySlug[a.getAttribute("data-fsd-join")];
      if (!p) return;
      var j = profileJoin(p);
      if (j.url) a.href = j.url;
    });
  }

  /* ---- directory: flip-through deck + grid filters (shared state) ---- */
  function escHtml(s) { return String(s == null ? "" : s).replace(/</g, "&lt;").replace(/"/g, "&quot;"); }
  function initials(name) {
    var parts = String(name).split(/[\s.]+/).filter(Boolean);
    return (parts.length >= 2 ? parts[0][0] + parts[1][0] : String(name).slice(0, 2)).toUpperCase();
  }
  var TYPE_LABEL = { studio: "Studio / Network", star: "Independent Star", onlyfans: "OnlyFans Creator" };
  function joinBtn(p, big) {
    var j = profileJoin(p);
    if (!j.url) return "";
    var label = (p.affiliate_join_url || p.join_url) ? "Join " + escHtml(p.name) + " &rarr;" : "Join via Official Site &rarr;";
    return '<a href="' + escHtml(j.url) + '" class="btn btn-primary join-btn' + (big ? " big" : "") + '" target="_blank" rel="noopener nofollow sponsored">' + label + "</a>";
  }
  var dirState = { type: "all", cat: null, shuffle: false };
  var deck = document.getElementById("dirDeck");
  var dirGrid = document.getElementById("dirGrid");
  if (window.FSD_PROFILES && (deck || dirGrid)) {
    var allProfiles = window.FSD_PROFILES.profiles.slice();
    var rank = { spotlight: 0, featured: 1, certified: 2 };
    allProfiles.sort(function (a, b) {
      var r = (rank[a.ad_tier] == null ? 3 : rank[a.ad_tier]) - (rank[b.ad_tier] == null ? 3 : rank[b.ad_tier]);
      return r !== 0 ? r : a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
    var adSlot = null;
    (window.FSD_PROFILES.ad_slots || []).forEach(function (s) { if (s.placement === "deck") adSlot = s; });
    function matches(p) {
      return (dirState.type === "all" || p.type === dirState.type)
        && (!dirState.cat || (p.categories || []).indexOf(dirState.cat) > -1);
    }
    function shuffled(arr) {
      var a = arr.slice();
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
      return a;
    }
    /* ---- daisy-chain engine ----
       The deck is a chain, not a cul-de-sac. After every CHAIN_EVERY profiles
       a chain card is woven in, cycling [related profile -> house/affiliate
       ad slot -> section jump]:
       - related profile: shares the most categories with the profile just
         shown (ties broken by same type, then tier/name; the salt rotates
         through equals so repeat flips surface different links);
       - ad slot: the deck house/affiliate slot, only in the unfiltered All
         view (the original interstitial rule);
       - section jump: Studios / Stars / OnlyFans / Categories / Membership,
         rotating — its button applies the matching directory filter, scrolls
         to the category shelf, or leaves for the members page.
       A visitor flipping profiles therefore keeps meeting the next profile,
       the next section and the join advertising — no dead ends. */
    var CHAIN_EVERY = 4;
    function relatedTo(p, pool, salt) {
      var scored = [];
      pool.forEach(function (q) {
        if (q.slug === p.slug) return;
        var shared = (q.categories || []).filter(function (c) { return (p.categories || []).indexOf(c) > -1; }).length;
        var s = shared * 10 + (q.type === p.type ? 3 : 0);
        if (s > 0) scored.push({ q: q, s: s });
      });
      if (!scored.length) return null;
      scored.sort(function (a, b) { return b.s - a.s || a.q.name.localeCompare(b.q.name); });
      var top = scored.filter(function (x) { return x.s === scored[0].s; });
      return top[salt % top.length].q;
    }
    var CHAIN_SECTIONS = [
      { type: "studio", label: "Studios & Networks", blurb: "Flip the studio side of the industry — networks, labels and platforms." },
      { type: "star", label: "Independent Stars", blurb: "Performer-owned brands and official memberships." },
      { type: "onlyfans", label: "OnlyFans Creators", blurb: "The creator economy's top subscription pages." },
      { type: "categories", label: "Browse by Category", blurb: "Every niche in the directory, one tap away." },
      { type: "membership", label: "Join the Network", blurb: "One membership for FSeduction Premium — plus member doors across the directory." }
    ];
    function deckList() {
      var base = allProfiles.filter(matches);
      if (dirState.shuffle) base = shuffled(base);
      if (base.length < 3) return base;
      var pool = base.length > 6 ? base : allProfiles;
      var out = [], chainN = 0;
      base.forEach(function (p, i) {
        out.push(p);
        if ((i + 1) % CHAIN_EVERY === 0 && i < base.length - 1) {
          var kind = chainN % 3;
          if (kind === 0) {
            var rel = relatedTo(p, pool, chainN);
            if (rel) out.push({ chain: "profile", profile: rel, after: p });
          } else if (kind === 1) {
            if (adSlot && dirState.type === "all" && !dirState.cat) {
              out.push({ ad: true, slot: adSlot });
            } else {
              var rel2 = relatedTo(p, pool, chainN + 1);
              if (rel2) out.push({ chain: "profile", profile: rel2, after: p });
            }
          } else {
            out.push({ chain: "section", section: CHAIN_SECTIONS[Math.floor(chainN / 3) % CHAIN_SECTIONS.length] });
          }
          chainN++;
        }
      });
      return out;
    }
    var list = deckList(), idx = 0;
    var cardEl = document.getElementById("deckCard"), countEl = document.getElementById("deckCount");
    function renderDeck() {
      if (!cardEl || !list.length) { if (countEl) countEl.textContent = ""; return; }
      var p = list[idx];
      if (p.chain === "profile") {
        var r = p.profile;
        var rhero = (r.media && r.media.hero) ? '<div class="deck-hero"><img src="' + escHtml(r.media.hero.src) + '" alt="" loading="lazy" decoding="async"></div>' : "";
        var rbadge = r.certified ? '<span class="cert-badge">&#10003; ' + escHtml(window.FSD_PROFILES.certified_label) + "</span>" : "";
        var rcats = (r.categories || []).map(function (c) { return '<span class="tag dim">' + escHtml(c) + "</span>"; }).join("");
        cardEl.innerHTML = rhero + '<div class="deck-inner"><span class="ad-label">&#128279; Daisy Chain — Keep Flipping</span>'
          + "<h3>" + escHtml(r.name) + "</h3>"
          + '<div class="video-meta"><span class="tag">' + (TYPE_LABEL[r.type] || "Directory Profile") + "</span>" + rbadge + "</div>"
          + '<p class="dir-tagline">' + escHtml(r.tagline) + "</p>"
          + '<div class="video-meta dir-cats" style="justify-content:center">' + rcats + "</div>"
          + '<p class="deck-hint">Chained from ' + escHtml(p.after.name) + " — same corner of the industry.</p>"
          + '<div class="deck-actions"><a href="directory/' + r.slug + '.html" class="btn btn-secondary">View Profile</a>' + joinBtn(r) + "</div></div>";
        if (countEl) countEl.textContent = "Daisy chain — related profile";
        fsdTrack("chain_card", { kind: "profile", slug: r.slug, after: p.after.slug });
      } else if (p.chain === "section") {
        var sec = p.section;
        var secAction = sec.type === "membership"
          ? '<a href="membership.html" class="btn btn-primary">See Membership &rarr;</a>'
          : sec.type === "categories"
            ? '<a href="#categories" class="btn btn-primary">Browse Categories</a>'
            : '<button type="button" class="btn btn-primary" data-chain-filter="' + sec.type + '">Flip ' + escHtml(sec.label) + " &rarr;</button>";
        cardEl.innerHTML = '<div class="deck-inner"><span class="ad-label">&#128279; Daisy Chain — Explore the Directory</span>'
          + "<h3>" + escHtml(sec.label) + "</h3>"
          + '<p class="dir-tagline">' + escHtml(sec.blurb) + "</p>"
          + '<div class="deck-actions">' + secAction + '<a href="directory/advertise.html" class="btn btn-secondary">Advertise Here</a></div></div>';
        if (countEl) countEl.textContent = "Daisy chain — section";
        fsdTrack("chain_card", { kind: "section", section: sec.type });
      } else if (p.ad) {
        var s = p.slot;
        cardEl.innerHTML = '<div class="deck-inner"><span class="ad-label">Advertisement</span>'
          + "<h3>" + escHtml(s.title) + "</h3>"
          + '<p class="dir-tagline">' + escHtml(s.body) + "</p>"
          + '<div class="deck-actions"><a href="' + escHtml(String(s.cta_url).replace("{PRE}", "")) + '" class="btn btn-primary">' + escHtml(s.cta_label) + "</a></div></div>";
        if (countEl) countEl.textContent = "Sponsored slot";
      } else {
        var badge = p.certified ? '<span class="cert-badge">&#10003; ' + escHtml(window.FSD_PROFILES.certified_label) + "</span>" : "";
        var cats = (p.categories || []).map(function (c) { return '<span class="tag dim">' + escHtml(c) + "</span>"; }).join("");
        var hero = (p.media && p.media.hero) ? '<div class="deck-hero"><img src="' + escHtml(p.media.hero.src) + '" alt="" loading="lazy" decoding="async"></div>' : "";
        cardEl.innerHTML = hero + '<div class="deck-inner">'
          + "<h3>" + escHtml(p.name) + "</h3>"
          + '<div class="video-meta"><span class="tag">' + (TYPE_LABEL[p.type] || "Directory Profile") + "</span>" + badge + "</div>"
          + '<p class="dir-tagline">' + escHtml(p.tagline) + "</p>"
          + '<div class="video-meta dir-cats" style="justify-content:center">' + cats + "</div>"
          + '<div class="deck-actions"><a href="directory/' + p.slug + '.html" class="btn btn-secondary">View Profile</a>' + joinBtn(p) + "</div></div>";
        if (countEl) countEl.textContent = "Profile " + (idx + 1) + " of " + list.length + (dirState.shuffle ? " • shuffled" : "");
      }
      cardEl.classList.remove("flip"); void cardEl.offsetWidth; cardEl.classList.add("flip");
    }
    function step(d) { if (list.length) { idx = (idx + d + list.length) % list.length; renderDeck(); } }
    if (deck) {
      var prev = document.getElementById("deckPrev"), next = document.getElementById("deckNext");
      if (prev) prev.addEventListener("click", function () { step(-1); });
      if (next) next.addEventListener("click", function () { step(1); });
      /* Daisy-chain section jumps apply the matching directory filter. */
      if (cardEl) cardEl.addEventListener("click", function (e) {
        var b = e.target && e.target.closest ? e.target.closest("[data-chain-filter]") : null;
        if (!b) return;
        var fb = document.querySelector('[data-dir-filter="' + b.getAttribute("data-chain-filter") + '"]');
        if (fb) fb.click();
      });
      document.addEventListener("keydown", function (e) {
        if (e.key === "ArrowLeft") step(-1);
        if (e.key === "ArrowRight") step(1);
      });
      var touchX = null;
      deck.addEventListener("touchstart", function (e) { touchX = e.changedTouches[0].clientX; }, { passive: true });
      deck.addEventListener("touchend", function (e) {
        if (touchX === null) return;
        var dx = e.changedTouches[0].clientX - touchX;
        if (Math.abs(dx) > 48) step(dx < 0 ? 1 : -1);
        touchX = null;
      }, { passive: true });
    }
    /* Grid filtering shares the same state (type + category). */
    var dirCards = dirGrid ? Array.prototype.slice.call(dirGrid.querySelectorAll(".dir-card")) : [];
    var dirCount = document.getElementById("dirCount");
    var totalProfiles = allProfiles.length;
    function applyDirFilters() {
      var shown = 0;
      dirCards.forEach(function (c) {
        var okType = dirState.type === "all" || c.dataset.type === dirState.type;
        var okCat = !dirState.cat || (c.dataset.cats || "").split("|").indexOf(dirState.cat) > -1;
        var ok = okType && okCat;
        c.style.display = ok ? "" : "none"; if (ok) shown++;
      });
      if (dirCount) dirCount.textContent = shown + " of " + totalProfiles + " certified profiles shown";
      list = deckList(); idx = 0; renderDeck();
    }
    document.querySelectorAll("[data-dir-filter]").forEach(function (b) {
      b.addEventListener("click", function () {
        document.querySelectorAll("[data-dir-filter]").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
        dirState.type = b.getAttribute("data-dir-filter");
        applyDirFilters();
      });
    });
    document.querySelectorAll("[data-dir-cat]").forEach(function (b) {
      b.addEventListener("click", function () {
        var c = b.getAttribute("data-dir-cat");
        if (dirState.cat === c) { dirState.cat = null; b.classList.remove("active"); }
        else {
          dirState.cat = c;
          document.querySelectorAll("[data-dir-cat]").forEach(function (x) { x.classList.remove("active"); });
          b.classList.add("active");
        }
        applyDirFilters();
        var g = document.getElementById("browse");
        if (g) g.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    var shuffleBtn = document.getElementById("deckShuffle");
    if (shuffleBtn) shuffleBtn.addEventListener("click", function () {
      dirState.shuffle = !dirState.shuffle;
      shuffleBtn.classList.toggle("active", dirState.shuffle);
      shuffleBtn.setAttribute("aria-pressed", dirState.shuffle ? "true" : "false");
      list = deckList(); idx = 0; renderDeck();
      var d = document.getElementById("deck");
      if (d) d.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    renderDeck();
  }

  /* ---- directory: profile gallery flip-through + promo tracking ---- */
  document.querySelectorAll("[data-gallery]").forEach(function (gal) {
    var slides = Array.prototype.slice.call(gal.querySelectorAll(".gal-slide"));
    if (!slides.length) return;
    var thumbs = Array.prototype.slice.call(gal.querySelectorAll("[data-gal-go]"));
    var count = gal.querySelector("[data-gal-count]");
    var gi = 0;
    function show(n) {
      gi = (n + slides.length) % slides.length;
      slides.forEach(function (s, i) { s.classList.toggle("active", i === gi); });
      thumbs.forEach(function (t, i) { t.classList.toggle("active", i === gi); });
      if (count) count.textContent = (gi + 1) + " / " + slides.length;
    }
    var pv = gal.querySelector("[data-gal-prev]"), nx = gal.querySelector("[data-gal-next]");
    if (pv) pv.addEventListener("click", function () { show(gi - 1); });
    if (nx) nx.addEventListener("click", function () { show(gi + 1); });
    thumbs.forEach(function (t, i) { t.addEventListener("click", function () { show(i); }); });
    var tx = null;
    gal.addEventListener("touchstart", function (e) { tx = e.changedTouches[0].clientX; }, { passive: true });
    gal.addEventListener("touchend", function (e) {
      if (tx === null) return;
      var dx = e.changedTouches[0].clientX - tx;
      if (Math.abs(dx) > 42) show(gi + (dx < 0 ? 1 : -1));
      tx = null;
    }, { passive: true });
    show(0);
  });
  document.querySelectorAll("[data-fsd-video]").forEach(function (a) {
    a.addEventListener("click", function () { fsdTrack("promo_click", { slug: a.getAttribute("data-fsd-video") }); });
  });

  /* ---- directory: claim form ---- */
  var claimForm = document.getElementById("claimForm");
  if (claimForm) {
    var sel = document.getElementById("claimProfile");
    var wanted = new URLSearchParams(location.search).get("profile");
    if (sel && wanted) sel.value = wanted;
    claimForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var res = document.getElementById("claimResult"), ref = document.getElementById("claimRef");
      if (ref && sel) ref.textContent = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : "";
      if (res) { res.hidden = false; res.scrollIntoView({ behavior: "smooth", block: "center" }); }
      claimForm.hidden = true;
    });
  }
})();
