/* Live visitors: tells the admin panel which part of the site this tab is on.
   No personal data: just a random per-tab id, the section name, device type and traffic source. */
(function () {
  "use strict";
  var HEARTBEAT_MS = 30000; // 1 Redis command per beat: keep it modest
  var page = /checkout/.test(location.pathname) ? "checkout" : "loja";
  var sid;
  try {
    sid = sessionStorage.getItem("bc_live_sid");
    if (!sid) {
      sid = (Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).toLowerCase();
      sessionStorage.setItem("bc_live_sid", sid);
    }
  } catch (e) {
    sid = (Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).toLowerCase();
  }

  var source = "";
  try {
    var q = new URLSearchParams(location.search);
    var saved = JSON.parse(sessionStorage.getItem("bellcinta_utm") || "{}");
    source = q.get("utm_source") || saved.utm_source || "";
    if (!source && document.referrer) {
      var host = new URL(document.referrer).hostname;
      if (host && host !== location.hostname) source = host.replace(/^www\./, "");
    }
    if (!source) source = sessionStorage.getItem("bc_live_src") || "direto";
    sessionStorage.setItem("bc_live_src", source);
  } catch (e) {}

  var device = window.matchMedia && window.matchMedia("(max-width: 768px)").matches ? "mobile" : "desktop";
  var section = page === "checkout" ? "Checkout" : "Produto";
  var sectionSince = Date.now();
  var firstSeen = Date.now();
  try {
    firstSeen = Number(sessionStorage.getItem("bc_live_first")) || Date.now();
    sessionStorage.setItem("bc_live_first", String(firstSeen));
  } catch (e) {}
  var timer = null;

  function send(extra) {
    var body = JSON.stringify(
      Object.assign(
        { sid: sid, page: page, section: section, device: device, source: source, firstSeen: firstSeen, sectionSince: sectionSince },
        extra || {}
      )
    );
    try {
      if (extra && extra.leave && navigator.sendBeacon) {
        navigator.sendBeacon("/api/live", body);
        return;
      }
      fetch("/api/live", { method: "POST", body: body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(function () {});
    } catch (e) {}
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (!document.hidden) send();
      schedule();
    }, HEARTBEAT_MS);
  }

  // Pages call this when the visitor moves to another part of the site.
  window.bcLive = function (name) {
    if (!name || name === section) return;
    // The panel keeps only the newest entry per visitor, so the old section needs no extra call.
    section = String(name).slice(0, 60);
    sectionSince = Date.now();
    send();
    schedule();
  };

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) {
      send();
      schedule();
    }
  });
  window.addEventListener("pagehide", function () {
    send({ leave: true });
  });

  // Store page: follow which section is on screen, and the cart drawer.
  if (page === "loja") {
    var SECTIONS = [
      [".product-main-section", "Produto"],
      [".benefits-section", "Benefícios"],
      [".product-description", "Descrição"],
      [".reviews-section", "Avaliações"],
      [".faq-section", "Dúvidas (FAQ)"],
      [".newsletter-section", "Rodapé"],
    ];
    var cartOpen = false;
    var visible = {};
    function current() {
      if (cartOpen) return "Carrinho";
      var best = null;
      var bestRatio = 0;
      SECTIONS.forEach(function (s) {
        if ((visible[s[1]] || 0) > bestRatio) {
          bestRatio = visible[s[1]];
          best = s[1];
        }
      });
      return best || section;
    }
    var debounce = null;
    function update() {
      clearTimeout(debounce);
      debounce = setTimeout(function () {
        window.bcLive(current());
      }, 800);
    }
    function start() {
      if ("IntersectionObserver" in window) {
        var io = new IntersectionObserver(
          function (entries) {
            entries.forEach(function (e) {
              visible[e.target.getAttribute("data-live")] = e.intersectionRatio * Math.min(1, e.boundingClientRect.height / window.innerHeight + 0.2);
            });
            update();
          },
          { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] }
        );
        SECTIONS.forEach(function (s) {
          var el = document.querySelector(s[0]);
          if (el) {
            el.setAttribute("data-live", s[1]);
            io.observe(el);
          }
        });
      }
      new MutationObserver(function () {
        var open = !!document.querySelector(".cart-drawer--open");
        if (open !== cartOpen) {
          cartOpen = open;
          update();
        }
      }).observe(document.body, { childList: true });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  }

  send();
  schedule();
})();
