(function () {
  "use strict";

  // ---------- Config ----------
  const CART_KEY = "bellcinta_cart";
  const SHIPPING = {
    gratis: { label: "Frete Grátis + Seguro Entrega", prazo: "5 a 7 dias úteis", price: 0 },
    expresso: { label: "Frete Expresso Prioritário", prazo: "2 a 4 dias úteis", price: 16.97 },
  };
  const PIX_DISCOUNT = 0.1; // 10% off nos produtos
  const PARCELAS = [1, 2, 3, 5, 7]; // parcelas (sem juros) para pagamento na entrega

  // ---------- Helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const brl = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const digits = (v) => String(v || "").replace(/\D/g, "");
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const round2 = (v) => Math.round(v * 100) / 100;

  let cart = [];
  try {
    cart = JSON.parse(localStorage.getItem(CART_KEY)) || [];
  } catch (e) {
    cart = [];
  }

  // Carts saved before products had a sku: infer it from the name.
  cart.forEach((i) => {
    if (!i.sku) i.sku = /suti/i.test(i.name) ? "sutia-renda-preto" : "cinta-pre-moldada";
  });

  const state = { step: 1, maxStep: 1, frete: "gratis", metodo: "pix", data: {} };

  // ---------- Totals ----------
  function totals() {
    const subtotal = round2(cart.reduce((s, i) => s + i.price * i.qty, 0));
    const frete = state.maxStep >= 2 ? SHIPPING[state.frete].price : 0;
    // Pix (the only payment method) gets 10% off each product's unit price, rounded to the
    // cent: the same math the server uses (lib/pix/catalog.ts), so the totals always match.
    const pixProducts =
      cart.reduce((s, i) => s + Math.round(Math.round(i.price * 100) * (1 - PIX_DISCOUNT)) * i.qty, 0) / 100;
    const pixDiscount = round2(subtotal - pixProducts);
    // Pix discount only applies when paying with Pix (not "pagamento na entrega").
    const discount = state.step === 3 && state.metodo === "pix" ? pixDiscount : 0;
    const total = round2(subtotal - discount + frete);
    const fullTotal = round2(subtotal + frete);
    const pixTotal = round2(pixProducts + frete);
    return { subtotal, frete, discount, total, fullTotal, pixTotal };
  }

  // ---------- Masks ----------
  const masks = {
    cpf: (v) =>
      digits(v).slice(0, 11)
        .replace(/(\d{3})(\d)/, "$1.$2")
        .replace(/(\d{3})(\d)/, "$1.$2")
        .replace(/(\d{3})(\d{1,2})$/, "$1-$2"),
    tel: (v) => {
      const d = digits(v).slice(0, 11);
      if (d.length <= 2) return d.length ? "(" + d : "";
      if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
      if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
      return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    },
    cep: (v) => digits(v).slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2"),
    uf: (v) => v.replace(/[^a-zA-Z]/g, "").slice(0, 2).toUpperCase(),
  };
  function bindMask(id, fn) {
    const el = document.getElementById(id);
    el.addEventListener("input", () => {
      el.value = fn(el.value);
      setError(el, false);
    });
  }
  bindMask("cpf", masks.cpf);
  bindMask("tel", masks.tel);
  bindMask("cep", masks.cep);
  bindMask("uf", masks.uf);
  $$(".ck-field input").forEach((el) => el.addEventListener("input", () => setError(el, false)));

  // ---------- Validation ----------
  function validCPF(v) {
    const c = digits(v);
    if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
    for (let t = 9; t < 11; t++) {
      let sum = 0;
      for (let i = 0; i < t; i++) sum += Number(c[i]) * (t + 1 - i);
      const d = ((sum * 10) % 11) % 10;
      if (d !== Number(c[t])) return false;
    }
    return true;
  }
  function setError(el, on) {
    el.closest(".ck-field")?.classList.toggle("ck-field--error", !!on);
  }
  function check(rules) {
    let first = null;
    rules.forEach(([id, ok]) => {
      const el = document.getElementById(id);
      setError(el, !ok);
      if (!ok && !first) first = el;
    });
    if (first) {
      first.focus({ preventScroll: true });
      first.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    return !first;
  }
  const val = (id) => document.getElementById(id).value.trim();

  // ---------- Step navigation ----------
  function goTo(step) {
    state.step = step;
    state.maxStep = Math.max(state.maxStep, step);

    $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== String(step)));

    $$(".ck-steps__item").forEach((it) => {
      const n = Number(it.dataset.step);
      it.classList.toggle("ck-steps__item--active", n === step);
      it.classList.toggle("ck-steps__item--done", n < step);
    });
    $$(".ck-steps__bar").forEach((b, i) => b.classList.toggle("ck-steps__bar--done", i + 1 < step));

    renderSummary();
    if (step === 3) renderPayment();
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.bcLive && window.bcLive("Checkout · " + ["Identificação", "Entrega", "Pagamento"][step - 1]);
  }
  $$(".ck-steps__item").forEach((it) =>
    it.addEventListener("click", () => {
      const n = Number(it.dataset.step);
      if (n < state.step) goTo(n);
    })
  );

  // ---------- Summary (top strip) ----------
  const toggle = $(".ck-summary-toggle");
  const drop = $(".ck-summary-drop");
  toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") === "true";
    toggle.setAttribute("aria-expanded", String(!open));
    drop.hidden = open;
  });

  function itemsHTML() {
    return cart
      .map(
        (i) => `
      <li class="ck-item">
        <div class="ck-item__img"><img src="${esc(i.img)}" alt="${esc(i.name)}" /><span class="ck-item__qty">${i.qty}</span></div>
        <div class="ck-item__info">
          <div class="ck-item__name">${esc(i.name)}</div>
          <div class="ck-item__var">Cor: ${esc(i.color)} | Tam: ${esc(i.size)}</div>
        </div>
        <div class="ck-item__price">${brl(i.price * i.qty)}</div>
      </li>`
      )
      .join("");
  }

  function totalsHTML() {
    const t = totals();
    const showShip = state.maxStep >= 2;
    const freteRow = !showShip
      ? `<div class="ck-totals__row"><span>Frete</span><span>Calculado na entrega</span></div>`
      : t.frete === 0
      ? `<div class="ck-totals__row ck-totals__row--free"><span>Frete</span><span>Grátis</span></div>`
      : `<div class="ck-totals__row"><span>Frete expresso</span><span>${brl(t.frete)}</span></div>`;
    const discRow = t.discount
      ? `<div class="ck-totals__row ck-totals__row--discount"><span>Desconto Pix (10%)</span><span>- ${brl(t.discount)}</span></div>`
      : "";
    const sub = `<small>${state.metodo === "entrega" ? "na entrega" : "no Pix"}</small>`;
    return `
      <div class="ck-totals__row"><span>Subtotal</span><span>${brl(t.subtotal)}</span></div>
      ${freteRow}
      ${discRow}
      <div class="ck-totals__row ck-totals__row--total"><span>Total</span><span>${brl(t.total)}${state.step === 3 ? sub : ""}</span></div>`;
  }

  function renderSummary() {
    const t = totals();
    const count = cart.reduce((a, b) => a + b.qty, 0);
    $(".ck-summary-toggle__count").textContent = `(${count} ${count === 1 ? "item" : "itens"})`;
    $(".ck-summary-toggle__total").textContent = brl(t.total);
    drop.innerHTML = `<ul class="ck-items">${itemsHTML()}</ul><div class="ck-totals">${totalsHTML()}</div>`;
    // In the payment step the full summary is already on screen.
    toggle.hidden = state.step === 3;
    if (state.step === 3) drop.hidden = true;
    else drop.hidden = toggle.getAttribute("aria-expanded") !== "true";
  }

  // ---------- Payment ----------
  function renderPayment() {
    const t = totals();
    $(".ck-items", $('[data-panel="3"]')).innerHTML = itemsHTML();
    $(".ck-totals", $('[data-panel="3"]')).innerHTML = totalsHTML();

    $('[data-pay-price="pix"]').innerHTML = `${brl(t.pixTotal)}<small>${brl(t.fullTotal)}</small>`;
    $('[data-pay-price="entrega"]').textContent = brl(t.fullTotal);
    $("[data-pix-save]").textContent = brl(round2(t.fullTotal - t.pixTotal));

    const isPix = state.metodo === "pix";
    $(".ck-pay-pix").hidden = !isPix;
    $(".ck-pay-entrega").hidden = isPix;
    $(".ck-btn__label").textContent = isPix ? `Pagar ${brl(t.pixTotal)} com Pix` : "Confirmar pedido";

    // Installment options for "pagamento na entrega" (all with no interest).
    const sel = $("#ent-parcelas");
    if (sel) {
      const prev = sel.value || "1";
      sel.innerHTML = PARCELAS.map((n) => `<option value="${n}">${n}x de ${brl(t.fullTotal / n)} sem juros</option>`).join("");
      sel.value = PARCELAS.includes(Number(prev)) ? prev : "1";
    }
  }

  $$('input[name="metodo"]').forEach((r) =>
    r.addEventListener("change", () => {
      state.metodo = r.value;
      renderPayment();
      renderSummary();
    })
  );

  // ---------- Shipping ----------
  $('[data-ship-price="expresso"]').textContent = brl(SHIPPING.expresso.price);
  $$('input[name="frete"]').forEach((r) =>
    r.addEventListener("change", () => {
      state.frete = r.value;
      renderSummary();
    })
  );

  const cepInput = $("#cep");
  const cepStatus = $(".ck-cep__status");
  const address = $(".ck-address");
  let lastCep = "";
  async function lookupCep() {
    const c = digits(cepInput.value);
    if (c.length !== 8 || c === lastCep) return;
    lastCep = c;
    cepStatus.textContent = "Buscando...";
    try {
      const res = await fetch(`https://viacep.com.br/ws/${c}/json/`);
      const data = await res.json();
      if (data.erro) throw new Error("not found");
      $("#rua").value = data.logradouro || "";
      $("#bairro").value = data.bairro || "";
      $("#cidade").value = data.localidade || "";
      $("#uf").value = data.uf || "";
      cepStatus.textContent = "";
      setError(cepInput, false);
      address.hidden = false;
      (data.logradouro ? $("#numero") : $("#rua")).focus({ preventScroll: true });
      // Address filled: scroll down so the shipping options are on screen.
      requestAnimationFrame(() =>
        $("#form-ship .ck-btn").scrollIntoView({ behavior: "smooth", block: "end" })
      );
    } catch (e) {
      cepStatus.textContent = "";
      // Lookup failed or CEP unknown: let the customer type the address.
      address.hidden = false;
      $("#rua").focus();
    }
  }
  cepInput.addEventListener("input", lookupCep);

  // ---------- Forms ----------
  $("#form-id").addEventListener("submit", (e) => {
    e.preventDefault();
    const ok = check([
      ["nome", val("nome").split(/\s+/).filter(Boolean).length >= 2],
      ["email", /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val("email"))],
      ["cpf", validCPF(val("cpf"))],
      ["tel", digits(val("tel")).length >= 10],
    ]);
    if (!ok) return;
    Object.assign(state.data, { nome: val("nome"), email: val("email"), cpf: val("cpf"), tel: val("tel") });
    goTo(2);
    setTimeout(() => cepInput.focus({ preventScroll: true }), 350);
  });

  $("#form-ship").addEventListener("submit", (e) => {
    e.preventDefault();
    if (digits(val("cep")).length !== 8) {
      check([["cep", false]]);
      return;
    }
    if (address.hidden) {
      lookupCep();
      return;
    }
    const ok = check([
      ["rua", !!val("rua")],
      ["numero", !!val("numero")],
      ["bairro", !!val("bairro")],
      ["cidade", !!val("cidade")],
      ["uf", val("uf").length === 2],
    ]);
    if (!ok) return;
    Object.assign(state.data, {
      cep: val("cep"),
      rua: val("rua"),
      numero: val("numero"),
      comp: val("comp"),
      bairro: val("bairro"),
      cidade: val("cidade"),
      uf: val("uf"),
    });
    goTo(3);
  });

  // ---------- Pix (Veno Payments via our API) ----------
  const ORDER_KEY = "bellcinta_order_id";
  const UTM_KEY = "bellcinta_utm";
  const POLL_MS = 5000;
  let pix = null; // { id, amount, copyPaste, qrImage, expiresAt }
  let pollTimer = null;

  // One id per checkout attempt: a retry or double click returns the same Pix instead of a new one.
  // The id is tied to what is being paid, so changing the cart, shipping or buyer makes a new charge.
  let lastOrderId = "";
  function orderSignature() {
    return JSON.stringify([cart.map((i) => [i.sku, i.qty, i.size, i.color]), state.frete, digits(state.data.cpf)]);
  }
  function randomId() {
    return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
  }
  function orderId() {
    const sig = orderSignature();
    try {
      const saved = JSON.parse(sessionStorage.getItem(ORDER_KEY) || "null");
      if (saved && saved.sig === sig && saved.id) return (lastOrderId = saved.id);
      const id = randomId();
      sessionStorage.setItem(ORDER_KEY, JSON.stringify({ id, sig }));
      return (lastOrderId = id);
    } catch (e) {
      return (lastOrderId = lastOrderId || randomId());
    }
  }
  function newOrderId() {
    try {
      sessionStorage.removeItem(ORDER_KEY);
    } catch (e) {}
  }
  function utmParams() {
    const out = {};
    try {
      Object.assign(out, JSON.parse(sessionStorage.getItem(UTM_KEY) || "{}"));
    } catch (e) {}
    new URLSearchParams(location.search).forEach((v, k) => {
      if (/^(utm_(source|medium|campaign|content|term)|src|sck)$/.test(k)) out[k] = v;
    });
    return out;
  }

  function setPayError(msg) {
    let el = $(".ck-form-error", $("#form-pay"));
    if (!msg) return el?.remove();
    if (!el) {
      el = document.createElement("p");
      el.className = "ck-form-error";
      $("#form-pay .ck-btn--finish").before(el);
    }
    el.textContent = msg;
  }
  function setBusy(on) {
    const btn = $("#form-pay .ck-btn--finish");
    btn.disabled = on;
    const t = totals();
    const isPix = state.metodo === "pix";
    const idleLabel = isPix ? `Pagar ${brl(t.pixTotal)} com Pix` : "Confirmar pedido";
    const busyLabel = isPix ? "Gerando Pix..." : "Confirmando...";
    btn.innerHTML = on
      ? `<span class="ck-spinner"></span><span class="ck-btn__label">${busyLabel}</span>`
      : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span class="ck-btn__label">${idleLabel}</span>`;
  }

  $("#form-pay").addEventListener("submit", (e) => {
    e.preventDefault();
    setPayError("");
    if (state.metodo === "entrega") return submitDelivery();
    generatePix();
  });

  async function generatePix() {
    setPayError("");
    setBusy(true);
    const d = state.data;
    try {
      const res = await fetch("/api/pix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: orderId(),
          items: cart.map((i) => ({ sku: i.sku, qty: i.qty, size: i.size, color: i.color })),
          frete: state.frete,
          payer: { name: d.nome, email: d.email, document: d.cpf, phone: d.tel },
          address: {
            street: d.rua,
            number: d.numero,
            complement: d.comp || undefined,
            district: d.bairro,
            city: d.cidade,
            state: d.uf,
            zip: d.cep,
          },
          utm: utmParams(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Não foi possível gerar o Pix. Confira seus dados e tente novamente.");
      pix = data;
      if (pix.status === "paid") return finish();
      showPix();
    } catch (err) {
      setPayError(err.message || "Erro de conexão. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  // Popup de "transação recusada" mostrado ao tentar pagamento na entrega; leva ao Pix.
  function switchToPixAndGenerate() {
    const pixRadio = document.querySelector('input[name="metodo"][value="pix"]');
    if (pixRadio) {
      pixRadio.checked = true;
      state.metodo = "pix";
      renderPayment();
      renderSummary();
    }
    generatePix();
  }

  function showBankDeclinedModal() {
    const old = document.querySelector(".ck-declined");
    if (old) old.remove();
    const overlay = document.createElement("div");
    overlay.className = "ck-declined";
    overlay.innerHTML =
      '<div class="ck-declined__card" role="alertdialog" aria-labelledby="ck-declined-title">' +
      '<button type="button" class="ck-declined__close" aria-label="Fechar">&times;</button>' +
      '<div class="ck-declined__head">' +
      '<span class="ck-declined__icon"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg></span>' +
      '<h3 id="ck-declined-title">Transação Recusada pelo Banco Emissor</h3>' +
      "</div>" +
      "<p>O saldo ou limite no seu cartão pode estar indisponível. Para não perder seu pedido e garantir a promoção, conclua seu pedido via <strong>PIX com 10% OFF instantâneo!</strong></p>" +
      '<button type="button" class="ck-declined__btn">' +
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M17.6 17.1a3 3 0 0 1-2.1-.9l-3-3a.6.6 0 0 0-.8 0l-3 3a3 3 0 0 1-2.1.9H6l3.8 3.8a3 3 0 0 0 4.3 0l3.9-3.9h-.4ZM6.6 6.9a3 3 0 0 1 2.1.9l3 3a.6.6 0 0 0 .8 0l3-3a3 3 0 0 1 2.1-.9h.4l-3.9-3.9a3 3 0 0 0-4.3 0L6 6.9h.6Zm14.3 3-2.3-2.3h-1a2 2 0 0 0-1.4.6l-3 3a1.4 1.4 0 0 1-2 0l-3-3a2 2 0 0 0-1.4-.6H5.5l-2.4 2.3a3 3 0 0 0 0 4.3l2.4 2.3h1.3a2 2 0 0 0 1.4-.6l3-3a1.4 1.4 0 0 1 2 0l3 3a2 2 0 0 0 1.4.6h1l2.3-2.3a3 3 0 0 0 0-4.3Z"/></svg>' +
      "CONCLUIR PEDIDO VIA PIX (-10% OFF)</button>" +
      "</div>";
    const close = () => overlay.remove();
    overlay.querySelector(".ck-declined__close").onclick = close;
    overlay.querySelector(".ck-declined__btn").onclick = () => {
      close();
      switchToPixAndGenerate();
    };
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
    document.body.appendChild(overlay);
  }

  // ---------- Pagamento na entrega: campos configuráveis pelo admin ----------
  const ENT_FIELDS = { numero: "ent-numero", nome: "ent-nome", horario: "ent-horario", codigo: "ent-codigo" };

  // Applies a mask: "X" (or # / 9) is a digit slot; any other char is inserted automatically.
  function applyMask(value, mask) {
    const d = String(value).replace(/\D/g, "");
    let out = "";
    let di = 0;
    for (let i = 0; i < mask.length && di < d.length; i++) {
      const m = mask[i];
      if (m === "X" || m === "x" || m === "#" || m === "9") out += d[di++];
      else out += m;
    }
    return out;
  }

  function formatField(el) {
    if (el.dataset.type === "numbers") {
      el.value = el.dataset.mask ? applyMask(el.value, el.dataset.mask) : String(el.value).replace(/\D/g, "");
    } else {
      // texto livre: só letras, espaços e pontuação comum de nomes.
      el.value = String(el.value).replace(/[^\p{L}\s'.\-]/gu, "");
    }
  }

  function applyDeliveryConfig() {
    fetch("/api/delivery-config", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        const f = data && data.fields;
        if (!f) return;
        if (data.methodLabel) {
          const ml = document.querySelector("[data-entrega-label]");
          if (ml) ml.textContent = data.methodLabel;
        }
        Object.keys(ENT_FIELDS).forEach((key) => {
          const cfg = f[key];
          const el = document.getElementById(ENT_FIELDS[key]);
          if (!cfg || !el) return;
          const label = document.querySelector('label[for="' + ENT_FIELDS[key] + '"]');
          if (label && cfg.label) label.textContent = cfg.label;
          const type = cfg.type === "numbers" ? "numbers" : "letters";
          const mask = type === "numbers" ? cfg.mask || "" : "";
          el.dataset.type = type;
          el.dataset.mask = mask;
          if (type === "numbers") {
            el.setAttribute("inputmode", "numeric");
            if (mask) {
              el.setAttribute("maxlength", String(mask.length));
              el.placeholder = mask;
            } else {
              el.removeAttribute("maxlength");
              el.placeholder = "";
            }
          } else {
            el.removeAttribute("inputmode");
            el.removeAttribute("maxlength");
            el.placeholder = "";
          }
          el.addEventListener("input", function () {
            formatField(el);
          });
        });
      })
      .catch(() => {});
  }

  // ---------- Pagamento na entrega ----------
  async function submitDelivery() {
    const ok = check([
      ["ent-nome", val("ent-nome").length >= 2],
      ["ent-numero", !!val("ent-numero")],
      ["ent-horario", !!val("ent-horario")],
    ]);
    if (!ok) return;
    setBusy(true);
    const d = state.data;
    // Save the order (lead) in the background — the processing animation runs no matter what.
    fetch("/api/order/delivery", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: orderId(),
        items: cart.map((i) => ({ sku: i.sku, qty: i.qty, size: i.size, color: i.color })),
        frete: state.frete,
        payer: { name: d.nome, email: d.email, document: d.cpf, phone: d.tel },
        address: { street: d.rua, number: d.numero, complement: d.comp || undefined, district: d.bairro, city: d.cidade, state: d.uf, zip: d.cep },
        delivery: {
          receiver: val("ent-nome"),
          houseNumber: val("ent-numero"),
          time: val("ent-horario"),
          code: val("ent-codigo"),
          installments: Number(document.getElementById("ent-parcelas").value || 1),
        },
        utm: utmParams(),
      }),
    }).catch(() => {});
    // Simula o processamento do pagamento antes de recusar.
    runPaymentProcessing(function () {
      setBusy(false);
      showBankDeclinedModal();
    });
  }

  // Overlay de "processando pagamento" com mensagens que avançam, antes da recusa.
  function runPaymentProcessing(onDone) {
    const steps = [
      "Processando seu pagamento...",
      "Conectando ao banco emissor...",
      "Validando os dados do pedido...",
      "Confirmando a transação...",
    ];
    const old = document.querySelector(".ck-processing");
    if (old) old.remove();
    const overlay = document.createElement("div");
    overlay.className = "ck-processing";
    overlay.innerHTML =
      '<div class="ck-processing__card">' +
      '<span class="ck-processing__spinner"></span>' +
      '<p class="ck-processing__text" data-proc-text>' +
      steps[0] +
      "</p>" +
      '<p class="ck-processing__sub">Aguarde, não feche esta página.</p>' +
      "</div>";
    document.body.appendChild(overlay);
    const textEl = overlay.querySelector("[data-proc-text]");
    let i = 0;
    const iv = setInterval(function () {
      i++;
      if (i < steps.length && textEl) textEl.textContent = steps[i];
    }, 1200);
    setTimeout(function () {
      clearInterval(iv);
      overlay.remove();
      onDone();
    }, 5000);
  }

  function finishDelivery() {
    const t = totals();
    const f = SHIPPING[state.frete];
    const order = orderLabel();
    window.bcLive && window.bcLive("Checkout · Pedido na entrega");
    newOrderId();

    const panel = $('[data-panel="success"]');
    panel.innerHTML = `
      <div class="ck-success__icon"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div>
      <h2>Pedido confirmado!</h2>
      <p>Obrigado, ${esc(state.data.nome.split(" ")[0])}! Seu pedido <strong>${order}</strong> foi confirmado. Você paga <strong>na entrega</strong>.</p>
      <div class="ck-success__box">
        <div><span>Total a pagar na entrega</span><span>${brl(t.fullTotal)}</span></div>
        <div><span>Pagamento</span><span>Na entrega (dinheiro ou cartão)</span></div>
        <div><span>Entrega</span><span>${f.label}<br />${f.prazo}</span></div>
        <div><span>Recebe</span><span>${esc(val("ent-nome"))}</span></div>
      </div>
      <a class="ck-btn-ghost-link" href="./index.html">Voltar para a loja</a>`;

    try {
      localStorage.removeItem(CART_KEY);
    } catch (e) {}
    cart = [];

    $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== "success"));
    toggle.hidden = true;
    drop.hidden = true;
    $$(".ck-steps__item").forEach((it) => {
      it.classList.remove("ck-steps__item--active");
      it.classList.add("ck-steps__item--done");
      it.style.pointerEvents = "none";
    });
    $$(".ck-steps__bar").forEach((b) => b.classList.add("ck-steps__bar--done"));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  let timerId = null;
  const orderLabel = () => "#" + (lastOrderId || orderId()).replace(/-/g, "").slice(0, 8).toUpperCase();

  function showPix() {
    $("[data-pix-amount]").textContent = brl(pix.amount / 100);
    $("[data-pix-order]").textContent = orderLabel();
    $("[data-pix-qr]").src = pix.qrImage;
    $("[data-pix-code]").value = pix.copyPaste;
    $("[data-pix-wait]").hidden = false;
    $("[data-pix-note]").hidden = true;
    setPixStep(1);
    startCountdown();
    window.bcLive && window.bcLive("Checkout · Pix gerado");
    $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== "pix"));
    toggle.hidden = true;
    drop.hidden = true;
    $$(".ck-steps__item").forEach((it) => (it.style.pointerEvents = "none"));
    window.scrollTo({ top: 0, behavior: "smooth" });
    clearTimeout(pollTimer);
    pollTimer = setTimeout(poll, POLL_MS);
  }

  $("[data-pix-copy]").addEventListener("click", async () => {
    const input = $("[data-pix-code]");
    const btn = $("[data-pix-copy]");
    try {
      await navigator.clipboard.writeText(input.value);
    } catch (e) {
      input.select();
      document.execCommand && document.execCommand("copy");
    }
    $("span", btn).textContent = "Copiado!";
    btn.classList.add("ck-pix__copy-btn--done");
    setPixStep(2);
    // Tell the admin panel the lead copied the code.
    if (pix) {
      fetch(`/api/pix/${encodeURIComponent(pix.id)}/copied`, { method: "POST", keepalive: true }).catch(() => {});
      window.bcLive && window.bcLive("Checkout · Copiou o Pix");
    }
    setTimeout(() => {
      $("span", btn).textContent = "Copiar";
      btn.classList.remove("ck-pix__copy-btn--done");
    }, 2500);
  });

  // Mini steps inside the Pix card: 1 copy, 2 open bank, 3 pay.
  function setPixStep(n) {
    $$("[data-pix-steps] li:not(.ck-pix__steps-line)").forEach((li, i) => {
      li.classList.toggle("is-done", i + 1 < n);
      li.classList.toggle("is-active", i + 1 === n);
    });
  }
  // Leaving the page after copying means they went to the bank app.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && pix && $("[data-pix-steps] li.is-active span")?.textContent === "2") setPixStep(3);
  });

  function startCountdown() {
    clearInterval(timerId);
    const box = $("[data-pix-timer]");
    const end = pix.expiresAt ? Date.parse(pix.expiresAt) : NaN;
    if (!Number.isFinite(end)) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const tick = () => {
      const left = Math.max(0, Math.round((end - Date.now()) / 1000));
      const h = Math.floor(left / 3600);
      const m = Math.floor((left % 3600) / 60);
      const s = String(left % 60).padStart(2, "0");
      $("[data-pix-countdown]").textContent = h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${String(m).padStart(2, "0")}:${s}`;
      box.classList.toggle("ck-pix__timer--low", left <= 120);
      if (left === 0) {
        clearInterval(timerId);
        // One last check with the bank before showing it as expired.
        clearTimeout(pollTimer);
        poll();
      }
    };
    tick();
    timerId = setInterval(tick, 1000);
  }

  async function poll() {
    if (!pix) return;
    if (pix.expiresAt && Date.now() > Date.parse(pix.expiresAt) + 60000) return expired();
    try {
      const res = await fetch(`/api/pix/${encodeURIComponent(pix.id)}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (data.status === "paid") {
        if (data.tracking) pix.tracking = data.tracking;
        return finish();
      }
      if (data.status === "expired" || data.status === "failed") return expired();
    } catch (e) {
      /* network hiccup: try again */
    }
    pollTimer = setTimeout(poll, document.hidden ? POLL_MS * 2 : POLL_MS);
  }
  // Check right away when the buyer comes back from the bank app.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && pix && pollTimer) {
      clearTimeout(pollTimer);
      poll();
    }
  });

  function expired() {
    clearTimeout(pollTimer);
    clearInterval(timerId);
    pollTimer = null;
    pix = null;
    newOrderId();
    $("[data-pix-wait]").hidden = true;
    $("[data-pix-timer]").hidden = true;
    const note = $("[data-pix-note]");
    note.hidden = false;
    note.innerHTML = 'Este Pix expirou. <button type="button" data-pix-retry>Gerar um novo Pix</button>';
    $("[data-pix-retry]").onclick = () => {
      note.hidden = true;
      $$(".ck-steps__item").forEach((it) => (it.style.pointerEvents = ""));
      goTo(3);
    };
  }

  function finish() {
    clearTimeout(pollTimer);
    clearInterval(timerId);
    pollTimer = null;
    const t = totals();
    const f = SHIPPING[state.frete];
    const order = orderLabel();
    const paid = pix ? pix.amount / 100 : t.pixTotal;
    if (pix) trackPurchase(pix.id, paid);
    window.bcLive && window.bcLive("Checkout · Pagou");
    newOrderId();

    const code = pix && pix.tracking ? pix.tracking : "";
    const trackBlock = code
      ? `<div class="ck-track">
           <span class="ck-track__label">Código de rastreio</span>
           <div class="ck-track__code"><strong>${esc(code)}</strong><button type="button" class="ck-track__copy" data-track-copy>Copiar</button></div>
           <a class="ck-btn ck-btn--finish" href="./rastreio?codigo=${esc(code)}">Acompanhar meu pedido</a>
           <p class="ck-track__hint">Também enviamos este código para <strong>${esc(state.data.email)}</strong>.</p>
         </div>`
      : `<p class="ck-track__hint">Em instantes você receberá o código de rastreio no seu e-mail (${esc(state.data.email)}).</p>`;

    const panel = $('[data-panel="success"]');
    panel.innerHTML = `
      <div class="ck-success__icon"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div>
      <h2>Pagamento confirmado!</h2>
      <p>Obrigado, ${esc(state.data.nome.split(" ")[0])}! Seu pedido <strong>${order}</strong> foi pago com sucesso.</p>
      <div class="ck-success__box">
        <div><span>Total</span><span>${brl(paid)}</span></div>
        <div><span>Pagamento</span><span>Pix</span></div>
        <div><span>Entrega</span><span>${f.label}<br />${f.prazo}</span></div>
        <div><span>Endereço</span><span>${esc(state.data.rua)}, ${esc(state.data.numero)} · ${esc(state.data.cidade)}/${esc(state.data.uf)}</span></div>
      </div>
      ${trackBlock}
      <a class="ck-btn-ghost-link" href="./index.html">Voltar para a loja</a>`;

    const copyBtn = $("[data-track-copy]");
    if (copyBtn) {
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(code);
        } catch (e) {}
        copyBtn.textContent = "Copiado!";
        setTimeout(() => (copyBtn.textContent = "Copiar"), 2000);
      };
    }

    try {
      localStorage.removeItem(CART_KEY);
    } catch (e) {}
    cart = [];

    $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== "success"));
    toggle.hidden = true;
    drop.hidden = true;
    $$(".ck-steps__item").forEach((it) => {
      it.classList.remove("ck-steps__item--active");
      it.classList.add("ck-steps__item--done");
      it.style.pointerEvents = "none";
    });
    $$(".ck-steps__bar").forEach((b) => b.classList.add("ck-steps__bar--done"));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ---------- Dev shortcut: /checkout?step=3 jumps straight to the payment step ----------
  // Fills test data so you can work on the payment screen without doing steps 1 and 2 every time.
  function devJumpToPayment() {
    if (!cart.length) {
      cart = [{ sku: "cinta-pre-moldada", name: "Cinta Modeladora Pré-Moldada", color: "Preto", size: "M", qty: 1, price: 69.9, img: "./images/product/ref_02.png" }];
    }
    const fill = {
      nome: "Cliente Teste",
      email: "teste@bellcinta.com",
      cpf: "529.982.247-25",
      tel: "(11) 98765-4321",
      cep: "01310-100",
      rua: "Avenida Paulista",
      numero: "1000",
      comp: "",
      bairro: "Bela Vista",
      cidade: "São Paulo",
      uf: "SP",
    };
    Object.assign(state.data, fill);
    // Keep the form fields in sync, so editing (going back to step 1/2) still works.
    Object.keys(fill).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = fill[id];
    });
    if (address) address.hidden = false;
    state.maxStep = 3;
    goTo(3);
  }

  // ---------- Init ----------
  applyDeliveryConfig();
  const startStep = new URLSearchParams(location.search).get("step");
  if (startStep === "3" || startStep === "pagamento") {
    devJumpToPayment();
  } else if (!cart.length) {
    $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== "empty"));
    toggle.hidden = true;
    $(".ck-steps").hidden = true;
  } else {
    goTo(1);
    trackInitiateCheckout();
  }

  // ---------- Meta: Purchase (browser copy) ----------
  // Only called from finish(), which only runs after our server confirmed with Veno that the Pix
  // was paid. The server sends the same event (same eventID) on its own when the payment lands,
  // even if this page was closed, and Meta keeps just one.
  function trackPurchase(pixId, value) {
    const key = "bellcinta_purchase_" + pixId;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch (e) {}
    try {
      if (window.fbq) {
        window.fbq(
          "track",
          "Purchase",
          {
            value,
            currency: "BRL",
            content_type: "product",
            content_ids: [...new Set(cart.map((i) => i.sku))],
            contents: cart.map((i) => ({ id: i.sku, quantity: i.qty })),
            num_items: cart.reduce((s, i) => s + i.qty, 0),
          },
          { eventID: "purchase." + pixId }
        );
      }
    } catch (e) {}
  }

  // ---------- Meta: InitiateCheckout (pixel + Conversions API, deduplicated by eventID) ----------
  function trackInitiateCheckout() {
    const items = cart.map((i) => ({ sku: i.sku, qty: i.qty }));
    const value = round2(cart.reduce((s, i) => s + i.price * i.qty, 0));
    const eventId = "ic." + Date.now().toString(36) + "." + Math.random().toString(36).slice(2, 10);
    try {
      if (window.fbq) {
        window.fbq(
          "track",
          "InitiateCheckout",
          {
            value,
            currency: "BRL",
            content_type: "product",
            content_ids: [...new Set(items.map((i) => i.sku))],
            contents: items.map((i) => ({ id: i.sku, quantity: i.qty })),
            num_items: items.reduce((s, i) => s + i.qty, 0),
          },
          { eventID: eventId }
        );
      }
    } catch (e) {}
    // Server copy: sent after load so the _fbp cookie set by the pixel goes along.
    const send = () =>
      fetch("/api/meta/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventName: "InitiateCheckout", eventId, url: location.href, items }),
        keepalive: true,
      }).catch(() => {});
    if (document.readyState === "complete") setTimeout(send, 500);
    else window.addEventListener("load", () => setTimeout(send, 500));
  }
})();
