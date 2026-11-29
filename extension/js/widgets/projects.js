import { store } from '../storage.js';
import { faviconUrl, hostOf, normalizeUrl } from '../utils.js';

export function mount(root, ctx) {
  root.innerHTML = `
    <div class="card-head">
      <h2 class="card-title">Проекты</h2>
      <button class="btn" type="button" data-add-group>+ Группа</button>
    </div>
    <form class="inline-form group-form" data-group-form hidden>
      <input class="input" data-group-name maxlength="80" placeholder="Название группы" aria-label="Название группы">
      <button class="btn btn-primary" type="submit" data-group-submit>Создать</button>
      <button class="btn btn-ghost" type="button" data-group-cancel>Отмена</button>
    </form>
    <div class="projects" data-projects></div>
    <div class="error-box" data-error hidden></div>`;

  const projectsEl = root.querySelector('[data-projects]');
  const groupForm = root.querySelector('[data-group-form]');
  const groupName = root.querySelector('[data-group-name]');
  const groupSubmit = root.querySelector('[data-group-submit]');
  const errorEl = root.querySelector('[data-error]');
  let editingGroupId = null;

  function showError(message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
  }

  function hideError() {
    errorEl.hidden = true;
    errorEl.textContent = '';
  }

  function openGroupForm(group = null) {
    hideError();
    editingGroupId = group?.id || null;
    groupName.value = group?.title || '';
    groupSubmit.textContent = group ? 'Сохранить' : 'Создать';
    groupForm.hidden = false;
    groupName.focus();
    groupName.select();
  }

  function closeGroupForm() {
    editingGroupId = null;
    groupForm.hidden = true;
    groupForm.reset();
  }

  function ensureOpen(article, toggle, group) {
    if (article.classList.contains('is-open')) return;
    article.classList.add('is-open');
    toggle.setAttribute('aria-expanded', 'true');
    store.update(
      (draft) => {
        const target = draft.projects.find((item) => item.id === group.id);
        if (target) target.collapsed = false;
      },
      { source: 'projects' },
    ).catch((error) => showError(`Не удалось сохранить состояние: ${error.message}`));
  }

  function render() {
    projectsEl.replaceChildren();
    const projects = store.state.projects;

    if (!projects.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Групп пока нет. Создайте первую кнопкой «+ Группа».';
      projectsEl.append(empty);
      return;
    }

    projects.forEach((group, index) => {
      const article = document.createElement('article');
      article.className = `project${group.collapsed ? '' : ' is-open'}`;
      article.dataset.id = group.id;

      const head = document.createElement('header');
      head.className = 'project-head';

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'project-toggle';
      toggle.setAttribute('aria-expanded', String(!group.collapsed));
      toggle.setAttribute('aria-controls', `project-body-${index}`);

      const chev = document.createElement('span');
      chev.className = 'chev';
      chev.setAttribute('aria-hidden', 'true');
      chev.textContent = '›';

      const name = document.createElement('span');
      name.className = 'project-name';
      name.textContent = group.title;

      const count = document.createElement('span');
      count.className = 'project-count';
      count.textContent = String(group.links.length);

      toggle.append(chev, name, count);

      const actions = document.createElement('div');
      actions.className = 'project-actions';

      const addLinkBtn = document.createElement('button');
      addLinkBtn.className = 'mini-btn';
      addLinkBtn.type = 'button';
      addLinkBtn.textContent = '+';
      addLinkBtn.title = 'Добавить ссылку';
      addLinkBtn.setAttribute('aria-label', `Добавить ссылку в группу ${group.title}`);

      const renameBtn = document.createElement('button');
      renameBtn.className = 'mini-btn';
      renameBtn.type = 'button';
      renameBtn.textContent = '✎';
      renameBtn.title = 'Переименовать группу';
      renameBtn.setAttribute('aria-label', `Переименовать группу ${group.title}`);

      const delBtn = document.createElement('button');
      delBtn.className = 'mini-btn';
      delBtn.type = 'button';
      delBtn.textContent = '✕';
      delBtn.title = 'Удалить группу';
      delBtn.setAttribute('aria-label', `Удалить группу ${group.title}`);

      actions.append(addLinkBtn, renameBtn, delBtn);
      head.append(toggle, actions);

      const body = document.createElement('div');
      body.className = 'project-body';
      body.id = `project-body-${index}`;

      const list = document.createElement('ul');
      list.className = 'project-links';

      if (!group.links.length) {
        const empty = document.createElement('li');
        empty.className = 'empty';
        empty.textContent = 'Ссылок пока нет';
        list.append(empty);
      }

      for (const link of group.links) {
        const item = document.createElement('li');
        item.className = 'project-link';

        const anchor = document.createElement('a');
        anchor.href = link.url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.title = link.url;

        const img = document.createElement('img');
        img.alt = '';
        img.width = 14;
        img.height = 14;
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';

        const fallback = document.createElement('span');
        fallback.className = 'link-fallback';
        fallback.hidden = true;
        fallback.textContent = (link.title || hostOf(link.url)).charAt(0).toUpperCase();

        const src = faviconUrl(link.url, 16);
        if (src) {
          img.src = src;
          img.addEventListener('error', () => {
            img.hidden = true;
            fallback.hidden = false;
          });
        } else {
          img.hidden = true;
          fallback.hidden = false;
        }

        const title = document.createElement('span');
        title.className = 'project-link-title';
        title.textContent = link.title;

        anchor.append(img, fallback, title);

        const editLinkBtn = document.createElement('button');
        editLinkBtn.className = 'mini-btn';
        editLinkBtn.type = 'button';
        editLinkBtn.textContent = '✎';
        editLinkBtn.title = 'Изменить ссылку';
        editLinkBtn.setAttribute('aria-label', `Изменить ссылку ${link.title}`);

        const delLinkBtn = document.createElement('button');
        delLinkBtn.className = 'mini-btn';
        delLinkBtn.type = 'button';
        delLinkBtn.textContent = '✕';
        delLinkBtn.title = 'Удалить ссылку';
        delLinkBtn.setAttribute('aria-label', `Удалить ссылку ${link.title}`);

        item.append(anchor, editLinkBtn, delLinkBtn);
        list.append(item);

        editLinkBtn.addEventListener('click', () => linkForm.open(link));
        delLinkBtn.addEventListener('click', async () => {
          hideError();
          try {
            await store.update(
              (draft) => {
                const target = draft.projects.find((entry) => entry.id === group.id);
                if (target) target.links = target.links.filter((entry) => entry.id !== link.id);
              },
              { source: 'projects' },
            );
            render();
            ctx.toast('Ссылка удалена');
          } catch (error) {
            showError(`Не удалось удалить ссылку: ${error.message}`);
          }
        });
      }

      // Форма добавления/редактирования ссылки внутри группы
      const linkFormEl = document.createElement('form');
      linkFormEl.className = 'inline-form project-link-form';
      linkFormEl.hidden = true;
      linkFormEl.innerHTML = `
        <input class="input" data-link-title maxlength="80" placeholder="Название" aria-label="Название ссылки">
        <input class="input" data-link-url maxlength="2048" placeholder="https://example.com" aria-label="Адрес ссылки" inputmode="url">
        <button class="btn btn-primary" type="submit" data-link-submit>Добавить</button>
        <button class="btn btn-ghost" type="button" data-link-cancel>Отмена</button>`;

      const linkTitle = linkFormEl.querySelector('[data-link-title]');
      const linkUrl = linkFormEl.querySelector('[data-link-url]');
      const linkSubmit = linkFormEl.querySelector('[data-link-submit]');
      let editingLinkId = null;

      const linkForm = {
        open(link = null) {
          hideError();
          editingLinkId = link?.id || null;
          linkTitle.value = link?.title || '';
          linkUrl.value = link?.url || '';
          linkSubmit.textContent = link ? 'Сохранить' : 'Добавить';
          linkFormEl.hidden = false;
          ensureOpen(article, toggle, group);
          linkTitle.focus();
          linkTitle.select();
        },
        close() {
          editingLinkId = null;
          linkFormEl.hidden = true;
          linkFormEl.reset();
        },
      };

      linkFormEl.addEventListener('submit', async (event) => {
        event.preventDefault();
        hideError();
        let url;
        try {
          url = normalizeUrl(linkUrl.value);
        } catch (error) {
          showError(error.message);
          linkUrl.focus();
          return;
        }

        const link = {
          id: editingLinkId || crypto.randomUUID(),
          title: linkTitle.value.trim() || hostOf(url),
          url,
        };
        const wasEditing = Boolean(editingLinkId);

        try {
          await store.update(
            (draft) => {
              const target = draft.projects.find((entry) => entry.id === group.id);
              if (!target) return;
              const linkIndex = target.links.findIndex((entry) => entry.id === link.id);
              if (linkIndex >= 0) target.links[linkIndex] = link;
              else target.links.push(link);
            },
            { source: 'projects' },
          );
          render();
          ctx.toast(wasEditing ? 'Ссылка обновлена' : 'Ссылка добавлена');
        } catch (error) {
          showError(`Не удалось сохранить ссылку: ${error.message}`);
        }
      });

      linkFormEl.querySelector('[data-link-cancel]').addEventListener('click', () => linkForm.close());
      linkFormEl.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          linkForm.close();
        }
      });

      body.append(list, linkFormEl);
      article.append(head, body);
      projectsEl.append(article);

      toggle.addEventListener('click', () => {
        const open = !article.classList.contains('is-open');
        article.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        store.update(
          (draft) => {
            const target = draft.projects.find((entry) => entry.id === group.id);
            if (target) target.collapsed = !open;
          },
          { source: 'projects' },
        ).catch((error) => showError(`Не удалось сохранить состояние: ${error.message}`));
      });

      addLinkBtn.addEventListener('click', () => linkForm.open());
      renameBtn.addEventListener('click', () => openGroupForm(group));
      delBtn.addEventListener('click', async () => {
        const ok = await ctx.confirm(`Удалить группу «${group.title}» со всеми ссылками?`, {
          title: 'Удаление группы',
          okText: 'Удалить',
          danger: true,
        });
        if (!ok) return;
        hideError();
        try {
          await store.update(
            (draft) => {
              draft.projects = draft.projects.filter((entry) => entry.id !== group.id);
            },
            { source: 'projects' },
          );
          if (editingGroupId === group.id) closeGroupForm();
          render();
          ctx.toast('Группа удалена');
        } catch (error) {
          showError(`Не удалось удалить группу: ${error.message}`);
        }
      });
    });
  }

  root.querySelector('[data-add-group]').addEventListener('click', () => openGroupForm());
  root.querySelector('[data-group-cancel]').addEventListener('click', closeGroupForm);

  groupForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideError();
    const title = groupName.value.trim();
    if (!title) {
      groupName.focus();
      showError('Введите название группы');
      return;
    }

    const wasEditing = Boolean(editingGroupId);
    try {
      await store.update(
        (draft) => {
          if (editingGroupId) {
            const target = draft.projects.find((entry) => entry.id === editingGroupId);
            if (target) target.title = title;
          } else {
            draft.projects.push({
              id: crypto.randomUUID(),
              title,
              collapsed: false,
              links: [],
            });
          }
        },
        { source: 'projects' },
      );
      closeGroupForm();
      render();
      ctx.toast(wasEditing ? 'Группа переименована' : 'Группа создана');
    } catch (error) {
      showError(`Не удалось сохранить группу: ${error.message}`);
    }
  });

  groupForm.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeGroupForm();
    }
  });

  const unsubscribe = store.subscribe((reason) => {
    if (reason === 'sync-adopt' || reason === 'import') {
      closeGroupForm();
      render();
    }
  });

  render();
  return unsubscribe;
}
