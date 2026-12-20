const platform = (() => {
  const CC_RETRY_MS = 3000
  let ccAt = 0
  let opened = false

  const shown = id => {
    const el = document.getElementById(id)
    return el?.getClientRects().length ? el : null
  }

  function item(text) {
    let el = text
    while (el && !el.querySelector('[data-tid="author"]')) el = el.parentElement
    return el
  }

  return {
    name: 'Teams',
    meeting() {
      const parts = document.title.split(' | ')
      return parts.length > 2 ? parts.at(-2) : ''
    },
    inCall: () => !!document.getElementById('hangup-button'),
    reset() {
      ccAt = 0
      opened = false
    },
    blocks() {
      return [...document.querySelectorAll('[data-tid="closed-caption-text"]')].map(t => {
        const el = item(t)
        const speaker = el?.querySelector('[data-tid="author"]').textContent.trim()
        const text = t.textContent.trim()
        return speaker && text ? { el, speaker, text } : null
      }).filter(Boolean)
    },
    ensureCaptions() {
      if (!this.inCall()) return
      const more = document.getElementById('callingButtons-showMoreBtn')
      if (document.querySelector('[data-tid="closed-caption-renderer-wrapper"]')) {
        if (opened && shown('LanguageSpeechMenuControl-id')) more?.click()
        opened = false
        return
      }
      const cc = shown('closed-captions-button')
      if (cc) {
        opened = false
        return cc.click()
      }
      const speech = shown('LanguageSpeechMenuControl-id')
      if (speech) return speech.click()
      if (Date.now() - ccAt < CC_RETRY_MS) return
      ccAt = Date.now()
      if (!more) return console.warn('[Scribbl] Nie znalazłem przycisku Więcej w Teams')
      opened = true
      more.click()
    },
  }
})()
