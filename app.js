const CACHE_KEY = "schneetag.forecasts.v1";
const SAVED_KEY = "schneetag.saved.v1";
const CACHE_TTL = 30 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const state = {
  forecasts: new Map(),
  filter: "all",
  query: "",
  sort: "sun",
  saved: loadSaved(),
  loading: true
};

const elements = {
  grid: document.querySelector("#area-grid"),
  search: document.querySelector("#search-input"),
  sort: document.querySelector("#sort-select"),
  filters: document.querySelectorAll(".filter-button"),
  savedCount: document.querySelector("#saved-count"),
  updated: document.querySelector("#updated-label"),
  bestWindow: document.querySelector("#best-window"),
  heroFootnote: document.querySelector("#hero-footnote"),
  status: document.querySelector("#status-message"),
  refresh: document.querySelector("#refresh-button"),
  period: document.querySelector("#forecast-period")
};

function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]");
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
}

function saveSaved() {
  localStorage.setItem(SAVED_KEY, JSON.stringify([...state.saved]));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function formatDate(dateString, options = { weekday: "short", day: "numeric", month: "short" }) {
  return new Intl.DateTimeFormat("de-AT", options).format(new Date(`${dateString}T12:00:00`));
}

function formatSun(seconds) {
  if (!Number.isFinite(seconds)) return "–";
  const hours = seconds / 3600;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1).replace(".", ",")} h`;
}

function weatherLabel(code) {
  if (code === 0) return "Sonnig";
  if (code <= 2) return "Heiter";
  if (code === 3) return "Bewölkt";
  if (code <= 48) return "Nebel";
  if (code <= 57) return "Niesel";
  if (code <= 67) return "Regen";
  if (code <= 77) return "Schnee";
  if (code <= 82) return "Schauer";
  if (code <= 86) return "Schneeschauer";
  return "Gewitter";
}

function weatherSymbol(code) {
  if (code === 0) return "☀";
  if (code <= 2) return "⛅";
  if (code <= 48) return "☁";
  if (code <= 67) return "☂";
  if (code <= 77 || code <= 86) return "❄";
  return "⛈";
}

function dayData(area) {
  return state.forecasts.get(area.id)?.daily || [];
}

function bestDay(area) {
  return dayData(area).reduce((best, day) => {
    if (!best || (day.sunshine_duration || 0) > (best.sunshine_duration || 0)) return day;
    return best;
  }, null);
}

function sunnyDays(area) {
  return dayData(area).filter((day) => Number(day.sunshine_duration) >= 4 * 3600);
}

function render() {
  const areas = window.SKI_AREAS.filter((area) => {
    const queryMatch = `${area.name} ${area.region}`.toLocaleLowerCase("de").includes(state.query);
    if (!queryMatch) return false;
    if (state.filter === "saved" && !state.saved.has(area.id)) return false;
    if (state.filter === "sun" && !sunnyDays(area).length) return false;
    return true;
  });

  areas.sort((first, second) => {
    if (state.sort === "name") return first.name.localeCompare(second.name, "de");
    if (state.sort === "pistes") return second.pisteKm - first.pisteKm;
    return (bestDay(second)?.sunshine_duration || 0) - (bestDay(first)?.sunshine_duration || 0);
  });

  elements.savedCount.textContent = String(state.saved.size);
  elements.grid.innerHTML = areas.length ? areas.map(renderCard).join("") : renderEmpty();
  updateHero();
  updateStatus(areas.length);
}

function renderCard(area) {
  const forecast = dayData(area);
  const best = bestDay(area);
  const sunny = sunnyDays(area);
  const weather = state.forecasts.get(area.id);
  const isSaved = state.saved.has(area.id);
  const cards = forecast.slice(0, 4).map((day) => {
    const isSunny = Number(day.sunshine_duration) >= 4 * 3600;
    return `<div class="forecast-day ${isSunny ? "forecast-day-sunny" : ""}">
      <span class="forecast-date">${escapeHtml(formatDate(day.time, { weekday: "short", day: "numeric" }))}</span>
      <span class="forecast-icon" aria-label="${escapeHtml(weatherLabel(day.weather_code))}">${weatherSymbol(day.weather_code)}</span>
      <span class="forecast-temp">${Math.round(day.temperature_2m_max)}°</span>
      <span class="forecast-sun">☼ ${escapeHtml(formatSun(day.sunshine_duration))}</span>
    </div>`;
  }).join("");

  return `<article class="area-card">
    <div class="card-topline">
      <span class="area-region">${escapeHtml(area.region)}</span>
      <button class="save-button ${isSaved ? "is-saved" : ""}" type="button" data-save="${escapeHtml(area.id)}" aria-label="${isSaved ? "Aus Merkliste entfernen" : "Auf Merkliste setzen"}" aria-pressed="${isSaved}">${isSaved ? "♥" : "♡"}</button>
    </div>
    <h3>${escapeHtml(area.name)}</h3>
    <div class="area-summary">
      <div class="piste-stat"><strong>${area.pisteKm}</strong><span>km Pisten gesamt</span></div>
      <div class="best-stat">
        <span class="best-stat-label">${best && sunny.length ? `NÄCHSTER SONNENTAG · ${escapeHtml(formatDate(sunny[0].time, { weekday: "short", day: "numeric", month: "short" }))}` : "BESTER TAG IN 14 TAGEN"}</span>
        <strong>${best ? `☼ ${escapeHtml(formatSun(best.sunshine_duration))}` : "Wird geladen"}</strong>
      </div>
    </div>
    <div class="forecast-strip">${cards || `<div class="forecast-loading">${weather?.error ? "Vorhersage gerade nicht verfügbar" : "Vorhersage wird geladen …"}</div>`}</div>
    <div class="card-bottom">
      <span class="conditions">${weather?.error ? `<span class="condition-error">Wetter nicht verfügbar</span>` : best ? `${escapeHtml(weatherLabel(best.weather_code))} · max. ${Math.round(best.temperature_2m_max)}° · ${best.precipitation_probability_max ?? 0}% Niederschlag` : "Wettervorhersage lädt …"}</span>
      <a class="report-link" href="${escapeHtml(area.url)}" target="_blank" rel="noreferrer">Pistenbericht <span aria-hidden="true">↗</span></a>
    </div>
  </article>`;
}

function renderEmpty() {
  if (state.filter === "sun") {
    return `<div class="empty-state"><span class="empty-icon">☼</span><h3>Noch kein 4-Stunden-Sonnentag gefunden</h3><p>In der aktuellen Vorschau erreicht keines der gefilterten Gebiete vier Sonnenstunden.</p><button class="text-button" type="button" data-reset-filter>Alle Gebiete ansehen</button></div>`;
  }
  if (state.filter === "saved") {
    return `<div class="empty-state"><span class="empty-icon">♡</span><h3>Deine Merkliste ist noch leer</h3><p>Speichere Gebiete mit dem Herz, um sie später schnell zu vergleichen.</p></div>`;
  }
  return `<div class="empty-state"><h3>Kein Gebiet gefunden</h3><p>Versuche einen anderen Suchbegriff.</p></div>`;
}

function updateHero() {
  const candidates = window.SKI_AREAS.flatMap((area) => sunnyDays(area).map((day) => ({ area, day })));
  candidates.sort((a, b) => b.day.sunshine_duration - a.day.sunshine_duration);
  const top = candidates[0];
  if (top) {
    elements.bestWindow.innerHTML = `<span class="best-area">${escapeHtml(top.area.name)}</span><span class="best-date">${escapeHtml(formatDate(top.day.time, { weekday: "long", day: "numeric", month: "long" }))}</span><span class="best-hours"><strong>${escapeHtml(formatSun(top.day.sunshine_duration))}</strong> prognostizierte Sonne</span>`;
    elements.heroFootnote.textContent = `${sunnyDays(top.area).length} Tage mit mindestens 4 Sonnenstunden in der Vorschau`;
  } else if (state.loading) {
    elements.bestWindow.innerHTML = `<span class="skeleton skeleton-title"></span><span class="skeleton skeleton-line"></span>`;
    elements.heroFootnote.textContent = "Wir gleichen gerade die Vorhersagen ab …";
  } else {
    elements.bestWindow.innerHTML = `<span class="best-area">Kein sonniges Fenster gefunden</span><span class="best-date">Aktuell kein Tag mit 4+ Sonnenstunden</span>`;
    elements.heroFootnote.textContent = "Versuche es später erneut – Vorhersagen ändern sich laufend.";
  }
}

function updateStatus(visibleCount) {
  if (state.loading) {
    elements.updated.innerHTML = `<span class="live-dot"></span> Wetter wird geladen`;
    elements.status.hidden = true;
    return;
  }
  const goodCount = [...state.forecasts.values()].filter((item) => !item.error).length;
  elements.updated.innerHTML = `<span class="${goodCount ? "live-dot" : "status-dot-error"}"></span> ${goodCount ? `Aktualisiert ${new Intl.DateTimeFormat("de-AT", { hour: "2-digit", minute: "2-digit" }).format(new Date())}` : "Wetterdaten nicht verfügbar"}`;
  if (goodCount === 0) {
    elements.status.hidden = false;
    elements.status.textContent = "Die Wettervorhersage konnte nicht geladen werden. Bitte prüfe deine Internetverbindung und aktualisiere die Seite.";
  } else if (goodCount < window.SKI_AREAS.length) {
    elements.status.hidden = false;
    elements.status.textContent = `Vorhersage für ${goodCount} von ${window.SKI_AREAS.length} Gebieten verfügbar. Einzelne Orte konnten gerade nicht geladen werden.`;
  } else {
    elements.status.hidden = true;
  }
  if (visibleCount === 0) return;
}

function readCache() {
  try {
    const cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    if (Date.now() - cache.fetchedAt > CACHE_TTL) return false;
    state.forecasts = new Map(Object.entries(cache.forecasts || {}));
    return state.forecasts.size > 0;
  } catch {
    return false;
  }
}

function writeCache() {
  localStorage.setItem(CACHE_KEY, JSON.stringify({
    fetchedAt: Date.now(),
    forecasts: Object.fromEntries(state.forecasts)
  }));
}

async function fetchAreaForecast(area) {
  const params = new URLSearchParams({
    latitude: String(area.latitude),
    longitude: String(area.longitude),
    daily: "weather_code,temperature_2m_max,temperature_2m_min,sunshine_duration,precipitation_probability_max,snowfall_sum,wind_speed_10m_max",
    timezone: "Europe/Vienna",
    forecast_days: "14"
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!response.ok) throw new Error(`Wetterdienst antwortete mit ${response.status}`);
  const data = await response.json();
  const daily = data.daily.time.map((time, index) => ({
    time,
    weather_code: data.daily.weather_code[index],
    temperature_2m_max: data.daily.temperature_2m_max[index],
    temperature_2m_min: data.daily.temperature_2m_min[index],
    sunshine_duration: data.daily.sunshine_duration[index],
    precipitation_probability_max: data.daily.precipitation_probability_max[index],
    snowfall_sum: data.daily.snowfall_sum[index],
    wind_speed_10m_max: data.daily.wind_speed_10m_max[index]
  }));
  return { daily, fetchedAt: Date.now() };
}

async function loadForecasts(force = false) {
  if (!force && readCache()) {
    state.loading = false;
    render();
    return;
  }
  state.loading = true;
  elements.refresh.classList.add("is-loading");
  render();
  const results = await Promise.all(window.SKI_AREAS.map(async (area) => {
    try {
      return [area.id, await fetchAreaForecast(area)];
    } catch (error) {
      console.error(`Vorhersage für ${area.name} konnte nicht geladen werden:`, error);
      return [area.id, { error: true, message: error.message }];
    }
  }));
  state.forecasts = new Map(results);
  state.loading = false;
  writeCache();
  elements.refresh.classList.remove("is-loading");
  const firstForecast = [...state.forecasts.values()].find((item) => item.daily?.length);
  if (firstForecast) {
    const days = firstForecast.daily.length;
    elements.period.textContent = `${days}-Tage-Vorschau`;
  }
  render();
}

elements.search.addEventListener("input", (event) => {
  state.query = event.target.value.trim().toLocaleLowerCase("de");
  render();
});

elements.sort.addEventListener("change", (event) => {
  state.sort = event.target.value;
  render();
});

elements.filters.forEach((button) => button.addEventListener("click", () => {
  state.filter = button.dataset.filter;
  elements.filters.forEach((filterButton) => filterButton.classList.toggle("active", filterButton === button));
  render();
}));

elements.grid.addEventListener("click", (event) => {
  const saveButton = event.target.closest("[data-save]");
  if (saveButton) {
    const id = saveButton.dataset.save;
    if (state.saved.has(id)) state.saved.delete(id);
    else state.saved.add(id);
    saveSaved();
    render();
    return;
  }
  if (event.target.closest("[data-reset-filter]")) {
    state.filter = "all";
    elements.filters.forEach((button) => button.classList.toggle("active", button.dataset.filter === "all"));
    render();
  }
});

elements.refresh.addEventListener("click", () => loadForecasts(true));
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    elements.search.focus();
  }
});

render();
loadForecasts();
