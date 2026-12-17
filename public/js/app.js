// Keep ad tracking params (utm_*, src, sck) from the landing URL for the Pix checkout.
(function saveUtms() {
  try {
    const keep = {};
    new URLSearchParams(location.search).forEach((v, k) => {
      if (/^(utm_(source|medium|campaign|content|term)|src|sck)$/.test(k)) keep[k] = v.slice(0, 200);
    });
    if (Object.keys(keep).length) sessionStorage.setItem("bellcinta_utm", JSON.stringify(keep));
  } catch (e) {}
})();

document.addEventListener("DOMContentLoaded", () => {
  const store = document.querySelector(".mobile-store");
  if (!store) return;

  // --- State ---
  const images = [
    "./images/product/ref_02.png",
    "./images/product/ref_01.webp",
    "./images/product/ref_03.png",
    "./images/product/ref_04.png",
    "./images/product/ref_05.png",
    "./images/product/ref_06.png",
    "./images/product/ref_07.png",
    "./images/product/ref_08.png",
    "./images/product/ref_09.png",
    "./images/product/ref_10.png",
  ];
  const colorToIndex = {
    Preto: 0,
    "Nude (Akaroa)": 1,
    Rosa: 2,
  };

  let currentImgIdx = 0;
  let selectedColor = "Preto";
  let selectedSize = null;
  let quantity = 1;
  const CART_KEY = "bellcinta_cart";
  let cart = [];
  try {
    cart = JSON.parse(localStorage.getItem(CART_KEY)) || [];
  } catch (e) {
    cart = [];
  }
  const saveCart = () => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (e) {}
  };

  // --- Elements ---
  const mainImg = document.querySelector(".product-gallery__main-img");
  const counterEl = document.querySelector(".product-gallery__mobile-counter");
  const thumbBtns = document.querySelectorAll(".product-gallery__mobile-thumb-btn");
  const dotBtns = document.querySelectorAll(".product-gallery__dot");
  const prevBtn = document.querySelector(".product-gallery__nav-btn--prev");
  const nextBtn = document.querySelector(".product-gallery__nav-btn--next");

  const colorLabel = document.querySelector(".variant-selector__label strong");
  const colorSwatches = document.querySelectorAll(".variant-selector__swatch");

  const sizeSelector = document.querySelector(".size-selector");
  const sizeLabel = document.querySelector(".size-selector__label strong");
  const sizeBtns = document.querySelectorAll(".size-selector__btn");
  const sizeGuideTrigger = document.querySelector(".size-selector__guide-trigger");

  const qtyMinus = document.querySelector('.quantity-selector__btn[aria-label="Diminuir quantidade"]');
  const qtyPlus = document.querySelector('.quantity-selector__btn[aria-label="Aumentar quantidade"]');
  const qtyVal = document.querySelector(".quantity-selector__value");
  const buyBtn = document.querySelector(".buy-button");
  const cartBadge = document.querySelector(".site-header__cart-badge");

  // --- Gallery Logic ---
  function updateGallery(idx) {
    currentImgIdx = (idx + images.length) % images.length;
    if (mainImg) mainImg.src = images[currentImgIdx];
    if (counterEl) counterEl.textContent = `${currentImgIdx + 1} / ${images.length}`;
    thumbBtns.forEach((btn, i) => btn.classList.toggle("active", i === currentImgIdx));
    dotBtns.forEach((dot, i) => dot.classList.toggle("active", i === currentImgIdx));
  }

  prevBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    updateGallery(currentImgIdx - 1);
  });
  nextBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    updateGallery(currentImgIdx + 1);
  });
  thumbBtns.forEach((btn, i) => btn.addEventListener("click", () => updateGallery(i)));
  dotBtns.forEach((dot, i) => dot.addEventListener("click", () => updateGallery(i)));

  // Lightbox for product gallery
  mainImg?.addEventListener("click", () => openGalleryLightbox(currentImgIdx));

  function openGalleryLightbox(startIdx) {
    let lbIdx = startIdx;
    const overlay = document.createElement("div");
    overlay.className = "product-gallery__lightbox";
    overlay.innerHTML = `
      <div class="product-gallery__lightbox-counter">${lbIdx + 1} / ${images.length}</div>
      <button class="product-gallery__lightbox-close" aria-label="Fechar">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
      </button>
      <button class="product-gallery__lightbox-prev" aria-label="Anterior">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m15 18-6-6 6-6"/></svg>
      </button>
      <img class="product-gallery__lightbox-img" src="${images[lbIdx]}" alt="Cinta Modeladora" />
      <button class="product-gallery__lightbox-next" aria-label="Próxima">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg>
      </button>
    `;
    document.body.appendChild(overlay);
    const lbImg = overlay.querySelector(".product-gallery__lightbox-img");
    const lbCounter = overlay.querySelector(".product-gallery__lightbox-counter");
    const setLb = (n) => {
      lbIdx = (n + images.length) % images.length;
      lbImg.src = images[lbIdx];
      lbCounter.textContent = `${lbIdx + 1} / ${images.length}`;
    };
    overlay.querySelector(".product-gallery__lightbox-prev").onclick = (e) => { e.stopPropagation(); setLb(lbIdx - 1); };
    overlay.querySelector(".product-gallery__lightbox-next").onclick = (e) => { e.stopPropagation(); setLb(lbIdx + 1); };
    overlay.querySelector(".product-gallery__lightbox-close").onclick = () => overlay.remove();
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  }

  // --- Color Selector ---
  colorSwatches.forEach((swatch) => {
    swatch.addEventListener("click", () => {
      const title = swatch.getAttribute("title") || "Preto";
      selectedColor = title;
      if (colorLabel) colorLabel.textContent = title;
      colorSwatches.forEach((s) => s.classList.toggle("active", s === swatch));
      if (colorToIndex[title] !== undefined) {
        updateGallery(colorToIndex[title]);
      }
    });
  });

  // --- Size Selector ---
  sizeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const label = btn.querySelector(".size-selector__btn-label")?.textContent?.trim();
      selectedSize = label;
      if (sizeLabel) sizeLabel.textContent = label;
      sizeBtns.forEach((b) => b.classList.toggle("active", b === btn));
      sizeSelector?.classList.remove("size-selector--error");
      const err = sizeSelector?.querySelector(".size-selector__error-msg");
      if (err) err.remove();
    });
  });

  // --- Quantity Selector ---
  function updateQty(newQty) {
    quantity = Math.max(1, newQty);
    if (qtyVal) qtyVal.textContent = String(quantity);
    if (qtyMinus) qtyMinus.disabled = quantity <= 1;
  }
  qtyMinus?.addEventListener("click", () => updateQty(quantity - 1));
  qtyPlus?.addEventListener("click", () => updateQty(quantity + 1));

  // --- Size Guide Modal ---
  sizeGuideTrigger?.addEventListener("click", () => {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `
      <div class="modal-card size-guide-modal">
        <div class="size-guide-modal__header">
          <div class="size-guide-modal__title-box">
            <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-ruler size-guide-modal__icon"><path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/></svg>
            <h3 class="size-guide-modal__title">Tabela &amp; Guia de Medidas</h3>
          </div>
          <button class="size-guide-modal__close" aria-label="Fechar guia de medidas">
            <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>
        <div class="size-guide-modal__instructions">
          <h4 class="size-guide-modal__section-subtitle">Como medir o seu corpo:</h4>
          <ul class="size-guide-modal__steps-list">
            <li class="size-guide-modal__step-item"><span>✔ Use uma fita métrica sem apertar no corpo.</span></li>
            <li class="size-guide-modal__step-item"><span>✔ Meça o busto na altura dos mamilos com sutiã sem bojo.</span></li>
            <li class="size-guide-modal__step-item"><span>✔ Meça a cintura no ponto mais fino, cerca de 2 dedos acima do umbigo.</span></li>
            <li class="size-guide-modal__step-item"><span>✔ Meça o quadril na parte mais volumosa dos glúteos.</span></li>
          </ul>
        </div>
        <div class="size-guide-modal__table-wrap">
          <table class="size-guide-modal__table">
            <thead><tr><th>Tam.</th><th>Busto<small>(cm)</small></th><th>Cintura<small>(cm)</small></th><th>Quadril<small>(cm)</small></th><th>Peso<small>(kg)</small></th></tr></thead>
            <tbody>
              <tr><td class="size-guide-modal__tam-cell">PP</td><td>78–84</td><td>60–66</td><td>86–92</td><td>45–52</td></tr>
              <tr><td class="size-guide-modal__tam-cell">P</td><td>85–91</td><td>67–73</td><td>93–99</td><td>53–62</td></tr>
              <tr><td class="size-guide-modal__tam-cell">M</td><td>92–98</td><td>74–80</td><td>100–106</td><td>63–72</td></tr>
              <tr><td class="size-guide-modal__tam-cell">G</td><td>99–105</td><td>81–87</td><td>107–113</td><td>73–82</td></tr>
              <tr><td class="size-guide-modal__tam-cell">GG</td><td>106–112</td><td>88–94</td><td>114–120</td><td>83–92</td></tr>
              <tr><td class="size-guide-modal__tam-cell">XG</td><td>113–120</td><td>95–102</td><td>121–128</td><td>93–105</td></tr>
            </tbody>
          </table>
        </div>
        <div class="size-guide-modal__footer-note">
          <p>💡 <strong>Dica de especialista:</strong> Se você estiver em dúvida entre dois tamanhos, escolha o maior para garantir máximo conforto durante o uso diário.</p>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector(".size-guide-modal__close").onclick = () => overlay.remove();
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  });

  // --- Header: Hamburger Menu Drawer ---
  const menuBtn = document.querySelector('.site-header__icon-btn[aria-label="Abrir menu principal"]');
  menuBtn?.addEventListener("click", () => {
    const overlay = document.createElement("div");
    overlay.className = "mobile-menu-overlay";
    overlay.innerHTML = `
      <div class="mobile-menu-drawer">
        <div class="mobile-menu-drawer__header">
          <div class="mobile-menu-drawer__logo"><img alt="Miracle Belt" class="mobile-menu-drawer__logo-img" src="./images/logo.png"></div>
          <button class="mobile-menu-drawer__close" aria-label="Fechar menu">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>
        <nav class="mobile-menu-drawer__nav">
          <ul class="mobile-menu-drawer__list">
            <li class="mobile-menu-drawer__item"><a href="#top" class="mobile-menu-drawer__link"><span>Cinta Body</span><span>›</span></a></li>
            <li class="mobile-menu-drawer__item"><a href="#product-section" class="mobile-menu-drawer__link"><span>Cinta 4 Fechos</span><span>›</span></a></li>
            <li class="mobile-menu-drawer__item"><a href="#product-section" class="mobile-menu-drawer__link"><span>Sutiã Sustentação</span><span>›</span></a></li>
            <li class="mobile-menu-drawer__item"><a href="#product-section" class="mobile-menu-drawer__link"><span>Combos</span><span>›</span></a></li>
            <li class="mobile-menu-drawer__item"><a href="#product-section" class="mobile-menu-drawer__link"><span>Linha Plus Size</span><span>›</span></a></li>
            <li class="mobile-menu-drawer__item"><a href="#faq" class="mobile-menu-drawer__link"><span>Perguntas Frequentes</span><span>›</span></a></li>
          </ul>
        </nav>
        <div class="mobile-menu-drawer__footer">
          <h4 class="mobile-menu-drawer__footer-title">Atendimento ao Cliente</h4>
          <a href="https://wa.me/5512982890411" class="mobile-menu-drawer__contact-item"><span>WhatsApp: (12) 98289-0411</span></a>
          <a href="tel:12982890411" class="mobile-menu-drawer__contact-item"><span>Telefone: (12) 98289-0411</span></a>
          <a href="mailto:suporte@bellcinta.com" class="mobile-menu-drawer__contact-item"><span>suporte@bellcinta.com</span></a>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector(".mobile-menu-drawer__close").onclick = () => overlay.remove();
    overlay.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => overlay.remove()));
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  });

  // --- Header: Search Bar Toggle ---
  const searchBtn = document.querySelector('.site-header__icon-btn[aria-label="Buscar produtos"]');
  const header = document.querySelector(".site-header");
  let searchBarEl = null;
  searchBtn?.addEventListener("click", () => {
    if (searchBarEl) {
      searchBarEl.remove();
      searchBarEl = null;
      return;
    }
    searchBarEl = document.createElement("form");
    searchBarEl.className = "site-header__search-bar";
    searchBarEl.innerHTML = `
      <input placeholder="Buscar por body, cinta, tamanho..." type="text" />
      <button type="submit" aria-label="Pesquisar">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg>
      </button>
    `;
    searchBarEl.addEventListener("submit", (e) => {
      e.preventDefault();
      document.getElementById("product-section")?.scrollIntoView({ behavior: "smooth" });
      searchBarEl?.remove();
      searchBarEl = null;
    });
    header?.appendChild(searchBarEl);
    searchBarEl.querySelector("input")?.focus();
  });

  // --- Cart Drawer & Buy Flow ---
  function updateCartBadge() {
    const total = cart.reduce((acc, item) => acc + item.qty, 0);
    if (cartBadge) cartBadge.textContent = String(total);
    saveCart();
  }
  updateCartBadge();

  // --- Order Bump (offer shown inside the cart) ---
  const ORDER_BUMP = {
    name: "Sutiã com Renda Pós Preto",
    color: "Preto",
    subtitle: "Cor: Preto | Compressão &amp; Conforto",
    price: 34.9,
    oldPrice: 89.9,
    img: "./images/product/sutia-renda-preto.webp",
    sizes: ["PP", "P", "M", "G", "GG", "XG"],
  };
  let bumpSize = "M";
  const fmtBRL = (v) => "R$ " + v.toFixed(2).replace(".", ",");

  function renderOrderBump() {
    if (cart.some((i) => i.bump)) return "";
    const off = Math.round((1 - ORDER_BUMP.price / ORDER_BUMP.oldPrice) * 100);
    return `
      <div class="order-bump">
        <div class="order-bump__top">
          <span class="order-bump__tag">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.94 14.06 4 20"/><path d="m14.06 9.94 5.94-5.94"/><path d="M12 2v3"/><path d="M12 19v3"/><path d="M2 12h3"/><path d="M19 12h3"/><path d="m4.93 4.93 2.12 2.12"/><path d="m16.95 16.95 2.12 2.12"/></svg>
            OFERTA EXCLUSIVA
          </span>
          <span class="order-bump__off">${off}% OFF</span>
        </div>
        <div class="order-bump__body">
          <img class="order-bump__img" src="${ORDER_BUMP.img}" alt="${ORDER_BUMP.name}" />
          <div class="order-bump__info">
            <div class="order-bump__name">${ORDER_BUMP.name}</div>
            <div class="order-bump__sub">${ORDER_BUMP.subtitle}</div>
            <div class="order-bump__prices">
              <span class="order-bump__old">${fmtBRL(ORDER_BUMP.oldPrice)}</span>
              <span class="order-bump__price">${fmtBRL(ORDER_BUMP.price)}</span>
            </div>
            <div class="order-bump__label">ESCOLHA SEU TAMANHO:</div>
            <div class="order-bump__sizes">
              ${ORDER_BUMP.sizes
                .map(
                  (s) =>
                    `<button type="button" class="order-bump__size${s === bumpSize ? " order-bump__size--active" : ""}" data-size="${s}">${s}</button>`
                )
                .join("")}
            </div>
            <button type="button" class="order-bump__btn">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
              RESGATAR POR ${fmtBRL(ORDER_BUMP.price)}
            </button>
          </div>
        </div>
      </div>`;
  }

  function openCartDrawer() {
    document.querySelector(".cart-drawer__backdrop")?.remove();
    document.querySelector(".cart-drawer")?.remove();

    const backdrop = document.createElement("div");
    backdrop.className = "cart-drawer__backdrop";
    const drawer = document.createElement("div");
    drawer.className = "cart-drawer cart-drawer--open";
    drawer.style.maxWidth = "420px";

    function renderCart() {
      const subtotal = cart.reduce((sum, it) => sum + it.price * it.qty, 0);
      drawer.innerHTML = `
        <div class="cart-drawer__header">
          <h2>Seu Carrinho</h2>
          <button class="cart-drawer__close" aria-label="Fechar carrinho">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>
        <div class="cart-drawer__content">
          ${
            cart.length === 0
              ? `<div class="cart-drawer__empty"><p>Sua sacola está vazia.</p><button class="cart-drawer__continue-btn">Continuar comprando</button></div>`
              : `<ul class="cart-drawer__list">
                  ${cart
                    .map(
                      (item, idx) => `
                    <li class="cart-drawer__item">
                      <img class="cart-drawer__item-img" src="${item.img}" alt="${item.name}" />
                      <div class="cart-drawer__item-details">
                        <div class="cart-drawer__item-name">${item.name}</div>
                        <div class="cart-drawer__item-variant">Cor: ${item.color} | Tam: ${item.size}</div>
                        <div class="cart-drawer__item-actions">
                          <div class="cart-drawer__qty-controls">
                            <button class="cart-drawer__qty-btn" data-act="dec" data-idx="${idx}" aria-label="Diminuir"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/></svg></button>
                            <span class="cart-drawer__qty">${item.qty}</span>
                            <button class="cart-drawer__qty-btn" data-act="inc" data-idx="${idx}" aria-label="Aumentar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg></button>
                          </div>
                          <span class="cart-drawer__item-price">R$ ${(item.price * item.qty).toFixed(2).replace(".", ",")}</span>
                        </div>
                      </div>
                      <button class="cart-drawer__remove-btn" data-act="rem" data-idx="${idx}" aria-label="Remover"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/></svg></button>
                    </li>`
                    )
                    .join("")}
                </ul>
                ${renderOrderBump()}`
          }
        </div>
        ${
          cart.length > 0
            ? `<div class="cart-drawer__footer">
                <div class="cart-drawer__subtotal"><span>Subtotal</span><span>R$ ${subtotal.toFixed(2).replace(".", ",")}</span></div>
                <button class="cart-drawer__checkout-btn">FINALIZAR COMPRA <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></button>
              </div>`
            : ""
        }
      `;

      drawer.querySelector(".cart-drawer__close").onclick = closeCart;
      drawer.querySelector(".cart-drawer__continue-btn")?.addEventListener("click", closeCart);
      drawer.querySelectorAll(".cart-drawer__qty-btn").forEach((b) => {
        b.onclick = () => {
          const idx = Number(b.dataset.idx);
          if (b.dataset.act === "inc") cart[idx].qty++;
          else if (cart[idx].qty > 1) cart[idx].qty--;
          updateCartBadge();
          renderCart();
        };
      });
      drawer.querySelectorAll(".cart-drawer__remove-btn").forEach((b) => {
        b.onclick = () => {
          cart.splice(Number(b.dataset.idx), 1);
          updateCartBadge();
          renderCart();
        };
      });
      drawer.querySelectorAll(".order-bump__size").forEach((b) => {
        b.onclick = () => {
          bumpSize = b.dataset.size;
          drawer.querySelectorAll(".order-bump__size").forEach((s) =>
            s.classList.toggle("order-bump__size--active", s === b)
          );
        };
      });
      drawer.querySelector(".order-bump__btn")?.addEventListener("click", () => {
        cart.push({
          sku: "sutia-renda-preto",
          name: ORDER_BUMP.name,
          color: ORDER_BUMP.color,
          size: bumpSize,
          qty: 1,
          price: ORDER_BUMP.price,
          img: ORDER_BUMP.img,
          bump: true,
        });
        updateCartBadge();
        renderCart();
      });
      drawer.querySelector(".cart-drawer__checkout-btn")?.addEventListener("click", () => {
        saveCart();
        window.location.href = "./checkout.html";
      });
    }

    function closeCart() {
      backdrop.remove();
      drawer.remove();
    }

    backdrop.onclick = closeCart;
    document.body.appendChild(backdrop);
    document.body.appendChild(drawer);
    renderCart();
  }

  document.querySelector(".site-header__cart-btn")?.addEventListener("click", openCartDrawer);

  function handleAddToCart() {
    if (!selectedSize) {
      sizeSelector?.classList.add("size-selector--error");
      if (!sizeSelector?.querySelector(".size-selector__error-msg")) {
        const msg = document.createElement("div");
        msg.className = "size-selector__error-msg";
        msg.textContent = "Por favor, selecione um tamanho antes de comprar.";
        sizeSelector?.appendChild(msg);
      }
      sizeSelector?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const img = images[colorToIndex[selectedColor] ?? 0];
    const existing = cart.find((i) => !i.bump && i.color === selectedColor && i.size === selectedSize);
    if (existing) existing.qty += quantity;
    else {
      cart.push({
        sku: "cinta-pre-moldada",
        name: "Cinta Modeladora Pré-Moldada",
        color: selectedColor,
        size: selectedSize,
        qty: quantity,
        price: 89.9,
        img,
      });
    }
    updateCartBadge();
    openCartDrawer();
  }

  buyBtn?.addEventListener("click", handleAddToCart);

  // --- Mobile Sticky CTA ---
  const stickyCta = document.createElement("div");
  stickyCta.className = "mobile-sticky-cta hidden";
  stickyCta.innerHTML = `
    <div class="mobile-sticky-cta__inner">
      <div class="mobile-sticky-cta__price-info">
        <span class="mobile-sticky-cta__price">R$&nbsp;89,90</span>
        <span class="mobile-sticky-cta__installment">em até 5x de R$&nbsp;17,98</span>
      </div>
      <button type="button" class="mobile-sticky-cta__btn">
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 10a4 4 0 0 1-8 0"/><path d="M3.103 6.034h17.794"/><path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z"/></svg>
        <span>COMPRAR AGORA</span>
      </button>
    </div>
  `;
  store.appendChild(stickyCta);
  stickyCta.querySelector(".mobile-sticky-cta__btn").addEventListener("click", handleAddToCart);

  window.addEventListener("scroll", () => {
    stickyCta.classList.toggle("hidden", window.scrollY < 500);
  });

  // --- Shipping CEP Calculator ---
  const cepForm = document.querySelector(".shipping-calc__form");
  const cepInput = document.querySelector(".shipping-calc__input");
  cepInput?.addEventListener("input", () => {
    let v = cepInput.value.replace(/\D/g, "").slice(0, 8);
    if (v.length > 5) v = v.slice(0, 5) + "-" + v.slice(5);
    cepInput.value = v;
  });
  cepForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const cep = cepInput.value.replace(/\D/g, "");
    let res = document.querySelector(".shipping-calc__results");
    if (res) res.remove();
    const err = document.querySelector(".shipping-calc__error");
    if (err) err.remove();

    if (cep.length !== 8) {
      const eEl = document.createElement("div");
      eEl.className = "shipping-calc__error";
      eEl.textContent = "Digite um CEP válido com 8 dígitos.";
      cepForm.appendChild(eEl);
      return;
    }

    res = document.createElement("div");
    res.className = "shipping-calc__results";
    res.innerHTML = `
      <div class="shipping-calc__address-info">📍 CEP <strong>${cepInput.value}</strong></div>
      <div class="shipping-calc__options-list">
        <div class="shipping-calc__option-item">
          <div class="shipping-calc__option-details">
            <span class="shipping-calc__option-name">Frete Grátis + Seguro Entrega</span>
            <span class="shipping-calc__option-time">Entrega em 5 a 7 dias úteis</span>
          </div>
          <span class="shipping-calc__option-price">GRÁTIS</span>
        </div>
        <div class="shipping-calc__option-item">
          <div class="shipping-calc__option-details">
            <span class="shipping-calc__option-name">Frete Expresso Prioritário</span>
            <span class="shipping-calc__option-time">Entrega em 2 a 4 dias úteis</span>
          </div>
          <span class="shipping-calc__option-price">R$ 16,97</span>
        </div>
      </div>
    `;
    cepForm.appendChild(res);
  });

  // --- Reviews: Like, Photo Lightbox, Load More ---
  document.querySelectorAll(".review-card__like-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      btn.classList.toggle("liked");
    });
  });

  document.querySelectorAll(".review-card__photo-thumb-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const src = btn.querySelector("img")?.src;
      if (!src) return;
      const ov = document.createElement("div");
      ov.className = "review-card__lightbox-overlay";
      ov.innerHTML = `
        <button class="review-card__lightbox-close" aria-label="Fechar">✕</button>
        <img class="review-card__lightbox-img" src="${src}" alt="Foto da avaliação" />
      `;
      ov.onclick = () => ov.remove();
      document.body.appendChild(ov);
    });
  });

  const loadMoreBtn = document.querySelector(".reviews-section__btn");
  const reviewsGrid = document.querySelector(".reviews-section__grid");
  loadMoreBtn?.addEventListener("click", () => {
    const card = document.createElement("div");
    card.className = "review-card";
    card.innerHTML = `
      <div class="review-card__header">
        <div class="review-card__user-info"><span class="review-card__author">Fernanda L.</span></div>
        <span class="review-card__date">Há 3 dias</span>
      </div>
      <div class="review-card__meta-row"><span class="review-card__variant-badge">GG | Preto</span></div>
      <h4 class="review-card__title">Superou minhas expectativas!</h4>
      <p class="review-card__comment">Uso o dia todo no trabalho e não enrola nada na barriga. Com certeza vou comprar a cor Nude também.</p>
    `;
    reviewsGrid?.appendChild(card);
    loadMoreBtn.style.display = "none";
  });

  // --- FAQ Accordion ---
  document.querySelectorAll(".faq-item__trigger").forEach((trigger) => {
    trigger.addEventListener("click", () => {
      const item = trigger.closest(".faq-item");
      item?.classList.toggle("is-open");
    });
  });

  // --- Newsletter Form ---
  const newsForm = document.querySelector(".newsletter-section__form");
  newsForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const ok = document.createElement("div");
    ok.className = "newsletter-section__success";
    ok.textContent = "✔ Cupom PRIMEIRACOMPRA enviado para o seu e-mail!";
    newsForm.replaceWith(ok);
  });
});
