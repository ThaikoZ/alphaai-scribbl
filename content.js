const POLL_MS = 500
const SEND_MS = 1000

let session = null
let timers = []
let seq = 0
let entries = new WeakMap()
const dirty = new Map()

function merge(old, next) {
  if (!old) return next
  const idx = old.lastIndexOf(next.slice(0, 20))
  return idx > 0 ? old.slice(0, idx) + next : next
}

function poll() {
  platform.ensureCaptions()
  for (const { el, speaker, text: next } of platform.blocks()) {
    let entry = entries.get(el)
    if (!entry || entry.speaker !== speaker) {
      entry = { id: `${Date.now()}-${seq++}`, speaker, text: '', at: Date.now() - session.startedAt }
      entries.set(el, entry)
    }
    const text = merge(entry.text, next)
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
  platform.reset()
  entries = new WeakMap()
  timers = [setInterval(poll, POLL_MS), setInterval(send, SEND_MS)]
}

function end() {
  timers.forEach(clearInterval)
  timers = []
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'ping') return sendResponse({ ok: true, platform: platform.name, meeting: platform.meeting() })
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
