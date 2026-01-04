const fs = require("fs");
const path = require("path");
const express = require("express");
const session = require("express-session");
const SQLiteStoreFactory = require("connect-sqlite3");
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const multer = require("multer");

const app = express();
const port = process.env.PORT ? Number(process.env.PORT) : 3000;

const dataDir = path.join(__dirname, "data");
const publicDir = path.join(__dirname, "public");
const uploadsDir = path.join(publicDir, "uploads");
const chatUploadsDir = path.join(uploadsDir, "chat");
const outboxDir = path.join(dataDir, "outbox");

if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);
if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir);
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(chatUploadsDir)) fs.mkdirSync(chatUploadsDir, { recursive: true });
if (!fs.existsSync(outboxDir)) fs.mkdirSync(outboxDir, { recursive: true });

const dbPath = path.join(dataDir, "pixelkey.sqlite");
const db = new Database(dbPath);

function nowIso() {
  return new Date().toISOString();
}

function initDb() {
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      username TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      price_key INTEGER NOT NULL,
      price_gift INTEGER NOT NULL,
      description TEXT NOT NULL,
      genres TEXT NOT NULL,
      language TEXT NOT NULL,
      developer TEXT,
      release_date TEXT,
      rating REAL,
      cover_path TEXT,
      gallery_json TEXT,
      sys_min TEXT,
      sys_rec TEXT,
      popularity INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      total INTEGER NOT NULL,
      payment_method TEXT,
      created_at TEXT NOT NULL,
      paid_at TEXT,
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      item_type TEXT NOT NULL,
      qty INTEGER NOT NULL,
      unit_price INTEGER NOT NULL,
      title TEXT NOT NULL,
      cover_path TEXT,
      FOREIGN KEY(order_id) REFERENCES orders(id),
      FOREIGN KEY(product_id) REFERENCES products(id)
    );

    CREATE TABLE IF NOT EXISTS topups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      steam_login TEXT NOT NULL,
      amount INTEGER NOT NULL,
      payment_method TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      paid_at TEXT,
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      email TEXT,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS chat_threads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      thread_id INTEGER NOT NULL,
      sender TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY(thread_id) REFERENCES chat_threads(id)
    );

    CREATE INDEX IF NOT EXISTS idx_chat_threads_user ON chat_threads(user_id);
    CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON chat_messages(thread_id);
  `);

  migrateDb();
}

function tableHasColumn(table, col) {
  const rows = db.prepare("PRAGMA table_info(" + table + ")").all();
  return rows.some(r => r.name === col);
}

function ensureColumn(table, col, defSql) {
  if (tableHasColumn(table, col)) return;
  db.exec("ALTER TABLE " + table + " ADD COLUMN " + defSql);
}

function migrateDb() {
  ensureColumn("users", "is_support", "is_support INTEGER NOT NULL DEFAULT 0");
  ensureColumn("orders", "gift_account_link", "gift_account_link TEXT");
  ensureColumn("order_items", "fulfillment_text", "fulfillment_text TEXT");
  ensureColumn("chat_messages", "kind", "kind TEXT NOT NULL DEFAULT 'text'");
  ensureColumn("chat_messages", "media_url", "media_url TEXT");
  ensureColumn("chat_messages", "staff_user_id", "staff_user_id INTEGER");
  db.exec("CREATE INDEX IF NOT EXISTS idx_chat_messages_unread ON chat_messages(thread_id, sender, is_read)");
}

initDb();

const SQLiteStore = SQLiteStoreFactory(session);
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: dataDir }),
  secret: process.env.SESSION_SECRET || "pixelkey_secret",
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 24 * 14 }
}));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(publicDir));

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

function toRub(amount) {
  const n = Math.max(0, Number(amount || 0));
  return new Intl.NumberFormat("ru-RU").format(n) + " ₽";
}

function clampInt(v, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function slugify(s) {
  const base = String(s || "").trim().toLowerCase();
  const map = {
    "а":"a","б":"b","в":"v","г":"g","д":"d","е":"e","ё":"e","ж":"zh","з":"z","и":"i","й":"y","к":"k","л":"l","м":"m","н":"n","о":"o","п":"p","р":"r","с":"s","т":"t","у":"u","ф":"f","х":"h","ц":"c","ч":"ch","ш":"sh","щ":"sch","ъ":"","ы":"y","ь":"","э":"e","ю":"yu","я":"ya"
  };
  let out = "";
  for (const ch of base) out += map[ch] !== undefined ? map[ch] : ch;
  out = out.replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  return out || "item";
}

function uniqueSlug(title, productId) {
  const base = slugify(title);
  let slug = base;
  let i = 2;
  while (true) {
    const row = db.prepare("SELECT id FROM products WHERE slug = ?").get(slug);
    if (!row) return slug;
    if (productId && row.id === productId) return slug;
    slug = base + "-" + i;
    i += 1;
  }
}

function setFlash(req, type, text) {
  req.session.flash = { type, text };
}

function popFlash(req) {
  const f = req.session.flash;
  delete req.session.flash;
  return f || null;
}

function getUser(req) {
  if (!req.session.userId) return null;
  return db.prepare("SELECT id, email, username, is_admin, is_support FROM users WHERE id = ?").get(req.session.userId) || null;
}

function requireAuth(req, res, next) {
  if (!req.session.userId) {
    setFlash(req, "warn", "Нужен вход в аккаунт");
    return res.redirect("/login?next=" + encodeURIComponent(req.originalUrl));
  }
  next();
}

function requireAdmin(req, res, next) {
  const user = getUser(req);
  if (!user || !user.is_admin) {
    setFlash(req, "warn", "Доступ только для администратора");
    return res.redirect("/");
  }
  next();
}

function requireChatStaff(req, res, next) {
  const user = getUser(req);
  if (!user || (!user.is_admin && !user.is_support)) {
    setFlash(req, "warn", "Доступ только для техподдержки");
    return res.redirect("/");
  }
  next();
}

function getCart(req) {
  if (!req.session.cart) req.session.cart = { items: {} };
  return req.session.cart;
}

function cartCount(req) {
  const cart = getCart(req);
  let count = 0;
  for (const key of Object.keys(cart.items)) count += cart.items[key].qty;
  return count;
}

function cartDetails(req) {
  const cart = getCart(req);
  const ids = Object.keys(cart.items).map(k => Number(k)).filter(n => Number.isInteger(n));
  if (!ids.length) return { items: [], total: 0 };
  const rows = db.prepare(`SELECT id, title, slug, price_key, price_gift, cover_path FROM products WHERE id IN (${ids.map(() => "?").join(",")})`).all(...ids);
  const map = new Map(rows.map(r => [r.id, r]));
  const items = [];
  let total = 0;
  for (const idStr of Object.keys(cart.items)) {
    const id = Number(idStr);
    const meta = cart.items[idStr];
    const p = map.get(id);
    if (!p) continue;
    const unit = meta.type === "gift" ? p.price_gift : p.price_key;
    const line = unit * meta.qty;
    total += line;
    items.push({
      id: p.id,
      slug: p.slug,
      title: p.title,
      cover_path: p.cover_path,
      type: meta.type,
      qty: meta.qty,
      unit,
      line
    });
  }
  return { items, total };
}

app.use((req, res, next) => {
  res.locals.user = getUser(req);
  res.locals.cartCount = cartCount(req);
  res.locals.flash = popFlash(req);
  res.locals.toRub = toRub;
  res.locals.path = req.path;
  next();
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").slice(0, 8).toLowerCase();
    const safeExt = (() => {
      if (!ext) return ".bin";
      if (ext[0] !== ".") return ".bin";
      const body = ext.slice(1);
      if (!body) return ".bin";
      for (let i = 0; i < body.length; i += 1) {
        const c = body.charCodeAt(i);
        const isNum = c >= 48 && c <= 57;
        const isLow = c >= 97 && c <= 122;
        if (!isNum && !isLow) return ".bin";
      }
      return "." + body;
    })();
    const name = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10) + safeExt;
    cb(null, name);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 6 * 1024 * 1024 }
});

const chatStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, chatUploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").slice(0, 8).toLowerCase();
    const safeExt = (() => {
      if (!ext) return ".bin";
      if (ext[0] !== ".") return ".bin";
      const body = ext.slice(1);
      if (!body) return ".bin";
      for (let i = 0; i < body.length; i += 1) {
        const c = body.charCodeAt(i);
        const isNum = c >= 48 && c <= 57;
        const isLow = c >= 97 && c <= 122;
        if (!isNum && !isLow) return ".bin";
      }
      return "." + body;
    })();
    const name = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10) + safeExt;
    cb(null, name);
  }
});

function isImageMime(m) {
  const v = String(m || "").toLowerCase();
  return v === "image/jpeg" || v === "image/png" || v === "image/webp" || v === "image/gif";
}

const chatUpload = multer({
  storage: chatStorage,
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!isImageMime(file.mimetype)) return cb(null, false);
    cb(null, true);
  }
});

function getAllGenres() {
  const rows = db.prepare("SELECT genres FROM products").all();
  const set = new Set();
  for (const r of rows) {
    String(r.genres || "").split(",").map(x => x.trim()).filter(Boolean).forEach(g => set.add(g));
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, "ru"));
}

app.get("/", (req, res) => {
  const featured = db.prepare("SELECT id, title, slug, cover_path, price_key, price_gift, genres, popularity FROM products ORDER BY popularity DESC, id DESC LIMIT 9").all();
  const genres = getAllGenres();
  res.render("pages/home", { title: "PixelKey", featured, genres });
});

app.get("/catalog", (req, res) => {
  const q = String(req.query.q || "").trim();
  const genre = String(req.query.genre || "").trim();
  const sort = String(req.query.sort || "popular").trim();
  const where = [];
  const params = [];
  if (q) {
    where.push("(title LIKE ? OR description LIKE ? OR genres LIKE ?)");
    const like = "%" + q + "%";
    params.push(like, like, like);
  }
  if (genre) {
    where.push("(genres LIKE ?)");
    params.push("%" + genre + "%");
  }
  const whereSql = where.length ? ("WHERE " + where.join(" AND ")) : "";
  let orderSql = "ORDER BY popularity DESC, id DESC";
  if (sort === "price_asc") orderSql = "ORDER BY price_key ASC, id DESC";
  if (sort === "price_desc") orderSql = "ORDER BY price_key DESC, id DESC";
  if (sort === "new") orderSql = "ORDER BY id DESC";
  const products = db.prepare(`SELECT id, title, slug, cover_path, price_key, price_gift, genres, language, rating, popularity FROM products ${whereSql} ${orderSql} LIMIT 60`).all(...params);
  const genres = getAllGenres();
  res.render("pages/catalog", { title: "Каталог", products, q, genre, sort, genres });
});

app.get("/product/:slug", (req, res) => {
  const slug = String(req.params.slug || "");
  const p = db.prepare("SELECT * FROM products WHERE slug = ?").get(slug);
  if (!p) return res.status(404).render("pages/notfound", { title: "Не найдено" });
  const gallery = safeJsonArray(p.gallery_json);
  const more = db.prepare("SELECT id, title, slug, cover_path, price_key, price_gift FROM products WHERE id <> ? ORDER BY popularity DESC, id DESC LIMIT 9").all(p.id);
  res.render("pages/product", { title: p.title, p, gallery, more });
});

function safeJsonArray(s) {
  try {
    const v = JSON.parse(s || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function uniqStrings(arr) {
  const out = [];
  const set = new Set();
  for (const s of arr || []) {
    const v = String(s || "").trim();
    if (!v) continue;
    if (set.has(v)) continue;
    set.add(v);
    out.push(v);
  }
  return out;
}

function cleanHttpUrl(s) {
  const slash = String.fromCharCode(47);
  const slash2 = slash + slash;
  const v = String(s || "").trim();
  if (!v) return "";
  const c = v.indexOf(":");
  if (c < 0) return "";
  const scheme = v.slice(0, c).toLowerCase();
  if (scheme !== "http" && scheme !== "https") return "";
  if (v.slice(c + 1, c + 3) !== slash2) return "";
  return v.slice(0, 500);
}

function parseUrlList(text) {
  const nl = String.fromCharCode(10);
  const cr = String.fromCharCode(13);
  const raw = String(text || "");
  const lines = raw.split(nl);
  const urls = [];
  for (const line0 of lines) {
    const line = String(line0 || "").split(cr).join("").trim();
    const u = cleanHttpUrl(line);
    if (u) urls.push(u);
  }
  return uniqStrings(urls);
}

function cleanProfileLink(s) {
  return cleanHttpUrl(s);
}

app.post("/cart/add", (req, res) => {
  const id = clampInt(req.body.product_id, 1, 1_000_000_000);
  const type = String(req.body.type || "key") === "gift" ? "gift" : "key";
  const qty = clampInt(req.body.qty || 1, 1, 99);
  const p = db.prepare("SELECT id FROM products WHERE id = ?").get(id);
  if (!p) {
    setFlash(req, "warn", "Товар не найден");
    return res.redirect("/catalog");
  }
  const cart = getCart(req);
  if (!cart.items[id]) cart.items[id] = { type, qty: 0 };
  if (cart.items[id].type !== type) cart.items[id].type = type;
  cart.items[id].qty = clampInt(cart.items[id].qty + qty, 1, 99);
  setFlash(req, "ok", "Добавлено в корзину");
  res.redirect("/cart");
});

app.get("/cart", (req, res) => {
  const details = cartDetails(req);
  res.render("pages/cart", { title: "Корзина", details });
});

app.post("/cart/update", (req, res) => {
  const cart = getCart(req);
  let actions = req.body.items;
  if (!actions) actions = [];
  else if (Array.isArray(actions)) actions = actions;
  else actions = Object.values(actions);

  for (const item of actions) {
    const id = clampInt(item.id, 1, 1_000_000_000);
    const qty = clampInt(item.qty, 0, 99);
    const type = String(item.type || "key") === "gift" ? "gift" : "key";
    if (!cart.items[id]) continue;
    if (qty === 0) {
      delete cart.items[id];
    } else {
      cart.items[id].qty = qty;
      cart.items[id].type = type;
    }
  }
  setFlash(req, "ok", "Корзина обновлена");
  res.redirect("/cart");
});

app.get("/checkout", requireAuth, (req, res) => {
  const details = cartDetails(req);
  if (!details.items.length) {
    setFlash(req, "warn", "Корзина пустая");
    return res.redirect("/catalog");
  }
  res.render("pages/checkout", { title: "Оформление", details });
});

app.post("/checkout", requireAuth, (req, res) => {
  const details = cartDetails(req);
  if (!details.items.length) {
    setFlash(req, "warn", "Корзина пустая");
    return res.redirect("/catalog");
  }
  const payment = String(req.body.payment || "card");
  const allowed = new Set(["card", "sbp", "crypto"]);
  const payment_method = allowed.has(payment) ? payment : "card";
  const userId = req.session.userId;
  const created_at = nowIso();
  const orderInsert = db.prepare("INSERT INTO orders (user_id, status, total, payment_method, created_at) VALUES (?, ?, ?, ?, ?)");
  const info = orderInsert.run(userId, "pending", details.total, payment_method, created_at);
  const orderId = info.lastInsertRowid;
  const itemInsert = db.prepare("INSERT INTO order_items (order_id, product_id, item_type, qty, unit_price, title, cover_path) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const tx = db.transaction(() => {
    for (const it of details.items) {
      itemInsert.run(orderId, it.id, it.type, it.qty, it.unit, it.title, it.cover_path || "");
    }
  });
  tx();
  res.redirect("/pay/order/" + orderId);
});

function orderHasType(items, type) {
  return items.some(it => String(it.item_type) === type);
}

app.get("/pay/order/:id", requireAuth, (req, res) => {
  const id = clampInt(req.params.id, 1, 1_000_000_000);
  const order = db.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").get(id, req.session.userId);
  if (!order) return res.status(404).render("pages/notfound", { title: "Не найдено" });
  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(order.id);
  const hasGift = orderHasType(items, "gift");
  const hasKey = orderHasType(items, "key");
  res.render("pages/pay_order", { title: "Оплата", order, items, hasGift, hasKey });
});

function randomKey() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  function part(n) {
    let s = "";
    for (let i = 0; i < n; i += 1) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }
  return part(5) + "-" + part(5) + "-" + part(4);
}

function writeOutbox(email, subject, text, orderId) {
  const safe = String(email || "user").replace(/[^a-z0-9@._-]+/gi, "_").slice(0, 80);
  const name = nowIso().replace(/[:.]/g, "-") + "-order-" + String(orderId) + "-" + safe + ".txt";
  const file = path.join(outboxDir, name);
  const payload = `To: ${email}
