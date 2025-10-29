/* ============================================================
 *  Profils — Buckets par rôle + avatars Discord + Modal enrichie
 *  Version: 1.2 (ELO/WR/Champs + bouton Resync)
 * ============================================================
 */

const DEFAULT_AVATAR = "https://cdn.discordapp.com/embed/avatars/0.png?size=256";
let ALL_PROFILES = [];

/* ===============================
 *   UTILS
 * =============================== */

// Snowflake Discord
function isSnowflake(x) {
  return typeof x === "string" && /^[0-9]{15,20}$/.test(x);
}

// Récupère un identifiant Discord depuis l'objet profil
function getDiscordId(p) {
  const cand = p?.id ?? p?.discordId ?? p?.userId ?? p?.user?.id ?? null;
  return typeof cand === "number" ? String(cand) : cand;
}

// Normalise le rôle pour bucket: TOP/JUNGLE/MID/ADC/SUPPORT/AUTRE
function normalizeRole(p) {
  const raw = (p?.role ?? p?.lane ?? p?.mainRole ?? "").toString().trim().toLowerCase();

  const map = {
    top: "TOP",
    toplane: "TOP",
    jungle: "JUNGLE",
    jgl: "JUNGLE",
    jg: "JUNGLE",
    mid: "MID",
    middle: "MID",
    midlane: "MID",
    m: "MID",
    adc: "ADC",
    bot: "ADC",
    carry: "ADC",
    bottom: "ADC",
    ad: "ADC",
    support: "SUPPORT",
    sup: "SUPPORT",
    s: "SUPPORT"
  };

  if (raw in map) return map[raw];
  if (["top","jungle","mid","adc","support"].includes(raw)) return raw.toUpperCase();
  return "AUTRE";
}

// URL de l'avatar
function avatarUrl(p) {
  try {
    if (p?.avatarUrl && String(p.avatarUrl).startsWith("http")) return p.avatarUrl;
    const id = getDiscordId(p);
    if (isSnowflake(id)) return `/api/avatar/${id}`;
    return DEFAULT_AVATAR;
  } catch (e) {
    console.warn("[avatarUrl] error", e);
    return DEFAULT_AVATAR;
  }
}

// Debounce
function debounce(fn, delay = 200) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), delay);
  };
}

/* ===============================
 *   RENDU DES CARTES (vignettes)
 * =============================== */

function createCard(p) {
  const card = document.createElement("article");
  card.className = "profile_card";
  card.title = p?.displayName || p?.username || "Joueur";

  const img = document.createElement("img");
  img.className = "profile_avatar";
  img.alt = p?.username || p?.displayName || "discord user";
  img.referrerPolicy = "no-referrer";
  img.loading = "lazy";
  img.src = avatarUrl(p);
  img.onerror = () => { img.src = DEFAULT_AVATAR; };

  const name = document.createElement("h3");
  name.className = "profile_name";
  name.textContent = p?.displayName || p?.username || "Joueur";

  const meta = document.createElement("p");
  meta.className = "profile_meta";
  const role = normalizeRole(p);
  const region = p?.region || "—";
  meta.textContent = `${role} • ${region}`;

  const links = document.createElement("div");
  links.className = "profile_links";
  if (p?.links?.opgg) {
    const a = document.createElement("a");
    a.href = p.links.opgg;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "OP.GG";
    links.appendChild(a);
  }
  if (p?.links?.dpm) {
    const a = document.createElement("a");
    a.href = p.links.dpm;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "DPM";
    links.appendChild(a);
  }

  // badges ELO / WR en vignette (discret)
  const badges = document.createElement("div");
  badges.className = "profile_badges";
  if (p?.elo) {
    const b = document.createElement("span");
    b.className = "badge badge-elo";
    b.textContent = p.elo;
    badges.appendChild(b);
  }
  if (p?.winrate != null) {
    const b = document.createElement("span");
    b.className = "badge badge-wr";
    b.textContent = `${p.winrate}% WR`;
    badges.appendChild(b);
  }

  card.appendChild(img);
  card.appendChild(name);
  card.appendChild(meta);
  if (badges.childElementCount) card.appendChild(badges);
  card.appendChild(links);

  // Fiche modale au clic
  card.addEventListener("click", () => openModal(p));
  return card;
}

/* ===============================
 *   RENDU EN BUCKETS
 * =============================== */

const BUCKET_KEYS = ["TOP","JUNGLE","MID","ADC","SUPPORT","AUTRE"];

function emptyBuckets() {
  const buckets = {};
  for (const k of BUCKET_KEYS) buckets[k] = [];
  return buckets;
}

function bucketize(profiles) {
  const buckets = emptyBuckets();
  for (const p of profiles) {
    const k = normalizeRole(p);
    buckets[k].push(p);
  }
  return buckets;
}

function renderBuckets(buckets) {
  const byId = (id) => document.getElementById(id);
  const mapId = {
    TOP: "bucket-top",
    JUNGLE: "bucket-jungle",
    MID: "bucket-mid",
    ADC: "bucket-adc",
    SUPPORT: "bucket-support",
    AUTRE: "bucket-other",
  };

  for (const key of BUCKET_KEYS) {
    const el = byId(mapId[key]);
    if (!el) continue;
    el.innerHTML = "";
    const list = buckets[key];

    if (!list || list.length === 0) {
      const p = document.createElement("p");
      p.className = "empty";
      p.textContent = "—";
      el.appendChild(p);
      continue;
    }

    const frag = document.createDocumentFragment();
    list.forEach((p) => frag.appendChild(createCard(p)));
    el.appendChild(frag);
  }
}

