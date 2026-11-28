import { getWeatherCache, setWeatherCache, store } from '../storage.js';

const CACHE_TTL = 30 * 60 * 1000;

const WMO = {
  0: ['☀️', 'Ясно'],
  1: ['🌤️', 'Преимущественно ясно'],
  2: ['⛅', 'Переменная облачность'],
  3: ['☁️', 'Пасмурно'],
  45: ['🌫️', 'Туман'],
  48: ['🌫️', 'Изморозь'],
  51: ['🌦️', 'Слабая морось'],
  53: ['🌦️', 'Морось'],
  55: ['🌧️', 'Сильная морось'],
  56: ['🌧️', 'Ледяная морось'],
  57: ['🌧️', 'Сильная ледяная морось'],
  61: ['🌧️', 'Небольшой дождь'],
  63: ['🌧️', 'Дождь'],
  65: ['🌧️', 'Сильный дождь'],
  66: ['🌧️', 'Ледяной дождь'],
  67: ['🌧️', 'Сильный ледяной дождь'],
  71: ['🌨️', 'Небольшой снег'],
  73: ['🌨️', 'Снег'],
  75: ['❄️', 'Сильный снег'],
  77: ['🌨️', 'Снежные зёрна'],
  80: ['🌦️', 'Небольшой ливень'],
  81: ['🌧️', 'Ливень'],
  82: ['⛈️', 'Сильный ливень'],
  85: ['🌨️', 'Снегопад'],
  86: ['❄️', 'Сильный снегопад'],
  95: ['⛈️', 'Гроза'],
  96: ['⛈️', 'Гроза с градом'],
  99: ['⛈️', 'Сильная гроза с градом'],
};

function describe(code) {
  return WMO[code] || ['🌡️', 'Погода без описания'];
}

function formatTemp(value) {
  const rounded = Math.round(Number(value));
  if (!Number.isFinite(rounded)) return '—';
  return rounded > 0 ? `+${rounded}°` : `${rounded}°`;
}

function formatWind(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(1).replace('.0', '') : '—';
}

function formatTime(timestamp) {
  try {
    return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(
      new Date(timestamp),
    );
  } catch {
    return '';
  }
}

function weekday(dateString) {
  const date = new Date(`${dateString}T12:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(date);
}

async function fetchJson(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Сервис погоды ответил HTTP ${response.status}`);
  return response.json();
}

