(function () {
  "use strict";

  // ---------- Config ----------
  const CART_KEY = "bellcinta_cart";
  const SHIPPING = {
    gratis: { label: "Frete Grátis + Seguro Entrega", prazo: "5 a 7 dias úteis", price: 0 },
    expresso: { label: "Frete Expresso Prioritário", prazo: "2 a 4 dias úteis", price: 16.97 },
  };
  const PIX_DISCOUNT = 0.1; // 10% off nos produtos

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

  const state = { step: 1, maxStep: 1, frete: "gratis", data: {} };

  // ---------- Totals ----------
  function totals() {
    const subtotal = round2(cart.reduce((s, i) => s + i.price * i.qty, 0));
    const frete = state.maxStep >= 2 ? SHIPPING[state.frete].price : 0;
    // Pix (the only payment method) gets 10% off the products; shown from the payment step on.
    const discount = state.step === 3 ? round2(subtotal * PIX_DISCOUNT) : 0;
    const total = round2(subtotal - discount + frete);
    const fullTotal = round2(subtotal + frete);
    const pixTotal = round2(subtotal - round2(subtotal * PIX_DISCOUNT) + frete);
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
    const sub = `<small>no Pix</small>`;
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
    $("[data-pix-save]").textContent = brl(round2(t.fullTotal - t.pixTotal));
    $(".ck-btn__label").textContent = `Pagar ${brl(t.pixTotal)} com Pix`;
  }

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

  $("#form-pay").addEventListener("submit", (e) => {
    e.preventDefault();
    finish();
  });

  function finish() {
    const t = totals();
    const f = SHIPPING[state.frete];
    const order = "#" + String(Date.now()).slice(-6);
    const pagamento = `Pix · ${brl(t.total)}`;

    const panel = $('[data-panel="success"]');
    panel.innerHTML = `
      <div class="ck-success__icon"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div>
      <h2>Pedido recebido!</h2>
      <p>Obrigado, ${esc(state.data.nome.split(" ")[0])}! Seu pedido <strong>${order}</strong> foi registrado.</p>
      <div class="ck-success__box">
        <div><span>Total</span><span>${brl(t.total)}</span></div>
        <div><span>Pagamento</span><span>${pagamento}</span></div>
        <div><span>Entrega</span><span>${f.label}<br />${f.prazo}</span></div>
        <div><span>Endereço</span><span>${esc(state.data.rua)}, ${esc(state.data.numero)} · ${esc(state.data.cidade)}/${esc(state.data.uf)}</span></div>
      </div>
      <a class="ck-btn" href="./index.html">Voltar para a loja</a>`;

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

  // ---------- Init ----------
  if (!cart.length) {
    $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== "empty"));
    toggle.hidden = true;
    $(".ck-steps").hidden = true;
  } else {
    goTo(1);
  }
})();
