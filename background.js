import { putSession, updateSession, putLines, purgeAudio, closeOrphans } from './db.js'

const getActive = async () => (await chrome.storage.session.get('active')).active ?? null

function defaultTitle(ts, name, code) {
  const d = new Date(ts)
  const p = n => String(n).padStart(2, '0')
  const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
  return code ? `${name} ${date} (${code})` : `${name} ${date}`
}

async function start(msg, sender) {
  const tabId = msg.tabId ?? sender.tab.id
  if (await getActive()) return { error: 'Nagrywanie już trwa' }
  const pong = await chrome.tabs.sendMessage(tabId, { type: 'ping' }).catch(() => null)
  if (!pong) return { error: 'Odśwież kartę spotkania i spróbuj ponownie' }

  const now = Date.now()
  const meetCode = pong.meeting
  const session = { id: crypto.randomUUID(), title: defaultTitle(now, pong.platform, meetCode), meetCode, startedAt: now, endedAt: null, captions: true }
  await putSession(session)
  await chrome.tabs.sendMessage(tabId, { type: 'captions-start', sessionId: session.id, startedAt: now })

  await chrome.storage.session.set({ active: { sessionId: session.id, tabId, captions: true, startedAt: now } })
  await chrome.action.setBadgeBackgroundColor({ color: '#d93025' })
  await chrome.action.setBadgeText({ text: 'REC' })
  return { ok: true }
}

async function stop() {
  const active = await getActive()
  if (!active) return { ok: true }
  await updateSession(active.sessionId, { endedAt: Date.now() })
  await chrome.tabs.sendMessage(active.tabId, { type: 'captions-stop' }).catch(() => null)
  await chrome.storage.session.remove('active')
  await chrome.action.setBadgeText({ text: '' })
  return { ok: true }
}

const handlers = {
  start,
  stop,
  whoami: async (_msg, sender) => ({ tabId: sender.tab?.id }),
  'caption-lines': async ({ sessionId, lines }) => putLines(lines.map(l => ({ ...l, sessionId }))),
  'captions-hello': async (_msg, sender) => {
    const active = await getActive()
    return active?.tabId === sender.tab?.id ? active : null
  },
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const handler = handlers[msg.type]
  if (!handler) return
  handler(msg, sender).then(sendResponse, e => sendResponse({ error: e.message }))
  return true
})

chrome.tabs.onRemoved.addListener(async tabId => {
  if ((await getActive())?.tabId === tabId) stop()
})

const closeInterrupted = async () => closeOrphans((await getActive())?.sessionId)

chrome.runtime.onStartup.addListener(closeInterrupted)
chrome.runtime.onInstalled.addListener(() => purgeAudio().then(closeInterrupted))
