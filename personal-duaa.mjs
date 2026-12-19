import { PERSONAL_LABEL, QUICK_THEMES, detectsCrisis, redactContactDetails, sourceKind, rankDuas } from "./personal-duaa-shared.mjs?v=3";

const form = document.getElementById("personal-form");
const input = document.getElementById("personal-message");
const submit = document.getElementById("personal-submit");
const status = document.getElementById("personal-status");
const progress = document.getElementById("personal-progress");
const progressMessage = document.getElementById("personal-progress-message");
const resultArea = document.getElementById("personal-result");
const crisis = document.getElementById("personal-crisis");
const themes = document.getElementById("personal-themes");
const voiceButton = document.getElementById("personal-voice");
const voiceStatus = document.getElementById("personal-voice-status");
const favoritesKey = "douaaGeneratorFavorites";
const apiEndpoint = ["localhost", "127.0.0.1"].includes(window.location.hostname)
  ? "/api/personal-duaa"
  : "https://douaa-generator-api.serenior.workers.dev/api/personal-duaa";
const selectedThemes = new Set();

let busy = false;
let variation = 0;
let revision = 0;
let recognition = null;
let progressTimer = null;

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function action(text, handler) {
  const button = el("button", text, "secondary-button");
  button.type = "button";
  button.addEventListener("click", handler);
  return button;
}

function speechButton(text) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return null;
  const synthesis = window.speechSynthesis;
  const button = action("🔊 Écouter la douaa", () => {
    if (synthesis.speaking) {
      synthesis.cancel();
      button.textContent = "🔊 Écouter la douaa";
      button.setAttribute("aria-pressed", "false");
      return;
    }
    synthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "fr-FR";
    utterance.onend = utterance.onerror = () => {
      button.textContent = "🔊 Écouter la douaa";
      button.setAttribute("aria-pressed", "false");
    };
    button.textContent = "Arrêter la lecture";
    button.setAttribute("aria-pressed", "true");
    synthesis.speak(utterance);
  });
  button.setAttribute("aria-pressed", "false");
  return button;
}

function link(text, href) {
  const anchor = el("a", text);
  anchor.href = href;
  return anchor;
}

function updateForm() {
  submit.disabled = busy || !input.value.trim();
  voiceButton.disabled = busy;
  input.removeAttribute("aria-invalid");
}

function showProgress(message) {
  progress.hidden = false;
  progressMessage.textContent = message;
}

function hideProgress() {
  progress.hidden = true;
  progressMessage.textContent = "";
  clearTimeout(progressTimer);
  progressTimer = null;
}

