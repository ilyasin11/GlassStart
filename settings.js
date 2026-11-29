import {
  buildProviderUrl,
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
  links: 'Быстрые ссылки',
  notes: 'Заметки',
  tasks: 'Задачи',
  ai: 'ИИ-поиск',
};

const COLUMN_NAMES = { left: 'Слева', center: 'Центр', right: 'Справа' };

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
  toggle.addEventListener('click', () => { input.type = input.type === 'password' ? 'text' : 'password'; });
  row.append(input, toggle);
  return row;
}

function makeRange(labelText, value, min, max, step, unit, onInput, onChange) {
  const field = document.createElement('div');
  field.className = 'field';
  const head = document.createElement('div');
  head.className = 'field-head';
  const label = document.createElement('span');
  label.className = 'field-label';
  label.textContent = labelText;
  const out = document.createElement('output');
  out.textContent = `${value}${unit}`;
  head.append(label, out);

  const range = document.createElement('input');
  range.type = 'range';
  range.className = 'range';
  range.min = String(min);
  range.max = String(max);
  range.step = String(step);
  range.value = String(value);
  range.setAttribute('aria-label', labelText);
  range.addEventListener('input', () => {
    out.textContent = `${range.value}${unit}`;
    onInput(Number(range.value));
  });
  range.addEventListener('change', () => onChange(Number(range.value)));

  field.append(head, range);
  return field;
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
      if (!WIDGET_NAMES[id]) return;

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
      name.textContent = WIDGET_NAMES[id];
      label.append(checkbox, track, name);

      const column = document.createElement('select');
      column.className = 'select col-select';
      column.setAttribute('aria-label', `Колонка для «${WIDGET_NAMES[id]}»`);
      for (const [value, text] of Object.entries(COLUMN_NAMES)) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = text;
        column.append(option);
      }
      column.value = settings.columns[id] || 'center';
      column.addEventListener('change', () => save({ columns: { [id]: column.value } }));

      const buttons = document.createElement('div');
      buttons.className = 'order-buttons';
      const up = document.createElement('button');
      up.className = 'mini-btn';
      up.type = 'button';
      up.textContent = '↑';
      up.title = 'Выше';
      up.setAttribute('aria-label', `Переместить «${WIDGET_NAMES[id]}» выше`);
      const down = document.createElement('button');
      down.className = 'mini-btn';
      down.type = 'button';
      down.textContent = '↓';
      down.title = 'Ниже';
      down.setAttribute('aria-label', `Переместить «${WIDGET_NAMES[id]}» ниже`);
      buttons.append(up, down);

      item.append(grip, label, column, buttons);

      checkbox.addEventListener('change', () => save({ widgets: { [id]: checkbox.checked } }));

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

    wrap.append(makeRange('Скругление', settings.radius, 4, 16, 1, ' px', (value) => {
      document.documentElement.style.setProperty('--radius', `${value}px`);
    }, (value) => save({ radius: value })));

    wrap.append(makeRange('Плотность панелей', settings.panelOpacity, 20, 90, 1, '%', (value) => {
      document.documentElement.style.setProperty('--panel-alpha', String(value / 100));
    }, (value) => save({ panelOpacity: value })));

    wrap.append(makeRange('Размытие панелей', settings.panelBlur, 0, 40, 1, ' px', (value) => {
      document.documentElement.style.setProperty('--panel-blur', `${value}px`);
    }, (value) => save({ panelBlur: value })));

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

    const bgLabel = document.createElement('div');
    bgLabel.className = 'field-label';
    bgLabel.textContent = 'Фон страницы';

    const radioRow = document.createElement('div');
    radioRow.className = 'radio-row';
    const bgTypes = [
      ['gradient', 'Градиент'],
      ['solid', 'Цвет'],
      ['image', 'Картинка / GIF'],
      ['video', 'Видео'],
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
    solid.addEventListener('input', () => { document.documentElement.style.setProperty('--bg-solid', solid.value); });
    solid.addEventListener('change', () => save({ background: { color: solid.value } }));
    solidField.append(solidLabel, solid);

    const fileField = document.createElement('div');
    fileField.className = 'field';
    const fileLabel = document.createElement('span');
    fileLabel.className = 'field-label';
    fileLabel.textContent = 'Файл фона (IndexedDB)';

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'bg-thumb-wrap';

    const pickLabel = document.createElement('label');
    pickLabel.className = 'btn file-btn';
    pickLabel.textContent = 'Загрузить…';
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*,video/mp4,video/webm,video/ogg';
    fileInput.setAttribute('aria-label', 'Загрузить картинку, GIF или видео фона');
    pickLabel.append(fileInput);

    const removeBg = document.createElement('button');
    removeBg.className = 'btn btn-ghost';
    removeBg.type = 'button';
    removeBg.textContent = 'Убрать';
    removeBg.hidden = !['image', 'video'].includes(settings.background.type) || !settings.background.imageName;

    thumbWrap.append(pickLabel, removeBg);
    fileField.append(fileLabel, thumbWrap);

    const wantsPreview = ['image', 'video'].includes(settings.background.type) && settings.background.imageName;
    if (wantsPreview) {
      loadBackgroundImage()
        .then((blob) => {
          if (!blob || !thumbWrap.isConnected) return;
          if (thumbUrl) URL.revokeObjectURL(thumbUrl);
          thumbUrl = URL.createObjectURL(blob);
          const isVideo = String(blob.type || '').startsWith('video/');
          const preview = document.createElement(isVideo ? 'video' : 'img');
          preview.className = 'bg-thumb';
          preview.src = thumbUrl;
          if (isVideo) {
            preview.muted = true;
            preview.loop = true;
            preview.autoplay = true;
            preview.playsInline = true;
            preview.play().catch(() => {});
          } else {
            preview.alt = 'Текущий фон';
          }
          thumbWrap.prepend(preview);
        })
        .catch(() => { /* превью не критично */ });
    }

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const isVideo = file.type.startsWith('video/');
      const isImage = file.type.startsWith('image/');
      if (!isVideo && !isImage) { ctx.toast('Выберите картинку, GIF или видео'); return; }
      const limit = isVideo ? 60 * 1024 * 1024 : 12 * 1024 * 1024;
      if (file.size > limit) {
        ctx.toast(isVideo ? 'Видео больше 60 МБ — выберите файл поменьше' : 'Картинка больше 12 МБ — выберите файл поменьше');
        return;
      }
      try {
        await saveBackgroundImage(file);
        await store.updateSettings(
          { background: { type: isVideo ? 'video' : 'image', imageName: file.name } },
          { source: 'settings' },
        );
        ctx.refreshBackground();
        ctx.toast(isVideo ? 'Видео-фон установлен' : 'Фон установлен');
        rerender();
      } catch (error) { ctx.toast(`Не удалось сохранить фон: ${error.message}`); }
    });

    removeBg.addEventListener('click', async () => {
      try {
        await deleteBackgroundImage();
        await store.updateSettings({ background: { type: 'gradient', imageName: '' } }, { source: 'settings' });
        ctx.refreshBackground();
        ctx.toast('Фон убран');
        rerender();
      } catch (error) { ctx.toast(`Не удалось убрать фон: ${error.message}`); }
    });

    const bgHint = document.createElement('p');
    bgHint.className = 'settings-hint muted';
    bgHint.textContent = 'Картинка, GIF или видео не покидают браузер: файл хранится в IndexedDB профиля.';

    const bgWrap = document.createElement('div');
    bgWrap.className = 'settings-grid';
    bgWrap.append(bgLabel, radioRow, solidField, fileField, bgHint);

    function updateBgVisibility() {
      solidField.hidden = !radios.find((radio) => radio.value === 'solid')?.checked;
      fileField.hidden = !['image', 'video'].includes(settings.background.type);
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

    const warning = document.createElement('div');
    warning.className = 'warning';
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '⚠';
    const warningText = document.createElement('span');
    warningText.textContent =
      'Ключи API хранятся локально в chrome.storage.local в открытом виде. Любой с доступом к профилю их увидит. Ключи не попадают в экспорт/синхронизацию и уходят только на api.openai.com / api.perplexity.ai.';
    warning.append(icon, warningText);
    wrap.append(warning);

    wrap.append(
      makeField('Ключ OpenAI', makeSecretField(settings.ai.openaiKey, 'sk-…', (value) => save({ ai: { openaiKey: value } }))),
      makeField('Модель OpenAI', makeTextInput(settings.ai.openaiModel, 'gpt-5-mini', (value) => save({ ai: { openaiModel: value || 'gpt-5-mini' } }), { maxLength: 80, ariaLabel: 'Модель OpenAI' })),
      makeField('Ключ Perplexity', makeSecretField(settings.ai.perplexityKey, 'pplx-…', (value) => save({ ai: { perplexityKey: value } }))),
      makeField('Модель Perplexity', makeTextInput(settings.ai.perplexityModel, 'sonar', (value) => save({ ai: { perplexityModel: value || 'sonar' } }), { maxLength: 80, ariaLabel: 'Модель Perplexity' })),
    );

    const hint = document.createElement('p');
    hint.className = 'settings-hint muted';
    hint.textContent = 'Модели можно менять: актуальный список в доках OpenAI и Perplexity. Perplexity использует /chat/completions.';
    wrap.append(hint);

    wrap.append(renderAiProvidersEditor());

    return wrap;
  }

  function renderAiProvidersEditor() {
    const section = document.createElement('section');
    section.className = 'settings-section';
    const heading = document.createElement('h3');
    heading.className = 'settings-title';
    heading.textContent = 'Сервисы ИИ-поиска';
    section.append(heading);

    const hint = document.createElement('p');
    hint.className = 'settings-hint muted';
    hint.textContent = 'Порядок здесь определяет порядок вкладок. Сервисы с {query} отправляют запрос, без {query} — просто открывают чат.';
    section.append(hint);

    const list = document.createElement('div');
    list.className = 'ai-providers-list';
    list.id = 'aiProvidersList';

    const providers = store.state.settings.ai.providers;
    const defaults = [
      { id: 'perplexity', title: 'Perplexity', url: 'https://www.perplexity.ai/search?q={query}', enabled: true, logo: '' },
      { id: 'chatgpt', title: 'ChatGPT', url: 'https://chatgpt.com/?q={query}', enabled: true, logo: '' },
      { id: 'deepseek', title: 'DeepSeek', url: 'https://chat.deepseek.com/', enabled: true, logo: '' },
      { id: 'qwen', title: 'Qwen', url: 'https://chat.qwen.ai/', enabled: true, logo: '' },
    ];

    const renderList = () => {
      list.innerHTML = '';
      providers.forEach((p, idx) => {
        const isDefault = defaults.some((item) => item.id === p.id);
        const row = document.createElement('div');
        row.className = 'ai-provider-row';
        row.dataset.id = p.id;
        row.innerHTML = `
          <div class="ai-provider-logo" aria-hidden="true"></div>
          <div class="ai-provider-info">
            <strong class="ai-provider-title"></strong>
            <span class="muted ai-provider-url"></span>
          </div>
          <div class="ai-provider-controls">
            <label class="check-row" style="margin:0;">
              <input type="checkbox" ${p.enabled ? 'checked' : ''} data-action="toggle" data-idx="${idx}" aria-label="Показывать в виджете">
              <span>В виджете</span>
            </label>
            <button class="mini-btn" data-action="up" data-idx="${idx}" title="Выше" ${idx === 0 ? 'disabled' : ''}>↑</button>
            <button class="mini-btn" data-action="down" data-idx="${idx}" title="Ниже" ${idx === providers.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="mini-btn" data-action="edit" data-idx="${idx}" title="Изменить">✎</button>
            ${!isDefault ? `<button class="mini-btn btn-danger" data-action="delete" data-idx="${idx}" title="Удалить">🗑</button>` : ''}
            ${isDefault ? `<button class="mini-btn btn-ghost" data-action="reset" data-idx="${idx}" title="Вернуть исходные настройки">↺</button>` : ''}
          </div>
        `;
        row.querySelector('.ai-provider-title').textContent = p.title;
        row.querySelector('.ai-provider-url').textContent = p.url;
        const logoEl = row.querySelector('.ai-provider-logo');
        if (p.logo) {
          const img = document.createElement('img');
          img.src = p.logo;
          img.alt = '';
          img.width = 20;
          img.height = 20;
          img.style.borderRadius = '3px';
          logoEl.append(img);
        } else {
          logoEl.innerHTML = `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="20" height="20" rx="4" fill="currentColor" opacity="0.15"/><text x="50%" y="55%" dominant-baseline="central" text-anchor="middle" font-size="12" font-weight="600" fill="currentColor">${p.title.trim().charAt(0).toUpperCase()}</text></svg>`;
        }
        list.append(row);
      });

      if (!providers.length) {
        const empty = document.createElement('p');
        empty.className = 'muted';
        empty.style.padding = '8px';
        empty.textContent = 'Список пуст. Добавьте сервис кнопкой ниже.';
        list.append(empty);
      }
    };

    renderList();

    list.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const idx = Number.parseInt(btn.dataset.idx, 10);

      if (action === 'toggle') {
        providers[idx].enabled = btn.checked;
        await save({ ai: { providers: structuredClone(providers) } });
        renderList();
        return;
      }
      if (action === 'up' && idx > 0) {
        [providers[idx - 1], providers[idx]] = [providers[idx], providers[idx - 1]];
        await save({ ai: { providers: structuredClone(providers) } });
        renderList();
        return;
      }
      if (action === 'down' && idx < providers.length - 1) {
        [providers[idx], providers[idx + 1]] = [providers[idx + 1], providers[idx]];
        await save({ ai: { providers: structuredClone(providers) } });
        renderList();
        return;
      }
      if (action === 'reset') {
        const def = defaults.find((item) => item.id === providers[idx].id);
        if (def) {
          providers[idx] = { ...def, logo: providers[idx].logo };
          await save({ ai: { providers: structuredClone(providers) } });
          renderList();
        }
        return;
      }
      if (action === 'delete') {
        const ok = await ctx.confirm(`Удалить сервис «${providers[idx].title}»?`, {
          title: 'Удалить сервис',
          okText: 'Удалить',
          danger: true,
        });
        if (!ok) return;
        providers.splice(idx, 1);
        await save({ ai: { providers: structuredClone(providers) } });
        renderList();
        return;
      }
      if (action === 'edit') openEditModal(idx);
    });

    const addBtn = document.createElement('button');
    addBtn.className = 'btn btn-primary';
    addBtn.type = 'button';
    addBtn.textContent = '+ Добавить сервис';
    addBtn.style.marginTop = '8px';
    addBtn.addEventListener('click', () => openEditModal(null));

    section.append(list, addBtn);
    return section;

    function openEditModal(editIdx = null) {
      const isNew = editIdx === null;
      const p = editIdx !== null ? providers[editIdx] : null;
      const isDefault = Boolean(p && defaults.some((item) => item.id === p.id));

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.innerHTML = `
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
          <header class="modal-head">
            <h3 id="modalTitle">${isNew ? 'Добавить сервис' : isDefault ? 'Изменить сервис' : 'Редактировать сервис'}</h3>
            <button class="icon-btn" type="button" data-close aria-label="Закрыть">×</button>
          </header>
          <form class="modal-body" id="providerForm">
            <div class="field">
              <label class="field-label">ID (только для нового)</label>
              <input class="input" type="text" name="id" maxlength="63" placeholder="my-service" ${isNew ? '' : 'disabled'} aria-label="ID сервиса">
              <p class="settings-hint muted" style="margin-top:4px;">Только латиница, цифры, дефис. Нельзя изменить после создания.</p>
            </div>
            <div class="field">
              <label class="field-label">Название</label>
              <input class="input" type="text" name="title" maxlength="40" placeholder="Название" required aria-label="Название">
            </div>
            <div class="field">
              <label class="field-label">HTTPS-адрес чата</label>
              <input class="input" type="url" name="url" maxlength="2000" placeholder="https://example.com/search?q={query}" required aria-label="Адрес">
              <p class="settings-hint muted" style="margin-top:4px;">Используйте <code>{query}</code> для подстановки запроса. Без шаблона — просто откроет сайт.</p>
            </div>
            <div class="field">
              <label class="field-label">Логотип (PNG/JPEG/WebP, до 2 МБ)</label>
              <div class="logo-preview-wrap">
                <div class="logo-preview" aria-hidden="true"></div>
                <label class="btn file-btn" style="margin-top:4px;">Выбрать файл…<input type="file" name="logo" accept="image/png,image/jpeg,image/webp" style="display:none;"></label>
                <button class="btn btn-ghost mini-btn" type="button" name="removeLogo" hidden style="margin-top:4px;">Удалить логотип</button>
              </div>
            </div>
            <div class="field">
              <label class="check-row" style="margin:0;">
                <input type="checkbox" name="enabled" checked>
                <span>Показывать в виджете</span>
              </label>
            </div>
            <div class="error-box" style="display:none;"></div>
          </form>
          <footer class="modal-foot">
            <button class="btn btn-ghost" type="button" data-cancel>Отмена</button>
            <button class="btn btn-primary" type="submit" form="providerForm">${isNew ? 'Добавить' : 'Сохранить'}</button>
          </footer>
        </div>`;

      const form = modal.querySelector('form');
      const idInput = modal.querySelector('input[name="id"]');
      const titleInput = modal.querySelector('input[name="title"]');
      const urlInput = modal.querySelector('input[name="url"]');
      const enabledInput = modal.querySelector('input[name="enabled"]');
      const logoInput = modal.querySelector('input[name="logo"]');
      const logoPreview = modal.querySelector('.logo-preview');
      const removeLogoBtn = modal.querySelector('button[name="removeLogo"]');
      const errorBox = modal.querySelector('.error-box');

      idInput.value = p?.id || '';
      titleInput.value = p?.title || '';
      urlInput.value = p?.url || '';
      enabledInput.checked = p ? p.enabled : true;

      let logoData = p?.logo || '';

      function showError(msg) { errorBox.textContent = msg; errorBox.style.display = 'block'; }
      function hideError() { errorBox.textContent = ''; errorBox.style.display = 'none'; }

      function updateLogoPreview() {
        logoPreview.replaceChildren();
        if (logoData) {
          const img = document.createElement('img');
          img.src = logoData;
          img.alt = '';
          img.style.maxWidth = '96px';
          img.style.maxHeight = '96px';
          img.style.borderRadius = '4px';
          img.style.border = '1px solid var(--line)';
          logoPreview.append(img);
          removeLogoBtn.hidden = false;
        } else {
          const initial = (titleInput.value || p?.title || '?').trim().charAt(0).toUpperCase() || '?';
          logoPreview.innerHTML = `<svg width="40" height="40" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="40" height="40" rx="6" fill="currentColor" opacity="0.15"/><text x="50%" y="55%" dominant-baseline="central" text-anchor="middle" font-size="18" font-weight="600" fill="currentColor">${initial}</text></svg>`;
          removeLogoBtn.hidden = true;
        }
      }

      logoInput.addEventListener('change', () => {
        const file = logoInput.files?.[0];
        if (!file) return;
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
          ctx.toast('Поддерживаются PNG, JPEG, WebP');
          logoInput.value = '';
          return;
        }
        if (file.size > 2 * 1024 * 1024) {
          ctx.toast('Файл больше 2 МБ');
          logoInput.value = '';
          return;
        }
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            const img = new Image();
            await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = reader.result; });
            const canvas = document.createElement('canvas');
            const max = 96;
            let w = img.width;
            let h = img.height;
            if (w > max || h > max) {
              const scale = Math.min(max / w, max / h);
              w = Math.round(w * scale);
              h = Math.round(h * scale);
            }
            canvas.width = w;
            canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            const dataUrl = canvas.toDataURL('image/png');
            if (dataUrl.length > 32 * 1024) { ctx.toast('Результат больше 32 КБ'); return; }
            logoData = dataUrl;
            updateLogoPreview();
          } catch { ctx.toast('Не удалось обработать изображение'); }
        };
        reader.readAsDataURL(file);
      });

      removeLogoBtn.addEventListener('click', () => {
        logoData = '';
        logoInput.value = '';
        updateLogoPreview();
      });

      function validateUrl(url) {
        try {
          const u = new URL(url);
          if (u.protocol !== 'https:') return 'Только HTTPS';
          if (u.username || u.password) return 'Нельзя указывать логин/пароль';
          if (url.includes('\\')) return 'Недопустимый символ \\';
          const marker = '{query}';
          if (u.hostname.includes(marker) || u.port.includes(marker)) return '{query} нельзя в хосте или порте';
          if (!buildProviderUrl(url, 'test')) return 'Некорректный шаблон или небезопасный адрес';
          return '';
        } catch { return 'Некорректный URL'; }
      }

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        hideError();

        const id = isNew ? idInput.value.trim().toLowerCase() : p.id;
        const title = titleInput.value.trim();
        const url = urlInput.value.trim();
        const enabled = enabledInput.checked;

        if (isNew) {
          if (!id) return showError('Укажите ID');
          if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) return showError('ID: только латиница, цифры, дефис, до 64 символов');
          if (providers.some((item) => item.id === id)) return showError('Такой ID уже существует');
        }
        if (!title) return showError('Укажите название');
        if (!url) return showError('Укажите адрес');
        const urlError = validateUrl(url);
        if (urlError) return showError(urlError);

        if (isNew) providers.push({ id, title, url, enabled, logo: logoData });
        else Object.assign(p, { title, url, enabled, logo: logoData });

        await save({ ai: { providers: structuredClone(providers) } });
        closeModal();
        renderList();
      });

      modal.querySelector('[data-close]').addEventListener('click', closeModal);
      modal.querySelector('[data-cancel]').addEventListener('click', closeModal);
      modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });

      document.body.append(modal);
      requestAnimationFrame(() => modal.classList.add('is-open'));
      updateLogoPreview();
      titleInput.focus();

      function closeModal() {
        modal.classList.remove('is-open');
        setTimeout(() => modal.remove(), 200);
      }
    }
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
        try { syncOriginPattern(url); } catch (error) { status.textContent = error.message; status.className = 'status-line is-error'; return; }
        if (enabled.checked) {
          try { const granted = await requestSyncPermission(url); if (!granted) throw new Error('Разрешение на доступ к этому хосту не выдано'); } catch (error) { status.textContent = error.message; status.className = 'status-line is-error'; return; }
        }
        if (await save({ sync: { url } })) {
          status.textContent = 'URL сохранён';
          status.className = 'status-line is-ok';
          if (enabled.checked) runSync();
        }
      },
      { maxLength: 2000, inputmode: 'url', ariaLabel: 'URL синхронизации' },
    );

    const tokenInput = makeSecretField(settings.sync.token, 'Токен или Basic …', (value) => save({ sync: { token: value } }));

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
      if (!enabled.checked) { await save({ sync: { enabled: false } }); status.textContent = 'Синхронизация выключена'; status.className = 'status-line'; return; }
      const url = urlInput.value.trim();
      if (!url) { enabled.checked = false; status.textContent = 'Сначала укажите HTTPS-URL'; status.className = 'status-line is-error'; return; }
      try { syncOriginPattern(url); } catch (error) { enabled.checked = false; status.textContent = error.message; status.className = 'status-line is-error'; return; }
      try { const granted = await requestSyncPermission(url); if (!granted) throw new Error('Разрешение на доступ к этому хосту не выдано'); } catch (error) { enabled.checked = false; status.textContent = error.message; status.className = 'status-line is-error'; return; }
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

    wrap.append(enabledLabel, makeField('URL (HTTPS)', urlInput), makeField('Токен для заголовка Authorization', tokenInput), buttons, status);

    const hint = document.createElement('p');
    hint.className = 'settings-hint muted';
    hint.textContent = 'Синхронизируется один JSON-документ через GET и PUT. Конфликты решаются по updatedAt: побеждает более новая версия целиком. Ключи API и сам токен не синхронизируются.';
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
      try { await downloadBackup(); ctx.toast('Резервная копия скачана'); rerender(); }
      catch (error) { ctx.toast(`Не удалось экспортировать: ${error.message}`); }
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
      const ok = await ctx.confirm('Импорт заменит заметки, задачи, ссылки и настройки данными из файла. Продолжить?', {
        title: 'Импорт резервной копии',
        okText: 'Импортировать',
      });
      if (!ok) { importInput.value = ''; return; }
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
    note.textContent = 'В JSON входят заметки, задачи, ссылки, история ИИ и настройки. Ключи API и токен синхронизации намеренно не экспортируются.';
    wrap.append(note);

    return wrap;
  }

  function renderAbout() {
    const wrap = document.createElement('div');
    wrap.className = 'settings-grid';
    const text = document.createElement('p');
    text.className = 'settings-hint muted';
    text.textContent = 'Glass Start 1.3.0. Все данные хранятся локально, сетевые запросы — только к Open-Meteo, выбранному вами ИИ и странице погоды по клику.';
    wrap.append(text);
    return wrap;
  }

  function render() {
    if (thumbUrl) { URL.revokeObjectURL(thumbUrl); thumbUrl = null; }
    body.replaceChildren(
      makeSection('Панели', 'Включайте нужные панели, выбирайте колонку и меняйте порядок. Изменения сразу применяются на странице.', renderWidgets()),
      makeSection('Внешний вид', 'Матовые полупрозрачные панели: плотность, размытие, скругление, акценты и фон.', renderAppearance()),
      makeSection('ИИ', 'Веб-режим работает без ключей. API включается вручную для OpenAI/Perplexity.', renderAi()),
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
      setTimeout(() => { if (!isOpen()) return; closeBtn.focus(); if (document.activeElement !== closeBtn) drawer.focus(); }, 40);
    });
  }

  function close() {
    if (!document.body.classList.contains('settings-open')) return;
    document.body.classList.remove('settings-open');
    drawer.setAttribute('aria-hidden', 'true');
    scrim.classList.remove('is-visible');
    closeTimer = setTimeout(() => { scrim.hidden = true; }, 230);
    if (lastFocus instanceof HTMLElement && lastFocus.isConnected) lastFocus.focus();
    else document.getElementById('openSettings')?.focus();
  }

  function isOpen() { return document.body.classList.contains('settings-open'); }

  closeBtn.addEventListener('click', close);
  scrim.addEventListener('click', close);

  document.addEventListener('keydown', (event) => {
    if (!isOpen()) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    if (event.key !== 'Tab') return;
    const focusables = [...drawer.querySelectorAll('button, input, select, textarea, a[href]')]
      .filter((el) => !el.disabled && !el.hidden && el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });

  return { open, close };
}
