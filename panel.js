import { listSessions, getLines, updateSession, deleteSession } from './db.js'
import { icon } from './icons.js'

const CALL_SITES = ['https://meet.google.com/', 'https://teams.cloud.microsoft/', 'https://teams.microsoft.com/']
const widget = document.body.dataset.mode === 'widget'
const HOST = widget ? location.ancestorOrigins[0] : null

let tabId = Number(new URLSearchParams(location.search).get('tab')) || null
let onCall = widget
if (!widget) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  tabId = tab?.id ?? null
  onCall = CALL_SITES.some(site => tab?.url?.startsWith(site))
}

const stored = await chrome.storage.local.get(['unseen', 'settings'])
const settings = { autoDownload: false, folder: 'Scribbl', ...stored.settings }
const state = {
  active: (await chrome.storage.session.get('active')).active ?? null,
  unseen: Number(stored.unseen ?? 0),
  heardAt: 0,
  view: null,
  lines: [],
  sessions: [],
  openId: null,
  error: '',
  saved: false,
  busy: false,
}

const p = n => String(n).padStart(2, '0')
const clock = ms => {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  return `${h ? `${h}:` : ''}${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const formatDate = ts => new Date(ts).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const fileName = (title, ext) => `${title.replace(/[\\/:*?"<>|]/g, '.')}.${ext}`
const isMe = speaker => /^(ty|you)$/i.test(speaker.trim())
const initials = speaker => isMe(speaker) ? 'Ty' : speaker.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()
const plural = (n, one, few, many) => n === 1 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many
const utterances = n => `${n} ${n === 1 ? 'wypowiedź' : 'wypowiedzi'}`
const transcripts = n => `${n} ${plural(n, 'transkrypt', 'transkrypty', 'transkryptów')}`
const number = n => n.toLocaleString('pl-PL')
const transcriptText = (s, lines) => `${s.title}\n\n${lines.map(l => `[${clock(l.at)}] ${l.speaker}: ${l.text}`).join('\n')}\n`
const GRIP = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/></svg>'
document.body.innerHTML = `
  <div id="root">
    <div class="bar shadow" id="bar">
      ${widget ? `<button class="grip" id="grip" aria-label="Przeciągnij, aby przesunąć" title="Przeciągnij, aby przesunąć">${GRIP}</button>` : ''}
      <button class="ib" id="filesBtn" aria-label="Transkrypty" title="Transkrypty" aria-pressed="false">${icon('folder')}<span class="badge-count" id="badge" hidden></span></button>
      <button class="ib" id="transcriptBtn" aria-label="Transkrypt" title="Transkrypt" aria-pressed="false">${icon('chat')}</button>
      <button class="toggle" id="toggle"></button>
    </div>
    <div class="alert pop shadow" id="alert" role="status" hidden></div>
    <div class="panels">
    <div class="panel shadow" id="panel" hidden>
      <div class="panel-head">
        <button class="ib sm back" id="backBtn" aria-label="Wróć do transkryptów" hidden>${icon('chevron-down', 18)}</button>
        <b id="panelTitle"></b><span id="panelMeta"></span>
        <span class="head-actions"><button class="ib sm" id="settingsBtn" aria-label="Ustawienia" title="Ustawienia" hidden>${icon('settings', 18)}</button><button class="ib sm" id="closeBtn" aria-label="Zamknij">${icon('close', 18)}</button></span>
      </div>
      <div class="panel-body" id="panelBody"></div>
    </div>
    <div class="fly shadow" id="fly" role="dialog" aria-label="Podgląd transkryptu" hidden></div>
    </div>
  </div>`

const $ = id => document.getElementById(id)
const body = $('panelBody')
const toggle = $('toggle')
const fly = $('fly')

function renderToggle() {
  const a = state.active
  const kind = a ? 'live' : state.saved ? 'saved' : 'idle'
  if (toggle.dataset.kind !== kind) {
    toggle.dataset.kind = kind
    toggle.innerHTML = kind === 'live'
      ? '<span class="wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="stop"></span>'
      : kind === 'saved'
        ? icon('check', 18, 2.4)
        : '<span class="rec-dot"></span>'
    const label = a ? 'Zatrzymaj zapis transkryptu' : kind === 'saved' ? 'Zapisano. Rozpocznij nowy zapis transkryptu' : 'Rozpocznij zapis transkryptu'
    toggle.setAttribute('aria-label', label)
    toggle.title = a ? 'Zatrzymaj zapis' : kind === 'saved' ? 'Zapisano' : 'Rozpocznij zapis'
  }
  toggle.classList.toggle('speaking', !!a && Date.now() - state.heardAt < 3000)
  toggle.disabled = state.busy || (!a && !onCall)
  toggle.classList.toggle('busy', state.busy)
}

function renderBar() {
  const a = state.active
  $('bar').classList.toggle('live', !!a)
  renderToggle()
  $('transcriptBtn').disabled = !a
  $('transcriptBtn').setAttribute('aria-pressed', state.view === 'transcript')
  $('filesBtn').setAttribute('aria-pressed', state.view === 'files')
  const badge = $('badge')
  if (state.unseen > Number(badge.dataset.count ?? 0) && !badge.hidden) restart(badge, 'bump')
  badge.dataset.count = state.unseen
  if (!state.unseen) badge.classList.remove('bump')
  badge.hidden = !state.unseen
  badge.textContent = `+${state.unseen}`
  $('filesBtn').setAttribute('aria-label', state.unseen ? `Transkrypty, nowe: ${state.unseen}` : 'Transkrypty')

  const alert = $('alert')
  const info = !a && !onCall ? 'Otwórz spotkanie w Google Meet albo Microsoft Teams, żeby zapisać transkrypt.' : ''
  const message = state.error || info
  alert.hidden = !message
  alert.className = `alert pop shadow ${state.error ? 'error' : 'info'}`
  if (message) alert.innerHTML = `${icon(state.error ? 'alert-circle' : 'info', 18)}<span>${esc(message)}</span>`
}

function renderLines() {
  const key = `${state.lines.length}:${state.lines.reduce((n, l) => n + l.text.length, 0)}`
  if (body.dataset.key === key) return
  const atBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 40
  body.dataset.key = key
  const lines = state.lines.map(l => `
    <div class="line">
      <span class="av ${isMe(l.speaker) ? 'me' : ''}" aria-hidden="true">${esc(initials(l.speaker))}</span>
      <div class="line-main"><div class="line-head"><b>${esc(l.speaker)}</b><span>${clock(l.at)}</span></div><p>${esc(l.text)}</p></div>
    </div>`).join('')
  body.innerHTML = `<div class="lines">${lines || '<p class="hint">Czekam na pierwsze napisy. Włączam je w spotkaniu automatycznie.</p>'}</div><div class="live-note"><span class="badge"><span class="dot"></span>Na żywo</span></div>`
  if (atBottom) body.scrollTop = body.scrollHeight
}

function recRow(s) {
  const live = s.id === state.active?.sessionId
  const sel = s.id === state.openId
  const duration = s.endedAt ? clock(s.endedAt - s.startedAt) : live ? 'trwa' : 'przerwane'
  return `
    <div class="rec ${sel ? 'sel' : ''} ${live ? 'live' : ''}" data-id="${s.id}">
      <button class="rec-open" aria-expanded="${sel}" ${live ? 'disabled' : ''}><span class="rec-name">${esc(s.title)}</span><span class="rec-meta">${formatDate(s.startedAt)} · ${duration}</span></button>
      ${live ? '<span class="badge"><span class="dot"></span>Na żywo</span>' : `<span class="rec-quick">${ROW_QUICK}</span><span class="rec-chev">${icon('chevron-right', 18)}</span>`}
    </div>`
}

const ROW_QUICK = `
  <button class="ib sm" data-action="txt" aria-label="Pobierz TXT" title="Pobierz TXT">${icon('download', 18)}</button>
  <button class="ib sm hold-ring" data-hold aria-label="Przytrzymaj, aby usunąć transkrypt" title="Przytrzymaj, aby usunąć"><svg class="ring" width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14"/><circle class="ring-bar" cx="16" cy="16" r="14"/></svg>${icon('trash', 18)}</button>`

const FLY_ACTIONS = `
  <button class="btn secondary xs hold-pill" data-hold aria-label="Przytrzymaj, aby usunąć transkrypt" title="Przytrzymaj, aby usunąć"><span class="hold-label">${icon('trash', 16)}Przytrzymaj</span><span class="hold-fill" aria-hidden="true">${icon('trash', 16)}Przytrzymaj</span></button>
  <span class="spacer"></span>
  <button class="btn secondary xs" data-action="copy">${icon('copy', 16)}<span>Kopiuj tekst</span></button>
  <button class="btn primary xs" data-action="txt">${icon('download', 16)}Pobierz TXT</button>`

function flyHtml(s, lines) {
  const words = new Map()
  for (const l of lines) words.set(l.speaker, (words.get(l.speaker) ?? 0) + l.text.split(/\s+/).filter(Boolean).length)
  const total = [...words.values()].reduce((a, b) => a + b, 0)
  const chips = [...words].sort((a, b) => b[1] - a[1]).map(([name, n]) =>
    `<span class="chip"><span class="av ${isMe(name) ? 'me' : ''}" aria-hidden="true">${esc(initials(name))}</span>${esc(name.split(/\s+/)[0])}<i>${Math.round(n / (total || 1) * 100)}%</i></span>`).join('')
  const duration = s.endedAt ? clock(s.endedAt - s.startedAt) : 'przerwane'
  const body = lines.length
    ? `<div class="lines">${lines.map(l => `
      <div class="line">
        <span class="av ${isMe(l.speaker) ? 'me' : ''}" aria-hidden="true">${esc(initials(l.speaker))}</span>
        <div class="line-main"><div class="line-head"><b>${esc(l.speaker)}</b><span>${clock(l.at)}</span></div><p>${esc(l.text)}</p></div>
      </div>`).join('')}</div>`
    : '<p class="hint">Transkrypt jest pusty. Spotkanie nie pokazało żadnych napisów.</p>'
  return `
    <span class="notch" aria-hidden="true"></span>
    <div class="fly-head">
      <div class="fly-title">
        <input class="fly-name" value="${esc(s.title)}" aria-label="Nazwa transkryptu" title="Kliknij, aby zmienić nazwę">
        <span class="rec-meta">${formatDate(s.startedAt)} · ${duration} · ${number(total)} ${plural(total, 'słowo', 'słowa', 'słów')}</span>
      </div>
      <button class="ib sm" data-action="closeFly" aria-label="Zamknij podgląd">${icon('close', 18)}</button>
    </div>
    ${chips ? `<div class="chips">${chips}</div>` : ''}
    <div class="fly-sep"></div>
    <div class="fly-lines">${body}</div>
    <div class="fly-actions">${FLY_ACTIONS}</div>`
}

function markRows() {
  body.querySelectorAll('.rec').forEach(r => {
    r.classList.toggle('sel', r.dataset.id === state.openId)
    r.querySelector('.rec-open').setAttribute('aria-expanded', r.dataset.id === state.openId)
  })
}

function positionFly() {
  const row = body.querySelector(`.rec[data-id="${state.openId}"]`)
  const offset = row && widget && !$('root').classList.contains('up')
    ? row.getBoundingClientRect().top - $('panel').getBoundingClientRect().top - 6
    : 0
  fly.style.marginTop = `${Math.max(0, offset)}px`
}

async function openFly(id) {
  state.openId = id
  markRows()
  const s = state.sessions.find(x => x.id === id)
  const lines = await getLines(id)
  if (state.openId !== id) return
  fly.innerHTML = flyHtml(s, lines)
  fly.hidden = false
  positionFly()
}

function closeFly() {
  if (!state.openId) return
  endHold(false)
  state.openId = null
  fly.hidden = true
  fly.innerHTML = ''
  markRows()
}

function renderFiles() {
  $('panelMeta').textContent = transcripts(state.sessions.length)
  delete body.dataset.key
  if (state.openId && !state.sessions.some(x => x.id === state.openId)) closeFly()
  body.innerHTML = state.sessions.length
    ? `<div class="recs">${state.sessions.map(recRow).join('')}</div>`
    : `<div class="empty">${icon('folder', 32, 1.6)}<span>Nie masz jeszcze transkryptów.</span></div>`
}

function renderSettings() {
  $('panelMeta').textContent = ''
  delete body.dataset.key
  body.innerHTML = `
    <div class="settings">
      <p class="settings-label">Zapisywanie</p>
      <label class="setting">
        <span class="setting-text"><b>Pobieraj po zakończeniu</b><span>Plik TXT z transkryptem trafi od razu do Pobranych.</span></span>
        <input type="checkbox" class="switch" role="switch" data-setting="autoDownload" ${settings.autoDownload ? 'checked' : ''}>
      </label>
      <label class="setting column">
        <span class="setting-text"><b>Folder w Pobranych</b><span>Zostaw puste, żeby zapisywać prosto do Pobranych.</span></span>
        <input class="field" data-setting="folder" value="${esc(settings.folder)}" placeholder="Pobrane" spellcheck="false">
      </label>
      <p class="settings-saved" id="settingsSaved" aria-live="polite"></p>
    </div>`
}

function restart(el, cls) {
  el.classList.remove(cls)
  void el.offsetWidth
  el.classList.add(cls)
}

let shownView = null
function renderPanel() {
  $('panel').hidden = !state.view
  if (state.view && state.view !== shownView) restart($('panel'), 'enter')
  shownView = state.view
  $('panel').classList.toggle('list', state.view === 'files')
  if (state.view !== 'files') closeFly()
  $('backBtn').hidden = state.view !== 'settings'
  $('settingsBtn').hidden = state.view !== 'files'
  if (state.view === 'settings') {
    $('panelTitle').textContent = 'Ustawienia'
    renderSettings()
  }
  if (state.view === 'transcript') {
    $('panelTitle').textContent = 'Transkrypt'
    $('panelMeta').textContent = utterances(state.lines.length)
    renderLines()
  }
  if (state.view === 'files') {
    $('panelTitle').textContent = 'Transkrypty'
    renderFiles()
  }
}

function render() {
  renderBar()
  renderPanel()
}

function showError(message) {
  state.error = message
  render()
  if (message) setTimeout(() => {
    if (state.error !== message) return
    state.error = ''
    render()
  }, 8000)
}

async function refreshLines() {
  if (!state.active) return
  state.lines = await getLines(state.active.sessionId)
  if (state.view !== 'transcript') return
  $('panelMeta').textContent = utterances(state.lines.length)
  renderLines()
}

async function refreshFiles() {
  state.sessions = (await listSessions()).filter(x => x.captions)
  if (state.view === 'files') renderFiles()
}

function setView(view) {
  endHold(false)
  state.view = state.view === view ? null : view
  if (state.view === 'files' && state.unseen) {
    state.unseen = 0
    chrome.storage.local.set({ unseen: 0 })
  }
  if (state.view === 'transcript') delete body.dataset.key
  render()
  if (state.view === 'files') refreshFiles()
  if (state.view === 'transcript') refreshLines()
}

async function save(blob, filename) {
  const url = URL.createObjectURL(blob)
  await chrome.downloads.download({ url, filename: settings.folder ? `${settings.folder}/${filename}` : filename, conflictAction: 'uniquify' })
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

const actions = {
  closeFly,
  async copy(s, e) {
    const button = e.target.closest('button')
    await navigator.clipboard.writeText(transcriptText(s, await getLines(s.id)))
    clearTimeout(button.timer)
    button.classList.add('swap', 'copied')
    button.innerHTML = `${icon('check', 16, 2.2)}<span>Skopiowano</span>`
    button.timer = setTimeout(() => {
      button.classList.remove('copied')
      button.innerHTML = `${icon('copy', 16)}<span>Kopiuj tekst</span>`
    }, 2000)
  },
  async txt(s) {
    await save(new Blob([transcriptText(s, await getLines(s.id))], { type: 'text/plain' }), fileName(s.title, 'txt'))
  },
  async remove(s) {
    const row = body.querySelector(`.rec[data-id="${s.id}"]`)
    if (state.openId === s.id) closeFly()
    if (row) {
      row.classList.add('removing')
      await new Promise(r => setTimeout(r, 220))
    }
    state.sessions = state.sessions.filter(x => x.id !== s.id)
    if (state.view === 'files') renderFiles()
    await deleteSession(s.id)
  },
}

const HOLD_MS = 1000
let hold = null

function startHold(btn, touch = false) {
  if (hold) return
  const id = btn.closest('.rec')?.dataset.id ?? state.openId
  btn.classList.add('holding')
  hold = { btn, touch, timer: setTimeout(() => {
    endHold(false)
    const s = state.sessions.find(x => x.id === id)
    if (s && btn.isConnected) actions.remove(s)
  }, HOLD_MS) }
}

function endHold(early) {
  if (!hold) return
  const { btn, timer } = hold
  hold = null
  clearTimeout(timer)
  btn.classList.remove('holding')
  if (early) hint(btn)
}

function hint(btn) {
  restart(btn, 'nudge')
  const meta = btn.closest('.rec')?.querySelector('.rec-meta')
  if (!meta) return
  meta.dataset.text ??= meta.textContent
  meta.textContent = 'Przytrzymaj, aby usunąć'
  clearTimeout(meta.timer)
  meta.timer = setTimeout(() => {
    meta.textContent = meta.dataset.text
    delete meta.dataset.text
  }, 1600)
}

document.addEventListener('pointerdown', e => {
  const btn = e.target.closest('[data-hold]')
  if (btn && e.button === 0 && !e.ctrlKey) startHold(btn, e.pointerType === 'touch')
})
document.addEventListener('pointerup', () => endHold(true))
document.addEventListener('pointercancel', () => endHold(false))
document.addEventListener('contextmenu', e => {
  if (hold?.touch) e.preventDefault()
  else endHold(false)
})
addEventListener('blur', () => endHold(false))
document.addEventListener('pointerout', e => {
  if (hold && e.target.closest('[data-hold]') === hold.btn && !hold.btn.contains(e.relatedTarget)) endHold(false)
})
document.addEventListener('keydown', e => {
  const btn = e.target.closest?.('[data-hold]')
  if (!btn || (e.key !== ' ' && e.key !== 'Enter')) return
  e.preventDefault()
  if (!e.repeat) startHold(btn)
})
document.addEventListener('keyup', e => {
  if (e.key === ' ' || e.key === 'Enter') endHold(true)
})

toggle.addEventListener('click', async () => {
  state.busy = true
  state.error = ''
  renderBar()
  if (state.active) {
    const res = await chrome.runtime.sendMessage({ type: 'stop' })
    if (res?.error) {
      state.busy = false
      showError(res.error)
    }
    return
  }
  state.saved = false
  const res = await chrome.runtime.sendMessage({ type: 'start', tabId })
  state.busy = false
  if (res?.error) showError(res.error)
  else renderBar()
})

$('transcriptBtn').addEventListener('click', () => setView('transcript'))
$('filesBtn').addEventListener('click', () => setView('files'))
$('closeBtn').addEventListener('click', () => setView(state.view))
$('settingsBtn').addEventListener('click', () => setView('settings'))
$('backBtn').addEventListener('click', () => setView('files'))

body.addEventListener('click', e => {
  const row = e.target.closest('.rec')
  if (!row || row.classList.contains('live')) return
  if (e.target.closest('[data-hold]')) return
  const btn = e.target.closest('[data-action]')
  if (btn) return actions[btn.dataset.action](state.sessions.find(x => x.id === row.dataset.id), e)
  if (row.dataset.id === state.openId) closeFly()
  else openFly(row.dataset.id)
})

fly.addEventListener('click', e => {
  const btn = e.target.closest('[data-action]')
  const s = state.sessions.find(x => x.id === state.openId)
  if (btn && s) actions[btn.dataset.action](s, e)
})

fly.addEventListener('change', e => {
  if (!e.target.matches('.fly-name')) return
  const s = state.sessions.find(x => x.id === state.openId)
  const title = e.target.value.trim()
  if (!title) return (e.target.value = s.title)
  s.title = title
  updateSession(s.id, { title })
  const name = body.querySelector(`.rec[data-id="${s.id}"] .rec-name`)
  if (name) name.textContent = title
})

fly.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('.fly-name')) e.target.blur()
})

let savedNote
body.addEventListener('change', e => {
  const key = e.target.dataset.setting
  if (key) {
    settings[key] = e.target.type === 'checkbox' ? e.target.checked : e.target.value.replace(/[\\:*?"<>|]/g, '').replace(/^[\s/.]+|[\s/.]+$/g, '')
    if (e.target.type !== 'checkbox') e.target.value = settings[key]
    chrome.storage.local.set({ settings: { ...settings } })
    $('settingsSaved').innerHTML = `${icon('check', 14, 2.2)}Zapisano`
    clearTimeout(savedNote)
    savedNote = setTimeout(() => { if ($('settingsSaved')) $('settingsSaved').textContent = '' }, 2000)
    return
  }
})

body.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('.field')) e.target.blur()
})

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return
  if (state.openId) closeFly()
  else if (state.view) setView(state.view)
})

