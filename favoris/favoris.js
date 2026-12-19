"use strict";

const FAVORITES_STORAGE_KEY = "douaaGeneratorFavorites";
const elements = {
  grid: document.getElementById("favoritesGrid"),
  empty: document.getElementById("favoritesEmpty"),
  error: document.getElementById("favoritesError"),
  count: document.getElementById("favoritesCount"),
  clearButton: document.getElementById("clearFavoritesBtn")
};

document.addEventListener("DOMContentLoaded", initializeFavorites);

async function initializeFavorites() {
  elements.clearButton.addEventListener("click", clearFavorites);
  elements.grid.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-remove-personal]");
    if (!button) return;
    try {
      const remaining = readFavorites().filter((entry) => entry?.id !== button.dataset.removePersonal);
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(remaining));
      button.closest("article").remove();
      updateCount(elements.grid.childElementCount);
      (elements.grid.querySelector("a, button") || elements.empty.querySelector("a"))?.focus();
    } catch {
      elements.error.classList.remove("hidden");
    }
  });

  try {
    const response = await fetch("../data/duas.json?v=26", { cache: "default" });
    if (!response.ok) throw new Error(`Erreur HTTP ${response.status}`);
    const database = await response.json();
    renderFavorites(database.duas || []);
  } catch (error) {
    console.error("Chargement des favoris impossible :", error);
    renderFavorites([]);
    elements.error.classList.remove("hidden");
  }
}

function readFavorites() {
  try {
    const favorites = JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) || "[]");
    return Array.isArray(favorites) ? favorites : [];
  } catch (error) {
    console.warn("Favoris illisibles :", error);
    return [];
  }
}

function renderFavorites(duas) {
  const savedFavorites = readFavorites();
  const duaMap = new Map(duas.map((dua) => [dua.id, dua]));
  const favorites = savedFavorites
    .map((favorite) => {
      const record = typeof favorite === "string" ? { id: favorite } : favorite;
      if (!record || typeof record !== "object") return null;
      if (record.kind === "personal" && typeof record.french === "string" && typeof record.title === "string") {
        return { personal: record };
      }
      const dua = duaMap.get(record.id);
      return dua ? { dua, url: record.url || `../douaa.html?id=${encodeURIComponent(record.id)}` } : null;
    })
    .filter(Boolean);

  updateCount(favorites.length);
  elements.grid.innerHTML = favorites.map(({ dua, url, personal }) => personal ? `
    <article class="favorite-dua-card">
      <span class="related-dua-type">Invocation personnelle générée</span>
      <strong>${escapeHtml(personal.title)}</strong>
      <span class="favorite-personal-text">${escapeHtml(personal.french)}</span>
      <small>Invocation personnelle générée pour toi — cette formulation n’est pas une citation du Coran ou de la Sunna.</small>
      <button class="secondary-button" type="button" data-remove-personal="${escapeHtml(personal.id)}">Retirer des favoris</button>
    </article>
  ` : `
    <a class="favorite-dua-card" href="${escapeHtml(url)}">
      <span class="related-dua-type">${escapeHtml(dua.type || "Invocation")}</span>
      <strong>${escapeHtml(dua.title || "Douaa")}</strong>
      <span>${escapeHtml(dua.french || "")}</span>
      <small>${escapeHtml(dua.source || "")}</small>
    </a>
  `).join("");
}

function updateCount(count) {
  elements.count.textContent = `${count} ${count > 1 ? "favoris" : "favori"}`;
  elements.grid.classList.toggle("hidden", count === 0);
  elements.empty.classList.toggle("hidden", count > 0);
  elements.clearButton.classList.toggle("hidden", count === 0);
}

function clearFavorites() {
  if (!window.confirm("Effacer toutes les douaas enregistrées dans vos favoris ?")) return;
  window.trackEvent?.("clear_favorites", { favorite_count: readFavorites().length });
  localStorage.removeItem(FAVORITES_STORAGE_KEY);
  window.location.reload();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
