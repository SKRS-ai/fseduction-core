/* FSeduction — age gate, mobile nav, tube filters, search (overhaul Dec 31, 2026) */
(function () {
  "use strict";
  var KEY = "fsd_age_ack_v1";
  function acked() { try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; } }
  function setAck() { try { localStorage.setItem(KEY, "1"); } catch (e) {} }
  var gate = document.getElementById("ageGate");
  if (gate) {
    if (!acked()) { gate.hidden = false; document.body.style.overflow = "hidden"; }
    var enter = document.getElementById("ageEnter");
    if (enter) enter.addEventListener("click", function () {
      setAck(); gate.hidden = true; document.body.style.overflow = "";
    });
  }
  var pageEnter = document.getElementById("ageEnterPage");
  if (pageEnter) pageEnter.addEventListener("click", setAck);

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
})();
