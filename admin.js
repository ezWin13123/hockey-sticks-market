let adminData = { settings: {}, sticks: [], reviews: [], orders: [] };
let currentTab = "inventory";
let invSearch = "";
let invCategory = "ALL";
let knownOrderIds = new Set();
let pollTimer = null;

if (window.Telegram && window.Telegram.WebApp) {
  try {
    window.Telegram.WebApp.ready();
    window.Telegram.WebApp.expand();
  } catch (e) {}
}

const formatPrice = (v) => (v ? new Intl.NumberFormat("ru-RU").format(Number(v)) + " ₽" : "По запросу");

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3200);
}

// Auth
document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const password = document.getElementById("adminPasswordInput").value;
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password })
  });
  if (res.ok) {
    sessionStorage.setItem("hsm_admin_auth", "1");
    enterAdmin();
  } else {
    document.getElementById("loginError").textContent = "Неверный пароль";
  }
});

document.getElementById("logoutBtn").addEventListener("click", () => {
  sessionStorage.removeItem("hsm_admin_auth");
  if (pollTimer) clearInterval(pollTimer);
  location.reload();
});

async function enterAdmin() {
  document.getElementById("loginView").style.display = "none";
  document.getElementById("adminApp").style.display = "block";
  document.getElementById("logoutBtn").style.display = "inline-flex";
  await loadAdminData(true);
  pollTimer = setInterval(() => loadAdminData(false), 5000);
}

async function loadAdminData(initial = false) {
  const res = await fetch("/api/admin/data");
  const data = await res.json();

  if (!initial) {
    const incomingNew = (data.orders || []).filter(
      (o) => o.status === "new" && !knownOrderIds.has(o.id)
    );
    if (incomingNew.length > 0) {
      showToast(`🔔 Новая заявка ${incomingNew[0].id}: ${incomingNew[0].stickName}`);
    }
  }

  knownOrderIds = new Set((data.orders || []).map((o) => o.id));
  adminData = data;
  renderStats();
  renderCurrentTab();
}

function renderStats() {
  const sticks = adminData.sticks || [];
  const orders = adminData.orders || [];
  const totalUnits = sticks.reduce((sum, s) => sum + Number(s.stock || 0), 0);
  const newOrders = orders.filter((o) => o.status === "new").length;

  const badge = document.getElementById("newOrdersBadge");
  if (newOrders > 0) {
    badge.style.display = "inline-block";
    badge.textContent = newOrders;
  } else {
    badge.style.display = "none";
  }

  document.getElementById("adminStats").innerHTML = `
    <div class="stat-box">
      <div class="label">Моделей в каталоге</div>
      <div class="val">${sticks.length}</div>
    </div>
    <div class="stat-box">
      <div class="label">Единиц в наличии</div>
      <div class="val" style="color:var(--emerald);">${totalUnits} шт.</div>
    </div>
    <div class="stat-box">
      <div class="label">Новых заявок</div>
      <div class="val" style="color:var(--red);">${newOrders}</div>
    </div>
    <div class="stat-box">
      <div class="label">Telegram-бот</div>
      <div class="val" style="font-size:1.1rem; margin-top:10px;">
        ${adminData.settings?.telegramBotToken && adminData.settings?.telegramChatId
          ? '<span style="color:var(--emerald);">● Подключён</span>'
          : '<span style="color:#d97706;">○ Не настроен</span>'}
      </div>
    </div>
  `;
}

function renderCurrentTab() {
  document.getElementById("tab-inventory").style.display = currentTab === "inventory" ? "block" : "none";
  document.getElementById("tab-orders").style.display = currentTab === "orders" ? "block" : "none";
  document.getElementById("tab-settings").style.display = currentTab === "settings" ? "block" : "none";

  if (currentTab === "inventory") renderInventory();
  if (currentTab === "orders") renderOrders();
  if (currentTab === "settings") renderSettings();
}

