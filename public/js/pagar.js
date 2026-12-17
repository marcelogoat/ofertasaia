(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return [].slice.call(document.querySelectorAll(s)); };
  var POLL_MS = 5000;

  var id = new URLSearchParams(location.search).get("p") || "";
  var pix = null;
  var pollTimer = null;
  var timerId = null;

  var brl = function (v) { return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); };

  function show(panel) {
    $$("[data-panel]").forEach(function (p) { p.hidden = p.dataset.panel !== panel; });
  }
  function error(text) {
    if (text) $("[data-error-text]").textContent = text;
    show("error");
  }

  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) { error("Link inválido."); return; }

  fetch("/api/pix/" + encodeURIComponent(id) + "?full=1", { cache: "no-store" })
    .then(function (r) { return r.json().catch(function () { return {}; }); })
    .then(function (data) {
      if (data.status === "paid") return paid(data.tracking);
      if (data.status === "expired" || data.status === "failed") return error("Este Pix expirou. Faça um novo pedido na loja.");
      if (!data.pix || !data.pix.copyPaste) return error("Não encontramos este Pix. Ele pode ter expirado.");
      pix = data.pix;
      render();
    })
    .catch(function () { error("Não foi possível carregar. Tente novamente."); });

  function render() {
    $("[data-pix-amount]").textContent = brl(pix.amount / 100);
    $("[data-pix-qr]").src = pix.qrImage || "";
    $("[data-pix-code]").value = pix.copyPaste;
    startCountdown();
    show("pix");
    clearTimeout(pollTimer);
    pollTimer = setTimeout(poll, POLL_MS);
  }

  $("[data-pix-copy]").addEventListener("click", function () {
    var input = $("[data-pix-code]");
    var btn = $("[data-pix-copy]");
    try { navigator.clipboard.writeText(input.value); }
    catch (e) { input.select(); try { document.execCommand("copy"); } catch (e2) {} }
    btn.querySelector("span").textContent = "Copiado!";
    btn.classList.add("ck-pix__copy-btn--done");
    setTimeout(function () {
      btn.querySelector("span").textContent = "Copiar";
      btn.classList.remove("ck-pix__copy-btn--done");
    }, 2500);
  });

  function startCountdown() {
    clearInterval(timerId);
    var box = $("[data-pix-timer]");
    var end = pix.expiresAt ? Number(pix.expiresAt) : NaN;
    if (!isFinite(end)) { box.hidden = true; return; }
    box.hidden = false;
    function tick() {
      var left = Math.max(0, Math.round((end - Date.now()) / 1000));
      var h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), s = String(left % 60);
      if (s.length < 2) s = "0" + s;
      var mm = String(m); if (mm.length < 2) mm = "0" + mm;
      $("[data-pix-countdown]").textContent = h ? h + ":" + mm + ":" + s : mm + ":" + s;
      if (left <= 120) box.classList.add("ck-pix__timer--low");
      if (left === 0) { clearInterval(timerId); clearTimeout(pollTimer); poll(); }
    }
    tick();
    timerId = setInterval(tick, 1000);
  }

  function poll() {
    fetch("/api/pix/" + encodeURIComponent(id), { cache: "no-store" })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (data) {
        if (data.status === "paid") return paid(data.tracking);
        if (data.status === "expired" || data.status === "failed") return expired();
        pollTimer = setTimeout(poll, document.hidden ? POLL_MS * 2 : POLL_MS);
      })
      .catch(function () { pollTimer = setTimeout(poll, POLL_MS); });
  }
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && pix && pollTimer) { clearTimeout(pollTimer); poll(); }
  });

  function expired() {
    clearTimeout(pollTimer); clearInterval(timerId);
    $("[data-pix-wait]").hidden = true;
    $("[data-pix-timer]").hidden = true;
    var note = $("[data-pix-note]");
    note.hidden = false;
    note.textContent = "Este Pix expirou. Faça um novo pedido na loja para gerar outro.";
  }

  function paid(tracking) {
    clearTimeout(pollTimer); clearInterval(timerId);
    var trackBtn = tracking
      ? '<a class="ck-btn ck-btn--finish" href="./rastreio?codigo=' + encodeURIComponent(tracking) + '">Acompanhar meu pedido</a>'
      : "";
    var trackCode = tracking
      ? '<div class="ck-track"><span class="ck-track__label">Código de rastreio</span><div class="ck-track__code"><strong>' + tracking + "</strong></div>" + trackBtn + "</div>"
      : '<p class="ck-track__hint">Enviamos os próximos passos no seu e-mail.</p>';
    $('[data-panel="paid"]').innerHTML =
      '<div class="ck-success__icon"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div>' +
      "<h2>Pagamento confirmado!</h2>" +
      "<p>Recebemos o seu pagamento. Obrigado pela compra na Miracle Belt!</p>" +
      trackCode +
      '<a class="ck-btn-ghost-link" href="./index.html">Voltar para a loja</a>';
    show("paid");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
})();
