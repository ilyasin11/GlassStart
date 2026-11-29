import { store } from '../storage.js';
import { getWeatherCache, setWeatherCache } from '../storage.js';

const CACHE_TTL = 30 * 60 * 1000;

const WMO = {
  0: ['☀️', 'Ясно'], 1: ['🌤️', 'Преимущественно ясно'], 2: ['⛅', 'Переменная облачность'],
  3: ['☁️', 'Пасмурно'], 45: ['🌫️', 'Туман'], 48: ['🌫️', 'Изморозь'],
  51: ['🌦️', 'Слабая морось'], 53: ['🌦️', 'Морось'], 55: ['🌧️', 'Сильная морось'],
  56: ['🌧️', 'Ледяная морось'], 57: ['🌧️', 'Сильная ледяная морось'],
  61: ['🌧️', 'Небольшой дождь'], 63: ['🌧️', 'Дождь'], 65: ['🌧️', 'Сильный дождь'],
  66: ['🌧️', 'Ледяной дождь'], 67: ['🌧️', 'Сильный ледяной дождь'],
  71: ['🌨️', 'Небольшой снег'], 73: ['🌨️', 'Снег'], 75: ['❄️', 'Сильный снег'],
  77: ['🌨️', 'Снежные зёрна'], 80: ['🌦️', 'Небольшой ливень'],
  81: ['🌧️', 'Ливень'], 82: ['⛈️', 'Сильный ливень'],
  85: ['🌨️', 'Снегопад'], 86: ['❄️', 'Сильный снегопад'],
  95: ['⛈️', 'Гроза'], 96: ['⛈️', 'Гроза с градом'], 99: ['⛈️', 'Сильная гроза с градом'],
};

function describe(code) { return WMO[code] || ['🌡️', 'Погода']; }
function formatTemp(v) { const n = Math.round(Number(v)); return Number.isFinite(n) ? (n > 0 ? `+${n}°` : `${n}°`) : '—'; }
function formatWind(v) { const n = Number(v); return Number.isFinite(n) ? n.toFixed(1).replace('.0','') : '—'; }
function formatTime(ts) {
  try { return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(ts)); } catch { return ''; }
}
function weekday(d) { const dt = new Date(`${d}T12:00:00`); return Number.isNaN(dt.getTime()) ? '' : new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(dt); }
function greeting(h) { if (h < 5) return 'Доброй ночи'; if (h < 12) return 'Доброе утро'; if (h < 18) return 'Добрый день'; if (h < 23) return 'Добрый вечер'; return 'Доброй ночи'; }
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