Subject: ${subject}

${text}
`;
  fs.writeFileSync(file, payload);
  return file;
}

function fulfillOrder(orderId) {
  const order = db.prepare("SELECT o.*, u.email FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?").get(orderId);
  if (!order) return;
  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC").all(orderId);
  const hasGift = orderHasType(items, "gift");
  const giftLink = String(order.gift_account_link || "").trim();

  const upd = db.prepare("UPDATE order_items SET fulfillment_text = ? WHERE id = ?");
  const tx = db.transaction(() => {
    for (const it of items) {
      const ft = String(it.fulfillment_text || "").trim();
      if (ft) continue;
      if (String(it.item_type) === "gift") {
        upd.run("Игра была отправлена на ваш аккаунт!", it.id);
      } else {
        const keys = [];
        const qty = clampInt(it.qty, 1, 99);
        for (let i = 0; i < qty; i += 1) keys.push(randomKey());
        upd.run(keys.join(String.fromCharCode(10)), it.id);
      }
    }
  });
  tx();

  const refreshed = db.prepare("SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC").all(orderId);
  const lines = [];
  lines.push("Заказ №" + orderId);
  lines.push("Статус: " + order.status);
  if (hasGift) {
    lines.push("");
    lines.push("Gift аккаунт:");
    lines.push(giftLink || "(не указан)");
  }
  lines.push("");
  for (const it of refreshed) {
    if (String(it.item_type) === "gift") {
      lines.push(it.title + " (Gift)");
      lines.push("Игра была отправлена на ваш аккаунт!");
      lines.push("");
    } else {
      lines.push(it.title + " (Ключ)");
      lines.push(String(it.fulfillment_text || "").trim());
      lines.push("");
    }
  }
  const subject = "PixelKey: заказ №" + orderId;
  writeOutbox(order.email, subject, lines.join(String.fromCharCode(10)), orderId);
}

app.post("/pay/order/:id", requireAuth, (req, res) => {
  const id = clampInt(req.params.id, 1, 1_000_000_000);
  const order = db.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").get(id, req.session.userId);
  if (!order) return res.status(404).render("pages/notfound", { title: "Не найдено" });

  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(order.id);
  const hasGift = orderHasType(items, "gift");
  const hasKey = orderHasType(items, "key");

  if (hasGift) {
    const link = cleanProfileLink(req.body.gift_account_link);
    if (!link) {
      setFlash(req, "warn", "Укажите ссылку на ваш аккаунт");
      return res.redirect("/pay/order/" + order.id);
    }
    db.prepare("UPDATE orders SET gift_account_link = ? WHERE id = ?").run(link, order.id);
  }

  if (order.status !== "paid") {
    db.prepare("UPDATE orders SET status = ?, paid_at = ? WHERE id = ?").run("paid", nowIso(), order.id);
    fulfillOrder(order.id);
  } else {
    if (hasKey || hasGift) fulfillOrder(order.id);
  }

  req.session.cart = { items: {} };
  if (hasKey) setFlash(req, "ok", "Оплата прошла успешно. Ключ будет доставлен в личный кабинет и продублирован на вашу почту");
  else setFlash(req, "ok", "Оплата прошла успешно");
  res.redirect("/account");
});

app.get("/topup", (req, res) => {
  res.render("pages/topup", { title: "Пополнить Steam" });
});

app.post("/topup/create", requireAuth, (req, res) => {
  const amount = clampInt(req.body.amount, 10, 50000);
  const steam_login = String(req.body.steam_login || "").trim().slice(0, 64);
  const payment = String(req.body.payment || "card");
  const allowed = new Set(["card", "sbp", "crypto"]);
  const payment_method = allowed.has(payment) ? payment : "card";
  if (!steam_login) {
    setFlash(req, "warn", "Введите Steam логин");
    return res.redirect("/topup");
  }
  const created_at = nowIso();
  const info = db.prepare("INSERT INTO topups (user_id, steam_login, amount, payment_method, status, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(req.session.userId, steam_login, amount, payment_method, "pending", created_at);
  res.redirect("/pay/topup/" + info.lastInsertRowid);
});

app.get("/pay/topup/:id", requireAuth, (req, res) => {
  const id = clampInt(req.params.id, 1, 1_000_000_000);
  const topup = db.prepare("SELECT * FROM topups WHERE id = ? AND user_id = ?").get(id, req.session.userId);
  if (!topup) return res.status(404).render("pages/notfound", { title: "Не найдено" });
  res.render("pages/pay_topup", { title: "Оплата", topup });
});

app.post("/pay/topup/:id", requireAuth, (req, res) => {
  const id = clampInt(req.params.id, 1, 1_000_000_000);
  const topup = db.prepare("SELECT * FROM topups WHERE id = ? AND user_id = ?").get(id, req.session.userId);
  if (!topup) return res.status(404).render("pages/notfound", { title: "Не найдено" });
  if (topup.status !== "paid") {
    db.prepare("UPDATE topups SET status = ?, paid_at = ? WHERE id = ?").run("paid", nowIso(), topup.id);
  }
  setFlash(req, "ok", "Пополнение проведено");
  res.redirect("/account");
});

app.get("/support", (req, res) => {
  res.render("pages/support", { title: "Поддержка" });
});

app.post("/support/message", (req, res) => {
  const user = getUser(req);
  const email = String(req.body.email || (user ? user.email : "")).trim().toLowerCase().slice(0, 120);
  const subject = String(req.body.subject || "").trim().slice(0, 120);
  const message = String(req.body.message || "").trim().slice(0, 4000);
  if (!subject || !message) {
    setFlash(req, "warn", "Заполните тему и сообщение");
    return res.redirect("/support");
  }
  if (!user && !email) {
    setFlash(req, "warn", "Укажите email для ответа");
    return res.redirect("/support");
  }
  db.prepare("INSERT INTO tickets (user_id, email, subject, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(user ? user.id : null, email || null, subject, message, "new", nowIso());
  setFlash(req, "ok", "Сообщение отправлено в поддержку");
  res.redirect("/support");
});

app.get("/login", (req, res) => {
  res.render("pages/login", { title: "Вход", next: String(req.query.next || "/account") });
});

app.post("/login", (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase().slice(0, 120);
  const password = String(req.body.password || "");
  const nextUrl = String(req.body.next || "/account");
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user) {
    setFlash(req, "warn", "Неверный email или пароль");
    return res.redirect("/login");
  }
  const ok = bcrypt.compareSync(password, user.password_hash);
  if (!ok) {
    setFlash(req, "warn", "Неверный email или пароль");
    return res.redirect("/login");
  }
  req.session.userId = user.id;
  setFlash(req, "ok", "Добро пожаловать");
  res.redirect(nextUrl);
});

app.get("/register", (req, res) => {
  res.render("pages/register", { title: "Регистрация" });
});

app.post("/register", (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase().slice(0, 120);
  const username = String(req.body.username || "").trim().slice(0, 40);
  const password = String(req.body.password || "");
  if (!email || !username || password.length < 4) {
    setFlash(req, "warn", "Заполните поля (пароль минимум 4 символа)");
    return res.redirect("/register");
  }
  const exists = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (exists) {
    setFlash(req, "warn", "Этот email уже используется");
    return res.redirect("/register");
  }
  const hash = bcrypt.hashSync(password, 10);
  const created_at = nowIso();
  db.prepare("INSERT INTO users (email, username, password_hash, is_admin, is_support, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(email, username, hash, 0, 0, created_at);
  setFlash(req, "ok", "Аккаунт создан, войдите");
  res.redirect("/login");
});

app.post("/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/"));
});

app.get("/account", requireAuth, (req, res) => {
  const user = getUser(req);
  const orders = db.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50").all(user.id);
  const items = db.prepare("SELECT * FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE user_id = ?) ORDER BY id DESC").all(user.id);
  const topups = db.prepare("SELECT * FROM topups WHERE user_id = ? ORDER BY id DESC LIMIT 50").all(user.id);
  const byOrder = new Map();
  for (const it of items) {
    if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, []);
    byOrder.get(it.order_id).push(it);
  }
  res.render("pages/account", { title: "Личный кабинет", orders, topups, byOrder });
});

app.post("/account/update", requireAuth, (req, res) => {
  const userId = req.session.userId;
  const current = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
  if (!current) return res.redirect("/logout");
  const currentPassword = String(req.body.current_password || "");
  const ok = bcrypt.compareSync(currentPassword, current.password_hash);
  if (!ok) {
    setFlash(req, "warn", "Неверный текущий пароль");
    return res.redirect("/account");
  }

  const newEmail = String(req.body.new_email || "").trim().toLowerCase().slice(0, 120);
  const newPassword = String(req.body.new_password || "");

  if (newEmail) {
    const exists = db.prepare("SELECT id FROM users WHERE email = ? AND id <> ?").get(newEmail, userId);
    if (exists) {
      setFlash(req, "warn", "Этот email уже используется");
      return res.redirect("/account");
    }
    db.prepare("UPDATE users SET email = ? WHERE id = ?").run(newEmail, userId);
  }

  if (newPassword) {
    if (newPassword.length < 4) {
      setFlash(req, "warn", "Пароль минимум 4 символа");
      return res.redirect("/account");
    }
    const hash = bcrypt.hashSync(newPassword, 10);
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, userId);
  }

  setFlash(req, "ok", "Профиль обновлён");
  res.redirect("/account");
});

app.get("/admin", requireAdmin, (req, res) => {
  const stats = {
    products: db.prepare("SELECT COUNT(1) c FROM products").get().c,
    users: db.prepare("SELECT COUNT(1) c FROM users").get().c,
    orders: db.prepare("SELECT COUNT(1) c FROM orders").get().c,
    revenue: db.prepare("SELECT COALESCE(SUM(total), 0) s FROM orders WHERE status = 'paid'").get().s
  };
  const lastOrders = db.prepare("SELECT o.*, u.email FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.id DESC LIMIT 8").all();
  res.render("pages/admin_dashboard", { title: "Админка", stats, lastOrders });
});

app.get("/admin/products", requireAdmin, (req, res) => {
  const q = String(req.query.q || "").trim();
  const where = [];
  const params = [];
  if (q) {
    where.push("(title LIKE ? OR slug LIKE ?)");
    params.push("%" + q + "%", "%" + q + "%");
  }
  const whereSql = where.length ? ("WHERE " + where.join(" AND ")) : "";
  const products = db.prepare(`SELECT id, title, slug, price_key, price_gift, popularity, updated_at FROM products ${whereSql} ORDER BY id DESC LIMIT 200`).all(...params);
  res.render("pages/admin_products", { title: "Товары", products, q });
});

app.get("/admin/products/new", requireAdmin, (req, res) => {
  res.render("pages/admin_product_form", { title: "Новый товар", mode: "create", p: null, gallery: [] });
});

app.post("/admin/products/new", requireAdmin, upload.fields([{ name: "cover", maxCount: 1 }, { name: "gallery", maxCount: 6 }]), (req, res) => {
  const body = req.body || {};
  const title = String(body.title || "").trim().slice(0, 120);
  const description = String(body.description || "").trim();
  const genres = String(body.genres || "").trim().slice(0, 160);
  const language = String(body.language || "RU").trim().slice(0, 20);
  const developer = String(body.developer || "").trim().slice(0, 80);
  const release_date = String(body.release_date || "").trim().slice(0, 30);
  const rating = Number(body.rating || 0);
  const price_key = clampInt(body.price_key, 0, 500000);
  const price_gift = clampInt(body.price_gift, 0, 500000);
  const sys_min = String(body.sys_min || "").trim();
  const sys_rec = String(body.sys_rec || "").trim();
  const popularity = clampInt(body.popularity || 0, 0, 1000000);

  if (!title || !description || !genres) {
    setFlash(req, "warn", "Заполните обязательные поля");
    return res.redirect("/admin/products/new");
  }

  const slug = uniqueSlug(title);
  const cover_url = cleanHttpUrl(body.cover_url);
  const coverFile = (req.files && req.files.cover && req.files.cover[0]) ? req.files.cover[0] : null;
  const cover = cover_url ? cover_url : (coverFile ? ("/uploads/" + coverFile.filename) : "");
  const galleryFiles = (req.files && req.files.gallery) ? req.files.gallery : [];
  const galleryUploads = galleryFiles.map(f => "/uploads/" + f.filename);
  const galleryUrls = parseUrlList(body.gallery_urls);
  const gallery_json = JSON.stringify(uniqStrings(galleryUploads.concat(galleryUrls)).slice(0, 12));

  const ts = nowIso();
  db.prepare(`INSERT INTO products
    (title, slug, price_key, price_gift, description, genres, language, developer, release_date, rating, cover_path, gallery_json, sys_min, sys_rec, popularity, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(title, slug, price_key, price_gift, description, genres, language, developer, release_date, Number.isFinite(rating) ? rating : 0, cover, gallery_json, sys_min, sys_rec, popularity, ts, ts);

  setFlash(req, "ok", "Товар создан");
  res.redirect("/admin/products");
});