export function mount(root, ctx) {
  root.innerHTML = `
    <div class="card-head">
      <h2 class="card-title">Погода</h2>
      <button class="icon-btn" type="button" data-refresh aria-label="Обновить погоду" title="Обновить">↻</button>
    </div>
    <div class="weather" data-body>
      <p class="empty">Загрузка погоды…</p>
    </div>`;

  const body = root.querySelector('[data-body]');
  const refreshBtn = root.querySelector('[data-refresh]');
  let alive = true;
  let requestSeq = 0;
  let lastCity = store.state.settings.city;
  let lastFailed = false;

  function render(cache, warning = '') {
    const current = cache.current || {};
    const daily = cache.daily || {};
    const [emoji, description] = describe(current.weather_code);
    const place = cache.place?.name || cache.city;
    const country = cache.place?.country ? `, ${cache.place.country}` : '';

    body.innerHTML = `
      <div class="weather-main">
        <span class="weather-icon" aria-hidden="true"></span>
        <div class="weather-temp-block">
          <div class="weather-temp"></div>
          <div class="weather-feels muted"></div>
        </div>
        <div class="weather-place">
          <div class="weather-city"></div>
          <div class="weather-desc"></div>
        </div>
      </div>
      <ul class="forecast"></ul>
      <div class="weather-foot">
        <span class="muted" data-updated></span>
        <span class="muted">${description}</span>
      </div>`;

    body.querySelector('.weather-icon').textContent = emoji;
    body.querySelector('.weather-temp').textContent = formatTemp(current.temperature_2m);
    body.querySelector('.weather-feels').textContent =
      `Ощущается как ${formatTemp(current.apparent_temperature)}`;
    body.querySelector('.weather-city').textContent = place;
    body.querySelector('.weather-city').title = `${place}${country}`;
    body.querySelector('.weather-desc').textContent =
      `${description} · ветер ${formatWind(current.wind_speed_10m)} м/с`;

    const forecast = body.querySelector('.forecast');
    const days = Array.isArray(daily.time) ? daily.time.slice(0, 3) : [];
    days.forEach((day, index) => {
      const item = document.createElement('li');
      item.className = 'forecast-day';

      const dayEl = document.createElement('span');
      dayEl.className = 'f-day';
      dayEl.textContent = index === 0 ? 'сегодня' : weekday(day);

      const iconEl = document.createElement('span');
      iconEl.className = 'f-icon';
      iconEl.setAttribute('aria-hidden', 'true');
      iconEl.textContent = describe(daily.weather_code?.[index])[0];

      const tempEl = document.createElement('span');
      tempEl.className = 'f-temp';
      const max = document.createElement('b');
      max.textContent = formatTemp(daily.temperature_2m_max?.[index]);
      const min = document.createElement('span');
      min.className = 'muted';
      min.textContent = ` / ${formatTemp(daily.temperature_2m_min?.[index])}`;
      tempEl.append(max, min);

      item.append(dayEl, iconEl, tempEl);
      forecast.append(item);
    });

    const updated = body.querySelector('[data-updated]');
    updated.textContent = warning || `Обновлено в ${formatTime(cache.fetchedAt)} · кэш 30 мин`;
    if (warning) {
      updated.classList.remove('muted');
      updated.style.color = 'var(--danger)';
      updated.title = warning;
    }
  }

  function renderError(message, canRetry = true) {
    body.replaceChildren();
    const box = document.createElement('div');
    box.className = 'error-box';

    const text = document.createElement('p');
    text.style.margin = '0 0 8px';
    text.textContent = message;
    box.append(text);

    const actions = document.createElement('div');
    actions.className = 'row row-wrap';

    if (canRetry) {
      const retry = document.createElement('button');
      retry.className = 'btn';
      retry.type = 'button';
      retry.textContent = 'Повторить';
      retry.addEventListener('click', () => load(true));
      actions.append(retry);
    }

    const settingsBtn = document.createElement('button');
    settingsBtn.className = 'btn btn-ghost';
    settingsBtn.type = 'button';
    settingsBtn.textContent = 'Сменить город';
    settingsBtn.addEventListener('click', () => ctx.openSettings());
    actions.append(settingsBtn);

    box.append(actions);
    body.append(box);
  }

  function setLoading() {
    refreshBtn.disabled = true;
    refreshBtn.textContent = '…';
    body.replaceChildren();
    const loading = document.createElement('p');
    loading.className = 'empty';
    loading.textContent = 'Загрузка погоды…';
    body.append(loading);
  }

  async function load(force = false) {
    const city = store.state.settings.city;
    lastCity = city;
    const seq = ++requestSeq;

    let cache = await getWeatherCache();
    if (!alive || seq !== requestSeq) return;

    if (!force && cache && cache.city === city && Date.now() - cache.fetchedAt < CACHE_TTL) {
      render(cache);
      return;
    }

    setLoading();
    try {
      const geo = await fetchJson(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=ru&format=json`,
      );
      if (!alive || seq !== requestSeq) return;

      const place = geo.results?.[0];
      if (!place) throw new Error(`Город «${city}» не найден. Проверьте название в настройках.`);

      const params = new URLSearchParams({
        latitude: String(place.latitude),
        longitude: String(place.longitude),
        current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min',
        timezone: 'auto',
        forecast_days: '3',
        wind_speed_unit: 'ms',
      });
      const data = await fetchJson(`https://api.open-meteo.com/v1/forecast?${params}`);
      if (!alive || seq !== requestSeq) return;

      cache = {
        city,
        place: {
          name: place.name,
          country: place.country || '',
          latitude: place.latitude,
          longitude: place.longitude,
        },
        current: data.current,
        daily: data.daily,
        fetchedAt: Date.now(),
      };
      await setWeatherCache(cache);
      if (!alive || seq !== requestSeq) return;
      lastFailed = false;
      render(cache);
    } catch (error) {
      if (!alive || seq !== requestSeq) return;
      lastFailed = true;

      if (!navigator.onLine) {
        renderError('Нет подключения к интернету. Проверьте сеть и повторите попытку.');
      } else if (cache && cache.city === city) {
        render(cache, `Не удалось обновить: ${error.message}. Показаны данные от ${formatTime(cache.fetchedAt)}.`);
      } else {
        renderError(`Не удалось загрузить погоду: ${error.message}`);
      }
    } finally {
      if (alive) {
        refreshBtn.disabled = false;
        refreshBtn.textContent = '↻';
      }
    }
  }

  refreshBtn.addEventListener('click', () => load(true));

  const onOnline = () => {
    if (lastFailed) load(true);
  };
  window.addEventListener('online', onOnline);

  const unsubscribe = store.subscribe((reason, detail) => {
    if (reason === 'sync-adopt' || reason === 'import') {
      load(true);
      return;
    }
    if (detail.source !== 'settings') return;
    const city = store.state.settings.city;
    if (city !== lastCity) {
      lastCity = city;
      load(true);
    }
  });

  load(false);

  return () => {
    alive = false;
    requestSeq += 1;
    window.removeEventListener('online', onOnline);
    unsubscribe();
  };
}
