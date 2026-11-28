(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var form = $("#rt-form");
  var input = $("#rt-code");
  var btn = form.querySelector(".rt-btn");
  var msg = $("#rt-msg");
  var result = $("#rt-result");

  var MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function fmtDateTime(ms) {
    var d = new Date(ms);
    var p = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
    return p.replace(",", " ·");
  }
  function fmtDate(ms) {
    var parts = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "long" }).formatToParts(new Date(ms));
    var o = {};
    parts.forEach(function (x) { o[x.type] = x.value; });
    return (o.weekday || "") + ", " + o.day + " de " + (o.month || "");
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function setMsg(text, isError) {
    if (!text) { msg.hidden = true; return; }
    msg.hidden = false;
    msg.textContent = text;
    msg.className = "rt-msg" + (isError ? " rt-msg--error" : "");
  }
  function setBusy(on) {
    btn.disabled = on;
    btn.style.opacity = on ? ".7" : "";
  }

  function render(t) {
    var delivered = t.delivered;
    var total = Math.max(t.events.length, 1);
    // Progress uses position in the full timeline; "delivered" is 100%.
    var stepCount = t.events.length; // events already happened (newest first)
    var allSteps = stepCount; // we only receive done events; estimate fill by elapsed vs eta
    var now = Date.now();
    var pct;
    if (delivered) pct = 100;
    else {
      var span = t.estimatedAt - t.paidAt;
      pct = span > 0 ? Math.min(96, Math.max(6, Math.round(((now - t.paidAt) / span) * 100))) : 10;
    }

    var pill = delivered
      ? '<span class="rt-pill rt-pill--delivered">✓ Entregue</span>'
      : t.delayed
      ? '<span class="rt-pill rt-pill--late">Entrega atrasada</span>'
      : '<span class="rt-pill rt-pill--transit">Em transporte</span>';

    var etaLabel = t.delayed ? "Nova previsão de entrega:" : "Previsão de entrega:";
    var etaBlock = delivered
      ? '<div class="rt-sum__eta"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg><span>Pedido <strong>entregue</strong> em ' + esc(fmtDateTime(t.estimatedAt)) + '</span></div>'
      : '<div class="rt-sum__eta' + (t.delayed ? " rt-sum__eta--late" : "") + '"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18M8 2v4M16 2v4"/></svg><span>' + etaLabel + ' <strong>' + esc(fmtDate(t.estimatedAt)) + '</strong></span></div>';

    var events = t.events.map(function (e, i) {
      var cls = e.delay ? "is-delay" : i === 0 ? (e.final ? "is-delivered" : "is-current") : "is-done";
      if (e.delay && i !== 0) cls = "is-delay is-done";
      return (
        '<li class="' + cls + '">' +
        '<div class="rt-timeline__title">' + esc(e.title) + "</div>" +
        '<p class="rt-timeline__detail">' + esc(e.detail) + "</p>" +
        '<div class="rt-timeline__time">' + esc(fmtDateTime(e.at)) + "</div>" +
        "</li>"
      );
    }).join("");

    var items = (t.items || []).length
      ? '<div class="rt-items"><h3>Itens do pedido</h3><ul>' +
        t.items.map(function (i) { return "<li><b>" + i.qty + "×</b> " + esc(i.name) + "</li>"; }).join("") +
        "</ul></div>"
      : "";

    result.innerHTML =
      '<div class="rt-sum">' +
        '<div class="rt-sum__top"><span class="rt-sum__code">' + esc(t.code) + "</span>" + pill + "</div>" +
        '<h2 class="rt-sum__headline">' + esc(t.current ? t.current.title : "Pedido confirmado") + "</h2>" +
        '<p class="rt-sum__detail">' + esc(t.current ? t.current.detail : "") + "</p>" +
        etaBlock +
      "</div>" +
      '<div class="rt-progress"><div class="rt-progress__track"><div class="rt-progress__fill ' + (delivered ? "rt-progress__fill--done" : "") + '" style="width:' + pct + '%"></div></div>' +
        '<div class="rt-progress__labels"><span>Pagamento</span><span>A caminho</span><span>Entregue</span></div></div>' +
      '<ul class="rt-timeline">' + events + "</ul>" +
      items;
    result.hidden = false;
  }

  function lookup(code) {
    code = (code || "").toUpperCase().replace(/\s+/g, "");
    if (!/^BL\d{9}BR$/.test(code)) {
      setMsg("Código inválido. Ele tem o formato BL123456789BR.", true);
      result.hidden = true;
      return;
    }
    setMsg("");
    setBusy(true);
    result.hidden = false;
    result.innerHTML = '<div class="rt-skel"><span class="rt-spinner"></span>Buscando seu pedido...</div>';
    fetch("/api/track/" + encodeURIComponent(code), { cache: "no-store" })
      .then(function (r) {
        return r.json().then(function (data) { return { ok: r.ok, status: r.status, data: data }; });
      })
      .then(function (res) {
        if (res.ok) {
          setMsg("");
          render(res.data);
          try { history.replaceState(null, "", "?codigo=" + code); } catch (e) {}
        } else if (res.status === 404) {
          result.hidden = true;
          setMsg("Não encontramos esse código. Confira se digitou certo. O rastreio fica disponível pouco depois da confirmação do pagamento.", true);
        } else {
          result.hidden = true;
          setMsg("Não foi possível consultar agora. Tente novamente em instantes.", true);
        }
      })
      .catch(function () {
        result.hidden = true;
        setMsg("Sem conexão. Tente novamente.", true);
      })
      .finally(function () { setBusy(false); });
  }

  input.addEventListener("input", function () {
    input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 13);
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    lookup(input.value);
  });

  // Deep link: /rastreio?codigo=BL...BR (used by the e-mail and the success screen).
  try {
    var pre = new URLSearchParams(location.search).get("codigo");
    if (pre) {
      input.value = pre.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 13);
      lookup(input.value);
    }
  } catch (e) {}
})();
