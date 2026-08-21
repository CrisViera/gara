/**
 * Conversación por voz: STT (Whisper en servidor, Web Speech de reserva)
 * + TTS por frases + turnos visibles.
 *
 * Estados: idle → listening → thinking → speaking → listening
 */

function getRecognitionCtor() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

function hasMediaStt() {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
}

export function voiceCapabilities() {
  const Recognition = getRecognitionCtor()
  const tts = typeof window !== 'undefined' && 'speechSynthesis' in window
  const stt = hasMediaStt() || Boolean(Recognition)
  return { stt, tts, supported: stt && tts, media: hasMediaStt(), webSpeech: Boolean(Recognition) }
}

function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return ''
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  return types.find((t) => MediaRecorder.isTypeSupported(t)) || ''
}

function foldVoice(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function sanitizeSpeak(text) {
  return String(text || '')
    .replace(/[`*_#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const SILENCE_MS = 1300
const RMS_SPEECH = 0.042
const RMS_BARGE = 0.14
const BARGE_FRAMES = 12

export function useVoice({
  lang = 'es-ES',
  transcribe,
  onPartial,
  onFinal,
  onError,
  onListeningChange,
  onSpeakingChange,
  onStateChange,
} = {}) {
  let state = 'idle'
  let listening = false
  let speaking = false
  let wantListen = false
  let continuous = false
  let paused = false
  let useWebSpeech = false
  let recognition = null
  let mediaStream = null
  let audioCtx = null
  let analyser = null
  let recorder = null
  let chunks = []
  let voiced = false
  let silenceTimer = 0
  let bargeFrames = 0
  let pollId = 0
  let ttsQueue = []
  let ttsBusy = false
  let resumeAfterTts = false
  let idleWaiters = []
  let spokenText = ''
  let committing = false

  function setState(next) {
    if (state === next) return
    state = next
    listening = next === 'listening'
    speaking = next === 'speaking'
    onListeningChange?.(listening)
    onSpeakingChange?.(speaking)
    onStateChange?.(next)
  }

  function notifyIdle() {
    if (ttsBusy || ttsQueue.length || speaking) return
    const pending = idleWaiters.splice(0)
    pending.forEach((fn) => fn())
  }

  function whenTtsIdle() {
    if (!ttsBusy && !ttsQueue.length && !speaking) return Promise.resolve(true)
    return new Promise((resolve) => idleWaiters.push(() => resolve(true)))
  }

  function haltRecognition() {
    const rec = recognition
    recognition = null
    try {
      rec?.stop()
    } catch {
      /* ignore */
    }
  }

  function stopRecorder() {
    const rec = recorder
    recorder = null
    if (!rec || rec.state === 'inactive') return
    try {
      rec.stop()
    } catch {
      /* ignore */
    }
  }

  function killMedia() {
    cancelAnimationFrame(pollId)
    pollId = 0
    clearTimeout(silenceTimer)
    stopRecorder()
    mediaStream?.getTracks().forEach((t) => t.stop())
    mediaStream = null
    try {
      audioCtx?.close()
    } catch {
      /* ignore */
    }
    audioCtx = null
    analyser = null
    voiced = false
  }

  function rmsNow() {
    if (!analyser) return 0
    const data = new Uint8Array(analyser.fftSize)
    analyser.getByteTimeDomainData(data)
    let sum = 0
    for (const v of data) {
      const n = (v - 128) / 128
      sum += n * n
    }
    return Math.sqrt(sum / data.length)
  }

  function startRecorder() {
    if (!mediaStream || paused || speaking || committing) return
    if (recorder && recorder.state === 'recording') return
    chunks = []
    const mime = pickRecorderMime()
    try {
      recorder = mime ? new MediaRecorder(mediaStream, { mimeType: mime }) : new MediaRecorder(mediaStream)
    } catch {
      recorder = new MediaRecorder(mediaStream)
    }
    recorder.ondataavailable = (e) => {
      if (e.data?.size) chunks.push(e.data)
    }
    recorder.start(200)
  }

  async function commitUtterance() {
    if (committing || paused || speaking || !voiced) return
    voiced = false
    clearTimeout(silenceTimer)
    const rec = recorder
    if (!rec || rec.state === 'inactive') return
    committing = true
    setState('thinking')
    const blob = await new Promise((resolve) => {
      rec.onstop = () => {
        resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))
      }
      try {
        rec.stop()
      } catch {
        resolve(new Blob())
      }
    })
    recorder = null
    committing = false
    if (!wantListen) {
      setState('idle')
      return
    }
    if (blob.size < 1200) {
      if (continuous && !paused) {
        setState('listening')
        startRecorder()
      } else setState('idle')
      return
    }
    try {
      const result = await transcribe?.(blob)
      const text = String(result?.text || result || '').trim()
      if (!text) {
        onPartial?.('')
        if (wantListen && continuous && !paused) {
          setState('listening')
          startRecorder()
        } else setState(wantListen ? 'listening' : 'idle')
        return
      }
      onPartial?.(text)
      if (!continuous) {
        wantListen = false
        killMedia()
        setState('idle')
      }
      onFinal?.(text)
    } catch (err) {
      onError?.(err?.message || 'No pude transcribir')
      if (wantListen && !paused) {
        useWebSpeech = Boolean(getRecognitionCtor())
        if (useWebSpeech) {
          killMedia()
          setState('listening')
          tryStartWeb()
        } else {
          setState('listening')
          startRecorder()
        }
      }
    }
  }

  function pollRms() {
    if (!wantListen || !analyser) return
    const rms = rmsNow()
    if (speaking) {
      if (rms > RMS_BARGE) bargeFrames += 1
      else bargeFrames = 0
      if (bargeFrames >= BARGE_FRAMES) {
        bargeFrames = 0
        stopSpeaking()
        voiced = true
        onPartial?.('…')
        startRecorder()
        setState('listening')
      }
      pollId = requestAnimationFrame(pollRms)
      return
    }
    bargeFrames = 0
    if (paused || committing) {
      pollId = requestAnimationFrame(pollRms)
      return
    }
    if (rms > RMS_SPEECH) {
      voiced = true
      onPartial?.('…')
      clearTimeout(silenceTimer)
      silenceTimer = setTimeout(() => commitUtterance(), SILENCE_MS)
    }
    pollId = requestAnimationFrame(pollRms)
  }

  async function startMediaListen() {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    audioCtx = new AudioContext()
    if (audioCtx.state === 'suspended') await audioCtx.resume()
    const src = audioCtx.createMediaStreamSource(mediaStream)
    analyser = audioCtx.createAnalyser()
    analyser.fftSize = 2048
    src.connect(analyser)
    useWebSpeech = false
    setState('listening')
    startRecorder()
    pollRms()
  }

  function ensureRecognition() {
    const Ctor = getRecognitionCtor()
    if (!Ctor) return null
    if (recognition) return recognition
    recognition = new Ctor()
    recognition.lang = lang
    recognition.interimResults = true
    recognition.continuous = false
    recognition.maxAlternatives = 1
    let hold = ''
    let holdTimer = 0

    recognition.onstart = () => {
      if (!paused) setState('listening')
    }
    recognition.onend = () => {
      recognition = null
      if (wantListen && continuous && !paused && useWebSpeech) {
        setTimeout(() => tryStartWeb(), 160)
      }
    }
    recognition.onerror = (event) => {
      const code = event?.error || 'error'
      if (code !== 'aborted' && code !== 'no-speech') onError?.(code)
      if (wantListen && continuous && !paused && code !== 'not-allowed') {
        setTimeout(() => tryStartWeb(), 220)
      }
    }
    recognition.onresult = (event) => {
      if (paused) return
      let interim = ''
      let finalText = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i]
        const text = res[0]?.transcript || ''
        if (res.isFinal) finalText += text
        else interim += text
      }
      const heard = (finalText || interim).trim()
      if (speaking && heard && foldVoice(spokenText).includes(foldVoice(heard))) return
      if (interim) onPartial?.(interim.trim())
      if (!finalText.trim()) return
      if (speaking) {
        stopSpeaking()
        if (/^(para|calla|espera|basta|silencio|stop)$/.test(foldVoice(finalText))) return
      }
      hold += ` ${finalText.trim()}`
      clearTimeout(holdTimer)
      onPartial?.(hold.trim())
      holdTimer = setTimeout(() => {
        const text = hold.trim()
        hold = ''
        if (!text) return
        if (!continuous) {
          wantListen = false
          haltRecognition()
          setState('idle')
        } else setState('thinking')
        onFinal?.(text)
      }, SILENCE_MS)
    }
    return recognition
  }

  function tryStartWeb() {
    if (paused || !useWebSpeech) return false
    haltRecognition()
    const rec = ensureRecognition()
    if (!rec) return false
    try {
      rec.start()
      return true
    } catch {
      recognition = null
      try {
        ensureRecognition()?.start()
        return true
      } catch {
        return false
      }
    }
  }

  async function startListening({ conversation = false } = {}) {
    wantListen = true
    continuous = conversation
    paused = false
    stopSpeaking()
    haltRecognition()
    killMedia()
    if (typeof transcribe === 'function' && hasMediaStt()) {
      try {
        await startMediaListen()
        return true
      } catch (err) {
        if (err?.name === 'NotAllowedError') onError?.('not-allowed')
        else onError?.(err?.message || 'mic')
      }
    }
    useWebSpeech = Boolean(getRecognitionCtor())
    if (!useWebSpeech) {
      onError?.('no-stt')
      return false
    }
    setState('listening')
    return tryStartWeb()
  }

  function pauseListening() {
    paused = true
    clearTimeout(silenceTimer)
    haltRecognition()
    stopRecorder()
    voiced = false
    if (wantListen) setState('thinking')
  }

  function resumeListening() {
    paused = false
    if (!wantListen) return
    if (speaking) return
    if (!useWebSpeech && mediaStream) {
      setState('listening')
      startRecorder()
      return
    }
    if (!useWebSpeech && hasMediaStt() && typeof transcribe === 'function') {
      startMediaListen().catch(() => {
        useWebSpeech = true
        tryStartWeb()
      })
      return
    }
    setState('listening')
    tryStartWeb()
  }

  function stopListening() {
    wantListen = false
    continuous = false
    paused = true
    haltRecognition()
    killMedia()
    setState('idle')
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

  function pumpTts() {
    if (ttsBusy) return
    const next = ttsQueue.shift()
    if (!next) {
      ttsBusy = false
      if (speaking) setState(wantListen && !paused ? 'listening' : 'idle')
      if (resumeAfterTts && wantListen) {
        resumeAfterTts = false
        paused = false
        resumeListening()
      }
      notifyIdle()
      return
    }
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      ttsQueue = []
      notifyIdle()
      return
    }
    ttsBusy = true
    spokenText = next
    haltRecognition()
    stopRecorder()
    const utter = new SpeechSynthesisUtterance(next)
    utter.lang = lang
    utter.rate = 1.04
    utter.pitch = 1.04
    const voice = pickVoice()
    if (voice) utter.voice = voice
    utter.onstart = () => {
      paused = false
      setState('speaking')
    }
    const done = () => {
      ttsBusy = false
      pumpTts()
    }
    utter.onend = done
    utter.onerror = done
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
  }

  function enqueueSpeak(text) {
    const clean = sanitizeSpeak(text)
    if (!clean) return
    ttsQueue.push(clean)
    pumpTts()
  }

  function stopSpeaking() {
    ttsQueue = []
    ttsBusy = false
    resumeAfterTts = false
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
    if (speaking) setState(wantListen && !paused ? 'listening' : 'idle')
    notifyIdle()
  }

  async function speak(text, { resumeListen = false } = {}) {
    const clean = sanitizeSpeak(text)
    if (!clean) {
      if (resumeListen && wantListen) resumeListening()
      return false
    }
    ttsQueue = []
    if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel()
    ttsBusy = false
    resumeAfterTts = resumeListen
    enqueueSpeak(clean)
    await whenTtsIdle()
    return true
  }

  async function flushSpeak(text, { resumeListen = false } = {}) {
    if (text) enqueueSpeak(text)
    resumeAfterTts = resumeListen || resumeAfterTts
    if (!ttsQueue.length && !ttsBusy) {
      if (resumeAfterTts && wantListen) resumeListening()
      return false
    }
    await whenTtsIdle()
    return true
  }

  function destroy() {
    stopListening()
    stopSpeaking()
  }

  return {
    startListening,
    stopListening,
    pauseListening,
    resumeListening,
    stopSpeaking,
    speak,
    enqueueSpeak,
    flushSpeak,
    commitNow: () => commitUtterance(),
    destroy,
    get state() {
      return state
    },
    get listening() {
      return listening
    },
    get speaking() {
      return speaking
    },
  }
}
