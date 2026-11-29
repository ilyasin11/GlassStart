<<<<<<< Updated upstream
export const DEFAULT_AI_PROVIDERS = [
  { id: 'perplexity', title: 'Perplexity', url: 'https://www.perplexity.ai/search?q={query}', enabled: true },
  { id: 'chatgpt', title: 'ChatGPT', url: 'https://chatgpt.com/?q={query}', enabled: true },
  { id: 'deepseek', title: 'DeepSeek', url: 'https://chat.deepseek.com/', enabled: true },
  { id: 'qwen', title: 'Qwen', url: 'https://chat.qwen.ai/', enabled: true },
];

export function isProviderId(id) {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(id);
}

export function buildProviderUrl(template, query = '') {
  if (typeof template !== 'string' || template.length > 2000) return '';
  try {
    const raw = template.trim();
    const marker = '{query}';
    const authority = /^https:\/\/([^/?#]+)(?:[/?#]|$)/i.exec(raw)?.[1];
    if (!authority || authority.includes(marker) || raw.includes('\\')) return '';
    const url = new URL(raw.replaceAll(marker, encodeURIComponent(query)));
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

export function normalizeAiProviders(list) {
  if (!Array.isArray(list)) return structuredClone(DEFAULT_AI_PROVIDERS);
  const ids = new Set();
  const result = [];
  for (const item of list) {
    if (result.length >= 24) break;
    if (!item || !isProviderId(item.id) || item.id === 'leo' || ids.has(item.id)) continue;
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 40) : '';
    if (!title || !buildProviderUrl(item.url)) continue;
    ids.add(item.id);
    result.push({ id: item.id, title, url: item.url.trim(), enabled: item.enabled !== false });
  }
  return result;
}
=======
// Реэкспорт функций нормализации провайдеров из storage.js
export {
  DEFAULT_AI_PROVIDERS,
  isProviderId,
  buildProviderUrl,
  normalizeAiProviders,
} from '../storage.js';
>>>>>>> Stashed changes
