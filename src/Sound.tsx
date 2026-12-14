import { useEffect, useRef, useState } from 'react'

// An original, slowly evolving chord. No audio is created before a gesture.
function soundtrack() {
  const ctx = new AudioContext()
  const master = ctx.createGain()
  master.gain.value = 0
  master.connect(ctx.destination)
  const tones = [55, 82.41, 110, 164.81, 220.4, 246.94, 329.63]
  tones.forEach((pitch, i) => {
    const osc = ctx.createOscillator()
    osc.frequency.value = pitch
    osc.type = i === 0 ? 'triangle' : 'sine'
    const volume = ctx.createGain()
    volume.gain.value = 0.18 / (1 + i)
    const pulse = ctx.createOscillator()
    pulse.frequency.value = 0.045 + i * 0.012
    const depth = ctx.createGain()
    depth.gain.value = volume.gain.value * 0.9
    pulse.connect(depth).connect(volume.gain)
    osc.connect(volume).connect(master)
    pulse.start()
    osc.start()
  })
  return {ctx, master}
}

export function Sound() {
  const audio = useRef<ReturnType<typeof soundtrack> | null>(null)
  const [on, setOn] = useState(false)
  useEffect(() => () => { void audio.current?.ctx.close() }, [])
  useEffect(() => {
    if (!on) return
    const pause = () => {
      const ctx = audio.current?.ctx
      if (document.hidden) void ctx?.suspend()
      else void ctx?.resume()
    }
    document.addEventListener('visibilitychange', pause)
    return () => document.removeEventListener('visibilitychange', pause)
  }, [on])
  if (!window.AudioContext) return null
  function toggle() {
    if (on) {
      const audioOut = audio.current!
      audioOut.master.gain.setTargetAtTime(0, audioOut.ctx.currentTime, 0.065)
      setTimeout(() => void audioOut.ctx.close(), 450)
      audio.current = null
    } else {
      const out = audio.current = soundtrack()
      void out.ctx.resume()
      out.master.gain.setTargetAtTime(0.42, out.ctx.currentTime, 0.5)
    }
    setOn(!on)
  }
  return <button className="sound" type="button" aria-pressed={on} aria-label="Ambient sound" onClick={toggle}>
    <span className="wave" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/></span>
    <span>Sound {on ? 'on' : 'off'}</span>
  </button>
}