app.get("/admin/products/:id/edit", requireAdmin, (req, res) => {
  const id = clampInt(req.params.id, 1, 1_000_000_000);
  const p = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
  if (!p) return res.status(404).render("pages/notfound", { title: "Не найдено" });
  const gallery = safeJsonArray(p.gallery_json);
  res.render("pages/admin_product_form", { title: "Редактировать", mode: "edit", p, gallery });
});

app.post("/admin/products/:id/edit", requireAdmin, upload.fields([{ name: "cover", maxCount: 1 }, { name: "gallery", maxCount: 6 }]), (req, res) => {
  const id = clampInt(req.params.id, 1, 1_000_000_000);
  const existing = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
  if (!existing) return res.status(404).render("pages/notfound", { title: "Не найдено" });

  const body = req.body || {};
  const title = String(body.title || "").trim().slice(0, 120);
  const description = String(body.description || "").trim();
  const genres = String(body.genres || "").trim().slice(0, 160);
  const language = String(body.language || "RU").trim().slice(0, 20);
  const developer = String(body.developer || "").trim().slice(0, 80);
  const release_date = String(body.release_date || "").trim().slice(0, 30);
  const rating = Number(body.rating || 0);
  const price_key = clampInt(body.price_key, 0, 500000);
  const price_gift = clampInt(body.price_gift, 0, 500000);
  const sys_min = String(body.sys_min || "").trim();
  const sys_rec = String(body.sys_rec || "").trim();
  const popularity = clampInt(body.popularity || 0, 0, 1000000);

  if (!title || !description || !genres) {
    setFlash(req, "warn", "Заполните обязательные поля");
    return res.redirect("/admin/products/" + id + "/edit");
  }

  const slug = uniqueSlug(title, id);
  const cover_url = cleanHttpUrl(body.cover_url);
  let cover_path = existing.cover_path || "";
  const coverFile = (req.files && req.files.cover && req.files.cover[0]) ? req.files.cover[0] : null;
  if (cover_url) cover_path = cover_url;
  else if (coverFile) cover_path = "/uploads/" + coverFile.filename;

  const replaceGallery = String(body.replace_gallery || "") === "1";
  let gallery = safeJsonArray(existing.gallery_json);
  if (replaceGallery) gallery = [];
  const galleryUrls = parseUrlList(body.gallery_urls);
  if (galleryUrls.length) gallery = gallery.concat(galleryUrls);
  const galleryFiles = (req.files && req.files.gallery) ? req.files.gallery : [];
  const newGallery = galleryFiles.map(f => "/uploads/" + f.filename);
  if (newGallery.length) gallery = gallery.concat(newGallery);
  const gallery_json = JSON.stringify(uniqStrings(gallery).slice(0, 12));

  const ts = nowIso();
  db.prepare(`UPDATE products SET
    title = ?, slug = ?, price_key = ?, price_gift = ?, description = ?, genres = ?, language = ?, developer = ?, release_date = ?, rating = ?, cover_path = ?, gallery_json = ?, sys_min = ?, sys_rec = ?, popularity = ?, updated_at = ?
    WHERE id = ?
  `).run(title, slug, price_key, price_gift, description, genres, language, developer, release_date, Number.isFinite(rating) ? rating : 0, cover_path, gallery_json, sys_min, sys_rec, popularity, ts, id);

  setFlash(req, "ok", "Сохранено");
  res.redirect("/admin/products");
});

