// server/lib/opgg.js
// Scraper OP.GG compatible Node 18+ (async/await sûr)
// Analyse JSON Next.js + fallback DOM (cheerio)
// Retourne { elo, winrate, champs }

import * as cheerio from "cheerio";
import fetch from "node-fetch";

/** Normalise URL */
function normalizeUrl(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    u.pathname = u.pathname.replace(/^\/[a-z]{2}(?:-[A-Z]{2})?\//, "/");
    u.searchParams.set("hl", "en_US");
    if (!u.searchParams.has("queue")) u.searchParams.set("queue", "ranked");
    return u.toString();
  } catch {
    return url;
  }
}

/** Parcours récursif générique */
function walk(obj, fn) {
  if (Array.isArray(obj)) {
    for (const v of obj) walk(v, fn);
    return;
  }
  if (obj && typeof obj === "object") {
    fn(obj);
    for (const k of Object.keys(obj)) walk(obj[k], fn);
  }
}

/** Extraction via __NEXT_DATA__ */
function extractFromNextData(nextJson) {
  let elo = null, wins = null, losses = null;
  const champs = [];

  walk(nextJson, (node) => {
    if (
      (node.queueType === "RANKED_SOLO_5x5" || node.queueId === 420) &&
      (node.tier || node.tierName || node.rank)
    ) {
      const t = node.tierName || node.tier || "";
      const r = node.rank || node.division || "";
      const out = `${String(t).toUpperCase()} ${String(r).toUpperCase()}`.trim();
      if (out && out !== "UNDEFINED") elo = out.replace(/\s+/g, " ").trim();
    }

    if ((node.wins != null) && (node.losses != null)) {
      wins = node.wins;
      losses = node.losses;
    }

    if (Array.isArray(node.mostChampionStats)) {
      node.mostChampionStats.forEach((c) => {
        if (c.championName) champs.push({ name: c.championName, games: c.games || 0 });
      });
    }
  });

  const distinct = new Map();
  for (const c of champs) {
    if (!distinct.has(c.name) || c.games > distinct.get(c.name).games) distinct.set(c.name, c);
  }
  const top3 = [...distinct.values()].sort((a,b)=>b.games-a.games).slice(0,3).map(c=>c.name);

  return { elo, wins, losses, champs: top3 };
}

/** Fallback DOM */
function extractFromDom($) {
  const elo = (
    $(".tier").first().text().trim() ||
    $('[class*="TierRank"]').first().text().trim() ||
    $('[class*="RankTier"]').first().text().trim()
  ).replace(/\s{2,}/g, " ").trim() || null;

  let wins = null, losses = null;
  const body = $("body").text().replace(/\s+/g," ");
  const m = body.match(/(\d+)\s*W[^0-9]+(\d+)\s*L/i);
  if (m) { wins = parseInt(m[1]); losses = parseInt(m[2]); }

  const champs = [];
  $('[class*="MostChampion"],[class*="ChampionName"],.champion-box .name')
    .each((_, el) => { const n = $(el).text().trim(); if(n) champs.push(n); });
  const uniq = [...new Set(champs)].slice(0,3);

  return { elo, wins, losses, champs: uniq };
}

/** Fonction principale */
export async function scrapeOpggProfile(inputUrl) {
  const url = normalizeUrl(inputUrl);
  if (!url || !/^https?:\/\/(www\.)?op\.gg/i.test(url)) return null;

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9"
      }
    });
    if (!res.ok) {
      console.warn("[opgg] HTTP", res.status, url);
      return null;
    }
    const html = await res.text();
    const $ = cheerio.load(html);
    let elo=null, winrate=null, champs=[];

    const rawNext = $("#__NEXT_DATA__").html();
    if (rawNext) {
      try {
        const json = JSON.parse(rawNext);
        const got = extractFromNextData(json);
        if (got.elo) elo = got.elo;
        if (got.wins != null && got.losses != null) {
          const total = got.wins + got.losses;
          if (total>0) winrate = Math.round((got.wins/total)*100);
        }
        champs = got.champs;
      } catch(e){ console.warn("[opgg] nextdata parse", e.message); }
    }

    if (!elo || winrate==null || !champs.length) {
      const got = extractFromDom($);
      elo ||= got.elo;
      if (winrate==null && got.wins!=null && got.losses!=null) {
        const total = got.wins + got.losses;
        if (total>0) winrate = Math.round((got.wins/total)*100);
      }
      if (!champs.length) champs = got.champs;
    }

    return { elo: elo||"Unranked", winrate: winrate||null, champs };
  } catch (e) {
    console.error("[opgg] scrape error:", e);
    return null;
  }
}
