const tg = window.Telegram?.WebApp || null;
const isTgWebApp = Boolean(tg && tg.initData);

if (tg) {
  try {
    tg.ready();
    tg.expand();
    if (tg.setHeaderColor) tg.setHeaderColor("#0f1217");
    if (tg.setBackgroundColor) tg.setBackgroundColor("#f4f6f9");
    if (isTgWebApp) document.body.classList.add("is-tg-webapp");
  } catch (e) {
    console.warn("Telegram WebApp init warning:", e);
  }
}

function getTgUser() {
  const u = tg?.initDataUnsafe?.user;
  if (!u) return null;
  return {
    id: u.id,
    username: u.username || "",
    firstName: u.first_name || "",
    lastName: u.last_name || ""
  };
}

function getTgPrefillName() {
  const u = getTgUser();
  if (!u) return "";
  return [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
}

function getTgPrefillContact(method) {
  if (method !== "Telegram") return "";
  const u = getTgUser();
  if (u?.username) return `@${u.username}`;
  return "";
}

function tgHaptic(type = "light") {
  try {
    if (!tg?.HapticFeedback) return;
    if (type === "success" || type === "error" || type === "warning") {
      tg.HapticFeedback.notificationOccurred(type);
    } else {
      tg.HapticFeedback.impactOccurred(type);
    }
  } catch (_) {}
}

function syncTgBackButton() {
  if (!tg?.BackButton) return;
  const anyOpen = Boolean(document.querySelector(".modal-backdrop.open"));
  if (anyOpen) tg.BackButton.show();
  else tg.BackButton.hide();
}

function openModalEl(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add("open");
  syncTgBackButton();
}

function closeModalEl(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove("open");
  syncTgBackButton();
}

if (tg?.BackButton) {
  tg.BackButton.onClick(() => {
    for (const id of ["legalModal", "helpModal", "cartModal", "orderModal"]) {
      const el = document.getElementById(id);
      if (el && el.classList.contains("open")) {
        closeModalEl(id);
        return;
      }
    }
  });
}

let storeData = {
  settings: {},
  sticks: [],
  reviews: []
};

const tgApp = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tgApp) {
  try {
    tgApp.ready();
    tgApp.expand();
    if (tgApp.setHeaderColor) tgApp.setHeaderColor("#ffffff");
    if (tgApp.setBackgroundColor) tgApp.setBackgroundColor("#f6f7f9");
  } catch (e) {}
}

function getTgUserDefaults() {
  const u = tgApp && tgApp.initDataUnsafe ? tgApp.initDataUnsafe.user : null;
  if (!u) return { name: "", username: "" };
  const name = [u.first_name, u.last_name].filter(Boolean).join(" ");
  const username = u.username ? `@${u.username}` : "";
  return { name, username };
}

let cart = JSON.parse(localStorage.getItem("hsm_cart") || "[]");

function saveCart() {
  localStorage.setItem("hsm_cart", JSON.stringify(cart));
  updateCartBadge();
}

function updateCartBadge() {
  const badge = document.getElementById("cartCountBadge");
  const totalQty = cart.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
  if (badge) badge.textContent = totalQty;

  const floatCount = document.getElementById("tgFloatingCartCount");
  const floatTotal = document.getElementById("tgFloatingCartTotal");
  if (floatCount) floatCount.textContent = totalQty;
  if (floatTotal) {
    const totalSum = cart.reduce((sum, i) => sum + (Number(i.price || 0) * Number(i.quantity || 1)), 0);
    floatTotal.textContent = totalSum ? formatPrice(totalSum) : "По запросу";
  }
  document.body.classList.toggle("has-floating-cart", totalQty > 0);
}

function showStoreToast(msg, withCartLink = false) {
  const el = document.getElementById("storeToast");
  if (!el) return;
  el.innerHTML = withCartLink
    ? `<span>${msg}</span><button type="button" class="btn btn-red btn-sm" onclick="openCartModal()">Открыть корзину</button>`
    : `<span>${msg}</span>`;
  el.classList.add("show");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.remove("show"), 4000);
}

const filterState = {
  hand: "ALL",
  category: "ALL",
  brand: "ALL",
  curve: "ALL",
  flexRange: "ALL",
  exactFlex: "ALL",
  color: "ALL",
  inStockOnly: true,
  search: "",
  sort: "default"
};

const formatPrice = (value) =>
  value ? new Intl.NumberFormat("ru-RU").format(Number(value)) + " ₽" : "Цена по запросу";

async function loadStore() {
  try {
    const res = await fetch("/api/store");
    storeData = await res.json();
    applyStoreSettings();
    populateColorFilter();
    renderCatalog();
    renderReviews();
  } catch (err) {
    console.error("Failed to load store:", err);
  }
}

function applyStoreSettings() {
  const s = storeData.settings || {};
  if (s.city) document.getElementById("headerCity").textContent = s.city;
  if (s.avitoUrl) document.getElementById("avitoProfileLink").href = s.avitoUrl;
  if (s.vkUrl && document.getElementById("vkLinkCard")) document.getElementById("vkLinkCard").href = s.vkUrl;
  if (s.avitoRating) document.getElementById("avitoRatingVal").textContent = s.avitoRating;
  if (s.avitoReviewsCount) {
    document.getElementById("avitoReviewsMeta").textContent = `${s.avitoReviewsCount} отзывов · Проверенный продавец на Авито`;
  }

  const sticks = storeData.sticks || [];
  const totalUnits = sticks.reduce((sum, item) => sum + Number(item.stock || 0), 0);
  document.getElementById("metricModels").textContent = `${sticks.length}`;
  document.getElementById("metricUnits").textContent = `${totalUnits} шт.`;
}

function populateColorFilter() {
  const colors = new Set();
  (storeData.sticks || []).forEach((s) => {
    (s.variants || []).forEach((v) => {
      if (v.qty > 0 && v.color && v.color !== "Стандарт") {
        colors.add(v.color);
      }
    });
  });
  const select = document.getElementById("colorSelect");
  select.innerHTML = `<option value="ALL">Любая версия</option>` +
    Array.from(colors).sort().map((c) => `<option value="${c}">${c}</option>`).join("");
}