app.post("/admin/products/:id/delete", requireAdmin, (req, res) => {
  const id = clampInt(req.params.id, 1, 1_000_000_000);
  db.prepare("DELETE FROM products WHERE id = ?").run(id);
  setFlash(req, "ok", "Товар удалён");
  res.redirect("/admin/products");
});

app.get("/admin/users", requireAdmin, (req, res) => {
  const q = String(req.query.q || "").trim();
  const where = [];
  const params = [];
  if (q) {
    where.push("(email LIKE ? OR username LIKE ?)");
    params.push("%" + q + "%", "%" + q + "%");
  }
  const whereSql = where.length ? ("WHERE " + where.join(" AND ")) : "";
  const users = db.prepare(`SELECT id, email, username, is_admin, is_support, created_at FROM users ${whereSql} ORDER BY id DESC LIMIT 400`).all(...params);
  res.render("pages/admin_users", { title: "Пользователи", users, q });
});

app.get("/admin/users/:id", requireAdmin, (req, res) => {
  const id = clampInt(req.params.id, 1, 1_000_000_000);
  const u = db.prepare("SELECT id, email, username, is_admin, is_support, created_at FROM users WHERE id = ?").get(id);
  if (!u) return res.status(404).render("pages/notfound", { title: "Не найдено" });
  const orders = db.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 80").all(u.id);
  const items = db.prepare("SELECT * FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE user_id = ?) ORDER BY id DESC").all(u.id);
  const byOrder = new Map();
  for (const it of items) {
    if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, []);
    byOrder.get(it.order_id).push(it);
  }
  const topups = db.prepare("SELECT * FROM topups WHERE user_id = ? ORDER BY id DESC LIMIT 80").all(u.id);
  res.render("pages/admin_user", { title: "Пользователь", u, orders, topups, byOrder });
});

