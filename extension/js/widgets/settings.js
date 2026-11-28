import {
  deleteBackgroundImage,
  downloadBackup,
  getLastSync,
  importBackup,
  loadBackgroundImage,
  requestSyncPermission,
  saveBackgroundImage,
  store,
  syncNow,
  syncOriginPattern,
} from '../storage.js';

const WIDGET_NAMES = {
  clock: 'Часы и погода',
  search: 'Поиск',
  weather: 'Погода (в часах)',
  links: 'Быстрые ссылки',
  notes: 'Заметки',
  tasks: 'Задачи',
  ai: 'ИИ-поиск',
};

function formatDate(iso) {
  if (!iso) return 'ещё не делался';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'неизвестно';
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function hexToRgb(hex) {
  const value = hex.replace('#', '');
  const num = Number.parseInt(value, 16);
  if (!Number.isFinite(num)) return '143, 180, 255';
  return `${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}`;
}

function makeSection(title, hint, ...children) {
  const section = document.createElement('section');
  section.className = 'settings-section';
  const heading = document.createElement('h3');
  heading.className = 'settings-title';
  heading.textContent = title;
  section.append(heading);
  if (hint) {
    const paragraph = document.createElement('p');
    paragraph.className = 'settings-hint muted';
    paragraph.textContent = hint;
    section.append(paragraph);
  }
  section.append(...children);
  return section;
}

function makeField(labelText, control) {
  const label = document.createElement('label');
  label.className = 'field';
  const text = document.createElement('span');
  text.className = 'field-label';
  text.textContent = labelText;
  label.append(text, control);
  return label;
}

function makeCheckRow(labelText, checked, onChange) {
  const label = document.createElement('label');
  label.className = 'check-row';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  const text = document.createElement('span');
  text.textContent = labelText;
  label.append(input, text);
  input.addEventListener('change', () => onChange(input.checked));
  return label;
}

function makeTextInput(value, placeholder, onCommit, options = {}) {
  const input = document.createElement('input');
  input.className = 'input';
  input.type = options.type || 'text';
  input.value = value;
  input.placeholder = placeholder;
  input.maxLength = options.maxLength || 500;
  input.autocomplete = 'off';
  input.spellcheck = false;
  if (options.inputmode) input.inputMode = options.inputmode;
  if (options.ariaLabel) input.setAttribute('aria-label', options.ariaLabel);
  input.addEventListener('change', () => onCommit(input.value.trim()));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      input.blur();
    }
  });
  return input;
}

function makeSecretField(value, placeholder, onCommit) {
  const row = document.createElement('div');
  row.className = 'key-row';
  const input = makeTextInput(value, placeholder, onCommit, { type: 'password' });
  input.autocomplete = 'new-password';
  const toggle = document.createElement('button');
  toggle.className = 'icon-btn';
  toggle.type = 'button';
  toggle.textContent = '👁';
  toggle.title = 'Показать или скрыть ключ';
  toggle.setAttribute('aria-label', 'Показать или скрыть ключ');
  toggle.addEventListener('click', () => {
    input.type = input.type === 'password' ? 'text' : 'password';
  });
  row.append(input, toggle);
  return row;
}

function makeStatus() {
  const status = document.createElement('div');
  status.className = 'status-line';
  return status;
}