function renderInventory() {
  const el = document.getElementById("tab-inventory");
  let sticks = [...(adminData.sticks || [])];

  if (invCategory !== "ALL") {
    sticks = sticks.filter((s) => s.category === invCategory);
  }
  if (invSearch.trim()) {
    const q = invSearch.trim().toLowerCase();
    sticks = sticks.filter((s) => `${s.brand} ${s.model}`.toLowerCase().includes(q));
  }

  el.innerHTML = `
    <div class="inv-toolbar">
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <input id="invSearchInput" class="input-light" value="${invSearch}" placeholder="Быстрый поиск модели..." style="min-width:240px;" />
        <select id="invCatSelect" class="select-light">
          <option value="ALL" ${invCategory === "ALL" ? "selected" : ""}>Все разделы</option>
          <option value="Игровые" ${invCategory === "Игровые" ? "selected" : ""}>Игровые</option>
          <option value="Оригинальные" ${invCategory === "Оригинальные" ? "selected" : ""}>Оригинальные</option>
          <option value="Вратарские" ${invCategory === "Вратарские" ? "selected" : ""}>Вратарские</option>
          <option value="Краги" ${invCategory === "Краги" ? "selected" : ""}>Краги</option>
        </select>
      </div>
      <span style="font-size:0.84rem; color:var(--muted); font-weight:700;">Показано моделей: ${sticks.length}</span>
    </div>

    <div class="admin-table-wrap">
      <table>
        <thead>
          <tr>
            <th>Товар</th>
            <th>Раздел</th>
            <th>Варианты</th>
            <th>Цена (₽) — сразу в строке</th>
            <th>Наличие</th>
            <th>На сайте</th>
            <th>Действия</th>
          </tr>
        </thead>
        <tbody>
          ${sticks.map((s) => `
            <tr>
              <td>
                <div style="display:flex; align-items:center; gap:10px;">
                  <img class="row-thumb" src="${s.image || "assets/products/ft9-pro-06.jpg"}" alt="" />
                  <div>
                    <div style="font-weight:800;">${s.brand} ${s.model}</div>
                    <div style="font-size:0.76rem; color:var(--muted);">${s.kickPoint || ""}</div>
                  </div>
                </div>
              </td>
              <td><span style="font-weight:700; font-size:0.82rem;">${s.category}</span></td>
              <td style="font-size:0.8rem; color:var(--muted); max-width:200px;">
                ${s.category === "Краги"
                  ? `Размеры: ${(s.curves || []).slice(0, 6).join(", ")}`
                  : `${(s.hands || []).join("/")} · ${(s.curves || []).slice(0, 4).join(", ")} · ${(s.flexes || []).slice(0, 5).join(", ")}`}
              </td>
              <td>
                <div style="display:flex; align-items:center; gap:4px;">
                  <input type="number" class="inline-price" value="${s.price || ""}" placeholder="По запросу" id="price-${s.id}" />
                  <button class="step-btn" title="Сохранить цену" onclick="saveInlinePrice('${s.id}')">✓</button>
                </div>
              </td>
              <td>
                <div class="stock-stepper">
                  <button class="step-btn" onclick="changeStock('${s.id}', ${Math.max(0, Number(s.stock) - 1)})">−</button>
                  <strong style="min-width:28px; text-align:center;">${s.stock}</strong>
                  <button class="step-btn" onclick="changeStock('${s.id}', ${Number(s.stock) + 1})">+</button>
                </div>
              </td>
              <td>
                <button class="btn btn-outline btn-sm" onclick="toggleActive('${s.id}', ${!s.active})">
                  ${s.active ? "● Видна" : "○ Скрыта"}
                </button>
              </td>
              <td>
                <div style="display:flex; gap:6px;">
                  <button class="btn btn-outline btn-sm" onclick="openStickModal('${s.id}')">Варианты / Ред.</button>
                  <button class="btn btn-outline btn-sm" style="color:var(--red);" onclick="deleteStick('${s.id}')">×</button>
                </div>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;

  document.getElementById("invSearchInput").addEventListener("input", (e) => {
    invSearch = e.target.value;
    renderInventory();
    document.getElementById("invSearchInput").focus();
  });
  document.getElementById("invCatSelect").addEventListener("change", (e) => {
    invCategory = e.target.value;
    renderInventory();
  });
}

