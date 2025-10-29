// =====================================
// MYG SITE — Express + PostgreSQL + OP.GG Scraper (stable)
// =====================================
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fetch from "node-fetch";
import pkg from "pg";
import path from "path";
import { fileURLToPath } from "url";
import { scrapeOpggProfile } from "./server/lib/opgg.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5173;

// ==============================
//  DATABASE
// ==============================
const { Pool } = pkg;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
pool.on("connect", () => console.log("[PG] Connected ✅"));
pool.on("error", (err) => console.error("[PG] Error", err));

// ==============================
//  MIDDLEWARES
// ==============================
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// ==============================
//  HELPERS — Discord avatars
// ==============================
const DISCORD_TOKEN = process.env.DISCORD_TOKEN;

async function getDiscordAvatarUrl(userId) {
  if (!DISCORD_TOKEN)
    return "https://cdn.discordapp.com/embed/avatars/0.png?size=256";
  try {
    const r = await fetch(`https://discord.com/api/v10/users/${userId}`, {
      headers: { Authorization: `Bot ${DISCORD_TOKEN}` },
    });
    if (!r.ok)
      return "https://cdn.discordapp.com/embed/avatars/0.png?size=256";
    const u = await r.json();
    if (!u.avatar)
      return "https://cdn.discordapp.com/embed/avatars/0.png?size=256";
    const ext = u.avatar.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.${ext}?size=256`;
  } catch (err) {
    console.error("[avatar] fetch error", err);
    return "https://cdn.discordapp.com/embed/avatars/0.png?size=256";
  }
}

// ==============================
//  ROUTE: /api/_diag
// ==============================
app.get("/api/_diag", async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT NOW() as now");
    res.json({
      uptime: process.uptime(),
      node: process.version,
      db_time: rows[0].now,
      hasToken: !!DISCORD_TOKEN,
    });
  } catch (err) {
    console.error("[_diag]", err);
    res.status(500).json({ error: "diag failed" });
  }
});

// ==============================
//  ROUTE: /api/avatar/:id
// ==============================
app.get("/api/avatar/:id", async (req, res) => {
  try {
    const url = await getDiscordAvatarUrl(req.params.id);
    res.redirect(302, url);
  } catch (err) {
    console.error("[avatar]", err);
    res.redirect("https://cdn.discordapp.com/embed/avatars/0.png?size=256");
  }
});

// ==============================
//  ROUTE: /api/profiles
// ==============================
app.get("/api/profiles", async (req, res) => {
  const sql = `
    SELECT *
    FROM public.myg_profiles_view
    ORDER BY role;
  `;
  try {
    const { rows } = await pool.query(sql);
    const profiles = rows.map((p) => ({
      id: p.discord_id,
      displayName: p.display_name,
      username: p.username,
      role: p.role,
      region: p.region,
      elo: p.elo,
      winrate: p.winrate,
      links: { opgg: p.opgg, dpm: p.dpm },
    }));
    res.json(profiles);
  } catch (err) {
    console.error("[/api/profiles]", err);
    res.status(500).json({ error: "Erreur récupération profils" });
  }
});

// ==============================
//  ROUTE: POST /api/profiles/:discordId/sync-opgg
// ==============================
app.post("/api/profiles/:discordId/sync-opgg", async (req, res) => {
  const { discordId } = req.params;
  console.log(`[sync-opgg] Starting sync for ${discordId}`);

  try {
    // 1) récupérer l'utilisateur par discordUserId
    const sel = await pool.query(
      `SELECT id, "discordUserId", "opggUrl" FROM "UserProfile" WHERE "discordUserId" = $1 LIMIT 1`,
      [discordId]
    );
    if (!sel.rows.length)
      return res.status(404).json({ error: "Profil introuvable" });

    const profile = sel.rows[0];
    if (!profile.opggUrl)
      return res.status(400).json({ error: "Lien OP.GG manquant" });

    console.log(`[sync-opgg] Fetching ${profile.opggUrl}`);

    // 2) scrape OP.GG
    const data = await scrapeOpggProfile(profile.opggUrl);
    if (!data) return res.status(502).json({ error: "Échec scraping OP.GG" });

    console.log("[sync-opgg] Data scraped:", data);

    // 3) update DB
    const upd = await pool.query(
      `UPDATE "UserProfile"
         SET elo = $1,
             winrate = $2,
             last_synced_at = NOW()
       WHERE "discordUserId" = $3
       RETURNING id, "discordUserId", elo, winrate, last_synced_at`,
      [data.elo, data.winrate, discordId]
    );

    // 4) On renvoie l'état à jour
    res.json({
      ...upd.rows[0],
      champs: data.champs || [],
    });
  } catch (err) {
    console.error("[sync-opgg] Error:", err);
    res.status(500).json({ error: "Erreur sync OP.GG" });
  }
});

// ==============================
//  STATIC FALLBACK (SPA)
// ==============================
app.use((req, res, next) => {
  if (req.method === "GET" && !req.path.startsWith("/api")) {
    return res.sendFile(path.join(__dirname, "public", "index.html"));
  }
  next();
});

// ==============================
//  START SERVER
// ==============================
app.listen(PORT, () => {
  console.log(`[SERVER] Listening on http://localhost:${PORT}`);
});