app.post("/admin/users/:id/support", requireAdmin, (req, res) => {
  const id = clampInt(req.params.id, 1, 1_000_000_000);
  const v = String(req.body.is_support || "0") === "1" ? 1 : 0;
  db.prepare("UPDATE users SET is_support = ? WHERE id = ?").run(v, id);
  setFlash(req, "ok", "Роль обновлена");
  res.redirect("/admin/users/" + id);
});

app.get("/admin/chat", requireChatStaff, (req, res) => {
  res.render("pages/admin_chat", { title: "Чат" });
});

function getOrCreateThread(userId) {
  const row = db.prepare("SELECT id FROM chat_threads WHERE user_id = ?").get(userId);
  if (row) return row.id;
  const ts = nowIso();
  const info = db.prepare("INSERT INTO chat_threads (user_id, created_at, updated_at) VALUES (?, ?, ?)").run(userId, ts, ts);
  return info.lastInsertRowid;
}

function staffSender(user) {
  return user && user.is_support && !user.is_admin ? "support" : "admin";
}

function safeKind(k) {
  return String(k || "") === "image" ? "image" : "text";
}

function safeMediaUrl(u) {
  const v = String(u || "").trim();
  if (!v) return "";
  if (!v.startsWith("/uploads/chat/")) return "";
  return v.slice(0, 400);
}

