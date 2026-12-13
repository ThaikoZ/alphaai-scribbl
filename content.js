const POLL_MS = 500
const SEND_MS = 1000
const CC_RETRY_MS = 3000

let session = null
let timers = []
let cc = { on: false, at: 0, menu: null }
let seq = 0
let entries = new WeakMap()
const dirty = new Map()

function findRegion() {
  return [...document.querySelectorAll('[role="region"][aria-label]')]
    .find(el => /caption|napis/i.test(el.getAttribute('aria-label')))
}

function findBlocks(region) {
  let list = region
  while (list.children.length === 1) list = list.children[0]
  return [...list.children]
}

function parseBlock(block) {
  const lines = block.innerText.split('\n').map(s => s.trim()).filter(Boolean)
  if (lines.length < 2) return null
  return { speaker: lines[0], text: lines.slice(1).join(' ') }
}

function merge(old, next) {
  if (!old) return next
  const idx = old.lastIndexOf(next.slice(0, 20))
  return idx > 0 ? old.slice(0, idx) + next : next
}

const TURN_ON = /włącz napisy|turn on captions/i
const TURN_OFF = /wyłącz napisy|turn off captions/i

function visible(el) {
  return el.getClientRects().length > 0
}

function findControl(pattern) {
  return [...document.querySelectorAll('button, [role="menuitem"], [role="menuitemcheckbox"], [role="option"]')]
    .find(el => visible(el) && (pattern.test(el.getAttribute('aria-label') ?? '') || pattern.test(el.innerText ?? '')))
}

function captionsMenuButton() {
  return [...document.querySelectorAll('button')].find(b => visible(b)
    && (/caption|napis/i.test(b.getAttribute('aria-label') ?? '') || /closed_caption/.test(b.textContent)))
}

function ensureCaptions(region) {
  if (cc.on) return
  if (region?.innerText.trim()) return (cc.on = true)
  const off = findControl(TURN_OFF)
  if (off) {
    cc.on = true
    if (cc.menu) cc.menu.click()
    return
  }
  const on = findControl(TURN_ON)
  if (on) {
    on.click()
    cc.menu = null
    cc.at = Date.now()
    return
  }
  if (Date.now() - cc.at < CC_RETRY_MS) return
  cc.at = Date.now()
  cc.menu = captionsMenuButton()
  if (!cc.menu) return console.warn('[Scribbl] Nie znalazłem przycisku napisów w Meet')
  cc.menu.click()
}

function poll() {
  const region = findRegion()
  ensureCaptions(region)
  if (!region) return
  for (const block of findBlocks(region)) {
    const parsed = parseBlock(block)
    if (!parsed) continue
    let entry = entries.get(block)
    if (!entry || entry.speaker !== parsed.speaker) {
      entry = { id: `${Date.now()}-${seq++}`, speaker: parsed.speaker, text: '', at: Date.now() - session.startedAt }
      entries.set(block, entry)
    }
    const text = merge(entry.text, parsed.text)
    if (text !== entry.text) {
      entry.text = text
      dirty.set(entry.id, entry)
    }
  }
}

async function send() {
  if (!dirty.size) return
  const lines = [...dirty.values()].map(e => ({ ...e }))
  dirty.clear()
  await chrome.runtime.sendMessage({ type: 'caption-lines', sessionId: session.sessionId, lines })
}

function begin({ sessionId, startedAt }) {
  end()
  session = { sessionId, startedAt }
  cc = { on: false, at: 0, menu: null }
  entries = new WeakMap()
  timers = [setInterval(poll, POLL_MS), setInterval(send, SEND_MS)]
}

function end() {
  timers.forEach(clearInterval)
  timers = []
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'ping') return sendResponse({ ok: true })
  if (msg.type === 'captions-start') {
    begin(msg)
    return sendResponse({ ok: true })
  }
  if (msg.type === 'captions-stop' && session) {
    poll()
    send().finally(() => {
      end()
      session = null
      sendResponse({ ok: true })
    })
    return true
  }
})

chrome.runtime.sendMessage({ type: 'captions-hello' }).then(active => active?.sessionId && begin(active))
