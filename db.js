let dbPromise

function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('scribbl', 1)
    req.onupgradeneeded = () => {
      const db = req.result
      db.createObjectStore('sessions', { keyPath: 'id' })
      db.createObjectStore('audio', { autoIncrement: true }).createIndex('session', 'sessionId')
      db.createObjectStore('lines', { keyPath: ['sessionId', 'id'] }).createIndex('session', 'sessionId')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

function done(t) {
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve()
    t.onerror = t.onabort = () => reject(t.error)
  })
}

function result(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function store(name, mode = 'readonly') {
  const t = (await open()).transaction(name, mode)
  return [t.objectStore(name), t]
}

export async function putSession(session) {
  const [s, t] = await store('sessions', 'readwrite')
  s.put(session)
  return done(t)
}

export async function updateSession(id, patch) {
  const [s, t] = await store('sessions', 'readwrite')
  const session = await result(s.get(id))
  if (session) s.put({ ...session, ...patch })
  return done(t)
}

export async function listSessions() {
  const [s] = await store('sessions')
  const all = await result(s.getAll())
  return all.sort((a, b) => b.startedAt - a.startedAt)
}

export async function putLines(lines) {
  const [s, t] = await store('lines', 'readwrite')
  lines.forEach(line => s.put(line))
  return done(t)
}

export async function getLines(sessionId) {
  const [s] = await store('lines')
  const lines = await result(s.index('session').getAll(sessionId))
  return lines.sort((a, b) => a.at - b.at)
}

export async function deleteSession(id) {
  const t = (await open()).transaction(['sessions', 'audio', 'lines'], 'readwrite')
  t.objectStore('sessions').delete(id)
  for (const name of ['audio', 'lines']) {
    const s = t.objectStore(name)
    const keys = await result(s.index('session').getAllKeys(id))
    keys.forEach(key => s.delete(key))
  }
  return done(t)
}

export async function purgeAudio() {
  const t = (await open()).transaction(['sessions', 'audio', 'lines'], 'readwrite')
  const sessions = t.objectStore('sessions')
  const lines = t.objectStore('lines')
  for (const s of await result(sessions.getAll())) {
    if (s.captions) continue
    sessions.delete(s.id)
    for (const key of await result(lines.index('session').getAllKeys(s.id))) lines.delete(key)
  }
  t.objectStore('audio').clear()
  return done(t)
}

export async function closeOrphans(activeId) {
  const t = (await open()).transaction(['sessions', 'lines'], 'readwrite')
  const sessions = t.objectStore('sessions')
  const lines = t.objectStore('lines').index('session')
  for (const s of await result(sessions.getAll())) {
    if (s.endedAt || s.id === activeId) continue
    const last = (await result(lines.getAll(s.id))).reduce((max, l) => Math.max(max, l.at), 0)
    sessions.put({ ...s, endedAt: s.startedAt + last })
  }
  return done(t)
}
