(async () => {
  if (!/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}/.test(location.pathname)) return

  const IN_CALL = /leave call|opuść (rozmowę|połączenie|spotkanie)|zakończ (rozmowę|połączenie)|turn (on|off) captions|(włącz|wyłącz) napisy/i
  const inCall = () => [...document.querySelectorAll('button[aria-label]')].some(b => IN_CALL.test(b.getAttribute('aria-label')))
  while (!inCall()) await new Promise(r => setTimeout(r, 1000))

  const { tabId } = await chrome.runtime.sendMessage({ type: 'whoami' })
  const src = chrome.runtime.getURL(`panel.html?tab=${tabId}`)
  const origin = new URL(src).origin

  const frame = document.createElement('iframe')
  frame.src = src
  frame.allow = 'clipboard-write'
  frame.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;margin:0;padding:0;border:0;z-index:2147483647;background:transparent;color-scheme:light;opacity:0;transition:opacity .2s'
  document.body.append(frame)

  const PAD = 12
  let pos = (await chrome.storage.local.get('widgetPos')).widgetPos ?? null
  let size = null
  let dragFrom = null
  let placement = { up: false, right: false }

  function layout() {
    if (!size) return
    const start = pos ?? { x: (innerWidth - size.barW) / 2, y: 16 }
    pos = {
      x: Math.min(Math.max(8, start.x), innerWidth - size.barW - 8),
      y: Math.min(Math.max(8, start.y), innerHeight - size.barH - 8),
    }
    const next = { up: pos.y + size.barH / 2 > innerHeight / 2, right: pos.x + size.barW / 2 > innerWidth / 2 }
    if (next.up !== placement.up || next.right !== placement.right) {
      placement = next
      frame.contentWindow.postMessage({ type: 'placement', ...placement }, origin)
    }
    const left = placement.right ? pos.x + size.barW + PAD - size.w : pos.x - PAD
    const top = placement.up ? pos.y + size.barH + PAD - size.h : pos.y - PAD
    Object.assign(frame.style, { left: `${left}px`, top: `${top}px`, width: `${size.w}px`, height: `${size.h}px`, opacity: '1' })
  }

  addEventListener('message', e => {
    if (e.source !== frame.contentWindow || e.origin !== origin) return
    const msg = e.data
    if (msg.type === 'size') size = msg
    if (msg.type === 'drag') {
      dragFrom ??= { ...pos }
      pos = { x: dragFrom.x + msg.dx, y: dragFrom.y + msg.dy }
    }
    if (msg.type === 'drag-end') {
      dragFrom = null
      chrome.storage.local.set({ widgetPos: pos })
    }
    layout()
  })

  document.addEventListener('pointerdown', () => frame.contentWindow?.postMessage({ type: 'close' }, origin), true)
  addEventListener('resize', layout)
})()