/* ===============================
 *   MODAL
 * =============================== */

async function syncProfile(discordId, onDone) {
  try {
    const r = await fetch(`/api/profiles/${discordId}/sync-opgg`, { method: "POST" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const json = await r.json();
    console.log("[resync]", json);
    typeof onDone === "function" && onDone(json);
  } catch (e) {
    console.error("[resync] error", e);
    alert("Sync OP.GG échouée.");
  }
}

function openModal(p) {
  const modal = document.querySelector("#profileModal");
  if (!modal) return;

  const body = modal.querySelector(".profile-modal__body");
  if (!body) return;

  const imgSrc = avatarUrl(p);
  const role = normalizeRole(p);
  const region = p?.region || "—";
  const elo = p?.elo || "—";
  const wr = p?.winrate != null ? `${p.winrate}%` : "—";
  const champs = Array.isArray(p?.champs) ? p.champs : [];

  body.innerHTML = `
    <div class="profile-modal__header">
      <img src="${imgSrc}" alt="${p?.username || ""}" class="profile-modal__avatar"
           onerror="this.src='${DEFAULT_AVATAR}'" />
      <div class="profile-modal__info">
        <h2>${p?.displayName || p?.username || "Joueur"}</h2>
        <p>${role} • ${region}</p>
        <div class="modal_badges">
          <span class="badge badge-elo">${elo}</span>
          <span class="badge badge-wr">${wr} WR</span>
        </div>
      </div>
    </div>

    <div class="profile-modal__links">
      ${p?.links?.opgg ? `<a href="${p.links.opgg}" target="_blank" rel="noopener">OP.GG</a>` : ""}
      ${p?.links?.dpm ? `<a href="${p.links.dpm}" target="_blank" rel="noopener">DPM</a>` : ""}
      <button id="btnResync" class="btn btn-resync">Resync OP.GG</button>
    </div>

    <div class="profile-modal__extra">
      <h4>Champs principaux</h4>
      <div class="chips">
        ${
          champs.length
            ? champs.map((c) => `<span class="chip">${c}</span>`).join("")
            : `<span class="chip chip-empty">—</span>`
        }
      </div>
    </div>
  `;

  // Wire bouton Resync
  const btn = modal.querySelector("#btnResync");
  btn?.addEventListener("click", async () => {
    btn.disabled = true;
    btn.textContent = "Sync...";
    await syncProfile(getDiscordId(p), async () => {
      // Recharge les profils et ré-ouvre la modale à jour
      await loadProfiles();
      const fresh = ALL_PROFILES.find(x => getDiscordId(x) === getDiscordId(p)) || p;
      openModal(fresh);
    });
    btn.disabled = false;
    btn.textContent = "Resync OP.GG";
  });

  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
}

function setupModal() {
  const modal = document.querySelector("#profileModal");
  if (!modal) return;
  const closeBtn = modal.querySelector(".modal__close");
  const backdrop = modal.querySelector(".modal__backdrop");

  const close = () => {
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
  };

  closeBtn?.addEventListener("click", close);
  backdrop?.addEventListener("click", close);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
}

/* ===============================
 *   DATA + FILTRES
 * =============================== */

async function loadProfiles() {
  try {
    const res = await fetch("/api/profiles");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    ALL_PROFILES = Array.isArray(data) ? data : [];
    applyFiltersAndRender();
  } catch (err) {
    console.error("Erreur chargement profils:", err);
  }
}

function currentSearch() {
  const input = document.querySelector("#searchInput");
  return (input?.value || "").trim().toLowerCase();
}

function currentRoleFilter() {
  const select = document.querySelector("#roleFilter");
  const raw = (select?.value || "").toString().trim().toLowerCase();
  if (!raw) return "";
  return normalizeRole({ role: raw });
}

function applyFiltersAndRender() {
  const q = currentSearch();
  const onlyRole = currentRoleFilter();

  let list = [...ALL_PROFILES];

  if (q) {
    list = list.filter((p) => {
      const name = (p?.displayName || p?.username || "").toLowerCase();
      return name.includes(q);
    });
  }

  if (onlyRole && BUCKET_KEYS.includes(onlyRole)) {
    list = list.filter((p) => normalizeRole(p) === onlyRole);
  }

  const buckets = bucketize(list);
  renderBuckets(buckets);
}

function setupSearch() {
  const input = document.querySelector("#searchInput");
  if (!input) return;
  input.addEventListener("input", debounce(applyFiltersAndRender, 200));
}

function setupRoleFilter() {
  const select = document.querySelector("#roleFilter");
  if (!select) return;
  select.addEventListener("change", applyFiltersAndRender);
}

/* ===============================
 *   INIT
 * =============================== */

window.addEventListener("DOMContentLoaded", async () => {
  await loadProfiles();
  setupSearch();
  setupRoleFilter();
  setupModal();
});