window.saveInlinePrice = async function (id) {
  const val = document.getElementById(`price-${id}`).value;
  await fetch(`/api/sticks/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ price: val ? Number(val) : null })
  });
  showToast("Цена обновлена");
  loadAdminData(true);
};

window.changeStock = async function (id, newStock) {
  await fetch(`/api/sticks/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stock: newStock })
  });
  showToast("Количество обновлено");
  loadAdminData(true);
};

window.toggleActive = async function (id, active) {
  await fetch(`/api/sticks/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ active })
  });
  showToast(active ? "Показана на сайте" : "Скрыта с сайта");
  loadAdminData(true);
};

window.deleteStick = async function (id) {
  if (!confirm("Удалить эту модель из каталога?")) return;
  await fetch(`/api/sticks/${id}`, { method: "DELETE" });
  showToast("Удалено");
  loadAdminData(true);
};

document.getElementById("bulkGamePriceBtn").addEventListener("click", async () => {
  if (!confirm("Установить цену 7 999 ₽ для всех моделей в разделе «Игровые»?")) return;
  const gameSticks = (adminData.sticks || []).filter((s) => s.category === "Игровые");
  await Promise.all(
    gameSticks.map((s) =>
      fetch(`/api/sticks/${s.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price: 7999 })
      })
    )
  );
  showToast(`Обновлено моделей: ${gameSticks.length}`);
  loadAdminData(true);
});