async function fetchJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000), cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export function mount(root, ctx) {
  root.classList.add('clock-weather');
  root.innerHTML = `
    <div class="cw-time" data-time></div>
    <div class="cw-greet" data-greet></div>
    <div class="cw-date" data-date></div>
    <div class="cw-divider"></div>
    <div class="cw-weather" data-weather>
      <a class="cw-weather-link" data-weather-link href="#" target="_blank" rel="noopener noreferrer" title="Открыть погоду">
        <span class="cw-w-icon" data-wicon aria-hidden="true"></span>
        <div class="cw-w-temp-block">
          <div class="cw-w-temp" data-wtemp></div>
          <div class="cw-w-feels muted" data-wfeels></div>
        </div>
        <div class="cw-w-place">
          <div class="cw-w-city" data-wcity></div>
          <div class="cw-w-desc" data-wdesc></div>
        </div>
      </a>
      <button class="icon-btn cw-refresh" type="button" data-refresh aria-label="Обновить погоду" title="Обновить">↻</button>
    </div>
    <ul class="cw-forecast" data-forecast></ul>
    <div class="cw-foot">
      <span class="muted" data-wupdated></span>
    </div>
    <div class="error-box" data-error hidden></div>`;

  const timeEl = root.querySelector('[data-time]');
  const greetEl = root.querySelector('[data-greet]');
  const dateEl = root.querySelector('[data-date]');
  const wiconEl = root.querySelector('[data-wicon]');
  const wtempEl = root.querySelector('[data-wtemp]');
  const wfeelsEl = root.querySelector('[data-wfeels]');
  const wcityEl = root.querySelector('[data-wcity]');
  const wdescEl = root.querySelector('[data-wdesc]');
  const forecastEl = root.querySelector('[data-forecast]');
  const wupdatedEl = root.querySelector('[data-wupdated]');
  const weatherLink = root.querySelector('[data-weather-link]');
  const refreshBtn = root.querySelector('[data-refresh]');
  const errorEl = root.querySelector('[data-error]');

  function weatherUrl(city) {
    return `https://www.google.com/search?q=${encodeURIComponent(`погода ${city}`)}`;
  }

  function updateWeatherLink(city) {
    const place = String(city || store.state.settings.city || '').trim();
    if (!place) return;
    weatherLink.href = weatherUrl(place);
    weatherLink.title = `Открыть погоду: ${place}`;
  }

  let alive = true, reqSeq = 0, lastCity = store.state.settings.city, lastFailed = false;

  function showError(msg) { errorEl.textContent = msg; errorEl.hidden = false; }
  function hideError() { errorEl.hidden = true; errorEl.textContent = ''; }

  function renderClock() {
    const s = store.state.settings;
    const now = new Date();
    const tf = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', ...(s.showSeconds ? { second: '2-digit' } : {}), hourCycle: s.clock24 ? 'h23' : 'h12' });
    timeEl.textContent = tf.format(now);
    greetEl.textContent = greeting(now.getHours());
    dateEl.textContent = cap(new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(now));
  }

  function renderWeather(cache, warn = '') {
    const cur = cache.current || {};
    const daily = cache.daily || {};
    const [emoji, desc] = describe(cur.weather_code);
    const place = cache.place?.name || cache.city;
    const country = cache.place?.country ? `, ${cache.place.country}` : '';
    updateWeatherLink(place);

    wiconEl.textContent = emoji;
    wtempEl.textContent = formatTemp(cur.temperature_2m);
    wfeelsEl.textContent = `Ощущается как ${formatTemp(cur.apparent_temperature)}`;
    wcityEl.textContent = place;
    wcityEl.title = `${place}${country}`;
    wdescEl.textContent = `${desc} · ветер ${formatWind(cur.wind_speed_10m)} м/с`;

    forecastEl.replaceChildren();
    (daily.time || []).slice(0, 3).forEach((day, i) => {
      const li = document.createElement('li');
      li.className = 'cw-f-day';
      const d = document.createElement('span'); d.className = 'f-day'; d.textContent = i === 0 ? 'сегодня' : weekday(day);
      const ic = document.createElement('span'); ic.className = 'f-icon'; ic.setAttribute('aria-hidden','true'); ic.textContent = describe(daily.weather_code?.[i])[0];
      const t = document.createElement('span'); t.className = 'f-temp';
      const mx = document.createElement('b'); mx.textContent = formatTemp(daily.temperature_2m_max?.[i]);
      const mn = document.createElement('span'); mn.className = 'muted'; mn.textContent = ` / ${formatTemp(daily.temperature_2m_min?.[i])}`;
      t.append(mx, mn);
      li.append(d, ic, t);
      forecastEl.append(li);
    });

    wupdatedEl.textContent = warn || `Обновлено ${formatTime(cache.fetchedAt)} · кэш 30 мин`;
    if (warn) wupdatedEl.style.color = 'var(--danger)'; else wupdatedEl.style.color = '';
  }

  function renderWeatherError(msg, canRetry) {
    hideError();
    updateWeatherLink(store.state.settings.city);
    forecastEl.replaceChildren();
    wiconEl.textContent = '⚠️'; wtempEl.textContent = '—'; wfeelsEl.textContent = ''; wcityEl.textContent = ''; wdescEl.textContent = '';
    const li = document.createElement('li'); li.className = 'error-box'; li.style.margin = '0'; li.style.padding = '8px 10px';
    li.textContent = msg; forecastEl.append(li);
    if (canRetry) {
      const btn = document.createElement('button'); btn.className = 'btn'; btn.type = 'button'; btn.textContent = 'Повторить';
      btn.style.marginTop = '6px'; btn.style.fontSize = '11px'; btn.style.padding = '4px 8px';
      btn.addEventListener('click', () => load(true)); li.append(btn);
    }
    wupdatedEl.textContent = 'Ошибка загрузки'; wupdatedEl.style.color = 'var(--danger)';
  }

  function setLoading() { refreshBtn.disabled = true; refreshBtn.textContent = '…'; }

  async function load(force = false) {
    const city = store.state.settings.city; lastCity = city; const seq = ++reqSeq;
    let cache = await getWeatherCache();
    if (!alive || seq !== reqSeq) return;
    if (!force && cache && cache.city === city && Date.now() - cache.fetchedAt < CACHE_TTL) { renderWeather(cache); return; }
    setLoading();
    try {
      const geo = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=ru&format=json`);
      if (!alive || seq !== reqSeq) return;
      const place = geo.results?.[0];
      if (!place) throw new Error(`Город «${city}» не найден`);
      const params = new URLSearchParams({ latitude: String(place.latitude), longitude: String(place.longitude), current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m', daily: 'weather_code,temperature_2m_max,temperature_2m_min', timezone: 'auto', forecast_days: '3', wind_speed_unit: 'ms' });
      const data = await fetchJson(`https://api.open-meteo.com/v1/forecast?${params}`);
      if (!alive || seq !== reqSeq) return;
      cache = { city, place: { name: place.name, country: place.country || '', latitude: place.latitude, longitude: place.longitude }, current: data.current, daily: data.daily, fetchedAt: Date.now() };
      await setWeatherCache(cache);
      if (!alive || seq !== reqSeq) return;
      lastFailed = false; renderWeather(cache);
    } catch (e) {
      if (!alive || seq !== reqSeq) return; lastFailed = true;
      if (!navigator.onLine) renderWeatherError('Нет подключения к интернету', true);
      else if (cache && cache.city === city) renderWeather(cache, `Не удалось обновить: ${e.message}. Данные от ${formatTime(cache.fetchedAt)}`);
      else renderWeatherError(`Не удалось загрузить погоду: ${e.message}`, true);
    } finally { if (alive) { refreshBtn.disabled = false; refreshBtn.textContent = '↻'; } }
  }

  refreshBtn.addEventListener('click', () => load(true));
  window.addEventListener('online', () => { if (lastFailed) load(true); });

  const unsub = store.subscribe((reason, detail) => {
    if (reason === 'sync-adopt' || reason === 'import') { load(true); return; }
    if (detail.source !== 'settings') return;
    if (store.state.settings.city !== lastCity) { lastCity = store.state.settings.city; load(true); }
    else renderClock();
  });

  renderClock(); updateWeatherLink(store.state.settings.city); load(false);
  const tick = setInterval(renderClock, 1000);
  return () => { alive = false; reqSeq++; clearInterval(tick); window.removeEventListener('online', () => {}); unsub(); };
}