export function initSettings(ctx) {
  const drawer = document.getElementById('settingsDrawer');
  const body = document.getElementById('settingsBody');
  const scrim = document.getElementById('scrim');
  const closeBtn = document.getElementById('closeSettings');
  let lastFocus = null;
  let thumbUrl = null;
  let closeTimer = null;

  async function save(patch) {
    try {
      await store.updateSettings(patch, { source: 'settings' });
      return true;
    } catch (error) {
      ctx.toast(`Не удалось сохранить настройку: ${error.message}`);
      return false;
    }
  }

  function rerender() {
    const scroll = body.scrollTop;
    render();
    body.scrollTop = scroll;
  }

  function renderWidgets() {
    const settings = store.state.settings;
    const list = document.createElement('ul');
    list.className = 'order-list';
    let dragId = null;

    settings.order.forEach((id) => {
      const item = document.createElement('li');
      item.className = 'order-item';
      item.draggable = true;
      item.dataset.id = id;

      const grip = document.createElement('span');
      grip.className = 'order-grip';
      grip.textContent = '⠿';
      grip.setAttribute('aria-hidden', 'true');

      const label = document.createElement('label');
      label.className = 'switch';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = Boolean(settings.widgets[id]);
      const track = document.createElement('span');
      track.className = 'switch-track';
      track.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.className = 'order-name';
      name.textContent = WIDGET_NAMES[id] || id;
      label.append(checkbox, track, name);

      const buttons = document.createElement('div');
      buttons.className = 'order-buttons';
      const up = document.createElement('button');
      up.className = 'mini-btn';
      up.type = 'button';
      up.textContent = '↑';
      up.title = 'Выше';
      up.setAttribute('aria-label', `Переместить «${WIDGET_NAMES[id] || id}» выше`);
      const down = document.createElement('button');
      down.className = 'mini-btn';
      down.type = 'button';
      down.textContent = '↓';
      down.title = 'Ниже';
      down.setAttribute('aria-label', `Переместить «${WIDGET_NAMES[id] || id}» ниже`);
      buttons.append(up, down);

      item.append(grip, label, buttons);

      checkbox.addEventListener('change', async () => {
        await save({ widgets: { [id]: checkbox.checked } });
      });

      const move = async (delta) => {
        const order = [...store.state.settings.order];
        const index = order.indexOf(id);
        const target = index + delta;
        if (index < 0 || target < 0 || target >= order.length) return;
        [order[index], order[target]] = [order[target], order[index]];
        if (await save({ order })) rerender();
      };

      up.addEventListener('click', () => move(-1));
      down.addEventListener('click', () => move(1));

      item.addEventListener('dragstart', (event) => {
        dragId = id;
        item.classList.add('is-dragging');
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', id);
      });
      item.addEventListener('dragend', () => {
        dragId = null;
        item.classList.remove('is-dragging');
        list.querySelectorAll('.is-drop-target').forEach((el) => el.classList.remove('is-drop-target'));
      });
      item.addEventListener('dragover', (event) => {
        if (!dragId || dragId === id) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        list.querySelectorAll('.is-drop-target').forEach((el) => el.classList.remove('is-drop-target'));
        item.classList.add('is-drop-target');
      });
      item.addEventListener('drop', async (event) => {
        event.preventDefault();
        item.classList.remove('is-drop-target');
        if (!dragId || dragId === id) return;
        const order = [...store.state.settings.order];
        const from = order.indexOf(dragId);
        const to = order.indexOf(id);
        if (from < 0 || to < 0) return;
        const [moved] = order.splice(from, 1);
        order.splice(to, 0, moved);
        dragId = null;
        if (await save({ order })) rerender();
      });

      list.append(item);
    });

    return list;
  }

  function renderAppearance() {
    const settings = store.state.settings;
    const wrap = document.createElement('div');
    wrap.className = 'settings-grid';

    wrap.append(
      makeField(
        'Город для погоды',
        makeTextInput(settings.city, 'Например, Ярославль', (value) => {
          save({ city: value || 'Ярославль' });
        }, { maxLength: 80, ariaLabel: 'Город для погоды' }),
      ),
      makeCheckRow('24-часовой формат времени', settings.clock24, (checked) => save({ clock24: checked })),
      makeCheckRow('Показывать секунды', settings.showSeconds, (checked) => save({ showSeconds: checked })),
    );

    // Радиус
    const radiusField = document.createElement('div');
    radiusField.className = 'field';
    const radiusHead = document.createElement('div');
    radiusHead.className = 'field-head';
    const radiusLabel = document.createElement('span');
    radiusLabel.className = 'field-label';
    radiusLabel.textContent = 'Радиус скругления';
    const radiusOut = document.createElement('output');
    radiusOut.textContent = `${settings.radius} px`;
    radiusHead.append(radiusLabel, radiusOut);
    const radius = document.createElement('input');
    radius.type = 'range';
    radius.className = 'range';
    radius.min = '4';
    radius.max = '16';
    radius.step = '1';
    radius.value = String(settings.radius);
    radius.setAttribute('aria-label', 'Радиус скругления в пикселях');
    radius.addEventListener('input', () => {
      radiusOut.textContent = `${radius.value} px`;
      document.documentElement.style.setProperty('--radius', `${radius.value}px`);
    });
    radius.addEventListener('change', () => save({ radius: Number(radius.value) }));
    radiusField.append(radiusHead, radius);
    wrap.append(radiusField);

    // Прозрачность стекла
    const glassField = document.createElement('div');
    glassField.className = 'field';
    const glassHead = document.createElement('div');
    glassHead.className = 'field-head';
    const glassLabel = document.createElement('span');
    glassLabel.className = 'field-label';
    glassLabel.textContent = 'Плотность стекла';
    const glassOut = document.createElement('output');
    glassOut.textContent = `${settings.glassOpacity}%`;
    glassHead.append(glassLabel, glassOut);
    const glass = document.createElement('input');
    glass.type = 'range';
    glass.className = 'range';
    glass.min = '2';
    glass.max = '20';
    glass.step = '1';
    glass.value = String(settings.glassOpacity);
    glass.setAttribute('aria-label', 'Плотность стекла в процентах');
    glass.addEventListener('input', () => {
      glassOut.textContent = `${glass.value}%`;
      document.documentElement.style.setProperty('--glass-alpha', String(Number(glass.value) / 100));
    });
    glass.addEventListener('change', () => save({ glassOpacity: Number(glass.value) }));
    glassField.append(glassHead, glass);
    wrap.append(glassField);

    // Акценты
    const colors = document.createElement('div');
    colors.className = 'color-row';

    const makeColor = (label, value, key, cssVar, rgbVar) => {
      const field = document.createElement('div');
      field.className = 'field';
      const text = document.createElement('span');
      text.className = 'field-label';
      text.textContent = label;
      const input = document.createElement('input');
      input.type = 'color';
      input.className = 'color-input';
      input.value = value;
      input.setAttribute('aria-label', label);
      input.addEventListener('input', () => {
        document.documentElement.style.setProperty(cssVar, input.value);
        document.documentElement.style.setProperty(rgbVar, hexToRgb(input.value));
      });
      input.addEventListener('change', () => save({ [key]: input.value }));
      field.append(text, input);
      return field;
    };

    colors.append(
      makeColor('Акцент', settings.accent, 'accent', '--accent', '--accent-rgb'),
      makeColor('Второй акцент', settings.accent2, 'accent2', '--accent-2', '--accent-2-rgb'),
    );
    wrap.append(colors);

    const resetColors = document.createElement('button');
    resetColors.className = 'btn btn-ghost';
    resetColors.type = 'button';
    resetColors.textContent = 'Сбросить акценты';
    resetColors.addEventListener('click', async () => {
      if (await save({ accent: '#8fb4ff', accent2: '#ffa94d' })) rerender();
    });
    wrap.append(resetColors);

    // Фон
    const bgLabel = document.createElement('div');
    bgLabel.className = 'field-label';
    bgLabel.textContent = 'Фон страницы';

    const radioRow = document.createElement('div');
    radioRow.className = 'radio-row';
    const bgTypes = [
      ['gradient', 'Градиент'],
      ['solid', 'Сплошной цвет'],
      ['image', 'Своя картинка'],
    ];
    const radios = [];
    for (const [value, label] of bgTypes) {
      const radioLabel = document.createElement('label');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'bg-type';
      radio.value = value;
      radio.checked = settings.background.type === value;
      radios.push(radio);
      const span = document.createElement('span');
      span.textContent = label;
      radioLabel.append(radio, span);
      radio.addEventListener('change', async () => {
        if (!radio.checked) return;
        if (await save({ background: { type: value } })) rerender();
      });
      radioRow.append(radioLabel);
    }

    const solidField = document.createElement('div');
    solidField.className = 'field';
    const solidLabel = document.createElement('span');
    solidLabel.className = 'field-label';
    solidLabel.textContent = 'Цвет фона';
    const solid = document.createElement('input');
    solid.type = 'color';
    solid.className = 'color-input';
    solid.value = settings.background.color;
    solid.setAttribute('aria-label', 'Сплошной цвет фона');
    solid.addEventListener('input', () => {
      document.documentElement.style.setProperty('--bg-solid', solid.value);
    });
    solid.addEventListener('change', () => save({ background: { color: solid.value } }));
    solidField.append(solidLabel, solid);

    const imageField = document.createElement('div');
    imageField.className = 'field';
    const imageLabel = document.createElement('span');
    imageLabel.className = 'field-label';
    imageLabel.textContent = 'Картинка фона (хранится в IndexedDB)';

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'bg-thumb-wrap';
    const thumb = document.createElement('img');
    thumb.className = 'bg-thumb';
    thumb.alt = 'Текущий фон';
    thumb.hidden = true;

    const fileLabel = document.createElement('label');
    fileLabel.className = 'btn file-btn';
    fileLabel.textContent = 'Загрузить…';
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.setAttribute('aria-label', 'Загрузить картинку фона');
    fileLabel.append(fileInput);

    const removeBg = document.createElement('button');
    removeBg.className = 'btn btn-ghost';
    removeBg.type = 'button';
    removeBg.textContent = 'Убрать';
    removeBg.hidden = settings.background.type !== 'image';

    thumbWrap.append(thumb, fileLabel, removeBg);
    imageField.append(imageLabel, thumbWrap);

    if (settings.background.type === 'image' && settings.background.imageName) {
      loadBackgroundImage()
        .then((blob) => {
          if (!blob || !thumb.isConnected) return;
          if (thumbUrl) URL.revokeObjectURL(thumbUrl);
          thumbUrl = URL.createObjectURL(blob);
          thumb.src = thumbUrl;
          thumb.hidden = false;
        })
        .catch(() => {
          /* превью не критично */
        });
    }

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        ctx.toast('Выберите файл изображения');
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        ctx.toast('Картинка больше 10 МБ — выберите файл поменьше');
        return;
      }
      try {
        await saveBackgroundImage(file);
        await store.updateSettings(
          { background: { type: 'image', imageName: file.name } },
          { source: 'settings' },
        );
        ctx.refreshBackground();
        ctx.toast('Фон обновлён');
        rerender();
      } catch (error) {
        ctx.toast(`Не удалось сохранить фон: ${error.message}`);
      }
    });

    removeBg.addEventListener('click', async () => {
      try {
        await deleteBackgroundImage();
        await store.updateSettings(
          { background: { type: 'gradient', imageName: '' } },
          { source: 'settings' },
        );
        ctx.refreshBackground();
        ctx.toast('Фон убран');
        rerender();
      } catch (error) {
        ctx.toast(`Не удалось убрать фон: ${error.message}`);
      }
    });

    const bgHint = document.createElement('p');
    bgHint.className = 'settings-hint muted';
    bgHint.textContent = 'Картинка не покидает браузер: она сохраняется в IndexedDB профиля.';

    const bgWrap = document.createElement('div');
    bgWrap.className = 'settings-grid';
    bgWrap.append(bgLabel, radioRow, solidField, imageField, bgHint);

    function updateBgVisibility() {
      solidField.hidden = !radios.find((radio) => radio.value === 'solid')?.checked;
      imageField.hidden = !radios.find((radio) => radio.value === 'image')?.checked;
      removeBg.hidden = settings.background.type !== 'image' || !settings.background.imageName;
    }
    updateBgVisibility();

    wrap.append(bgWrap);
    return wrap;
  }

  function renderAi() {
    const settings = store.state.settings;
    const wrap = document.createElement('div');
    wrap.className = 'settings-grid';

    wrap.append(
      makeCheckRow('Включить режим API (OpenAI / Perplexity)', settings.ai.apiEnabled, (checked) =>
        save({ ai: { apiEnabled: checked } }),
      ),
    );

    // Leo (локальная модель) settings
    wrap.append(
      makeField(
        'Leo endpoint (Ollama / OpenAI-совместимый)',
        makeTextInput(settings.ai.leoEndpoint, 'http://localhost:11434/v1/chat/completions', (value) => {
          save({ ai: { leoEndpoint: value.trim() || 'http://localhost:11434/v1/chat/completions' } });
        }, { maxLength: 200, inputmode: 'url', ariaLabel: 'Leo endpoint' }),
      ),
      makeField(
        'Модель Leo',
        makeTextInput(settings.ai.leoModel, 'llama3.1:8b', (value) => {
          save({ ai: { leoModel: value.trim() || 'llama3.1:8b' } });
        }, { maxLength: 80, ariaLabel: 'Leo model' }),
      ),
    );

    const leoHint = document.createElement('p');
    leoHint.className = 'settings-hint muted';
    leoHint.textContent = 'Leo работает через локальный Ollama или любой OpenAI-совместимый endpoint. Если endpoint не задан — в виджете будет подсказка открыть Leo в боковой панели Brave.';
    wrap.append(leoHint);

    const warning = document.createElement('div');
    warning.className = 'warning';
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '⚠';
    const warningText = document.createElement('span');
    warningText.textContent =
      'Ключи API хранятся локально в chrome.storage.local в открытом виде. Любой с доступом к профилю их увидит. Ключи не в экспорт/синхронизацию и уходят только на api.openai.com / api.perplexity.ai.';
    warning.append(icon, warningText);
    wrap.append(warning);

    wrap.append(
      makeField(
        'Ключ OpenAI',
        makeSecretField(settings.ai.openaiKey, 'sk-…', (value) => save({ ai: { openaiKey: value } })),
      ),
      makeField(
        'Модель OpenAI',
        makeTextInput(settings.ai.openaiModel, 'gpt-5-mini', (value) => {
          save({ ai: { openaiModel: value || 'gpt-5-mini' } });
        }, { maxLength: 80, ariaLabel: 'Модель OpenAI' }),
      ),
      makeField(
        'Ключ Perplexity',
        makeSecretField(settings.ai.perplexityKey, 'pplx-…', (value) =>
          save({ ai: { perplexityKey: value } }),
        ),
      ),
      makeField(
        'Модель Perplexity',
        makeTextInput(settings.ai.perplexityModel, 'sonar', (value) => {
          save({ ai: { perplexityModel: value || 'sonar' } });
        }, { maxLength: 80, ariaLabel: 'Модель Perplexity' }),
      ),
    );

    const hint = document.createElement('p');
    hint.className = 'settings-hint muted';
    hint.textContent = 'Модели можно менять: актуальный список в доках OpenAI и Perplexity. Perplexity использует /chat/completions.';
    wrap.append(hint);

    return wrap;
  }

  function renderSync() {
    const settings = store.state.settings;
    const status = makeStatus();
    const last = getLastSync();
    if (last.at) {
      status.textContent = `${last.message} (${formatDate(last.at)})`;
      status.classList.add(last.ok ? 'is-ok' : 'is-error');
    } else {
      status.textContent = 'Синхронизация не выполнялась';
    }

    const wrap = document.createElement('div');
    wrap.className = 'settings-grid';

    const urlInput = makeTextInput(
      settings.sync.url,
      'https://example.com/glass-start.json',
      async () => {
        const url = urlInput.value.trim();
        if (!url) {
          await save({ sync: { url: '', enabled: false } });
          enabled.checked = false;
          status.textContent = 'URL очищен, синхронизация выключена';
          status.className = 'status-line';
          return;
        }
        try {
          syncOriginPattern(url);
        } catch (error) {
          status.textContent = error.message;
          status.className = 'status-line is-error';
          return;
        }
        if (enabled.checked) {
          try {
            const granted = await requestSyncPermission(url);
            if (!granted) throw new Error('Разрешение на доступ к этому хосту не выдано');
          } catch (error) {
            status.textContent = error.message;
            status.className = 'status-line is-error';
            return;
          }
        }
        if (await save({ sync: { url } })) {
          status.textContent = 'URL сохранён';
          status.className = 'status-line is-ok';
          if (enabled.checked) runSync();
        }
      },
      { maxLength: 2000, inputmode: 'url', ariaLabel: 'URL синхронизации' },
    );

    const tokenInput = makeSecretField(settings.sync.token, 'Токен или Basic …', (value) =>
      save({ sync: { token: value } }),
    );

    const enabled = document.createElement('input');
    enabled.type = 'checkbox';
    enabled.checked = settings.sync.enabled;
    const enabledLabel = document.createElement('label');
    enabledLabel.className = 'check-row';
    const enabledText = document.createElement('span');
    enabledText.textContent = 'Включить синхронизацию по HTTPS';
    enabledLabel.append(enabled, enabledText);

    async function runSync() {
      status.textContent = 'Синхронизация…';
      status.className = 'status-line';
      try {
        const result = await syncNow();
        status.textContent = result.message || 'Готово';
        status.classList.add('is-ok');
        window.dispatchEvent(new CustomEvent('glassstart:sync-status'));
      } catch (error) {
        status.textContent = error.message;
        status.classList.add('is-error');
      }
    }

    enabled.addEventListener('change', async () => {
      if (!enabled.checked) {
        await save({ sync: { enabled: false } });
        status.textContent = 'Синхронизация выключена';
        status.className = 'status-line';
        return;
      }

      const url = urlInput.value.trim();
      if (!url) {
        enabled.checked = false;
        status.textContent = 'Сначала укажите HTTPS-URL';
        status.className = 'status-line is-error';
        return;
      }
      try {
        syncOriginPattern(url);
      } catch (error) {
        enabled.checked = false;
        status.textContent = error.message;
        status.className = 'status-line is-error';
        return;
      }

      try {
        const granted = await requestSyncPermission(url);
        if (!granted) throw new Error('Разрешение на доступ к этому хосту не выдано');
      } catch (error) {
        enabled.checked = false;
        status.textContent = error.message;
        status.className = 'status-line is-error';
        return;
      }

      if (await save({ sync: { enabled: true, url } })) runSync();
    });

    const buttons = document.createElement('div');
    buttons.className = 'row row-wrap';
    const syncBtn = document.createElement('button');
    syncBtn.className = 'btn';
    syncBtn.type = 'button';
    syncBtn.textContent = 'Синхронизировать сейчас';
    syncBtn.addEventListener('click', runSync);
    buttons.append(syncBtn);

    wrap.append(
      enabledLabel,
      makeField('URL (HTTPS)', urlInput),
      makeField('Токен для заголовка Authorization', tokenInput),
      buttons,
      status,
    );

    const hint = document.createElement('p');
    hint.className = 'settings-hint muted';
    hint.textContent =
      'Синхронизируется один JSON-документ через GET и PUT. Конфликты решаются по updatedAt: побеждает более новая версия целиком. Ключи API и сам токен не синхронизируются. Разрешение на хост запрашивается отдельно и только для https://.';
    wrap.append(hint);

    return wrap;
  }

  function renderData() {
    const settings = store.state.settings;
    const wrap = document.createElement('div');
    wrap.className = 'settings-grid';

    const row = document.createElement('div');
    row.className = 'row row-wrap';

    const exportBtn = document.createElement('button');
    exportBtn.className = 'btn btn-primary';
    exportBtn.type = 'button';
    exportBtn.textContent = 'Экспорт JSON';
    exportBtn.addEventListener('click', async () => {
      try {
        await downloadBackup();
        ctx.toast('Резервная копия скачана');
        rerender();
      } catch (error) {
        ctx.toast(`Не удалось экспортировать: ${error.message}`);
      }
    });

    const importLabel = document.createElement('label');
    importLabel.className = 'btn file-btn';
    importLabel.textContent = 'Импорт JSON';
    const importInput = document.createElement('input');
    importInput.type = 'file';
    importInput.accept = 'application/json,.json';
    importInput.setAttribute('aria-label', 'Импортировать резервную копию JSON');
    importLabel.append(importInput);
    importInput.addEventListener('change', async () => {
      const file = importInput.files?.[0];
      if (!file) return;
      if (!confirm('Импорт заменит заметки, задачи, ссылки, проекты и настройки текущими данными из файла. Продолжить?')) {
        importInput.value = '';
        return;
      }
      try {
        await importBackup(file);
        ctx.toast('Данные импортированы, перезагружаю страницу…');
        setTimeout(() => window.location.reload(), 700);
      } catch (error) {
        ctx.toast(`Импорт не удался: ${error.message}`);
        importInput.value = '';
      }
    });

    row.append(exportBtn, importLabel);
    wrap.append(row);

    const backupInfo = document.createElement('p');
    backupInfo.className = 'settings-hint muted';
    backupInfo.textContent = `Последняя резервная копия: ${formatDate(settings.lastBackupAt)}. Напоминание появляется раз в 7 дней.`;
    wrap.append(backupInfo);

    const note = document.createElement('p');
    note.className = 'settings-hint muted';
    note.textContent =
      'В JSON входят заметки, задачи, ссылки, проекты, история ИИ и настройки. Ключи API и токен синхронизации намеренно не экспортируются.';
    wrap.append(note);

    return wrap;
  }

  function renderAbout() {
    const wrap = document.createElement('div');
    wrap.className = 'settings-grid';
    const text = document.createElement('p');
    text.className = 'settings-hint muted';
    text.textContent =
      'Glass Start 1.0.0. Расширение не меняет вкладки и адресную строку: для цветов браузера установите отдельную тему из папки theme. Все данные хранятся локально, сетевые запросы — только к Open-Meteo и выбранному вами API.';
    wrap.append(text);
    return wrap;
  }

  function render() {
    if (thumbUrl) {
      URL.revokeObjectURL(thumbUrl);
      thumbUrl = null;
    }
    body.replaceChildren(
      makeSection(
        'Виджеты',
        'Включайте нужные и меняйте порядок перетаскиванием или стрелками. Изменения сразу применяются на странице.',
        renderWidgets(),
      ),
      makeSection('Внешний вид', 'Радиус, стекло, акценты и фон. Всё применяется без перезагрузки.', renderAppearance()),
      makeSection('ИИ', 'Режим «Ссылка» работает без ключей. API включается вручную.', renderAi()),
      makeSection('Синхронизация', 'Необязательно. Только HTTPS, по умолчанию выключено.', renderSync()),
      makeSection('Данные', 'Экспорт, импорт и напоминание о бэкапе.', renderData()),
      makeSection('О расширении', '', renderAbout()),
    );
  }

  function open() {
    clearTimeout(closeTimer);
    lastFocus = document.activeElement;
    render();
    body.scrollTop = 0;
    scrim.hidden = false;
    document.body.classList.add('settings-open');
    drawer.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => {
      scrim.classList.add('is-visible');
      // visibility у шторки меняется с задержкой — фокус ставим после начала анимации
      setTimeout(() => {
        if (!isOpen()) return;
        closeBtn.focus();
        if (document.activeElement !== closeBtn) drawer.focus();
      }, 40);
    });
  }

  function close() {
    if (!document.body.classList.contains('settings-open')) return;
    document.body.classList.remove('settings-open');
    drawer.setAttribute('aria-hidden', 'true');
    scrim.classList.remove('is-visible');
    closeTimer = setTimeout(() => {
      scrim.hidden = true;
    }, 230);
    if (lastFocus instanceof HTMLElement && lastFocus.isConnected) {
      lastFocus.focus();
    } else {
      document.getElementById('openSettings')?.focus();
    }
  }

  function isOpen() {
    return document.body.classList.contains('settings-open');
  }

  closeBtn.addEventListener('click', close);
  scrim.addEventListener('click', close);

  document.addEventListener('keydown', (event) => {
    if (!isOpen()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
    if (event.key !== 'Tab') return;

    const focusables = [...drawer.querySelectorAll('button, input, select, textarea, a[href]')].filter(
      (el) => !el.disabled && !el.hidden && el.offsetParent !== null,
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  return { open, close, isOpen, refresh: () => { if (isOpen()) rerender(); } };
}
