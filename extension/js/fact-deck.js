const queueKey = 'orbit.dot.facts.v1'
let data
export async function nextFact() {
  data ??= fetch(chrome.runtime.getURL('facts.json')).then(response => response.json())
  const facts = await data
  return navigator.locks.request(queueKey, () => {
    const saved = JSON.parse(localStorage.getItem(queueKey) || '{}')
    const queue = saved.queue || []
    if (!queue.length) {
      for (let i = 0; i < facts.length; i++) queue.push(i)
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[queue[i], queue[j]] = [queue[j], queue[i]]
      }
      if (queue.at(-1) === saved.last) queue.reverse()
    }
    const last = queue.pop()
    localStorage.setItem(queueKey, JSON.stringify({queue, last}))
    return facts[last]
  })
}
