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
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[`*_#]/g, '')
    .replace(/[•●○■□▪▸►·‣]/g, ' ')
    .replace(/(\d)\.(\d)/g, '$1 coma $2')
    .replace(/[.]{2,}|…/g, ' ')
    .replace(/\s*\/\s*/g, ' de ')
    .replace(/[.:;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const SILENCE_MS = 1500
const RMS_SPEECH_BASE = 0.035
const RMS_SPEECH_MIN = 0.028
const RMS_CALIBRATION_MS = 600
const MIN_BLOB_BYTES = 600
const TRANSCRIBE_RETRIES = 2
const RMS_BARGE = 0.14
const BARGE_FRAMES = 12
const RECORDER_STOP_MS = 1600
const THINKING_MAX_MS = 25000
const SILENT_MP3 =
  'data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4LjEwAAAAAAAAAAAAAAA//tQxAA8AAA0gAAAAABTEFNRTMuOTguMTAApDAAAAAAAAAA//tQxBUAAADSAAAAABMMTAw//tQxA4AAADSAAAAABMMTAw'

function isIos() {
  if (typeof navigator === 'undefined') return false
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function useVoice({
  lang = 'es-ES',
  transcribe,
  synthesize,
  getTranscribeContext,
  onPartial,
  onFinal,
  onError,
  onListeningChange,
  onSpeakingChange,
  onStateChange,
  getTtsOptions,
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
  let thinkingTimer = 0
  let ttsKeepAlive = 0
  let ttsGeneration = 0
  let audioUnlocked = false
  let rmsSpeechThreshold = RMS_SPEECH_BASE
  let calibrating = false
  let calibSamples = []
  let calibStartedAt = 0
  let activeAudio = null
  let activeObjectUrl = null

  function setState(next) {
    if (state === next) return
    state = next
    listening = next === 'listening'
    speaking = next === 'speaking'
    clearTimeout(thinkingTimer)
    if (next === 'thinking') {
      thinkingTimer = setTimeout(() => {
        if (state !== 'thinking') return
        if (wantListen) resumeListening()
        else setState('idle')
      }, THINKING_MAX_MS)
    }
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

  async function unlockAudio() {
    if (typeof window === 'undefined') return false
    try {
      window.speechSynthesis?.getVoices?.()
      const silent = new SpeechSynthesisUtterance(' ')
      silent.volume = 0
      silent.rate = 1
      silent.lang = lang
      window.speechSynthesis?.speak(silent)
    } catch {
      /* ignore */
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (Ctx) {
        const ctx = new Ctx()
        const buf = ctx.createBuffer(1, 1, 22050)
        const src = ctx.createBufferSource()
        src.buffer = buf
        src.connect(ctx.destination)
        src.start(0)
        if (ctx.state === 'suspended') await ctx.resume()
        await waitMs(20)
        await ctx.close()
      }
    } catch {
      /* ignore */
    }
    try {
      const probe = new Audio(SILENT_MP3)
      probe.volume = 0.001
      await probe.play()
      probe.pause()
      audioUnlocked = true
      return true
    } catch {
      audioUnlocked = false
      return false
    }
  }

  async function preparePlayback() {
    return unlockAudio()
  }

  async function playAudioBlob(blob, gen) {
    cleanupAudio()
    activeObjectUrl = URL.createObjectURL(blob)
    activeAudio = new Audio(activeObjectUrl)
    await new Promise((resolve, reject) => {
      if (gen !== ttsGeneration) {
        reject(new Error('cancelled'))
        return
      }
      const fail = () => reject(new Error('audio-play'))
      activeAudio.onended = resolve
      activeAudio.onerror = fail
      const p = activeAudio.play()
      if (p?.catch) p.catch(fail)
    })
  }

  async function setCaptureLive(on) {
    mediaStream?.getTracks().forEach((track) => {
      track.enabled = on
    })
    if (!audioCtx) return
    try {
      if (on && audioCtx.state === 'suspended') await audioCtx.resume()
      if (!on && audioCtx.state === 'running') await audioCtx.suspend()
    } catch {
      /* ignore */
    }
  }

  function finishRmsCalibration() {
    if (!calibSamples.length) {
      rmsSpeechThreshold = RMS_SPEECH_BASE
    } else {
      const avg = calibSamples.reduce((a, b) => a + b, 0) / calibSamples.length
      rmsSpeechThreshold = Math.max(RMS_SPEECH_MIN, Math.min(0.08, avg * 2.8 + 0.012))
    }
    calibrating = false
    calibSamples = []
  }

  async function transcribeWithRetry(blob) {
    let lastErr = null
    const context =
      typeof getTranscribeContext === 'function' ? getTranscribeContext() || [] : []
    for (let attempt = 0; attempt < TRANSCRIBE_RETRIES; attempt++) {
      try {
        return await transcribe?.(blob, { context })
      } catch (err) {
        lastErr = err
        if (attempt < TRANSCRIBE_RETRIES - 1) await waitMs(350 * (attempt + 1))
      }
    }
    throw lastErr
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
      const opts = { audioBitsPerSecond: 192000 }
      recorder = mime
        ? new MediaRecorder(mediaStream, { mimeType: mime, ...opts })
        : new MediaRecorder(mediaStream, opts)
    } catch {
      recorder = mime ? new MediaRecorder(mediaStream, { mimeType: mime }) : new MediaRecorder(mediaStream)
    }
    recorder.ondataavailable = (e) => {
      if (e.data?.size) chunks.push(e.data)
    }
    recorder.start(150)
  }

  async function stopRecorderBlob() {
    const rec = recorder
    recorder = null
    if (!rec || rec.state === 'inactive') {
      return new Blob(chunks, { type: rec?.mimeType || 'audio/webm' })
    }
    return Promise.race([
      new Promise((resolve) => {
        rec.onstop = () => {
          resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))
        }
        try {
          rec.stop()
        } catch {
          resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))
        }
      }),
      waitMs(RECORDER_STOP_MS).then(() => {
        try {
          if (rec.state !== 'inactive') rec.stop()
        } catch {
          /* ignore */
        }
        return new Blob(chunks, { type: rec.mimeType || 'audio/webm' })
      }),
    ])
  }

  async function commitUtterance() {
    if (committing || paused || speaking) return
    if (!voiced && !chunks.length) return
    voiced = false
    clearTimeout(silenceTimer)
    committing = true
    setState('thinking')
    const blob = await stopRecorderBlob()
    committing = false
    if (!wantListen) {
      setState('idle')
      return
    }
    if (blob.size < MIN_BLOB_BYTES) {
      if (continuous && !paused) {
        setState('listening')
        startRecorder()
      } else setState('idle')
      return
    }
    try {
      const result = await transcribeWithRetry(blob)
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
        setState('listening')
        startRecorder()
      } else {
        setState(wantListen ? 'listening' : 'idle')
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
    if (calibrating) {
      calibSamples.push(rms)
      if (Date.now() - calibStartedAt >= RMS_CALIBRATION_MS) finishRmsCalibration()
      pollId = requestAnimationFrame(pollRms)
      return
    }
    if (rms > rmsSpeechThreshold) {
      voiced = true
      onPartial?.('…')
      clearTimeout(silenceTimer)
      silenceTimer = setTimeout(() => commitUtterance(), SILENCE_MS)
    }
    pollId = requestAnimationFrame(pollRms)
  }

  async function startMediaListen() {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
        sampleRate: { ideal: 48000 },
      },
    })
    audioCtx = new AudioContext({ sampleRate: 48000 })
    if (audioCtx.state === 'suspended') await audioCtx.resume()
    const src = audioCtx.createMediaStreamSource(mediaStream)
    analyser = audioCtx.createAnalyser()
    analyser.fftSize = 2048
    src.connect(analyser)
    useWebSpeech = false
    rmsSpeechThreshold = RMS_SPEECH_BASE
    calibrating = true
    calibSamples = []
    calibStartedAt = Date.now()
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
    await unlockAudio()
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
    if (speaking) stopSpeaking()
    void setCaptureLive(true)
    if (!useWebSpeech && mediaStream) {
      setState('listening')
      startRecorder()
      return
    }
    if (!useWebSpeech && hasMediaStt() && typeof transcribe === 'function') {
      setState('listening')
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

  function cleanupAudio() {
    if (activeAudio) {
      try {
        activeAudio.pause()
        activeAudio.src = ''
      } catch {
        /* ignore */
      }
      activeAudio = null
    }
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl)
      activeObjectUrl = null
    }
  }

  function normVoiceName(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
  }

  function ensureVoicesLoaded() {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      return Promise.resolve([])
    }
    const ready = window.speechSynthesis.getVoices?.() || []
    if (ready.length) return Promise.resolve(ready)
    return new Promise((resolve) => {
      let settled = false
      const finish = () => {
        if (settled) return
        const voices = window.speechSynthesis.getVoices?.() || []
        if (!voices.length) return
        settled = true
        window.speechSynthesis.removeEventListener?.('voiceschanged', finish)
        resolve(voices)
      }
      window.speechSynthesis.addEventListener?.('voiceschanged', finish)
      window.speechSynthesis.onvoiceschanged = finish
      window.speechSynthesis.getVoices?.()
      setTimeout(() => {
        if (settled) return
        settled = true
        window.speechSynthesis.removeEventListener?.('voiceschanged', finish)
        resolve(window.speechSynthesis.getVoices?.() || [])
      }, 900)
    })
  }

  function voiceScore(v) {
    const name = String(v.name || '').toLowerCase()
    let score = 0
    if (/premium|enhanced|neural|natural|google|microsoft|online/i.test(name)) score += 4
    if (v.localService === false) score += 2
    if (/monica|paulina|lucia|elvira|helena|laura|sabina|mujer|female/i.test(name)) score += 1
    return score
  }

  function pickVoice() {
    const opts = typeof getTtsOptions === 'function' ? getTtsOptions() || {} : {}
    const voices = window.speechSynthesis.getVoices?.() || []
    if (opts?.voiceURI) {
      const hit = voices.find((v) => v.voiceURI === opts.voiceURI)
      if (hit) return hit
    }
    if (opts?.voiceName) {
      const want = normVoiceName(opts.voiceName)
      const byName = voices.find((v) => normVoiceName(v.name) === want)
      if (byName) return byName
      const partial = voices.find(
        (v) => normVoiceName(v.name).includes(want) || want.includes(normVoiceName(v.name)),
      )
      if (partial) return partial
    }
    if (opts?.voiceURI) {
      const tail = String(opts.voiceURI).split(/[/\\]/).pop()?.toLowerCase() || ''
      if (tail) {
        const byTail = voices.find((v) => String(v.voiceURI).toLowerCase().includes(tail))
        if (byTail) return byTail
      }
    }
    const wantLang = opts?.lang || lang
    const es = voices.filter(
      (v) =>
        new RegExp(`^${String(wantLang).slice(0, 2)}`, 'i').test(v.lang) ||
        /spanish|español/i.test(v.name),
    )
    const ranked = [...es].sort((a, b) => voiceScore(b) - voiceScore(a))
    return ranked[0] || es[0] || null
  }

  function clearTtsKeepAlive() {
    clearInterval(ttsKeepAlive)
    ttsKeepAlive = 0
  }

  function pumpTts() {
    if (ttsBusy) return
    const next = ttsQueue.shift()
    if (!next) {
      ttsBusy = false
      clearTtsKeepAlive()
      void setCaptureLive(true)
      if (speaking) setState(wantListen && !paused ? 'listening' : 'idle')
      if (resumeAfterTts && wantListen) {
        resumeAfterTts = false
        paused = false
        resumeListening()
      }
      notifyIdle()
      return
    }
    const opts = typeof getTtsOptions === 'function' ? getTtsOptions() || {} : {}
    const useNeural = opts.ttsEngine !== 'browser' && typeof synthesize === 'function'
    if (!useNeural && (typeof window === 'undefined' || !window.speechSynthesis)) {
      ttsQueue = []
      ttsBusy = false
      void setCaptureLive(true)
      if (resumeAfterTts && wantListen) {
        resumeAfterTts = false
        resumeListening()
      } else if (speaking) {
        setState(wantListen && !paused ? 'listening' : 'idle')
      }
      notifyIdle()
      return
    }
    ttsBusy = true
    spokenText = next
    const gen = ttsGeneration
    haltRecognition()
    stopRecorder()
    paused = false
    setState('speaking')
    void setCaptureLive(false).then(() => {
      if (gen !== ttsGeneration) return
      if (useNeural) speakNeuralChunk(next, gen)
      else void speakBrowserChunk(next, gen)
    })
  }

  async function speakNeuralChunk(next, gen) {
    if (gen !== ttsGeneration) return
    const opts = typeof getTtsOptions === 'function' ? getTtsOptions() || {} : {}
    let finished = false
    const finish = () => {
      if (finished || gen !== ttsGeneration) return
      finished = true
      clearTimeout(watchdog)
      cleanupAudio()
      ttsBusy = false
      pumpTts()
    }
    const watchdog = setTimeout(finish, Math.min(45000, Math.max(8000, next.length * 180)))

    const synthOnce = () =>
      synthesize?.(next, {
        voice: opts.neuralVoice,
        rate: opts.rate,
        pitch: opts.pitch,
      })

    try {
      let result = await synthOnce()
      if (gen !== ttsGeneration || finished) return
      let b64 = result?.audio
      if (!b64) {
        result = await synthOnce()
        b64 = result?.audio
      }
      if (!b64) throw new Error('empty-audio')

      const mime = result?.mime || 'audio/mpeg'
      const binary = atob(b64)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
      const blob = new Blob([bytes], { type: mime })

      try {
        await playAudioBlob(blob, gen)
      } catch {
        await unlockAudio()
        await playAudioBlob(blob, gen)
      }

      if (finished || gen !== ttsGeneration) return
      finish()
    } catch {
      if (finished || gen !== ttsGeneration) return
      finished = true
      clearTimeout(watchdog)
      cleanupAudio()
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        await speakBrowserChunk(next, gen)
      } else {
        ttsBusy = false
        onError?.('No pude reproducir la voz')
        pumpTts()
      }
    }
  }

  async function speakBrowserChunk(next, gen) {
    if (gen !== ttsGeneration) return
    await ensureVoicesLoaded()
    if (gen !== ttsGeneration) return
    const opts = typeof getTtsOptions === 'function' ? getTtsOptions() || {} : {}
    const utter = new SpeechSynthesisUtterance(next)
    utter.lang = opts.lang || lang
    const rate = Number(opts.rate)
    utter.rate = Number.isFinite(rate)
      ? Math.min(1.35, Math.max(0.75, rate))
      : isIos()
        ? 0.95
        : 0.95
    const pitch = Number(opts.pitch)
    utter.pitch = Number.isFinite(pitch) ? Math.min(1.3, Math.max(0.7, pitch)) : 1
    utter.volume = 1
    const voice = pickVoice()
    if (voice) utter.voice = voice
    let finished = false
    const finish = () => {
      if (finished || gen !== ttsGeneration) return
      finished = true
      clearTimeout(watchdog)
      clearTtsKeepAlive()
      ttsBusy = false
      pumpTts()
    }
    const watchdog = setTimeout(finish, Math.min(45000, Math.max(6000, next.length * 140)))
    utter.onstart = () => {
      if (gen !== ttsGeneration) return
      paused = false
      setState('speaking')
    }
    utter.onend = finish
    utter.onerror = finish
    clearTtsKeepAlive()
    ttsKeepAlive = setInterval(() => {
      if (finished || gen !== ttsGeneration) {
        clearTtsKeepAlive()
        return
      }
      try {
        if (window.speechSynthesis.paused) window.speechSynthesis.resume()
      } catch {
        /* ignore */
      }
    }, 4000)
    try {
      window.speechSynthesis.speak(utter)
      if (isIos()) {
        window.speechSynthesis.pause()
        window.speechSynthesis.resume()
      }
    } catch {
      finish()
    }
  }

  function enqueueSpeak(text) {
    const clean = sanitizeSpeak(text)
    if (!clean) return
    ttsQueue.push(clean)
    pumpTts()
  }

  function stopSpeaking() {
    ttsGeneration += 1
    ttsQueue = []
    ttsBusy = false
    resumeAfterTts = false
    clearTtsKeepAlive()
    cleanupAudio()
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
    void setCaptureLive(Boolean(wantListen && !paused))
    if (speaking) setState(wantListen && !paused ? 'listening' : 'idle')
    notifyIdle()
  }

  async function speak(text, { resumeListen = false } = {}) {
    const clean = sanitizeSpeak(text)
    if (!clean) {
      if (resumeListen && wantListen) resumeListening()
      return false
    }
    await preparePlayback()
    ttsGeneration += 1
    ttsQueue = []
    ttsBusy = false
    clearTtsKeepAlive()
    if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel()
    await waitMs(isIos() ? 80 : 20)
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
    clearTimeout(thinkingTimer)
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
    preparePlayback,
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