function matchesFlexRange(flex, range) {
  const f = Number(flex);
  if (range === "JR") return f >= 20 && f <= 50;
  if (range === "INT") return f >= 55 && f <= 65;
  if (range === "SR") return f >= 70 && f <= 105;
  return true;
}

function getFlexCategory(flex) {
  const f = Number(flex);
  if (f <= 50) return "JR";
  if (f <= 65) return "INT";
  return "SR";
}

function getMatchingVariants(stick) {
  const variants = stick.variants || [];
  if (!variants.length) return [];
  return variants.filter((v) => {
    if (filterState.inStockOnly && Number(v.qty) <= 0) return false;
    if (filterState.hand !== "ALL" && v.hand !== filterState.hand) return false;
    if (filterState.curve !== "ALL" && v.curve !== filterState.curve) return false;
    if (filterState.flexRange !== "ALL" && !matchesFlexRange(v.flex, filterState.flexRange)) return false;
    if (filterState.exactFlex !== "ALL" && String(v.flex) !== String(filterState.exactFlex)) return false;
    if (filterState.color !== "ALL" && v.color !== filterState.color) return false;
    return true;
  });
}

function getFilteredSticks() {
  let list = [...(storeData.sticks || [])];

  if (filterState.category !== "ALL") {
    list = list.filter((s) => s.category === filterState.category);
  }
  if (filterState.brand !== "ALL") {
    list = list.filter((s) => s.brand.toLowerCase() === filterState.brand.toLowerCase());
  }
  if (filterState.search.trim()) {
    const q = filterState.search.trim().toLowerCase();
    list = list.filter((s) => {
      const hay = `${s.brand} ${s.model} ${s.category} ${(s.curves || []).join(" ")} ${(s.flexes || []).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }

  list = list.filter((s) => {
    if (s.variants && s.variants.length) {
      return getMatchingVariants(s).length > 0;
    }
    return !filterState.inStockOnly || Number(s.stock) > 0;
  });

  if (filterState.sort === "stock-desc") {
    list.sort((a, b) => Number(b.stock || 0) - Number(a.stock || 0));
  } else if (filterState.sort === "price-asc") {
    list.sort((a, b) => (a.price || 999999) - (b.price || 999999));
  } else if (filterState.sort === "price-desc") {
    list.sort((a, b) => (b.price || 0) - (a.price || 0));
  }

  return list;
}

function renderCatalog() {
  const grid = document.getElementById("catalogGrid");
  const sticks = getFilteredSticks();
  document.getElementById("catalogCount").textContent = `Найдено: ${sticks.length}`;

  if (!sticks.length) {
    grid.innerHTML = `<div class="empty-state">По выбранным параметрам ничего не найдено. Попробуйте сбросить фильтры или нажмите «Помочь с подбором».</div>`;
    return;
  }

  grid.innerHTML = sticks
    .map((stick, idx) => {
      const matched = stick.variants && stick.variants.length ? getMatchingVariants(stick) : [];
      const availQty = matched.length
        ? matched.reduce((sum, v) => sum + Number(v.qty || 0), 0)
        : Number(stick.stock || 0);

      const curves = matched.length
        ? Array.from(new Set(matched.map((v) => v.curve))).slice(0, 6)
        : (stick.curves || []).slice(0, 6);
      const flexes = matched.length
        ? Array.from(new Set(matched.map((v) => v.flex))).sort((a, b) => a - b).slice(0, 8)
        : (stick.flexes || []).slice(0, 8);
      const hands = matched.length
        ? Array.from(new Set(matched.map((v) => v.hand)))
        : (stick.hands || []);

      const badgeHtml = stick.badge
        ? `<span class="badge badge-red">${stick.badge}</span>`
        : `<span></span>`;
      const stockHtml = availQty > 0
        ? `<span class="badge badge-stock">В наличии · ${availQty} шт.</span>`
        : `<span class="badge badge-out">Под заказ</span>`;

      const isGloves = stick.category === "Краги";
      const colors = matched.length
        ? Array.from(new Set(matched.map((v) => v.color))).slice(0, 4)
        : (stick.colors || []).slice(0, 4);

      const specsHtml = isGloves
        ? `<div><strong>Размеры:</strong> ${curves.join(", ") || "Уточняйте"}</div>
           <div><strong>Цвета:</strong> ${colors.join(", ") || "В ассортименте"}</div>`
        : `<div><strong>Хват:</strong> ${hands.join(" / ") || "L / R"}</div>
           <div><strong>Крюк:</strong> ${curves.join(", ") || "Уточняйте"}</div>
           <div><strong>Флекс:</strong> ${flexes.join(", ") || "Уточняйте"}</div>`;

      return `
        <article class="stick-card" style="animation-delay:${Math.min(idx * 35, 350)}ms" onclick="openOrderModal('${stick.id}')">
          <div class="card-stage">
            <img src="${stick.image || "assets/products/official/ccm-ft9-real-0.webp"}" alt="${stick.brand} ${stick.model}" loading="lazy" />
            <div class="card-badges">
              ${badgeHtml}
              ${stockHtml}
            </div>
            <span class="card-quick-hint">${isGloves ? "Выбрать размер и цвет" : "Смотреть ракурсы и параметры"}</span>
          </div>
          <div class="card-body">
            <div class="card-brand">${stick.brand} · ${stick.category}</div>
            <h3 class="card-title">${stick.model}</h3>
            <div class="card-specs-list">
              ${specsHtml}
            </div>
            <div class="card-footer">
              <span class="price-tag">${formatPrice(stick.price)}</span>
              <button type="button" class="btn btn-red btn-sm" onclick="event.stopPropagation(); openOrderModal('${stick.id}')">Подробнее</button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderReviews() {
  const grid = document.getElementById("reviewsGrid");
  const reviews = storeData.reviews || [];
  grid.innerHTML = reviews
    .map((rev) => `
      <article class="review-card">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong>${rev.author}</strong>
          <span style="color:#f59e0b;">★★★★★</span>
        </div>
        <div style="font-size:0.78rem; color:#059669; font-weight:700;">● ${rev.dealType || "Сделка состоялась на Авито"}</div>
        <div style="font-size:0.82rem; color:#0284c7; font-weight:700;">${rev.item}</div>
        <p style="font-size:0.9rem; color:#4b5563;">${rev.text}</p>
        <div style="font-size:0.76rem; color:#9ca3af;">${rev.date}</div>
      </article>
    `)
    .join("");
}

// Order Modal
let activeOrder = null;

window.openOrderModal = function (stickId) {
  const stick = (storeData.sticks || []).find((s) => s.id === stickId);
  if (!stick) return;

  const variants = (stick.variants || []).filter((v) => v.qty > 0);
  const first = variants[0] || {
    hand: (stick.hands && stick.hands[0]) || "L",
    curve: (stick.curves && stick.curves[0]) || "P92",
    flex: (stick.flexes && stick.flexes[0]) || 77,
    color: "Стандарт",
    qty: stick.stock || 1
  };

  activeOrder = {
    stick,
    variants: variants.length ? variants : [first],
    hand: first.hand,
    curve: first.curve,
    flex: first.flex,
    color: first.color,
    activeImageIndex: 0,
    quantity: 1,
    contactMethod: "Telegram"
  };

  renderOrderModal();
  openModalEl("orderModal");
  tgHaptic("light");
};

function renderOrderModal() {
  const { stick, variants, hand, curve, flex, color, activeImageIndex, contactMethod } = activeOrder;
  const images = (stick.images && stick.images.length) ? stick.images : [stick.image || "assets/products/official/ccm-ft9-real-0.webp"];
  const mainImg = images[activeImageIndex] || images[0];

  const hands = Array.from(new Set(variants.map((v) => v.hand)));
  if (!hands.includes(hand)) activeOrder.hand = hands[0];

  const byHand = variants.filter((v) => v.hand === activeOrder.hand);
  const curves = Array.from(new Set(byHand.map((v) => v.curve)));
  if (!curves.includes(curve)) activeOrder.curve = curves[0];

  const byCurve = byHand.filter((v) => v.curve === activeOrder.curve);
  const flexes = Array.from(new Set(byCurve.map((v) => v.flex))).sort((a, b) => a - b);
  if (!flexes.includes(Number(flex)) && !flexes.includes(flex)) activeOrder.flex = flexes[0];

  const byFlex = byCurve.filter((v) => String(v.flex) === String(activeOrder.flex));
  const colors = Array.from(new Set(byFlex.map((v) => v.color)));
  if (!colors.includes(color)) activeOrder.color = colors[0];

  const exactVariant = byFlex.find((v) => v.color === activeOrder.color) || byFlex[0];
  const maxQty = exactVariant ? exactVariant.qty : 1;
  const isGloves = stick.category === "Краги";

  const placeholders = {
    Telegram: "@username или телефон",
    WhatsApp: "+7 (999) 000-00-00",
    "Звонок": "+7 (999) 000-00-00",
    "Авито": "Имя или ссылка на профиль Авито"
  };

  const gloveSizes = Array.from(new Set(variants.map((v) => v.curve)));
  const gloveColors = Array.from(new Set(variants.filter((v) => v.curve === activeOrder.curve).map((v) => v.color)));

  const paramsHtml = isGloves
    ? `
        <span class="promo-pill" style="background:var(--ice);">🧤 Хоккейные краги</span>
        <h2 class="font-display" style="font-size:1.75rem; line-height:1.1; margin-bottom:8px;">
          ${stick.brand} ${stick.model}
        </h2>
        <div style="font-size:0.84rem; color:#059669; font-weight:700; margin-bottom:16px;">
          ● В наличии: ${maxQty} шт. (для выбранного размера)
        </div>

        <div class="param-label">Размер: <strong>${activeOrder.curve}</strong></div>
        <div class="param-boxes">
          ${gloveSizes.map((c) => `<button type="button" class="param-box ${c === activeOrder.curve ? "active" : ""}" data-ocurve="${c}">${c}</button>`).join("")}
        </div>

        <div class="param-label">Цвет / Версия: <strong>${activeOrder.color}</strong></div>
        <div class="param-boxes">
          ${gloveColors.map((col) => `<button type="button" class="param-box ${col === activeOrder.color ? "active" : ""}" data-ocolor="${col}">${col}</button>`).join("")}
        </div>

        <div style="border-top:1px solid #e5e7eb; padding-top:12px; font-size:0.84rem; color:#4b5563;">
          <div style="font-weight:800; color:#111827; margin-bottom:6px;">Характеристики</div>
          <div>Бренд: ${stick.brand}</div>
          <div>Категория: Краги (Защита)</div>
          <div>Самовывоз: г. Екатеринбург · Доставка: СДЭК по РФ</div>
        </div>
      `
    : `
        <span class="promo-pill">🎁 Грип-лента в подарок</span>
        <h2 class="font-display" style="font-size:1.75rem; line-height:1.1; margin-bottom:8px;">
          ${stick.brand} ${stick.model}
        </h2>
        <div style="font-size:0.84rem; color:#059669; font-weight:700; margin-bottom:16px;">
          ● В наличии: ${maxQty} шт. (для выбранных параметров)
        </div>

        <div class="param-label">Хват: <strong>${activeOrder.hand === "L" ? "Левый (LFT)" : activeOrder.hand === "R" ? "Правый (RHT)" : activeOrder.hand}</strong></div>
        <div class="param-boxes">
          ${hands.map((h) => `<button type="button" class="param-box ${h === activeOrder.hand ? "active" : ""}" data-ohand="${h}">${h === "L" ? "LFT (Левый)" : h === "R" ? "RHT (Правый)" : h}</button>`).join("")}
        </div>

        <div class="param-label">Жёсткость (Flex): <strong>${activeOrder.flex} flex (${getFlexCategory(activeOrder.flex)})</strong></div>
        <div class="param-boxes">
          ${flexes.map((f) => `<button type="button" class="param-box ${String(f) === String(activeOrder.flex) ? "active" : ""}" data-oflex="${f}">${f} (${getFlexCategory(f)})</button>`).join("")}
        </div>

        <div class="param-label">Загиб (Крюк): <strong>${activeOrder.curve}</strong></div>
        <div class="param-boxes">
          ${curves.map((c) => `<button type="button" class="param-box ${c === activeOrder.curve ? "active" : ""}" data-ocurve="${c}">${c}</button>`).join("")}
        </div>

        <div class="param-label">Цвет / Версия: <strong>${activeOrder.color}</strong></div>
        <div class="param-boxes">
          ${colors.map((col) => `<button type="button" class="param-box ${col === activeOrder.color ? "active" : ""}" data-ocolor="${col}">${col}</button>`).join("")}
        </div>

        <button type="button" id="modalHelpLink" style="background:none; border:none; color:#0284c7; font-size:0.84rem; font-weight:700; cursor:pointer; margin-bottom:14px;">
          🎯 Не уверены с выбором? Помочь с подбором клюшки →
        </button>

        <div style="border-top:1px solid #e5e7eb; padding-top:12px; font-size:0.84rem; color:#4b5563;">
          <div style="font-weight:800; color:#111827; margin-bottom:6px;">Характеристики</div>
          <div>Бренд: ${stick.brand}</div>
          <div>Категория: ${stick.category} (${stick.kickPoint || "PRO"})</div>
          <div>Самовывоз: г. Екатеринбург · Доставка: СДЭК по РФ</div>
        </div>
      `;

  document.getElementById("modalBody").innerHTML = `
    <div class="breadcrumbs">
      Главная — Каталог — ${stick.category} — <strong>${stick.brand} ${stick.model}</strong>
    </div>

    <div class="product-detail-grid">
      <div>
        <div class="gallery-main">
          <img id="galleryMainImg" src="${mainImg}" alt="${stick.brand} ${stick.model}" />
        </div>
        <div class="gallery-thumbs">
          ${images.map((img, idx) => `
            <button type="button" class="gallery-thumb ${idx === activeImageIndex ? "active" : ""}" data-img-idx="${idx}">
              <img src="${img}" alt="Ракурс ${idx + 1}" />
            </button>
          `).join("")}
        </div>
      </div>

      <div>
        ${paramsHtml}
      </div>

      <div class="order-action-card">
        <div class="font-display" style="font-size:2rem; line-height:1; margin-bottom:6px;">${formatPrice(stick.price)}</div>
        <div style="font-size:0.82rem; color:#6b7280; margin-bottom:12px;">
          📍 Самовывоз Екатеринбург · 📦 СДЭК по всей РФ
        </div>

        <div class="form-group">
          <span class="form-label">Количество</span>
          <div class="qty-stepper">
            <button type="button" class="qty-btn" id="modalQtyMinus">−</button>
            <strong style="min-width:26px; text-align:center;">${activeOrder.quantity}</strong>
            <button type="button" class="qty-btn" id="modalQtyPlus">+</button>
          </div>
        </div>

        <button type="button" class="btn btn-red full-width" id="addToCartBtn" style="margin-bottom:14px;">
          🛒 Добавить в корзину
        </button>

        <div style="border-top:1px solid #e5e7eb; padding-top:12px; margin-bottom:10px; font-size:0.78rem; font-weight:700; color:#6b7280; text-transform:uppercase;">
          Или быстрый заказ в 1 клик:
        </div>

        <form id="orderForm">
          <div class="form-group">
            <span class="form-label">Способ связи</span>
            <div class="contact-methods">
              ${["Telegram", "WhatsApp", "Звонок", "Авито"].map((m) => `<button type="button" class="contact-method-btn ${m === contactMethod ? "selected" : ""}" data-omethod="${m}">${m}</button>`).join("")}
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Ваше имя *</label>
            <input id="clientName" class="input-light full-width" required placeholder="Александр" value="${getTgPrefillName()}" />
          </div>

          <div class="form-group">
            <label class="form-label">Контакт (${contactMethod}) *</label>
            <input id="contactValue" class="input-light full-width" required placeholder="${placeholders[contactMethod]}" value="${getTgPrefillContact(contactMethod)}" />
          </div>

          <div class="form-group">
            <label class="form-label">Самовывоз или город доставки</label>
            <input id="orderComment" class="input-light full-width" placeholder="Екатеринбург самовывоз / СДЭК..." />
          </div>

          <button type="submit" class="btn btn-outline full-width" id="submitOrderBtn">
            Быстрый заказ
          </button>
        </form>
      </div>
    </div>
  `;

  const body = document.getElementById("modalBody");
  body.querySelectorAll("[data-img-idx]").forEach((b) =>
    b.addEventListener("click", () => {
      activeOrder.activeImageIndex = Number(b.dataset.imgIdx);
      renderOrderModal();
    })
  );
  body.querySelectorAll("[data-ohand]").forEach((b) => b.addEventListener("click", () => { activeOrder.hand = b.dataset.ohand; renderOrderModal(); }));
  body.querySelectorAll("[data-ocurve]").forEach((b) => b.addEventListener("click", () => { activeOrder.curve = b.dataset.ocurve; renderOrderModal(); }));
  body.querySelectorAll("[data-oflex]").forEach((b) => b.addEventListener("click", () => { activeOrder.flex = b.dataset.oflex; renderOrderModal(); }));
  body.querySelectorAll("[data-ocolor]").forEach((b) => b.addEventListener("click", () => { activeOrder.color = b.dataset.ocolor; renderOrderModal(); }));
  body.querySelectorAll("[data-omethod]").forEach((b) => b.addEventListener("click", () => { activeOrder.contactMethod = b.dataset.omethod; renderOrderModal(); }));
  const helpLink = document.getElementById("modalHelpLink");
  if (helpLink) {
    helpLink.addEventListener("click", () => {
      closeModalEl("orderModal");
      openHelpModal();
    });
  }
  document.getElementById("modalQtyMinus").addEventListener("click", () => {
    if (activeOrder.quantity > 1) { activeOrder.quantity -= 1; renderOrderModal(); }
  });
  document.getElementById("modalQtyPlus").addEventListener("click", () => {
    activeOrder.quantity += 1; renderOrderModal();
  });
  document.getElementById("addToCartBtn").addEventListener("click", () => {
    addCurrentToCart();
  });

  document.getElementById("orderForm").addEventListener("submit", submitOrder);
}

function addCurrentToCart() {
  const { stick, hand, curve, flex, color, quantity } = activeOrder;
  const img = (stick.images && stick.images[0]) || stick.image || "assets/products/official/ccm-ft9-real-0.webp";
  const existing = cart.find(
    (c) => c.stickId === stick.id && c.hand === hand && c.curve === curve && String(c.flex) === String(flex) && c.color === color
  );
  if (existing) {
    existing.quantity += quantity;
  } else {
    cart.push({
      stickId: stick.id,
      stickName: `${stick.brand} ${stick.model} (${color})`,
      image: img,
      price: stick.price || 0,
      hand,
      curve,
      flex,
      color,
      quantity
    });
  }
  saveCart();
  closeModalEl("orderModal");
  tgHaptic("success");
  showStoreToast(`✓ ${stick.brand} ${stick.model} добавлена в корзину`, true);
}

let cartMethod = "Telegram";

window.openCartModal = function () {
  renderCartModal();
  openModalEl("cartModal");
  tgHaptic("light");
};

function renderCartModal() {
  const body = document.getElementById("cartModalBody");
  if (!cart.length) {
    body.innerHTML = `
      <div style="text-align:center; padding:36px 16px;">
        <div style="font-size:2.4rem; margin-bottom:10px;">🛒</div>
        <h2 class="font-display" style="font-size:1.6rem; margin-bottom:6px;">Корзина пуста</h2>
        <p style="color:#6b7280; margin-bottom:18px;">Выберите нужные клюшки и параметры в каталоге — можно добавить сразу несколько моделей и оформить одним заказом.</p>
        <button class="btn btn-red" onclick="document.getElementById('cartModal').classList.remove('open')">Перейти в каталог</button>
      </div>
    `;
    return;
  }

  const totalQty = cart.reduce((sum, i) => sum + Number(i.quantity || 1), 0);
  const totalSum = cart.reduce((sum, i) => sum + Number(i.price || 0) * Number(i.quantity || 1), 0);
  const placeholders = {
    Telegram: "@username или телефон",
    WhatsApp: "+7 (999) 000-00-00",
    "Звонок": "+7 (999) 000-00-00",
    "Авито": "Имя или ссылка на профиль Авито"
  };

  body.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; padding-right:36px;">
      <h2 class="font-display" style="font-size:1.7rem;">🛒 Корзина (${totalQty} шт.)</h2>
      <button type="button" class="reset-link" onclick="cart=[]; saveCart(); renderCartModal();">Очистить всё</button>
    </div>

    <div style="max-height:280px; overflow-y:auto; margin-bottom:16px;">
      ${cart.map((item, idx) => `
        <div class="cart-item-row">
          <img class="cart-item-img" src="${item.image}" alt="" />
          <div>
            <div style="font-weight:800; font-size:0.95rem;">${item.stickName}</div>
            <div style="font-size:0.8rem; color:#6b7280;">
              ${item.stickName.toLowerCase().includes("краги")
                ? `Размер: <strong>${item.curve}</strong> · Цвет: <strong>${item.color}</strong>`
                : `Хват: <strong>${item.hand}</strong> · Крюк: <strong>${item.curve}</strong> · Флекс: <strong>${item.flex}</strong>`}
            </div>
            <div style="font-weight:800; color:#e31837; font-size:0.88rem; margin-top:2px;">
              ${item.price ? formatPrice(item.price * item.quantity) : "Цена по запросу"}
            </div>
          </div>
          <div class="qty-stepper">
            <button type="button" class="qty-btn" onclick="updateCartQty(${idx}, -1)">−</button>
            <strong style="min-width:20px; text-align:center;">${item.quantity}</strong>
            <button type="button" class="qty-btn" onclick="updateCartQty(${idx}, 1)">+</button>
          </div>
          <button type="button" class="qty-btn" style="color:#e31837;" onclick="removeCartItem(${idx})">×</button>
        </div>
      `).join("")}
    </div>

    <div style="display:flex; justify-content:space-between; align-items:center; background:#f6f7f9; padding:12px 16px; border-radius:10px; margin-bottom:16px;">
      <span style="font-weight:700;">🎁 Грип-лента в подарок к каждой клюшке</span>
      <span class="font-display" style="font-size:1.5rem;">Итого: ${totalSum ? formatPrice(totalSum) : "По запросу"}</span>
    </div>

    <form id="cartCheckoutForm">
      <div class="form-group">
        <span class="form-label">Способ связи для подтверждения заказа</span>
        <div class="contact-methods">
          ${["Telegram", "WhatsApp", "Звонок", "Авито"].map((m) => `<button type="button" class="contact-method-btn ${m === cartMethod ? "selected" : ""}" data-cmethod="${m}">${m}</button>`).join("")}
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Ваше имя *</label>
          <input id="cartClientName" class="input-light full-width" required placeholder="Александр" value="${getTgPrefillName()}" />
        </div>
        <div class="form-group">
          <label class="form-label">Контакт (${cartMethod}) *</label>
          <input id="cartContactValue" class="input-light full-width" required placeholder="${placeholders[cartMethod]}" value="${getTgPrefillContact(cartMethod)}" />
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Самовывоз в Екатеринбурге или город доставки СДЭК</label>
        <input id="cartComment" class="input-light full-width" placeholder="Например: самовывоз Екатеринбург / отправка СДЭК..." />
      </div>

      <button type="submit" class="btn btn-red full-width" id="submitCartBtn">
        Оформить заказ (${totalQty} шт.${totalSum ? " · " + formatPrice(totalSum) : ""})
      </button>
    </form>
  `;

  const tgUser = getTgUserDefaults();
  body.querySelectorAll("[data-cmethod]").forEach((b) =>
    b.addEventListener("click", () => {
      cartMethod = b.dataset.cmethod;
      renderCartModal();
    })
  );
  if (tgUser.name && !document.getElementById("cartClientName").value) {
    document.getElementById("cartClientName").value = tgUser.name;
  }
  if (tgUser.username && cartMethod === "Telegram" && !document.getElementById("cartContactValue").value) {
    document.getElementById("cartContactValue").value = tgUser.username;
  }

  document.getElementById("cartCheckoutForm").addEventListener("submit", submitCartOrder);
}

window.updateCartQty = function (idx, delta) {
  if (!cart[idx]) return;
  cart[idx].quantity += delta;
  if (cart[idx].quantity <= 0) cart.splice(idx, 1);
  saveCart();
  renderCartModal();
};

window.removeCartItem = function (idx) {
  cart.splice(idx, 1);
  saveCart();
  renderCartModal();
};

async function submitCartOrder(e) {
  e.preventDefault();
  const btn = document.getElementById("submitCartBtn");
  btn.disabled = true;
  btn.textContent = "Отправка заказа...";

  const payload = {
    items: cart,
    contactMethod: cartMethod,
    clientName: document.getElementById("cartClientName").value.trim(),
    contactValue: document.getElementById("cartContactValue").value.trim(),
    comment: document.getElementById("cartComment").value.trim(),
    tgUser: getTgUser(),
    initData: tg?.initData || ""
  };

  const res = await fetch("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) {
    tgHaptic("error");
    alert(data.error || "Ошибка оформления заказа");
    btn.disabled = false;
    return;
  }

  tgHaptic("success");
  cart = [];
  saveCart();
  document.getElementById("cartModalBody").innerHTML = `
    <div style="text-align:center; padding:28px 10px;">
      <div style="font-size:2.6rem; margin-bottom:10px;">✅</div>
      <h3 class="font-display" style="font-size:1.75rem; margin-bottom:8px;">Заказ ${data.order.id} оформлен!</h3>
      <p style="color:#4b5563; margin-bottom:20px;">
        Все выбранные позиции отправлены менеджеру. Свяжемся с вами через <strong>${payload.contactMethod}</strong> (${payload.contactValue}) в ближайшее время!
      </p>
      <button class="btn btn-red" onclick="closeModalEl('cartModal')">Вернуться в каталог</button>
    </div>
  `;
}

async function submitOrder(e) {
  e.preventDefault();
  const btn = document.getElementById("submitOrderBtn");
  btn.disabled = true;
  btn.textContent = "Отправка...";

  const payload = {
    stickId: activeOrder.stick.id,
    stickName: `${activeOrder.stick.brand} ${activeOrder.stick.model} (${activeOrder.color})`,
    price: activeOrder.stick.price || 0,
    hand: activeOrder.hand,
    flex: activeOrder.flex,
    curve: activeOrder.curve,
    quantity: activeOrder.quantity,
    contactMethod: activeOrder.contactMethod,
    clientName: document.getElementById("clientName").value.trim(),
    contactValue: document.getElementById("contactValue").value.trim(),
    comment: document.getElementById("orderComment").value.trim(),
    tgUser: getTgUser(),
    initData: tg?.initData || ""
  };

  const res = await fetch("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) {
    tgHaptic("error");
    alert(data.error || "Ошибка отправки");
    btn.disabled = false;
    return;
  }

  tgHaptic("success");
  document.getElementById("modalBody").innerHTML = `
    <div style="text-align:center; padding:24px 10px;">
      <div style="font-size:2.5rem; margin-bottom:10px;">✅</div>
      <h3 class="font-display" style="font-size:1.7rem; margin-bottom:8px;">Заявка ${data.order.id} принята!</h3>
      <p style="color:#4b5563; margin-bottom:20px;">
        Уведомление отправлено менеджеру. Мы свяжемся с вами через <strong>${payload.contactMethod}</strong> (${payload.contactValue}) по клюшке <strong>${payload.stickName}</strong>.
      </p>
      <button class="btn btn-red" onclick="closeModalEl('orderModal')">Вернуться в каталог</button>
    </div>
  `;
}

// Help Me Choose Modal
let helpMethod = "Telegram";

function openHelpModal() {
  helpMethod = "Telegram";
  document.getElementById("helpModalBody").innerHTML = `
    <h2 class="font-display" style="font-size:1.75rem; margin-bottom:6px;">🎯 Помочь с подбором клюшки</h2>
    <p style="color:#6b7280; font-size:0.9rem; margin-bottom:16px;">
      Укажите параметры игрока — калькулятор рассчитает флекс и загиб, а менеджер подберёт модели из наличия (самовывоз в Екатеринбурге или СДЭК).
    </p>
    <form id="helpForm">
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Рост игрока (см)</label>
          <input id="helpHeight" type="number" class="input-light full-width" value="178" min="100" max="220" />
        </div>
        <div class="form-group">
          <label class="form-label">Вес игрока (кг)</label>
          <input id="helpWeight" type="number" class="input-light full-width" value="78" min="20" max="150" />
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Хват</label>
          <select id="helpHand" class="select-light full-width">
            <option value="L">Левый (L)</option>
            <option value="R">Правый (R)</option>
            <option value="Не знаю">Пока не уверен</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Стиль броска / позиция</label>
          <select id="helpStyle" class="select-light full-width">
            <option value="Быстрый кистевой (Low Kick)">Нападающий · быстрый кистевой</option>
            <option value="Мощный щелчок (Mid Kick)">Защитник · мощный щелчок</option>
            <option value="Универсальный (Hybrid Kick)">Универсальный</option>
          </select>
        </div>
      </div>

      <div class="recommend-box" id="helpRecommendation"></div>

      <div class="form-group">
        <span class="form-label">Куда прислать подборку из наличия?</span>
        <div class="contact-methods">
          ${["Telegram", "WhatsApp", "Звонок", "Авито"].map((m) => `<button type="button" class="contact-method-btn ${m === helpMethod ? "selected" : ""}" data-hmethod="${m}">${m}</button>`).join("")}
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Ваше имя *</label>
          <input id="helpName" class="input-light full-width" required placeholder="Имя" value="${getTgPrefillName()}" />
        </div>
        <div class="form-group">
          <label class="form-label">Контакт *</label>
          <input id="helpContact" class="input-light full-width" required placeholder="@username или +7..." value="${getTgPrefillContact(helpMethod)}" />
        </div>
      </div>

      <button type="submit" class="btn btn-red full-width">Отправить заявку на подбор</button>
    </form>
  `;

  const updateRec = () => {
    const w = Number(document.getElementById("helpWeight").value || 75);
    const style = document.getElementById("helpStyle").value;
    let recFlex = Math.round((w * 0.95) / 5) * 5;
    if (w < 35) recFlex = 20;
    else if (w < 45) recFlex = 30;
    else if (w < 55) recFlex = 40;
    else if (w < 65) recFlex = 55;
    else if (recFlex > 95) recFlex = 87;

    const recCurve = style.includes("Low") ? "P28 или P92" : style.includes("Mid") ? "P92 или P29" : "P29 / P92";
    document.getElementById("helpRecommendation").innerHTML = `
      <strong>Предварительная рекомендация:</strong><br/>
      Флекс: <strong>~${recFlex} Flex (${getFlexCategory(recFlex)})</strong> · Точка прогиба: <strong>${style}</strong> · Загиб: <strong>${recCurve}</strong>
    `;
  };

  updateRec();
  document.getElementById("helpWeight").addEventListener("input", updateRec);
  document.getElementById("helpStyle").addEventListener("change", updateRec);

  document.querySelectorAll("[data-hmethod]").forEach((b) =>
    b.addEventListener("click", () => {
      helpMethod = b.dataset.hmethod;
      document.querySelectorAll("[data-hmethod]").forEach((x) => x.classList.remove("selected"));
      b.classList.add("selected");
    })
  );

  document.getElementById("helpForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const h = document.getElementById("helpHeight").value;
    const w = document.getElementById("helpWeight").value;
    const hand = document.getElementById("helpHand").value;
    const style = document.getElementById("helpStyle").value;
    const recText = document.getElementById("helpRecommendation").innerText;

    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stickId: "custom-selection",
        stickName: "🎯 ПОДБОР КЛЮШКИ",
        price: 0,
        hand,
        flex: `Рост ${h} / Вес ${w}`,
        curve: style,
        quantity: 1,
        contactMethod: helpMethod,
        clientName: document.getElementById("helpName").value.trim(),
        contactValue: document.getElementById("helpContact").value.trim(),
        comment: recText,
        tgUser: getTgUser(),
        initData: tg?.initData || ""
      })
    });
    const data = await res.json();
    if (res.ok) {
      tgHaptic("success");
      document.getElementById("helpModalBody").innerHTML = `
        <div style="text-align:center; padding:24px 10px;">
          <div style="font-size:2.5rem; margin-bottom:10px;">🎯</div>
          <h3 class="font-display" style="font-size:1.7rem; margin-bottom:8px;">Заявка на подбор ${data.order.id} отправлена!</h3>
          <p style="color:#4b5563; margin-bottom:20px;">
            Станислав или Игорь уже получили ваши параметры и подберут лучшие клюшки из наличия. Напишем вам в <strong>${helpMethod}</strong>!
          </p>
          <button class="btn btn-red" onclick="closeModalEl('helpModal')">Закрыть</button>
        </div>
      `;
    }
  });

  openModalEl("helpModal");
  tgHaptic("light");
}

function wireGroup(containerId, btnSelector, stateKey, dataAttr) {
  document.getElementById(containerId).addEventListener("click", (e) => {
    const btn = e.target.closest(btnSelector);
    if (!btn) return;
    document.querySelectorAll(`#${containerId} ${btnSelector}`).forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    filterState[stateKey] = btn.dataset[dataAttr];
    renderCatalog();
  });
}

wireGroup("categoryFilters", ".cat-tab", "category", "cat");
wireGroup("handFilters", ".seg-btn", "hand", "hand");
wireGroup("curveFilters", ".filter-chip", "curve", "curve");
wireGroup("flexFilters", ".filter-chip", "flexRange", "flex");
wireGroup("brandFilters", ".brand-item", "brand", "brand");

document.getElementById("searchInput").addEventListener("input", (e) => { filterState.search = e.target.value; renderCatalog(); });
document.getElementById("exactFlexSelect").addEventListener("change", (e) => { filterState.exactFlex = e.target.value; renderCatalog(); });
document.getElementById("colorSelect").addEventListener("change", (e) => { filterState.color = e.target.value; renderCatalog(); });
document.getElementById("sortSelect").addEventListener("change", (e) => { filterState.sort = e.target.value; renderCatalog(); });
document.getElementById("inStockOnly").addEventListener("change", (e) => { filterState.inStockOnly = e.target.checked; renderCatalog(); });

document.getElementById("resetFiltersBtn").addEventListener("click", () => {
  Object.assign(filterState, {
    hand: "ALL", category: "ALL", brand: "ALL", curve: "ALL",
    flexRange: "ALL", exactFlex: "ALL", color: "ALL",
    inStockOnly: true, search: "", sort: "default"
  });
  document.getElementById("searchInput").value = "";
  document.getElementById("exactFlexSelect").value = "ALL";
  document.getElementById("colorSelect").value = "ALL";
  document.getElementById("sortSelect").value = "default";
  document.getElementById("inStockOnly").checked = true;
  document.querySelectorAll(".cat-tab, .seg-btn, .filter-chip, .brand-item").forEach((b) => b.classList.remove("active"));
  document.querySelectorAll("#categoryFilters .cat-tab:first-child, #handFilters .seg-btn:first-child, #curveFilters .filter-chip:first-child, #flexFilters .filter-chip:first-child, #brandFilters .brand-item:first-child").forEach((b) => b.classList.add("active"));
  renderCatalog();
});

document.getElementById("headerHelpBtn").addEventListener("click", openHelpModal);
document.getElementById("heroHelpBtn").addEventListener("click", openHelpModal);
document.getElementById("sidebarHelpBtn").addEventListener("click", openHelpModal);

document.getElementById("closeModalBtn").addEventListener("click", () => closeModalEl("orderModal"));
document.getElementById("closeHelpBtn").addEventListener("click", () => closeModalEl("helpModal"));
document.getElementById("orderModal").addEventListener("click", (e) => { if (e.target.id === "orderModal") closeModalEl("orderModal"); });
document.getElementById("helpModal").addEventListener("click", (e) => { if (e.target.id === "helpModal") closeModalEl("helpModal"); });
document.getElementById("closeLegalBtn").addEventListener("click", () => closeModalEl("legalModal"));
document.getElementById("legalModal").addEventListener("click", (e) => { if (e.target.id === "legalModal") closeModalEl("legalModal"); });

window.openLegalModal = function (type) {
  const body = document.getElementById("legalModalBody");
  if (type === "offer") {
    body.innerHTML = `
      <h2 class="font-display" style="font-size:1.65rem; margin-bottom:12px;">Публичная оферта</h2>
      <div style="font-size:0.9rem; color:#374151; display:flex; flex-direction:column; gap:10px; line-height:1.6;">
        <p><strong>1. Общие положения.</strong> Настоящий документ является официальным предложением магазина <strong>Hockey Sticks Market</strong> (г. Екатеринбург) заключить договор купли-продажи хоккейного инвентаря дистанционным способом или при самовывозе.</p>
        <p><strong>2. Оформление заявки.</strong> Заявка на сайте не является автоматическим списанием средств. После выбора клюшки, параметров (хват, флекс, загиб) и способа связи менеджер подтверждает наличие на складе, при необходимости отправляет живые фото/вес и согласовывает способ оплаты и получения.</p>
        <p><strong>3. Доставка и самовывоз.</strong> Доступен самовывоз в г. Екатеринбург по предварительной договорённости, а также отправка по всей России через СДЭК и Авито Доставку в жёстком защитном тубусе.</p>
        <p><strong>4. Возврат и обмен.</strong> Обмен или возврат неиспользованного товара (без следов обмотки лентой, подрезки и выхода на лёд) возможен в течение 7 дней с момента получения при сохранении товарного вида.</p>
        <p><strong>5. Контакты:</strong> +7 922 133-32-58 (Станислав), +7 909 007-95-55 (Игорь).</p>
      </div>
    `;
  } else {
    body.innerHTML = `
      <h2 class="font-display" style="font-size:1.65rem; margin-bottom:12px;">Политика конфиденциальности</h2>
      <div style="font-size:0.9rem; color:#374151; display:flex; flex-direction:column; gap:10px; line-height:1.6;">
        <p><strong>1. Сбор данных.</strong> Оформляя заявку или форму подбора клюшки на сайте <strong>Hockey Sticks Market</strong>, вы добровольно предоставляете имя, выбранный способ связи (Telegram, WhatsApp, телефон или профиль Авито) и комментарий к заказу.</p>
        <p><strong>2. Цель обработки.</strong> Указанные контактные данные используются исключительно для связи с вами по вашему запросу, подтверждения наличия товара, подбора параметров клюшки и организации доставки или самовывоза в Екатеринбурге.</p>
        <p><strong>3. Защита информации.</strong> Мы не передаём ваши персональные данные третьим лицам (за исключением служб доставки СДЭК/Авито при оформлении отправления с вашего согласия) и не используем их для сторонних рассылок.</p>
        <p><strong>4. Удаление данных.</strong> Вы можете в любой момент запросить удаление ваших контактных данных, связавшись с менеджерами магазина.</p>
      </div>
    `;
  }
  openModalEl("legalModal");
};

document.getElementById("openCartBtn").addEventListener("click", openCartModal);
const tgFloatBtn = document.getElementById("tgFloatingCartBtn");
if (tgFloatBtn) tgFloatBtn.addEventListener("click", openCartModal);
document.getElementById("closeCartBtn").addEventListener("click", () => closeModalEl("cartModal"));
document.getElementById("cartModal").addEventListener("click", (e) => { if (e.target.id === "cartModal") closeModalEl("cartModal"); });

// Open external links cleanly inside Telegram Mini App
if (isTgWebApp) {
  document.addEventListener("click", (e) => {
    const link = e.target.closest("a[href]");
    if (!link) return;
    const href = link.getAttribute("href") || "";
    if (href.startsWith("https://t.me/") || href.startsWith("tg://")) {
      e.preventDefault();
      if (tg.openTelegramLink && href.startsWith("https://t.me/")) {
        tg.openTelegramLink(href);
      } else if (tg.openLink) {
        tg.openLink(href);
      }
    } else if (href.startsWith("http://") || href.startsWith("https://")) {
      e.preventDefault();
      if (tg.openLink) tg.openLink(href);
    }
  });
}

const mobileFilterBtn = document.getElementById("mobileFilterToggle");
const filterSidebar = document.getElementById("filterSidebar");
if (mobileFilterBtn && filterSidebar) {
  mobileFilterBtn.addEventListener("click", () => {
    filterSidebar.classList.toggle("mobile-open");
    mobileFilterBtn.textContent = filterSidebar.classList.contains("mobile-open")
      ? "✕ Скрыть фильтры"
      : "⚙️ Фильтры и параметры (Хват, Бренд, Флекс, Крюк)";
  });
}

updateCartBadge();
loadStore();