app.get("/api/chat/messages", requireAuth, (req, res) => {
  const userId = req.session.userId;
  const row = db.prepare("SELECT id FROM chat_threads WHERE user_id = ?").get(userId);
  if (!row) return res.json({ messages: [] });
  db.prepare("UPDATE chat_messages SET is_read = 1 WHERE thread_id = ? AND sender IN ('admin','support')").run(row.id);
  const messages = db.prepare("SELECT id, sender, body, created_at, kind, media_url FROM chat_messages WHERE thread_id = ? ORDER BY id ASC LIMIT 500").all(row.id);
  res.json({ messages });
});

app.post("/api/chat/messages", requireAuth, (req, res) => {
  const kind = safeKind(req.body && req.body.kind);
  const text = String((req.body && req.body.text) || "").trim().slice(0, 2000);
  const media_url = safeMediaUrl(req.body && req.body.media_url);

  if (kind === "text" && !text) return res.status(400).json({ ok: false });
  if (kind === "image" && !media_url) return res.status(400).json({ ok: false });

  const threadId = getOrCreateThread(req.session.userId);
  const ts = nowIso();
  db.prepare("INSERT INTO chat_messages (thread_id, sender, body, created_at, is_read, kind, media_url) VALUES (?, ?, ?, ?, ?, ?, ?)").run(threadId, "user", kind === "text" ? text : "", ts, 0, kind, media_url || null);
  db.prepare("UPDATE chat_threads SET updated_at = ? WHERE id = ?").run(ts, threadId);
  res.json({ ok: true });
});