let savedTimer
async function autoDownload(sessionId) {
  const s = (await listSessions()).find(x => x.id === sessionId)
  if (s) await actions.txt(s)
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings?.newValue) Object.assign(settings, changes.settings.newValue)
  if (area !== 'session' || !('active' in changes)) return
  const prev = state.active
  state.active = changes.active.newValue ?? null
  state.busy = false
  if (prev && !state.active) {
    state.saved = true
    state.unseen += 1
    chrome.storage.local.set({ unseen: state.unseen })
    if (settings.autoDownload && widget && prev.tabId === tabId) autoDownload(prev.sessionId)
    if (state.view === 'transcript') state.view = null
    clearTimeout(savedTimer)
    savedTimer = setTimeout(() => {
      state.saved = false
      renderBar()
    }, 5000)
  }
  if (state.active) state.lines = []
  render()
  if (state.view === 'files') refreshFiles()
})

chrome.runtime.onMessage.addListener(msg => {
  if (msg.type === 'caption-lines' && msg.sessionId === state.active?.sessionId) {
    state.heardAt = Date.now()
    renderToggle()
  }
})

setInterval(() => {
  renderToggle()
  if (state.view === 'transcript') refreshLines()
}, 1000)

if (widget) {
  const root = $('root')
  const bar = $('bar')
  const grip = $('grip')
  let drag = null

  const postSize = () => parent.postMessage({ type: 'size', w: root.offsetWidth, h: root.offsetHeight, barW: bar.offsetWidth, barH: bar.offsetHeight }, HOST)

  grip.addEventListener('pointerdown', e => {
    if (e.button !== 0) return
    drag = { x: e.screenX, y: e.screenY }
    grip.setPointerCapture(e.pointerId)
    grip.classList.add('dragging')
  })
  grip.addEventListener('pointermove', e => {
    if (drag) parent.postMessage({ type: 'drag', dx: e.screenX - drag.x, dy: e.screenY - drag.y }, HOST)
  })
  const endDrag = () => {
    if (!drag) return
    drag = null
    grip.classList.remove('dragging')
    parent.postMessage({ type: 'drag-end' }, HOST)
  }
  grip.addEventListener('pointerup', endDrag)
  grip.addEventListener('pointercancel', endDrag)

  addEventListener('message', e => {
    if (e.source !== parent || e.origin !== HOST) return
    if (e.data?.type === 'close' && state.view) setView(state.view)
    if (e.data?.type === 'placement') {
      root.classList.toggle('up', !!e.data.up)
      root.classList.toggle('right', !!e.data.right)
      if (state.openId) positionFly()
    }
  })

  render()
  await document.fonts.load('600 15px "Inter Tight"', 'Startąę0123456789')
  const observer = new ResizeObserver(postSize)
  observer.observe(root)
  observer.observe(bar)
} else {
  render()
}
