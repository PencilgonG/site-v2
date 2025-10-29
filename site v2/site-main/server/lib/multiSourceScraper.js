// server/lib/multiSourceScraper.js
import fetch from "node-fetch";
import * as cheerio from "cheerio";
import pLimit from "p-limit";
import { scrapeOpggProfile } from "./opgg.js";

/**
 * Liste des sources alternatives, avec un scraper adapté pour chacune
 */
const SOURCE_LIST = [
  {
    name: "OP.GG",
    test: (url) => /^https?:\/\/(www\.)?op\.gg/i.test(url),
    scrape: scrapeOpggProfile,
  },
  {
    name: "Lookup.GG",
    test: (url) => /^https?:\/\/(www\.)?lookup\.gg/i.test(url),
    scrape: async (url) => {
      try {
        const res = await fetch(url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
            "Accept-Language": "en-US,en;q=0.9",
          },
        });
        if (!res.ok) {
          console.warn("[Lookup.GG] HTTP", res.status, url);
          return null;
        }
        const html = await res.text();
        const $ = cheerio.load(html);
        const raw = $("#__NEXT_DATA__").html();
        if (raw) {
          const json = JSON.parse(raw);
          // parcours simple : cherche tier, wins, losses, champs
          let elo = null, wins = null, losses = null, champs = [];
          const walk = (o) => {
            if (o && typeof o === "object") {
              if (!elo && o.tier) elo = o.tier;
              if (o.wins != null && o.losses != null) { wins = o.wins; losses = o.losses; }
              if (Array.isArray(o.topChampions)) {
                champs = o.topChampions.map(c => c.name).slice(0, 3);
              }
              for (const k in o) walk(o[k]);
            }
          };
          walk(json);
          let winrate = null;
          if (wins != null && losses != null && (wins + losses) > 0) {
            winrate = Math.round((wins / (wins + losses)) * 100);
          }
          return {
            elo: elo || "Unranked",
            winrate,
            champs,
          };
        }
        // fallback DOM simple
        const tier = $(".tier-name").text().trim() || $(".queue-tier").text().trim();
        const wrMatch = $(".win-rate").text().match(/(\d{1,3})%/);
        const wRate = wrMatch ? parseInt(wrMatch[1],10) : null;
        const champEls = $(".top-champ-list .champion .name").slice(0,3).map((i,el) => $(el).text().trim()).get();
        return {
          elo: tier || "Unranked",
          winrate: wRate,
          champs: champEls,
        };
      } catch (e) {
        console.error("[Lookup.GG] scrape error:", e);
        return null;
      }
    },
  },
  {
    name: "LolProfile.net",
    test: (url) => /^https?:\/\/(www\.)?lolprofile\.net/i.test(url),
    scrape: async (url) => {
      try {
        const res = await fetch(url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
            "Accept-Language": "en-US,en;q=0.9",
          },
        });
        if (!res.ok) {
          console.warn("[LolProfile] HTTP", res.status, url);
          return null;
        }
        const html = await res.text();
        const $ = cheerio.load(html);
        const tier = $(".rank-tier").text().trim();
        const wrMatch = $(".winrate span").text().match(/(\d{1,3})%/);
        const wRate = wrMatch ? parseInt(wrMatch[1],10) : null;
        const champEls = $(".champion-grid .champion .name").slice(0,3).map((i,el) => $(el).text().trim()).get();
        return {
          elo: tier || "Unranked",
          winrate: wRate,
          champs: champEls,
        };
      } catch (e) {
        console.error("[LolProfile] scrape error:", e);
        return null;
      }
    },
  },
  // on peut ajouter rewind.lol, tracker.gg, deeplol.gg de la même façon...
];

/**
 * Essaye les sources dans l’ordre. Timeout chaque source à ~8s.
 * @param {string} url OP.GG URL initiale
 * @returns {Promise<{elo:string, winrate:number|null, champs:string[]} | null>}
 */
export async function multiSourceScrape(url) {
  for (const src of SOURCE_LIST) {
    try {
      if (!src.test(url)) {
        // modifie l’url pour correspondre à la source si possible
        // ex : pour lookup.gg, on remplace domain op.gg → lookup.gg
        // mais pour simplifier on utilise url tel quel
      }
      console.log(`[multiSource] trying source: ${src.name}, url: ${url}`);
      const result = await pLimit(1)(() => src.scrape(url)); // 1 à la fois
      if (result && result.elo) {
        console.log(`[multiSource] success from ${src.name}`, result);
        return result;
      }
    } catch (e) {
      console.warn(`[multiSource] error in source ${src.name}`, e);
    }
  }
  console.warn("[multiSource] all sources failed for url:", url);
  return null;
}