app.post("/api/chat/upload", requireAuth, chatUpload.single("image"), (req, res) => {
  if (!req.file) return res.status(400).json({ ok: false });
  const url = "/uploads/chat/" + req.file.filename;
  res.json({ ok: true, url });
});

app.get("/api/admin/chat/threads", requireChatStaff, (req, res) => {
  const threads = db.prepare(`
    SELECT
      t.id,
      u.email,
      u.username,
      t.updated_at,
      (SELECT kind FROM chat_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_kind,
      (SELECT body FROM chat_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_body,
      (SELECT COUNT(1) FROM chat_messages m2 WHERE m2.thread_id = t.id AND m2.sender = 'user' AND m2.is_read = 0) AS unread
    FROM chat_threads t
    JOIN users u ON u.id = t.user_id
    ORDER BY t.updated_at DESC, t.id DESC
    LIMIT 200
  `).all();
  res.json({ threads });
});

app.get("/api/admin/chat/thread/:id", requireChatStaff, (req, res) => {
  const id = clampInt(req.params.id, 1, 1000000000);
  const thread = db.prepare("SELECT t.id, t.user_id, u.email, u.username FROM chat_threads t JOIN users u ON u.id = t.user_id WHERE t.id = ?").get(id);
  if (!thread) return res.status(404).json({ error: "not_found" });
  db.prepare("UPDATE chat_messages SET is_read = 1 WHERE thread_id = ? AND sender = 'user'").run(id);
  const messages = db.prepare("SELECT id, sender, body, created_at, kind, media_url FROM chat_messages WHERE thread_id = ? ORDER BY id ASC LIMIT 500").all(id);
  res.json({ thread, messages });
});

