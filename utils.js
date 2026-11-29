/** Общие небольшие помощники для виджетов ссылок. */

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return String(url || '');
  }
}

export function faviconUrl(url, size = 32) {
  try {
    const parsed = new URL(url);
    return `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(
      parsed.href,
    )}&size=${size}`;
  } catch {
    return '';
  }
}

/** Приводит ввод к http(s)-URL или бросает понятную ошибку. */
export function normalizeUrl(value) {
  let raw = String(value || '').trim();
  if (!raw) throw new Error('Укажите адрес ссылки');
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Некорректный адрес ссылки');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Поддерживаются только адреса http:// и https://');
  }
  return url.href;
}