function renderOrders() {
  const el = document.getElementById("tab-orders");
  const orders = adminData.orders || [];

  if (!orders.length) {
    el.innerHTML = `<div class="empty-state">Заявок пока нет. Когда клиент выберет клюшку на сайте, заявка появится здесь.</div>`;
    return;
  }

  el.innerHTML = `
    <div class="orders-list">
      ${orders.map((o) => {
        const tgUsername = (o.tgUser?.username || "").replace(/^@/, "") ||
          (o.contactMethod === "Telegram" && o.contactValue.startsWith("@") ? o.contactValue.slice(1) : "");
        const tgLink = tgUsername
          ? `<a href="https://t.me/${tgUsername}" target="_blank" class="btn btn-ice btn-sm">Написать в TG ↗</a>`
          : (o.tgUser?.id ? `<a href="tg://user?id=${o.tgUser.id}" class="btn btn-ice btn-sm">Профиль TG ↗</a>` : "");
        return `
          <div class="order-card status-${o.status}">
            <div>
              <div style="display:flex; align-items:center; gap:10px; margin-bottom:6px; flex-wrap:wrap;">
                <strong style="font-size:1.05rem;">${o.id} — ${o.stickName}</strong>
                <span style="font-size:0.78rem; color:var(--muted);">${o.createdAt.replace("T", " ")}</span>
              </div>
              <div style="font-size:0.88rem; color:var(--ink-2); margin-bottom:6px;">
                ${(o.items && o.items.length)
                  ? o.items.map((it, i) => `<div>${i + 1}. <strong>${it.stickName}</strong> — ${it.hand} · ${it.curve} · ${it.flex} · ${it.quantity} шт. (${formatPrice((it.price || 0) * (it.quantity || 1))})</div>`).join("") + `<div style="margin-top:4px;"><strong>Итого: ${formatPrice(o.price)}</strong></div>`
                  : `Хват: <strong>${o.hand}</strong> · Загиб: <strong>${o.curve}</strong> · Флекс: <strong>${o.flex}</strong> · ${formatPrice(o.price * (o.quantity || 1))}`
                }
              </div>
              <div style="font-size:0.9rem; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span>👤 <strong>${o.clientName}</strong> · ${o.contactMethod}: <strong>${o.contactValue}</strong></span>
                <button class="btn btn-outline btn-sm" onclick="navigator.clipboard.writeText('${o.contactValue}'); showToast('Контакт скопирован')">Копировать</button>
                ${tgLink}
              </div>
              ${o.comment ? `<div style="font-size:0.84rem; color:var(--muted); margin-top:6px;">💬 ${o.comment}</div>` : ""}
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <select class="select-light" onchange="updateOrderStatus('${o.id}', this.value)">
                <option value="new" ${o.status === "new" ? "selected" : ""}>Новая</option>
                <option value="in_progress" ${o.status === "in_progress" ? "selected" : ""}>В работе</option>
                <option value="done" ${o.status === "done" ? "selected" : ""}>Выполнена</option>
              </select>
              <button class="btn btn-outline btn-sm" style="color:var(--red);" onclick="deleteOrder('${o.id}')">×</button>
            </div>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

window.updateOrderStatus = async function (id, status) {
  await fetch(`/api/orders/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status })
  });
  showToast("Статус обновлён");
  loadAdminData(true);
};

window.deleteOrder = async function (id) {
  await fetch(`/api/orders/${id}`, { method: "DELETE" });
  showToast("Заявка удалена");
  loadAdminData(true);
};

function renderSettings() {
  const s = adminData.settings || {};
  document.getElementById("tab-settings").innerHTML = `
    <div class="settings-grid">
      <div class="panel-card">
        <h3>Telegram Mini App и уведомления админам</h3>
        <p style="font-size:0.84rem; color:var(--muted); margin-bottom:14px;">
          1. Создайте бота через <code>@BotFather</code> и вставьте токен ниже.<br/>
          2. Каждый админ пусть напишет боту команду <code>/id</code> — бот покажет его ID. Впишите все ID через запятую.<br/>
          3. Укажите HTTPS-ссылку на приложение (например, Render / Railway / ngrok), чтобы у пользователей открывалось Mini App по кнопке «Открыть магазин».
        </p>
        <form id="settingsForm">
          <div class="form-group">
            <label class="form-label">Telegram Bot Token</label>
            <input id="tgToken" class="input-light full-width" value="${s.telegramBotToken || ""}" placeholder="123456789:ABC..." />
          </div>
          <div class="form-group">
            <label class="form-label">Telegram Admin Chat IDs (можно несколько через запятую)</label>
            <input id="tgChatId" class="input-light full-width" value="${s.telegramChatId || ""}" placeholder="123456789, 987654321" />
          </div>
          <div class="form-group">
            <label class="form-label">HTTPS URL Mini App (для кнопки в боте)</label>
            <input id="tgWebAppUrl" class="input-light full-width" value="${s.webAppUrl || ""}" placeholder="https://your-hockey-app.onrender.com" />
          </div>
          <div class="form-group">
            <label class="form-label">Подзаголовок в шапке</label>
            <input id="setCity" class="input-light full-width" value="${s.city || ""}" />
          </div>
          <div class="form-group">
            <label class="form-label">Ссылка на профиль Авито</label>
            <input id="setAvitoUrl" class="input-light full-width" value="${s.avitoUrl || ""}" />
          </div>
          <div class="form-row-2">
            <div class="form-group">
              <label class="form-label">Рейтинг Авито</label>
              <input id="setAvitoRating" class="input-light full-width" value="${s.avitoRating || "5.0"}" />
            </div>
            <div class="form-group">
              <label class="form-label">Кол-во отзывов</label>
              <input id="setAvitoCount" type="number" class="input-light full-width" value="${s.avitoReviewsCount || 48}" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Пароль админ-панели</label>
            <input id="setAdminPass" class="input-light full-width" value="${s.adminPassword || "admin"}" />
          </div>
          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button type="submit" class="btn btn-red" style="flex:1;">Сохранить настройки</button>
            <button type="button" class="btn btn-ice" id="testTgBtn">Проверить Telegram</button>
          </div>
        </form>
      </div>

      <div class="panel-card">
        <h3>Добавить отзыв с Авито</h3>
        <form id="reviewForm">
          <div class="form-group">
            <label class="form-label">Имя покупателя</label>
            <input id="revAuthor" class="input-light full-width" required placeholder="Михаил С." />
          </div>
          <div class="form-group">
            <label class="form-label">Купленная модель</label>
            <input id="revItem" class="input-light full-width" required placeholder="CCM FT9 Pro (75 flex, P29)" />
          </div>
          <div class="form-group">
            <label class="form-label">Текст отзыва</label>
            <textarea id="revText" class="input-light full-width" rows="4" required placeholder="Отзыв покупателя..."></textarea>
          </div>
          <button type="submit" class="btn btn-dark full-width">Добавить отзыв</button>
        </form>
      </div>
    </div>
  `;

  document.getElementById("settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        telegramBotToken: document.getElementById("tgToken").value.trim(),
        telegramChatId: document.getElementById("tgChatId").value.trim(),
        webAppUrl: document.getElementById("tgWebAppUrl").value.trim(),
        city: document.getElementById("setCity").value.trim(),
        avitoUrl: document.getElementById("setAvitoUrl").value.trim(),
        avitoRating: document.getElementById("setAvitoRating").value.trim(),
        avitoReviewsCount: Number(document.getElementById("setAvitoCount").value || 0),
        adminPassword: document.getElementById("setAdminPass").value.trim() || "admin"
      })
    });
    showToast("Настройки сохранены");
    loadAdminData(true);
  });

  document.getElementById("testTgBtn").addEventListener("click", async () => {
    const res = await fetch("/api/test-telegram", { method: "POST" });
    const data = await res.json();
    if (res.ok && data.ok) {
      showToast(`✅ Отправлено админам: ${data.sentCount} из ${data.totalAdmins}`);
    } else {
      showToast(`❌ ${data.error || (data.errors && data.errors[0]) || "Ошибка отправки"}`);
    }
  });

  document.getElementById("reviewForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    await fetch("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        author: document.getElementById("revAuthor").value.trim(),
        item: document.getElementById("revItem").value.trim(),
        text: document.getElementById("revText").value.trim(),
        rating: 5
      })
    });
    showToast("Отзыв добавлен");
    e.target.reset();
    loadAdminData(true);
  });
}

// Visual Variant Matrix Editor Modal
let editingVariants = [];
let editingImages = [];

window.openStickModal = function (stickId = null) {
  const existing = stickId ? (adminData.sticks || []).find((s) => s.id === stickId) : null;
  const s = existing || {
    brand: "CCM",
    model: "",
    category: "Игровые",
    kickPoint: "Low Kick",
    price: 7999,
    stock: 1,
    badge: "",
    image: "assets/products/official/ccm-ft9-real-0.webp",
    images: ["assets/products/official/ccm-ft9-real-0.webp"],
    variants: [{ hand: "L", curve: "P29", flex: 75, color: "Стандарт", qty: 1 }],
    active: true
  };
  editingVariants = JSON.parse(JSON.stringify(s.variants || []));
  editingImages = [...(s.images && s.images.length ? s.images : (s.image ? [s.image] : []))];

  document.getElementById("stickModalBody").innerHTML = `
    <h3 class="font-display" style="font-size:1.5rem; margin-bottom:14px;">
      ${existing ? "Редактировать: " + s.brand + " " + s.model : "Добавить товар"}
    </h3>
    <form id="stickForm">
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Бренд</label>
          <select id="stBrand" class="select-light full-width">
            ${["CCM", "Bauer", "True / Sherwood", "Soyuz", "Заряд", "Другой"]
              .map((b) => `<option value="${b}" ${s.brand === b ? "selected" : ""}>${b}</option>`)
              .join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Модель *</label>
          <input id="stModel" class="input-light full-width" required value="${s.model}" placeholder="${s.category === "Краги" ? "Краги MACH" : "FT9 PRO"}" />
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Раздел</label>
          <select id="stCategory" class="select-light full-width">
            ${["Игровые", "Оригинальные", "Вратарские", "Краги"]
              .map((c) => `<option value="${c}" ${s.category === c ? "selected" : ""}>${c}</option>`)
              .join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Цена (₽)</label>
          <input id="stPrice" type="number" class="input-light full-width" value="${s.price || ""}" placeholder="7999" />
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Бейдж (Новинка / Хит / PRO)</label>
          <input id="stBadge" class="input-light full-width" value="${s.badge || ""}" />
        </div>
        <div class="form-group">
          <label class="form-label">Загрузить фото с телефона / ПК</label>
          <input id="stFileUpload" type="file" accept="image/*" multiple class="input-light full-width" style="padding:7px;" />
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Фотографии товара (первая — главная)</label>
        <div id="imagesPreviewRow" style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;"></div>
        <input id="stImage" class="input-light full-width" value="${s.image || ""}" placeholder="Или вставьте URL фото..." />
      </div>

      <div class="form-group">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <label class="form-label" id="variantsLabel" style="margin:0;">
            ${s.category === "Краги"
              ? "Размеры и цвета в наличии (Размер / Цвет / Шт.)"
              : "Варианты в наличии (Хват / Крюк / Флекс / Цвет / Шт.)"}
          </label>
          <button type="button" class="btn btn-outline btn-sm" id="addVariantBtn">+ Вариант</button>
        </div>
        <div id="variantsContainer" style="max-height:220px; overflow-y:auto; padding-right:4px;"></div>
      </div>

      <button type="submit" class="btn btn-red full-width">
        ${existing ? "Сохранить изменения" : "Добавить в каталог"}
      </button>
    </form>
  `;

  renderVariantsEditor();
  renderImagesEditor();

  document.getElementById("stFileUpload").addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(file);
      });
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, data: dataUrl })
      });
      const out = await res.json();
      if (res.ok && out.url) {
        editingImages.unshift(out.url);
        document.getElementById("stImage").value = editingImages[0];
      }
    }
    renderImagesEditor();
    showToast(`Загружено фото: ${files.length}`);
  });
  document.getElementById("stCategory").addEventListener("change", (e) => {
    const isGloves = e.target.value === "Краги";
    document.getElementById("variantsLabel").textContent = isGloves
      ? "Размеры и цвета в наличии (Размер / Цвет / Шт.)"
      : "Варианты в наличии (Хват / Крюк / Флекс / Цвет / Шт.)";
    document.getElementById("stModel").placeholder = isGloves ? "Краги MACH" : "FT9 PRO";
    if (!existing) {
      if (isGloves) {
        if (document.getElementById("stImage").value.includes("ft9-pro")) {
          document.getElementById("stImage").value = "assets/products/gloves/mach-1.jpg";
        }
        if (document.getElementById("stPrice").value === "7999") {
          document.getElementById("stPrice").value = "6990";
        }
        editingVariants = [{ hand: "Пара", curve: '14"', flex: 14, color: "Чёрные", qty: 1 }];
      } else {
        if (document.getElementById("stImage").value.includes("gloves")) {
          document.getElementById("stImage").value = "assets/products/official/ccm-ft9-real-0.webp";
        }
        editingVariants = [{ hand: "L", curve: "P29", flex: 75, color: "Стандарт", qty: 1 }];
      }
    }
    renderVariantsEditor();
  renderImagesEditor();

  document.getElementById("stFileUpload").addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(file);
      });
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, data: dataUrl })
      });
      const out = await res.json();
      if (res.ok && out.url) {
        editingImages.unshift(out.url);
        document.getElementById("stImage").value = editingImages[0];
      }
    }
    renderImagesEditor();
    showToast(`Загружено фото: ${files.length}`);
  });
  });

  document.getElementById("addVariantBtn").addEventListener("click", () => {
    const isGloves = document.getElementById("stCategory").value === "Краги";
    if (isGloves) {
      editingVariants.push({ hand: "Пара", curve: '14"', flex: 14, color: "Чёрные", qty: 1 });
    } else {
      editingVariants.push({ hand: "L", curve: "P29", flex: 75, color: "Стандарт", qty: 1 });
    }
    renderVariantsEditor();
  renderImagesEditor();

  document.getElementById("stFileUpload").addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(file);
      });
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, data: dataUrl })
      });
      const out = await res.json();
      if (res.ok && out.url) {
        editingImages.unshift(out.url);
        document.getElementById("stImage").value = editingImages[0];
      }
    }
    renderImagesEditor();
    showToast(`Загружено фото: ${files.length}`);
  });
  });

  document.getElementById("stickModal").classList.add("open");

  document.getElementById("stickForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const avail = editingVariants.filter((v) => Number(v.qty) > 0);
    const totalStock = avail.reduce((sum, v) => sum + Number(v.qty || 0), 0);

    const payload = {
      brand: document.getElementById("stBrand").value,
      model: document.getElementById("stModel").value.trim(),
      category: document.getElementById("stCategory").value,
      price: document.getElementById("stPrice").value ? Number(document.getElementById("stPrice").value) : null,
      badge: document.getElementById("stBadge").value.trim(),
      image: document.getElementById("stImage").value.trim() || editingImages[0] || "assets/products/official/ccm-ft9-real-0.webp",
      images: editingImages.length ? editingImages : [document.getElementById("stImage").value.trim() || "assets/products/official/ccm-ft9-real-0.webp"],
      variants: editingVariants,
      stock: totalStock,
      hands: Array.from(new Set(avail.map((v) => v.hand))),
      curves: Array.from(new Set(avail.map((v) => v.curve))),
      flexes: Array.from(new Set(avail.map((v) => Number(v.flex)))).sort((a, b) => a - b),
      active: s.active !== false
    };

    if (existing) {
      await fetch(`/api/sticks/${existing.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      showToast("Изменения сохранены");
    } else {
      await fetch("/api/sticks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      showToast("Клюшка добавлена");
    }
    document.getElementById("stickModal").classList.remove("open");
    loadAdminData(true);
  });
};

function renderImagesEditor() {
  const row = document.getElementById("imagesPreviewRow");
  if (!row) return;
  row.innerHTML = editingImages.map((img, i) => `
    <div style="position:relative; width:64px; height:64px; border:1px solid var(--border); border-radius:8px; padding:4px; background:#fff;">
      <img src="${img}" style="width:100%; height:100%; object-fit:contain;" />
      <button type="button" onclick="editingImages.splice(${i},1); document.getElementById('stImage').value=editingImages[0]||''; renderImagesEditor();" style="position:absolute; top:-6px; right:-6px; width:20px; height:20px; border-radius:50%; border:none; background:var(--red); color:#fff; font-size:12px; cursor:pointer;">×</button>
    </div>
  `).join("");
}

function renderVariantsEditor() {
  const c = document.getElementById("variantsContainer");
  const isGloves = document.getElementById("stCategory")?.value === "Краги";

  if (isGloves) {
    c.innerHTML = editingVariants.map((v, i) => `
      <div class="variant-row" style="grid-template-columns: 110px 1fr 84px 34px;">
        <input class="input-light" value="${v.curve}" placeholder='14"' onchange="editingVariants[${i}].hand='Пара'; editingVariants[${i}].curve=this.value; editingVariants[${i}].flex=parseInt(this.value)||14" />
        <input class="input-light" value="${v.color}" placeholder="Цвет (Чёрные)" onchange="editingVariants[${i}].color = this.value" />
        <input type="number" min="0" class="input-light" value="${v.qty}" placeholder="Шт" onchange="editingVariants[${i}].qty = Number(this.value)" />
        <button type="button" class="step-btn" style="color:var(--red);" onclick="editingVariants.splice(${i},1); renderVariantsEditor()">×</button>
      </div>
    `).join("");
    return;
  }

  c.innerHTML = editingVariants.map((v, i) => `
    <div class="variant-row">
      <select class="select-light" onchange="editingVariants[${i}].hand = this.value">
        <option value="L" ${v.hand === "L" ? "selected" : ""}>L</option>
        <option value="R" ${v.hand === "R" ? "selected" : ""}>R</option>
        <option value="Пара" ${v.hand === "Пара" ? "selected" : ""}>Пара</option>
      </select>
      <input class="input-light" value="${v.curve}" placeholder="P29" onchange="editingVariants[${i}].curve = this.value" />
      <input type="number" class="input-light" value="${v.flex}" placeholder="75" onchange="editingVariants[${i}].flex = Number(this.value)" />
      <input class="input-light" value="${v.color}" placeholder="Цвет" onchange="editingVariants[${i}].color = this.value" />
      <input type="number" min="0" class="input-light" value="${v.qty}" placeholder="Шт" onchange="editingVariants[${i}].qty = Number(this.value)" />
      <button type="button" class="step-btn" style="color:var(--red);" onclick="editingVariants.splice(${i},1); renderVariantsEditor()">×</button>
    </div>
  `).join("");
}

document.getElementById("addStickBtn").addEventListener("click", () => openStickModal(null));
document.getElementById("closeStickModal").addEventListener("click", () => document.getElementById("stickModal").classList.remove("open"));

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentTab = btn.dataset.tab;
    renderCurrentTab();
  });
});

if (sessionStorage.getItem("hsm_admin_auth") === "1") {
  enterAdmin();
}
