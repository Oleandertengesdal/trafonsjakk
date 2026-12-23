// Short sounds for online games, made in the browser with Web Audio: no sound files to load or license.
// Browsers only allow sound after the person has touched the page, so the game page calls
// unlockSound() on every tap (phones suspend audio again in the background); until then sounds are skipped.

const SETTING = 'tf-sound'

let ctx: AudioContext | null = null

type AudioContextClass = typeof AudioContext

function audio(): AudioContext | null {
  try {
    if (!ctx) {
      const Ctor: AudioContextClass | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext
      if (!Ctor) return null
      ctx = new Ctor()
    }
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    return ctx
  } catch {
    return null
  }
}

/** Call from a tap or click: lets the page make sounds later (browsers' autoplay rule). */
export function unlockSound() {
  audio()
}

/** Whether sounds are on (the default), remembered on this device. */
export function soundOn(): boolean {
  try {
    return localStorage.getItem(SETTING) !== 'off'
  } catch {
    return true
  }
}

export function setSoundOn(on: boolean) {
  try {
    if (on) localStorage.removeItem(SETTING)
    else localStorage.setItem(SETTING, 'off')
  } catch {
    // storage blocked: the choice lasts until the page is closed
  }
}

function tone(a: AudioContext, frequency: number, startIn: number, seconds: number, volume: number) {
  const at = a.currentTime + startIn
  const osc = a.createOscillator()
  const gain = a.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(frequency, at)
  // A quick fade in and out, so it clicks softly instead of popping
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
  osc.connect(gain)
  gain.connect(a.destination)
  osc.start(at)
  osc.stop(at + seconds + 0.02)
}

function play(notes: [frequency: number, startIn: number, seconds: number, volume: number][]) {
  // Only use audio a tap has already switched on: starting it here would be refused anyway
  const a = ctx
  if (!soundOn() || !a || a.state !== 'running') return
  for (const [f, s, d, v] of notes) tone(a, f, s, d, v)
}

/** A piece was moved: a short wooden "tock". */
export function playMove() {
  play([
    [520, 0, 0.09, 0.25],
    [780, 0, 0.05, 0.08],
  ])
}

/** Under ten seconds on your clock: three quick high beeps. */
export function playLowTime() {
  play([
    [1040, 0, 0.08, 0.2],
    [1040, 0.14, 0.08, 0.2],
    [1040, 0.28, 0.08, 0.2],
  ])
}

/** A piece was taken: the same "tock", heavier, with a click before it. */
export function playCapture() {
  play([
    [1150, 0, 0.03, 0.12],
    [390, 0.02, 0.12, 0.3],
    [620, 0.02, 0.06, 0.1],
  ])
}

/** Check: the "tock" and a short rising ping. */
export function playCheck() {
  play([
    [520, 0, 0.08, 0.22],
    [880, 0.05, 0.12, 0.14],
  ])
}

/** The game is over: up for a win, level for a draw, down for a loss. */
export function playEnd(how: 'won' | 'drawn' | 'lost') {
  const notes = { won: [523, 659, 784], drawn: [523, 523], lost: [523, 440, 349] }[how]
  play(notes.map((f, i) => [f, i * 0.13, i === notes.length - 1 ? 0.35 : 0.14, 0.16]))
}
