import hashlib
import hmac
import html
import http.server
import json
import os
import re
import socketserver
import threading
import time
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "data" / "db.json"
PORT = int(os.environ.get("PORT", 8080))
APP_URL = (
    os.environ.get("RENDER_EXTERNAL_URL")
    or os.environ.get("APP_URL")
    or "https://hockey-sticks-market.onrender.com"
).rstrip("/")
DB_LOCK = threading.Lock()


def read_db():
    with DB_LOCK:
        with open(DB_PATH, "r", encoding="utf-8") as f:
            return json.load(f)


def write_db(data):
    with DB_LOCK:
        DB_PATH.parent.mkdir(parents=True, exist_ok=True)
        with open(DB_PATH, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)


def parse_admin_chat_ids(settings):
    raw = str(settings.get("telegramChatId") or "")
    parts = [p.strip() for p in re.split(r"[,;\s]+", raw) if p.strip()]
    seen = []
    for p in parts:
        if p not in seen:
            seen.append(p)
    return seen


def verify_telegram_init_data(init_data_raw, bot_token):
    """Verify Telegram WebApp initData signature and return parsed user dict if valid."""
    if not init_data_raw or not bot_token:
        return None
    try:
        parsed = dict(urllib.parse.parse_qsl(init_data_raw, keep_blank_values=True))
        received_hash = parsed.pop("hash", None)
        if not received_hash:
            return None
        data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(parsed.items()))
        secret_key = hmac.new(b"WebAppData", bot_token.encode("utf-8"), hashlib.sha256).digest()
        calculated_hash = hmac.new(secret_key, data_check_string.encode("utf-8"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(calculated_hash, received_hash):
            return None
        user_json = parsed.get("user")
        return json.loads(user_json) if user_json else None
    except Exception:
        return None


def tg_api_call(token, method, payload=None, timeout=10):
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = json.dumps(payload or {}, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def format_order_html(order):
    esc = html.escape
    items = order.get("items") or []
    tg_user = order.get("tgUser") or {}
    tg_username = (tg_user.get("username") or "").lstrip("@")
    tg_id = tg_user.get("id")

    if items:
        lines = []
        for idx, it in enumerate(items, 1):
            it_price = f"{int(it.get('price', 0)) * int(it.get('quantity', 1)):,} ₽".replace(",", " ") if it.get("price") else "По запросу"
            lines.append(
                f"{idx}. <b>{esc(str(it.get('stickName', '')))}</b> — "
                f"{esc(str(it.get('hand', '')))} | {esc(str(it.get('curve', '')))}/{esc(str(it.get('flex', '')))} | "
                f"{int(it.get('quantity', 1))} шт. ({it_price})"
            )
        items_block = "\n".join(lines)
        price_str = f"{int(order['price']):,} ₽".replace(",", " ") if order.get("price") else "По запросу"
        text = (
            f"🛒 <b>Новый заказ из корзины — Hockey Sticks Market</b>\n"
            f"🆔 <code>{esc(str(order['id']))}</code>\n\n"
            f"{items_block}\n\n"
            f"<b>Итого:</b> {price_str}\n"
        )
    else:
        price_str = f"{int(order['price']) * int(order['quantity']):,} ₽".replace(",", " ") if order.get("price") else "По запросу"
        text = (
            f"🏒 <b>Новая заявка — Hockey Sticks Market</b>\n"
            f"🆔 <code>{esc(str(order['id']))}</code>\n\n"
            f"<b>Модель:</b> {esc(str(order.get('stickName', '')))}\n"
            f"<b>Параметры:</b> Хват {esc(str(order.get('hand', '')))} | Flex {esc(str(order.get('flex', '')))} | Загиб {esc(str(order.get('curve', '')))}\n"
            f"<b>Количество:</b> {int(order.get('quantity', 1))} шт.\n"
            f"<b>Сумма:</b> {price_str}\n\n"
        )

    text += f"👤 <b>Клиент:</b> {esc(str(order.get('clientName', '')))}\n"
    text += f"📞 <b>Способ связи:</b> {esc(str(order.get('contactMethod', '')))} — <code>{esc(str(order.get('contactValue', '')))}</code>\n"

    if tg_username:
        text += f"📱 <b>Telegram Mini App:</b> @{esc(tg_username)}\n"
    elif tg_id:
        text += f"📱 <b>Telegram ID:</b> <code>{esc(str(tg_id))}</code>\n"

    if order.get("comment"):
        text += f"💬 <b>Комментарий:</b> {esc(str(order['comment']))}\n"

    status_labels = {"new": "🆕 Новый", "in_progress": "⏳ В работе", "done": "✅ Завершён"}
    text += f"\n📌 <b>Статус:</b> {status_labels.get(order.get('status', 'new'), '🆕 Новый')}"
    return text


def build_order_keyboard(order):
    rows = []
    tg_user = order.get("tgUser") or {}
    tg_username = (tg_user.get("username") or "").lstrip("@")
    tg_id = tg_user.get("id")

    if tg_username:
        rows.append([{"text": f"💬 Написать @{tg_username}", "url": f"https://t.me/{tg_username}"}])
    elif tg_id:
        rows.append([{"text": "💬 Открыть профиль клиента", "url": f"tg://user?id={tg_id}"}])

    oid = order.get("id", "")
    rows.append([
        {"text": "⏳ В работу", "callback_data": f"order_status:{oid}:in_progress"},
        {"text": "✅ Завершить", "callback_data": f"order_status:{oid}:done"},
    ])
    return {"inline_keyboard": rows}


def send_telegram_notification(settings, order):
    token = (settings.get("telegramBotToken") or "").strip()
    chat_ids = parse_admin_chat_ids(settings)
    if not token or not chat_ids:
        return {"sent": False, "reason": "Telegram not configured"}

    text = format_order_html(order)
    reply_markup = build_order_keyboard(order)
    sent_count = 0
    errors = []

    for cid in chat_ids:
        try:
            tg_api_call(token, "sendMessage", {
                "chat_id": cid,
                "text": text,
                "parse_mode": "HTML",
                "reply_markup": reply_markup,
                "disable_web_page_preview": True,
            }, timeout=6)
            sent_count += 1
        except Exception as exc:
            errors.append(f"{cid}: {exc}")

    return {
        "sent": sent_count > 0,
        "sentCount": sent_count,
        "totalAdmins": len(chat_ids),
        "errors": errors,
    }


class TelegramBotRunner:
    """Lightweight built-in Telegram bot for Mini App launch (/start), /id, and admin order actions."""

    def __init__(self):
        self._stop_event = threading.Event()
        self._wake_event = threading.Event()
        self._last_token = ""
        self._last_webapp_url = ""
        self._offset = 0
        self._thread = None

    def start(self):
        if self._thread and self._thread.is_alive():
            return
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def notify_settings_changed(self):
        self._wake_event.set()

    def _sync_menu_button(self, token, webapp_url):
        if not token:
            return
        try:
            if webapp_url.startswith("https://"):
                tg_api_call(token, "setChatMenuButton", {
                    "menu_button": {
                        "type": "web_app",
                        "text": "🏒 Магазин",
                        "web_app": {"url": webapp_url},
                    }
                }, timeout=8)
            else:
                tg_api_call(token, "setChatMenuButton", {
                    "menu_button": {"type": "default"}
                }, timeout=8)
        except Exception:
            pass

    def _handle_update(self, token, settings, upd):
        if "message" in upd:
            msg = upd["message"]
            chat_id = msg.get("chat", {}).get("id")
            text = (msg.get("text") or "").strip()
            user = msg.get("from") or {}
            if not chat_id:
                return

            if text.startswith("/id") or text.startswith("/myid"):
                uname = f"@{user['username']}" if user.get("username") else "не указан"
                tg_api_call(token, "sendMessage", {
                    "chat_id": chat_id,
                    "parse_mode": "HTML",
                    "text": (
                        f"🆔 Ваш Telegram ID: <code>{chat_id}</code>\n"
                        f"👤 Username: {html.escape(uname)}\n\n"
                        f"Добавьте этот ID в админ-панели в поле <b>Telegram Admin Chat IDs</b> (через запятую, если админов несколько), чтобы получать заказы."
                    ),
                })
                return

            if text.startswith("/setadmin"):
                parts = text.split(maxsplit=1)
                pwd = parts[1].strip() if len(parts) > 1 else ""
                expected = str(settings.get("adminPassword") or "admin")
                if pwd != expected:
                    tg_api_call(token, "sendMessage", {
                        "chat_id": chat_id,
                        "text": "❌ Неверный пароль. Используйте: <code>/setadmin ваш_пароль</code>",
                        "parse_mode": "HTML",
                    })
                    return
                ids = parse_admin_chat_ids(settings)
                if str(chat_id) not in ids:
                    ids.append(str(chat_id))
                    db = read_db()
                    db.setdefault("settings", {})["telegramChatId"] = ", ".join(ids)
                    write_db(db)
                webapp_url = (settings.get("webAppUrl") or APP_URL or "").strip()
                admin_url = f"{webapp_url}/admin" if webapp_url.startswith("https://") else ""
                payload = {
                    "chat_id": chat_id,
                    "parse_mode": "HTML",
                    "text": (
                        "✅ <b>Ваш Telegram подключён как админ!</b>\n\n"
                        "Теперь все заказы будут приходить сюда с кнопками управления, "
                        "а в админ-панель можно заходить прямо из этого чата."
                    ),
                }
                if admin_url:
                    payload["reply_markup"] = {
                        "inline_keyboard": [[
                            {"text": "⚙️ Открыть админ-панель", "web_app": {"url": admin_url}}
                        ]]
                    }
                tg_api_call(token, "sendMessage", payload)
                return

            if text.startswith("/admin"):
                webapp_url = (settings.get("webAppUrl") or APP_URL or "").strip()
                admin_ids = parse_admin_chat_ids(settings)
                if admin_ids and str(chat_id) not in admin_ids:
                    tg_api_call(token, "sendMessage", {
                        "chat_id": chat_id,
                        "text": "🔒 Чтобы получить доступ к админке, введите: <code>/setadmin пароль</code>",
                        "parse_mode": "HTML",
                    })
                    return
                if webapp_url.startswith("https://"):
                    tg_api_call(token, "sendMessage", {
                        "chat_id": chat_id,
                        "text": "⚙️ <b>Админ-панель Hockey Sticks Market</b>\nРедактируйте наличие, цены и загружайте фото прямо с телефона:",
                        "parse_mode": "HTML",
                        "reply_markup": {
                            "inline_keyboard": [[
                                {"text": "⚙️ Открыть админ-панель", "web_app": {"url": f"{webapp_url}/admin"}}
                            ]]
                        },
                    })
                return

            if text.startswith("/start"):
                webapp_url = (settings.get("webAppUrl") or APP_URL or "").strip()
                admin_ids = parse_admin_chat_ids(settings)
                is_admin = str(chat_id) in admin_ids
                welcome = (
                    "🏒 <b>Добро пожаловать в Hockey Sticks Market!</b>\n\n"
                    "Актуальное наличие игровых и PRO-клюшек CCM, Bauer, Заряд, Sherwood и краг.\n"
                    "📍 Самовывоз в Екатеринбурге · 📦 Доставка СДЭК по всей РФ · 🎁 Грип-лента в подарок!"
                )
                payload = {
                    "chat_id": chat_id,
                    "text": welcome,
                    "parse_mode": "HTML",
                }
                if webapp_url.startswith("https://"):
                    kb = [[{"text": "🏒 Открыть магазин", "web_app": {"url": webapp_url}}]]
                    if is_admin:
                        kb.append([{"text": "⚙️ Админ-панель", "web_app": {"url": f"{webapp_url}/admin"}}])
                    payload["reply_markup"] = {"inline_keyboard": kb}
                else:
                    payload["text"] += "\n\n<i>Mini App скоро будет подключён (укажите HTTPS URL в админ-панели).</i>"
                tg_api_call(token, "sendMessage", payload)
                return

        if "callback_query" in upd:
            cq = upd["callback_query"]
            cq_id = cq.get("id")
            data = cq.get("data") or ""
            from_id = str((cq.get("from") or {}).get("id", ""))
            admin_ids = parse_admin_chat_ids(settings)

            if data.startswith("order_status:"):
                if from_id not in admin_ids:
                    tg_api_call(token, "answerCallbackQuery", {
                        "callback_query_id": cq_id,
                        "text": "Доступно только администраторам",
                        "show_alert": True,
                    })
                    return

                _, order_id, new_status = data.split(":", 2)
                db = read_db()
                updated_order = None
                for idx, order in enumerate(db.get("orders", [])):
                    if order.get("id") == order_id:
                        db["orders"][idx]["status"] = new_status
                        updated_order = db["orders"][idx]
                        break
                if updated_order:
                    write_db(db)
                    status_names = {"in_progress": "⏳ В работе", "done": "✅ Завершён"}
                    tg_api_call(token, "answerCallbackQuery", {
                        "callback_query_id": cq_id,
                        "text": f"Заказ {order_id}: {status_names.get(new_status, new_status)}",
                    })
                    msg = cq.get("message") or {}
                    if msg.get("chat", {}).get("id") and msg.get("message_id"):
                        try:
                            tg_api_call(token, "editMessageText", {
                                "chat_id": msg["chat"]["id"],
                                "message_id": msg["message_id"],
                                "text": format_order_html(updated_order),
                                "parse_mode": "HTML",
                                "reply_markup": build_order_keyboard(updated_order),
                                "disable_web_page_preview": True,
                            })
                        except Exception:
                            pass
                else:
                    tg_api_call(token, "answerCallbackQuery", {
                        "callback_query_id": cq_id,
                        "text": "Заказ не найден",
                    })

    def _loop(self):
        while not self._stop_event.is_set():
            try:
                db = read_db()
                settings = db.get("settings", {})
                token = (settings.get("telegramBotToken") or "").strip()
                webapp_url = (settings.get("webAppUrl") or APP_URL or "").strip()

                if not token:
                    self._last_token = ""
                    self._wake_event.wait(timeout=5)
                    self._wake_event.clear()
                    continue

                if token != self._last_token or webapp_url != self._last_webapp_url:
                    self._last_token = token
                    self._last_webapp_url = webapp_url
                    self._sync_menu_button(token, webapp_url)

                res = tg_api_call(token, "getUpdates", {
                    "offset": self._offset,
                    "timeout": 20,
                    "allowed_updates": ["message", "callback_query"],
                }, timeout=28)

                for upd in res.get("result", []):
                    self._offset = max(self._offset, upd["update_id"] + 1)
                    try:
                        self._handle_update(token, settings, upd)
                    except Exception:
                        pass
            except Exception:
                self._wake_event.wait(timeout=4)
                self._wake_event.clear()


BOT_RUNNER = TelegramBotRunner()


class HockeyStoreHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        super().end_headers()

    def _send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length", 0))
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path in ("/health", "/ping"):
            return self._send_json(200, {"ok": True, "status": "alive"})

        if path == "/admin":
            self.path = "/admin.html"
            return super().do_GET()

        if path == "/api/store":
            db = read_db()
            public_settings = {
                k: v for k, v in db.get("settings", {}).items()
                if k not in ("telegramBotToken", "telegramChatId", "adminPassword")
            }
            sticks = [s for s in db.get("sticks", []) if s.get("active", True)]
            return self._send_json(200, {
                "settings": public_settings,
                "sticks": sticks,
                "reviews": db.get("reviews", []),
            })

        if path == "/api/admin/data":
            db = read_db()
            return self._send_json(200, db)

        return super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/upload":
            import base64
            body = self._read_json_body()
            data_url = body.get("data") or ""
            orig_name = body.get("filename") or "photo.jpg"
            if "," in data_url:
                header, b64 = data_url.split(",", 1)
            else:
                b64 = data_url
            if not b64:
                return self._send_json(400, {"error": "Пустой файл"})
            ext = Path(orig_name).suffix.lower()
            if ext not in (".jpg", ".jpeg", ".png", ".webp"):
                ext = ".jpg"
            uploads_dir = BASE_DIR / "assets" / "uploads"
            uploads_dir.mkdir(parents=True, exist_ok=True)
            safe_name = f"img-{int(time.time() * 1000)}{ext}"
            (uploads_dir / safe_name).write_bytes(base64.b64decode(b64))
            return self._send_json(201, {"url": f"assets/uploads/{safe_name}"})

        if path == "/api/auth":
            body = self._read_json_body()
            db = read_db()
            expected = db.get("settings", {}).get("adminPassword", "admin")
            if body.get("password") == expected:
                return self._send_json(200, {"ok": True})
            return self._send_json(401, {"ok": False, "error": "Неверный пароль"})

        if path == "/api/test-telegram":
            db = read_db()
            settings = db.get("settings", {})
            token = (settings.get("telegramBotToken") or "").strip()
            chat_ids = parse_admin_chat_ids(settings)
            if not token or not chat_ids:
                return self._send_json(400, {"ok": False, "error": "Укажите Bot Token и хотя бы один Admin Chat ID"})
            sent_count = 0
            errors = []
            for cid in chat_ids:
                try:
                    tg_api_call(token, "sendMessage", {
                        "chat_id": cid,
                        "text": "✅ <b>Тест уведомлений Hockey Sticks Market</b>\nЗаказы из Telegram Mini App будут приходить сюда.",
                        "parse_mode": "HTML",
                    }, timeout=6)
                    sent_count += 1
                except Exception as exc:
                    errors.append(f"{cid}: {exc}")
            return self._send_json(200, {"ok": sent_count > 0, "sentCount": sent_count, "totalAdmins": len(chat_ids), "errors": errors})

        if path == "/api/orders":
            body = self._read_json_body()
            db = read_db()
            settings = db.get("settings", {})
            orders = db.setdefault("orders", [])
            order_id = f"ORD-{1001 + len(orders)}"
            items = body.get("items") or []
            if items:
                total_qty = sum(int(i.get("quantity", 1)) for i in items)
                total_price = sum(int(i.get("price", 0)) * int(i.get("quantity", 1)) for i in items)
                summary_name = f"Корзина ({total_qty} шт.): " + ", ".join(i.get("stickName", "") for i in items[:3])
                if len(items) > 3:
                    summary_name += f" и ещё {len(items) - 3}"
            else:
                total_qty = int(body.get("quantity", 1))
                total_price = int(body.get("price", 0))
                summary_name = body.get("stickName", "")

            token = (settings.get("telegramBotToken") or "").strip()
            verified_user = verify_telegram_init_data(body.get("initData", ""), token)
            tg_user = verified_user or body.get("tgUser") or None

            order = {
                "id": order_id,
                "createdAt": datetime.now().isoformat(timespec="seconds"),
                "stickId": body.get("stickId", "cart" if items else ""),
                "stickName": summary_name,
                "price": total_price,
                "hand": body.get("hand", "L"),
                "flex": body.get("flex", ""),
                "curve": body.get("curve", ""),
                "quantity": total_qty,
                "items": items,
                "clientName": (body.get("clientName") or "").strip(),
                "contactMethod": body.get("contactMethod", "Telegram"),
                "contactValue": (body.get("contactValue") or "").strip(),
                "comment": (body.get("comment") or "").strip(),
                "tgUser": tg_user,
                "status": "new",
            }
            if not order["clientName"] or not order["contactValue"]:
                return self._send_json(400, {"error": "Укажите имя и контакт для связи"})

            orders.insert(0, order)
            write_db(db)
            tg_result = send_telegram_notification(settings, order)
            return self._send_json(201, {"order": order, "telegram": tg_result})

        if path == "/api/sticks":
            body = self._read_json_body()
            db = read_db()
            sticks = db.setdefault("sticks", [])
            stick_id = body.get("id") or f"stick-{int(datetime.now().timestamp())}"
            new_stick = {
                "id": stick_id,
                "brand": body.get("brand", "Bauer"),
                "model": body.get("model", "Новая модель"),
                "category": body.get("category", "SR"),
                "kickPoint": body.get("kickPoint", "Low Kick"),
                "weight": body.get("weight", "365 г"),
                "price": int(body.get("price", 0)),
                "oldPrice": int(body["oldPrice"]) if body.get("oldPrice") else None,
                "stock": int(body.get("stock", 1)),
                "badge": body.get("badge", ""),
                "active": bool(body.get("active", True)),
                "image": body.get("image") or "assets/sticks-lineup.jpg",
                "hands": body.get("hands") or ["L", "R"],
                "flexes": body.get("flexes") or [77, 87],
                "curves": body.get("curves") or ["P92", "P28"],
                "description": body.get("description", ""),
            }
            sticks.insert(0, new_stick)
            write_db(db)
            return self._send_json(201, {"stick": new_stick})

        if path == "/api/settings":
            body = self._read_json_body()
            db = read_db()
            settings = db.setdefault("settings", {})
            for key in (
                "storeName", "tagline", "city", "avitoUrl",
                "avitoRating", "avitoReviewsCount",
                "telegramBotToken", "telegramChatId", "webAppUrl", "adminPassword"
            ):
                if key in body:
                    settings[key] = body[key]
            write_db(db)
            BOT_RUNNER.notify_settings_changed()
            return self._send_json(200, {"settings": settings})

        if path == "/api/reviews":
            body = self._read_json_body()
            db = read_db()
            reviews = db.setdefault("reviews", [])
            rev = {
                "id": f"rev-{int(datetime.now().timestamp())}",
                "author": body.get("author", "Покупатель"),
                "rating": int(body.get("rating", 5)),
                "date": body.get("date", datetime.now().strftime("%d.%m.%Y")),
                "item": body.get("item", ""),
                "text": body.get("text", ""),
                "dealType": body.get("dealType", "Сделка состоялась на Авито"),
            }
            reviews.insert(0, rev)
            write_db(db)
            return self._send_json(201, {"review": rev})

        return self._send_json(404, {"error": "Not found"})

    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/sticks/"):
            stick_id = path.split("/api/sticks/", 1)[1]
            body = self._read_json_body()
            db = read_db()
            for idx, stick in enumerate(db.get("sticks", [])):
                if stick["id"] == stick_id:
                    updated = {**stick, **body, "id": stick_id}
                    updated["price"] = int(updated.get("price", 0))
                    updated["stock"] = int(updated.get("stock", 0))
                    updated["oldPrice"] = int(updated["oldPrice"]) if updated.get("oldPrice") else None
                    db["sticks"][idx] = updated
                    write_db(db)
                    return self._send_json(200, {"stick": updated})
            return self._send_json(404, {"error": "Stick not found"})

        if path.startswith("/api/orders/"):
            order_id = path.split("/api/orders/", 1)[1]
            body = self._read_json_body()
            db = read_db()
            for idx, order in enumerate(db.get("orders", [])):
                if order["id"] == order_id:
                    db["orders"][idx]["status"] = body.get("status", order["status"])
                    write_db(db)
                    return self._send_json(200, {"order": db["orders"][idx]})
            return self._send_json(404, {"error": "Order not found"})

        return self._send_json(404, {"error": "Not found"})

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/sticks/"):
            stick_id = path.split("/api/sticks/", 1)[1]
            db = read_db()
            before = len(db.get("sticks", []))
            db["sticks"] = [s for s in db.get("sticks", []) if s["id"] != stick_id]
            if len(db["sticks"]) == before:
                return self._send_json(404, {"error": "Stick not found"})
            write_db(db)
            return self._send_json(200, {"ok": True})

        if path.startswith("/api/orders/"):
            order_id = path.split("/api/orders/", 1)[1]
            db = read_db()
            db["orders"] = [o for o in db.get("orders", []) if o["id"] != order_id]
            write_db(db)
            return self._send_json(200, {"ok": True})

        return self._send_json(404, {"error": "Not found"})


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def start_keepalive_loop():
    """Ping the public HTTPS /health URL every 4 minutes so the server stays warm."""
    def _ping_loop():
        while True:
            time.sleep(240)
            if APP_URL.startswith("https://"):
                try:
                    req = urllib.request.Request(f"{APP_URL}/health", headers={"User-Agent": "KeepAlive/1.0"})
                    with urllib.request.urlopen(req, timeout=15):
                        pass
                except Exception:
                    pass

    t = threading.Thread(target=_ping_loop, daemon=True)
    t.start()


if __name__ == "__main__":
    BOT_RUNNER.start()
    start_keepalive_loop()
    print(f"Hockey Stick Market Mini App server running on http://localhost:{PORT}")
    server = ThreadingHTTPServer(("0.0.0.0", PORT), HockeyStoreHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
