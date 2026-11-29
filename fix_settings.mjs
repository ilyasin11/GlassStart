const fs = require('fs');
const allLines = fs.readFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', 'utf8').split('\n');

// Find where to insert the missing function (before 'const list = section.querySelector')
let insertIdx = -1;
for (let i = 0; i < allLines.length; i++) {
  if (allLines[i].includes('const list = section.querySelector') && allLines[i].includes('aiProvidersList')) {
    insertIdx = i;
    console.log('Insert before line:', i+1);
    break;
  }
}

const missingFunction = `  function renderAiProvidersEditor() {
    const section = document.createElement('section');
    section.className = 'settings-section';
    const heading = document.createElement('h3');
    heading.className = 'settings-title';
    heading.textContent = 'Сервисы ИИ-поиска';
    section.append(heading);

    const hint = document.createElement('p');
    hint.className = 'settings-hint muted';
    hint.textContent = 'Настройте список сервисов для виджета «ИИ-поиск». Порядок здесь определяет порядок вкладок. Сервисы с {query} в адресе отправляют запрос, без {query} — только открывают чат.';
    section.append(hint);

    const list = document.createElement('div');
    list.className = 'ai-providers-list';
    list.id = 'aiProvidersList';

    const providers = store.state.settings.ai.providers;

    const renderList = () => {
      list.innerHTML = '';
      providers.forEach((p, idx) => {
        const isDefault = ['perplexity', 'chatgpt', 'deepseek', 'qwen'].includes(p.id);
        const row = document.createElement('div');
        row.className = 'ai-provider-row';
        row.dataset.id = p.id;
        row.innerHTML = \`
          <div class="ai-provider-logo" aria-hidden="true"></div>
          <div class="ai-provider-info">
            <strong class="ai-provider-title">\${p.title}</strong>
            <span class="muted ai-provider-url">\${p.url}</span>
          </div>
          <div class="ai-provider-controls">
            <label class="check-row" style="margin:0;">
              <input type="checkbox" \${p.enabled ? 'checked' : ''} data-action="toggle" data-idx="\${idx}" aria-label="Показывать в виджете">
              <span>В виджете</span>
            </label>
            <button class="mini-btn" data-action="up" data-idx="\${idx}" title="Выше" \${idx === 0 ? 'disabled' : ''}>↑</button>
            <button class="mini-btn" data-action="down" data-idx="\${idx}" title="Ниже" \${idx === providers.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="mini-btn" data-action="edit" data-idx="\${idx}" title="Изменить">✎</button>
            \${!isDefault ? '<button class="mini-btn btn-danger" data-action="delete" data-idx="\${idx}" title="Удалить">🗑</button>' : ''}
            \${isDefault ? '<button class="mini-btn btn-ghost" data-action="reset" data-idx="\${idx}" title="Вернуть исходные настройки">↺</button>' : ''}
          </div>
        \`;
        const logoEl = row.querySelector('.ai-provider-logo');
        if (p.logo) {
          logoEl.innerHTML = '<img src="\${p.logo}" alt="" width="20" height="20" style="border-radius:3px;">';
        } else {
          const initial = p.title.trim().charAt(0).toUpperCase();
          logoEl.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="20" height="20" rx="4" fill="currentColor" opacity="0.15"/><text x="50%" y="55%" dominant-baseline="central" text-anchor="middle" font-size="12" font-weight="600" fill="currentColor">\${initial}</text></svg>';
        }
        list.append(row);
      });

      if (!providers.length) {
        list.innerHTML = '<p class="muted" style="padding:8px;">Список пуст. Добавьте сервис кнопкой ниже.</p>';
      }
    };

    renderList();

    list.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const idx = parseInt(btn.dataset.idx, 10);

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
        const defaults = [
          { id: 'perplexity', title: 'Perplexity', url: 'https://www.perplexity.ai/search?q={query}', enabled: true, logo: '' },
          { id: 'chatgpt', title: 'ChatGPT', url: 'https://chatgpt.com/?q={query}', enabled: true, logo: '' },
          { id: 'deepseek', title: 'DeepSeek', url: 'https://chat.deepseek.com/', enabled: true, logo: '' },
          { id: 'qwen', title: 'Qwen', url: 'https://chat.qwen.ai/', enabled: true, logo: '' },
        ];
        const def = defaults.find(d => d.id === providers[idx].id);
        if (def) {
          providers[idx] = { ...def, logo: providers[idx].logo };
          await save({ ai: { providers: structuredClone(providers) } });
          renderList();
        }
        return;
      }
      if (action === 'delete') {
        if (!confirm('Удалить сервис «' + providers[idx].title + '»?')) return;
        providers.splice(idx, 1);
        await save({ ai: { providers: structuredClone(providers) } });
        renderList();
        return;
      }
      if (action === 'edit') {
        openEditModal(idx);
      }
    });

    const addBtn = document.createElement('button');
    addBtn.className = 'btn btn-primary';
    addBtn.type = 'button';
    addBtn.textContent = '+ Добавить сервис';
    addBtn.style.marginTop = '8px';
    addBtn.addEventListener('click', () => openEditModal(null));

    section.append(list, addBtn);
    return section
  }`;

// Find where to insert - before 'const list = section.querySelector'
if (insertIdx >= 0) {
  const missingLines = missingFunction.split('\n');
  const newLines = [
    ...allLines.slice(0, insertIdx),
    ...missingFunction.split('\n'),
    ...allLines.slice(insertIdx)
  ];

  fs.writeFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', newLines.join('\n'), 'utf8');
  console.log('Inserted missing function, new line count:', newLines.length);
}