function setDictationState(listening) {
  const label = listening ? "Arrêter la dictée" : "Dicter mon message";
  voiceButton.setAttribute("aria-label", label);
  voiceButton.setAttribute("title", label);
  voiceButton.setAttribute("aria-pressed", String(listening));
}

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SpeechRecognition) {
  voiceButton.hidden = false;
  voiceButton.addEventListener("click", () => {
    if (recognition) {
      recognition.stop();
      return;
    }
    recognition = new SpeechRecognition();
    recognition.lang = "fr-FR";
    recognition.continuous = false;
    recognition.interimResults = true;
    const startingText = input.value.trim();
    let finalTranscript = "";
    setDictationState(true);
    voiceStatus.textContent = "Je t’écoute…";
    recognition.onresult = (event) => {
      const finalParts = [];
      let interimTranscript = "";
      for (let index = 0; index < event.results.length; index++) {
        const transcript = event.results[index][0].transcript.trim();
        if (event.results[index].isFinal) finalParts.push(transcript);
        else interimTranscript += `${transcript} `;
      }
      finalTranscript = finalParts.join(" ");
      if (finalTranscript.trim()) {
        input.value = [startingText, finalTranscript.trim()].filter(Boolean).join(" ");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      voiceStatus.textContent = interimTranscript.trim() ? `J’entends : ${interimTranscript.trim()}` : "Je t’écoute…";
    };
    recognition.onerror = (event) => {
      const messages = {
        "not-allowed": "Autorise le microphone dans les réglages de ton navigateur pour dicter.",
        "service-not-allowed": "La reconnaissance vocale n’est pas autorisée par le navigateur.",
        "no-speech": "Je n’ai pas entendu de voix. Tu peux réessayer.",
        "audio-capture": "Aucun microphone n’est disponible."
      };
      voiceStatus.textContent = messages[event.error] || "La dictée a été interrompue. Tu peux réessayer.";
    };
    recognition.onend = () => {
      recognition = null;
      setDictationState(false);
      if (finalTranscript.trim()) voiceStatus.textContent = "Dictée ajoutée au message.";
    };
    try {
      recognition.start();
    } catch {
      recognition = null;
      setDictationState(false);
      voiceStatus.textContent = "Impossible de démarrer la dictée. Réessaie dans un instant.";
    }
  });
}

function formChanged() {
  if (!CSS.supports("field-sizing", "content")) {
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight + 2}px`;
  }
  revision++;
  variation = 0;
  resultArea.hidden = true;
  resultArea.replaceChildren();
  crisis.hidden = true;
  status.textContent = "";
  hideProgress();
  updateForm();
}

window.loadDuaDatabase().then(({ categories }) => {
  const group = themes.querySelector(".personal-actions");
  for (const id of QUICK_THEMES) {
    const category = categories.find((entry) => entry.id === id);
    if (!category) continue;
    const button = action(category.label, () => {
      if (!selectedThemes.delete(id)) selectedThemes.add(id);
      button.setAttribute("aria-pressed", String(selectedThemes.has(id)));
      formChanged();
    });
    button.setAttribute("aria-pressed", "false");
    group.append(button);
  }
  themes.hidden = group.childElementCount === 0;
}).catch(() => {});

async function requestDuaa(message, categories) {
  if (detectsCrisis(message)) return { status: "crisis" };
  try {
    const response = await fetch(apiEndpoint, {
      method: "POST",
      body: JSON.stringify({ message: redactContactDetails(message), categories, variation }),
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(50000)
    });
    if (response.status === 429) return { status: "limited" };
    if (!response.ok) return { status: response.status >= 500 ? "server_error" : "request_error" };
    const data = await response.json();
    if (["crisis", "unclear"].includes(data?.status)) return data;
    if (data?.status === "fallback" && Array.isArray(data.related) && data.related.every((id) => typeof id === "string") &&
        Array.isArray(data.related_duas) && data.related_duas.every((dua) => dua && typeof dua.id === "string")) return data;
    if (data?.status === "ok" && [data.title, data.empathy, data.prayer].every((part) => typeof part === "string" && part.trim()) &&
        Array.isArray(data.related) && data.related.every((id) => typeof id === "string")) return data;
  } catch (error) {
    // The local library remains available if the request times out or fails.
    if (error?.name === "TimeoutError" || error?.name === "AbortError") return { status: "timeout" };
    return { status: error?.name === "SyntaxError" ? "server_error" : "network_error" };
  }
  return { status: "server_error" };
}

function focusResult() {
  const heading = resultArea.querySelector("h3");
  if (heading) {
    heading.tabIndex = -1;
    heading.focus();
  }
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = "Texte copié.";
  } catch {
    status.textContent = "La copie automatique est indisponible. Tu peux sélectionner le texte pour le copier.";
  }
}

function favoriteButton(result) {
  const matches = (favorite) => favorite?.kind === "personal" && favorite.french === result.prayer;
  const read = () => {
    const saved = JSON.parse(localStorage.getItem(favoritesKey) || "[]");
    return Array.isArray(saved) ? saved : [];
  };
  const button = action("Ajouter aux favoris", () => {
    try {
      const current = read();
      const exists = current.some(matches);
      const updated = exists ? current.filter((entry) => !matches(entry)) : [...current, {
        id: crypto.randomUUID(), kind: "personal", title: result.title, french: result.prayer
      }];
      localStorage.setItem(favoritesKey, JSON.stringify(updated));
      sync();
    } catch {
      status.textContent = "Impossible de modifier tes favoris sur cet appareil.";
    }
  });
  function sync() {
    try {
      const saved = read().some(matches);
      button.textContent = saved ? "Retirer des favoris" : "Ajouter aux favoris";
      button.setAttribute("aria-pressed", String(saved));
    } catch {
      button.disabled = true;
    }
  }
  sync();
  return button;
}

function renderSources(related, library, heading = "Invocations de la bibliothèque") {
  const section = el("section", "", "personal-sources");
  section.append(el("h3", heading));
  const labels = new Map((library?.categories || []).map(({ id, label }) => [id, label]));
  for (const dua of related) {
    const card = el("article", "", "personal-card");
    card.append(el("p", sourceKind(dua), "related-dua-type"));
    card.append(el("h4", dua.title || "Invocation"));
    card.append(el("p", "Arabe"));
    const arabic = el("p", dua.arabic);
    arabic.lang = "ar";
    arabic.dir = "rtl";
    card.append(arabic);
    if (dua.transliteration) {
      card.append(el("p", "Phonétique"), el("p", dua.transliteration));
    }
    if (dua.french) {
      card.append(el("p", "Français"), el("p", dua.french));
    }
    for (const text of [dua.source, dua.referenceDetails,
      dua.authenticity, dua.categories.map((id) => labels.get(id)).filter(Boolean).join(" · ")]) {
      if (text) card.append(el("p", text));
    }
    const detailUrl = window.getGeneratedDuaUrl(dua.id);
    card.append(link("Explorer cette invocation", detailUrl));
    section.append(card);
  }
  return section;
}

function render(response, library, message, categories, focus = true) {
  const duas = library?.duas || [];
  const keywordMatches = rankDuas(duas, message, categories).map(({ id }) => id);
  const relatedIds = response.status === "ok"
    ? [...new Set([...keywordMatches.slice(0, 1), ...(response.related || []), ...keywordMatches])].slice(0, 3)
    : [...new Set([...(response.related || []), ...keywordMatches])].slice(0, 3);
  const fallbackDuas = response.status === "fallback" && Array.isArray(response.related_duas)
    ? response.related_duas
    : [];
  const related = relatedIds.map((id) => duas.find((dua) => dua.id === id) || fallbackDuas.find((dua) => dua.id === id))
    .filter((dua) => dua && sourceKind(dua));

  const card = el("article", "", "personal-card");
  const controls = el("div", "", "personal-actions");
  if (response.status === "ok") {
    const empathy = el("p", response.empathy, "personal-card");
    resultArea.append(empathy);
    card.append(el("h3", response.title), el("p", PERSONAL_LABEL, "loading-message"), el("p", response.prayer, "favorite-personal-text"));
    const personalText = `${response.title}\n\n${response.prayer}\n\n${PERSONAL_LABEL}`;
    controls.append(action("Copier", () => copy(personalText)));
    if (navigator.share) controls.append(action("Partager", async () => {
      try {
        await navigator.share({ title: response.title, text: `${response.prayer}\n\n${PERSONAL_LABEL}` });
      } catch (error) {
        if (error.name !== "AbortError") status.textContent = "Le partage est indisponible. Tu peux copier l’invocation.";
      }
    }));
    controls.append(favoriteButton(response));
    const listen = speechButton(`${response.title}. ${response.prayer}`);
    if (listen) controls.append(listen);
    if (related.length) {
      const full = related.map((dua) => [sourceKind(dua), dua.title, dua.arabic, dua.transliteration, dua.french, dua.source, dua.referenceDetails].filter(Boolean).join("\n"));
      controls.append(action("Copier l’ensemble", () => copy([personalText, ...full].join("\n\n"))));
    }
  } else {
    const unclear = response.status === "unclear";
    const limited = response.status === "limited";
    const fallback = response.status === "fallback";
    const searching = response.status === "searching";
    let heading = "La génération personnalisée est indisponible";
    let message = "Tu peux réessayer ou utiliser le générateur par catégories.";
    if (unclear) {
      heading = "Quelques mots de plus ?";
      message = "Tu peux dire en quelques mots ce que tu ressens ou ce que tu aimerais demander à Allah.";
    } else if (searching) {
      heading = "Des invocations pour t’accompagner";
      message = "Je prépare une douaa personnalisée en arrière-plan. En attendant, voici les invocations de la bibliothèque qui correspondent à ton message.";
    } else if (fallback) {
      heading = "Des invocations pour t’accompagner";
      message = related.length
        ? "La personnalisation est momentanément indisponible. Voici des invocations de la bibliothèque qui correspondent à ton message."
        : "La personnalisation est momentanément indisponible. Tu peux explorer la bibliothèque ou utiliser le générateur par catégories.";
    } else if (limited) {
      heading = "La génération est temporairement limitée";
      message = "Trop de demandes ont été envoyées. Réessaie dans une minute; les invocations pertinentes restent disponibles ci-dessous.";
    } else if (response.status === "timeout") {
      heading = "La génération a pris trop de temps";
      message = "La requête a expiré. Les invocations pertinentes restent disponibles ci-dessous; tu peux réessayer.";
    } else if (response.status === "network_error") {
      heading = "Connexion au service impossible";
      message = "Vérifie ta connexion puis réessaie. Les invocations pertinentes restent disponibles ci-dessous.";
    } else if (response.status === "request_error") {
      heading = "La requête n’a pas pu être traitée";
      message = "Réessaie dans un instant. Les invocations pertinentes restent disponibles ci-dessous.";
    } else if (response.status === "server_error") {
      heading = "Le service IA a rencontré une erreur";
      message = "Les invocations pertinentes restent disponibles ci-dessous. Tu peux réessayer dans un instant.";
    }
    card.append(el("h3", heading), el("p", message));
  }
  if (response.status === "fallback" && related.length) {
    const listen = speechButton(related.map(({ title, french }) => `${title}. ${french}`).join(". "));
    if (listen) controls.append(listen);
  }
  if (response.status !== "unclear" && response.status !== "fallback" && response.status !== "searching") {
    controls.append(action(response.status === "ok" ? "Générer une autre douaa" : "Réessayer", () => {
      if (busy) return;
      if (response.status === "ok") variation = Math.min(variation + 1, 10000);
      form.requestSubmit();
    }));
  }
  controls.append(action("Modifier mon message", () => input.focus()));
  if (response.status !== "ok" && response.status !== "fallback" && response.status !== "searching") controls.append(link("Utiliser le générateur par catégories", "#douaa-par-categories"));
  card.append(controls);
  resultArea.append(card);
  const visibleSources = response.status === "searching" ? related.slice(0, 1) : [];
  const additionalSources = response.status === "searching" ? related.slice(1) : related;
  if (visibleSources.length) resultArea.append(renderSources(visibleSources, library, "Une invocation adaptée"));
  if (additionalSources.length) {
    const sourceToggle = action("Voir plus de douaas", () => {
      const expanded = sourceToggle.getAttribute("aria-expanded") !== "true";
      sourceToggle.setAttribute("aria-expanded", String(expanded));
      sourceToggle.textContent = expanded ? "Masquer les douaas" : "Voir plus de douaas";
      sourceContainer.hidden = !expanded;
    });
    sourceToggle.classList.add("personal-more-duas-toggle");
    sourceToggle.setAttribute("aria-expanded", "false");
    sourceToggle.setAttribute("aria-controls", "personal-more-duas-content");
    const sourceContainer = el("div", "", "personal-more-duas");
    sourceContainer.id = "personal-more-duas-content";
    sourceContainer.hidden = true;
    sourceContainer.append(renderSources(additionalSources, library,
      visibleSources.length ? "Autres invocations de la bibliothèque" : "Invocations de la bibliothèque"));
    resultArea.append(sourceToggle, sourceContainer);
  }
  resultArea.hidden = false;
  if (focus) focusResult();
}

input.addEventListener("input", formChanged);
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const message = input.value.trim();
  if (!message) {
    status.textContent = "Écris quelques mots pour commencer.";
    input.focus();
    return;
  }
  if (detectsCrisis(message)) {
    status.textContent = "";
    crisis.hidden = false;
    crisis.focus();
    return;
  }

  busy = true;
  updateForm();
  submit.textContent = "Génération en cours…";
  resultArea.hidden = true;
  resultArea.replaceChildren();
  crisis.hidden = true;
  status.textContent = "";
  showProgress("Recherche des invocations pertinentes…");
  progressTimer = setTimeout(() => {
    progressMessage.textContent = "La génération prend plus de temps que prévu; les invocations affichées restent consultables.";
  }, 10000);
  const requestRevision = revision;
  const categories = [...selectedThemes];

  try {
    const generation = requestDuaa(message, categories);
    const library = await window.loadDuaDatabase().catch(() => null);
    if (requestRevision !== revision) return;
    const matchedIds = rankDuas(library?.duas || [], message, categories).slice(0, 3).map(({ id }) => id);
    if (matchedIds.length) {
      progressMessage.textContent = "Rédaction de ta douaa personnalisée…";
      render({ status: "searching", related: matchedIds }, library, message, categories, false);
    } else {
      progressMessage.textContent = "Rédaction de ta douaa personnalisée…";
    }
    const response = await generation;
    if (requestRevision !== revision) return;
    hideProgress();
    if (response.status === "crisis") {
      status.textContent = "";
      crisis.hidden = false;
      crisis.focus();
      return;
    }
    status.textContent = "";
    render(response, library, message, categories);
  } finally {
    hideProgress();
    busy = false;
    submit.textContent = "Générer ma douaa";
    updateForm();
  }
});

updateForm();
