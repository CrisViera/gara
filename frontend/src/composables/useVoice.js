/**
 * Conversación por voz: reconocimiento (STT) + síntesis (TTS).
 * Usa Web Speech API (mejor en Chromium / Safari iOS con limitaciones).
 */

function getRecognitionCtor() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

export function voiceCapabilities() {
  const Recognition = getRecognitionCtor()
  const tts = typeof window !== 'undefined' && 'speechSynthesis' in window
  return {
    stt: Boolean(Recognition),
    tts,
    supported: Boolean(Recognition) && tts,
  }
}

export function useVoice({
  lang = 'es-ES',
  onPartial,
  onFinal,
  onError,
  onListeningChange,
  onSpeakingChange,
} = {}) {
  let recognition = null
  let listening = false
  let speaking = false
  let wantListen = false
  let continuous = false

  function ensureRecognition() {
    const Ctor = getRecognitionCtor()
    if (!Ctor) return null
    if (recognition) return recognition

    recognition = new Ctor()
    recognition.lang = lang
    recognition.interimResults = true
    recognition.continuous = false
    recognition.maxAlternatives = 1

    recognition.onstart = () => {
      listening = true
      onListeningChange?.(true)
    }

    recognition.onend = () => {
      listening = false
      onListeningChange?.(false)
      // En modo conversación, el ciclo se reinicia tras TTS
      if (wantListen && continuous && !speaking) {
        tryStart()
      }
    }

    recognition.onerror = (event) => {
      const code = event?.error || 'error'
      // 'no-speech' / 'aborted' son normales
      if (code !== 'aborted' && code !== 'no-speech') {
        onError?.(code)
      }
      listening = false
      onListeningChange?.(false)
    }

    recognition.onresult = (event) => {
      let interim = ''
      let finalText = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i]
        const text = res[0]?.transcript || ''
        if (res.isFinal) finalText += text
        else interim += text
      }
      if (interim) onPartial?.(interim.trim())
      if (finalText.trim()) onFinal?.(finalText.trim())
    }

    return recognition
  }

  function tryStart() {
    const rec = ensureRecognition()
    if (!rec || listening || speaking) return false
    try {
      rec.start()
      return true
    } catch {
      return false
    }
  }

  function startListening({ conversation = false } = {}) {
    wantListen = true
    continuous = conversation
    stopSpeaking()
    return tryStart()
  }

  function stopListening() {
    wantListen = false
    continuous = false
    try {
      recognition?.stop()
    } catch {
      /* ignore */
    }
    listening = false
    onListeningChange?.(false)
  }

  function stopSpeaking() {
    if (typeof window === 'undefined' || !window.speechSynthesis) return
    window.speechSynthesis.cancel()
    speaking = false
    onSpeakingChange?.(false)
  }

  function pickVoice() {
    const voices = window.speechSynthesis.getVoices?.() || []
    const es = voices.filter((v) => /^es(-|_)/i.test(v.lang) || /spanish/i.test(v.name))
    return (
      es.find((v) => /female|mujer|monica|paulina|lucia|sabina|google español/i.test(v.name)) ||
      es[0] ||
      voices[0] ||
      null
    )
  }

  function speak(text, { resumeListen = false } = {}) {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !window.speechSynthesis) {
        resolve(false)
        return
      }
      const clean = String(text || '')
        .replace(/[`*_#]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
      if (!clean) {
        resolve(false)
        return
      }

      stopSpeaking()
      // Pausar mic mientras habla para no autoescucharse
      try {
        recognition?.stop()
      } catch {
        /* ignore */
      }

      const utter = new SpeechSynthesisUtterance(clean)
      utter.lang = lang
      utter.rate = 1.02
      utter.pitch = 1.05
      const voice = pickVoice()
      if (voice) utter.voice = voice

      utter.onstart = () => {
        speaking = true
        onSpeakingChange?.(true)
      }
      utter.onend = () => {
        speaking = false
        onSpeakingChange?.(false)
        if (resumeListen && wantListen) {
          setTimeout(() => tryStart(), 280)
        }
        resolve(true)
      }
      utter.onerror = () => {
        speaking = false
        onSpeakingChange?.(false)
        if (resumeListen && wantListen) {
          setTimeout(() => tryStart(), 280)
        }
        resolve(false)
      }

      // Chrome a veces necesita getVoices async
      const voices = window.speechSynthesis.getVoices()
      if (!voices.length) {
        window.speechSynthesis.onvoiceschanged = () => {
          const v = pickVoice()
          if (v) utter.voice = v
          window.speechSynthesis.speak(utter)
        }
      } else {
        window.speechSynthesis.speak(utter)
      }
    })
  }

  function destroy() {
    stopListening()
    stopSpeaking()
    recognition = null
  }

  return {
    startListening,
    stopListening,
    stopSpeaking,
    speak,
    destroy,
    get listening() {
      return listening
    },
    get speaking() {
      return speaking
    },
  }
}