app.post("/api/admin/chat/thread/:id", requireChatStaff, (req, res) => {
  const id = clampInt(req.params.id, 1, 1000000000);
  const thread = db.prepare("SELECT id FROM chat_threads WHERE id = ?").get(id);
  if (!thread) return res.status(404).json({ error: "not_found" });

  const user = getUser(req);
  const sender = staffSender(user);
  const kind = safeKind(req.body && req.body.kind);
  const text = String((req.body && req.body.text) || "").trim().slice(0, 2000);
  const media_url = safeMediaUrl(req.body && req.body.media_url);

  if (kind === "text" && !text) return res.status(400).json({ ok: false });
  if (kind === "image" && !media_url) return res.status(400).json({ ok: false });

  const ts = nowIso();
  db.prepare("INSERT INTO chat_messages (thread_id, sender, body, created_at, is_read, kind, media_url, staff_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, sender, kind === "text" ? text : "", ts, 0, kind, media_url || null, user ? user.id : null);
  db.prepare("UPDATE chat_threads SET updated_at = ? WHERE id = ?").run(ts, id);
  res.json({ ok: true });
});

app.post("/api/admin/chat/thread/:id/upload", requireChatStaff, chatUpload.single("image"), (req, res) => {
  const id = clampInt(req.params.id, 1, 1000000000);
  const thread = db.prepare("SELECT id FROM chat_threads WHERE id = ?").get(id);
  if (!thread) return res.status(404).json({ ok: false });
  if (!req.file) return res.status(400).json({ ok: false });
  const url = "/uploads/chat/" + req.file.filename;
  res.json({ ok: true, url });
});

app.use((req, res) => {
  res.status(404).render("pages/notfound", { title: "Страница не найдена" });
});

app.listen(port, () => {
  console.log("PixelKey running on port " + port);
});
