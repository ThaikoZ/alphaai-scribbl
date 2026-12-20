const platform = (() => {
  const CC_RETRY_MS = 3000
  const TURN_ON = /włącz napisy|turn on captions/i
  const TURN_OFF = /wyłącz napisy|turn off captions/i
  const IN_CALL = /leave call|opuść (rozmowę|połączenie|spotkanie)|zakończ (rozmowę|połączenie)|turn (on|off) captions|(włącz|wyłącz) napisy/i
  let cc = { on: false, at: 0, menu: null }

  function findRegion() {
    return [...document.querySelectorAll('[role="region"][aria-label]')]
      .find(el => /caption|napis/i.test(el.getAttribute('aria-label')))
  }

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

  return {
    name: 'Meet',
    meeting: () => location.pathname.split('/')[1] ?? '',
    inCall: () => /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}/.test(location.pathname)
      && [...document.querySelectorAll('button[aria-label]')].some(b => IN_CALL.test(b.getAttribute('aria-label'))),
    reset() {
      cc = { on: false, at: 0, menu: null }
    },
    blocks() {
      const region = findRegion()
      if (!region) return []
      let list = region
      while (list.children.length === 1) list = list.children[0]
      return [...list.children].map(el => {
        const lines = el.innerText.split('\n').map(s => s.trim()).filter(Boolean)
        return lines.length < 2 ? null : { el, speaker: lines[0], text: lines.slice(1).join(' ') }
      }).filter(Boolean)
    },
    ensureCaptions() {
      if (cc.on) return
      if (findRegion()?.innerText.trim()) return (cc.on = true)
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
    },
  }
})()
