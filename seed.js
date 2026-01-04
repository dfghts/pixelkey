const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");

const baseDir = __dirname;
const dataDir = path.join(baseDir, "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);
const dbPath = path.join(dataDir, "pixelkey.sqlite");
const db = new Database(dbPath);

function nowIso() {
  return new Date().toISOString();
}

db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    username TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    is_support INTEGER NOT NULL DEFAULT 0,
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
    gift_account_link TEXT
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
    fulfillment_text TEXT
  );

  CREATE TABLE IF NOT EXISTS topups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    steam_login TEXT NOT NULL,
    amount INTEGER NOT NULL,
    payment_method TEXT,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    paid_at TEXT
  );


  CREATE TABLE IF NOT EXISTS tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    email TEXT,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chat_threads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    thread_id INTEGER NOT NULL,
    sender TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    kind TEXT NOT NULL DEFAULT 'text',
    media_url TEXT,
    staff_user_id INTEGER
  );

  CREATE INDEX IF NOT EXISTS idx_chat_threads_updated ON chat_threads(updated_at);
  CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON chat_messages(thread_id, id);
  CREATE INDEX IF NOT EXISTS idx_chat_messages_unread ON chat_messages(thread_id, sender, is_read);

`);

const adminEmail = process.env.ADMIN_EMAIL || "admin@pixelkey.local";
const adminPass = process.env.ADMIN_PASSWORD || "admin123";
const adminName = "Admin";

const existingAdmin = db.prepare("SELECT id FROM users WHERE email = ?").get(adminEmail);
if (!existingAdmin) {
  const hash = bcrypt.hashSync(adminPass, 10);
  db.prepare("INSERT INTO users (email, username, password_hash, is_admin, is_support, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(adminEmail, adminName, hash, 1, 0, nowIso());
  console.log("Admin created:", adminEmail, adminPass);
} else {
  console.log("Admin exists:", adminEmail);
}

const count = db.prepare("SELECT COUNT(1) c FROM products").get().c;
if (count === 0) {
  const ts = nowIso();
  const insert = db.prepare(`INSERT INTO products
    (title, slug, price_key, price_gift, description, genres, language, developer, release_date, rating, cover_path, gallery_json, sys_min, sys_rec, popularity, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const items = [
    {
      title: "Neon Drift: Ultimate",
      slug: "neon-drift-ultimate",
      cover: "/assets/games/neon_drift.jpg",
      gallery: ["/assets/games/neon_drift.jpg", "/assets/games/sunset_racer.jpg", "/assets/games/iron_city.jpg"],
      genres: "Экшен, Гонки, Инди",
      language: "RU",
      developer: "PixelWorks",
      release_date: "2024",
      rating: 4.7,
      price_key: 899,
      price_gift: 1099,
      popularity: 980
    },
    {
      title: "Iron City: Reloaded",
      slug: "iron-city-reloaded",
      cover: "/assets/games/iron_city.jpg",
      gallery: ["/assets/games/iron_city.jpg", "/assets/games/void_rpg.jpg", "/assets/games/snow_ops.jpg"],
      genres: "Экшен, Приключения",
      language: "RU",
      developer: "SteelForge",
      release_date: "2023",
      rating: 4.5,
      price_key: 1199,
      price_gift: 1399,
      popularity: 910
    },
    {
      title: "Voidbound RPG",
      slug: "voidbound-rpg",
      cover: "/assets/games/void_rpg.jpg",
      gallery: ["/assets/games/void_rpg.jpg", "/assets/games/iron_city.jpg", "/assets/games/forest_indie.jpg"],
      genres: "RPG, Приключения",
      language: "RU",
      developer: "Astral Studio",
      release_date: "2022",
      rating: 4.6,
      price_key: 1499,
      price_gift: 1699,
      popularity: 870
    },
    {
      title: "Snow Ops: Blackout",
      slug: "snow-ops-blackout",
      cover: "/assets/games/snow_ops.jpg",
      gallery: ["/assets/games/snow_ops.jpg", "/assets/games/iron_city.jpg", "/assets/games/neon_drift.jpg"],
      genres: "Шутер, Экшен",
      language: "RU",
      developer: "Northline",
      release_date: "2024",
      rating: 4.4,
      price_key: 999,
      price_gift: 1249,
      popularity: 820
    },
    {
      title: "Forest Indie: Dawn",
      slug: "forest-indie-dawn",
      cover: "/assets/games/forest_indie.jpg",
      gallery: ["/assets/games/forest_indie.jpg", "/assets/games/void_rpg.jpg", "/assets/games/sunset_racer.jpg"],
      genres: "Инди, Приключения",
      language: "RU",
      developer: "GreenLight",
      release_date: "2021",
      rating: 4.3,
      price_key: 499,
      price_gift: 699,
      popularity: 740
    },
    {
      title: "Sunset Racer 2",
      slug: "sunset-racer-2",
      cover: "/assets/games/sunset_racer.jpg",
      gallery: ["/assets/games/sunset_racer.jpg", "/assets/games/neon_drift.jpg", "/assets/games/forest_indie.jpg"],
      genres: "Гонки, Аркада",
      language: "RU",
      developer: "Sunset Labs",
      release_date: "2020",
      rating: 4.2,
      price_key: 649,
      price_gift: 799,
      popularity: 700
    }
  ];

  for (const d of items) {
    const description = "Полное описание игры: особенности, режимы, контент издания и важная информация перед покупкой.";
    const sysMin = `ОС: Windows 10 64-bit
Процессор: 4 ядра
ОЗУ: 8 GB
Видеокарта: 4 GB VRAM
Место: 40 GB`;
    const sysRec = `ОС: Windows 11 64-bit
Процессор: 6 ядер
ОЗУ: 16 GB
Видеокарта: 8 GB VRAM
Место: 40 GB SSD`;
    insert.run(d.title, d.slug, d.price_key, d.price_gift, description, d.genres, d.language, d.developer, d.release_date, d.rating, d.cover, JSON.stringify(d.gallery), sysMin, sysRec, d.popularity, ts, ts);
  }
  console.log("Products inserted:", items.length);
} else {
  console.log("Products already exist:", count);
}

db.close();
