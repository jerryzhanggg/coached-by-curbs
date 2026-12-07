import { useEffect, useState } from 'react'
import { Music, Volume2, VolumeX } from 'lucide-react'
import { onSoundChange, setHumEnabled, setSoundEnabled, sound } from '../lib/sound'

export function SoundToggle({ withLabel = false, className = '' }: { withLabel?: boolean; className?: string }) {
  const [on, setOn] = useState(sound.enabled)
  useEffect(() => {
    const off = onSoundChange(() => setOn(sound.enabled))
    return () => {
      off()
    }
  }, [])
  const Icon = on ? Volume2 : VolumeX
  return (
    <button type="button" onClick={() => setSoundEnabled(!on)} aria-label={on ? 'Mute sounds' : 'Turn sounds on'} className={className}>
      <Icon size={18} /> {withLabel && (on ? 'Sound on' : 'Sound off')}
    </button>
  )
}

/** Turns the "Orbit" theme song on or off (sound effects keep working). */
export function ThemeToggle({ withLabel = false, className = '' }: { withLabel?: boolean; className?: string }) {
  const [on, setOn] = useState(sound.hum)
  const [muted, setMuted] = useState(!sound.enabled)
  useEffect(() => {
    const off = onSoundChange(() => {
      setOn(sound.hum)
      setMuted(!sound.enabled)
    })
    return () => {
      off()
    }
  }, [])
  const playing = on && !muted
  return (
    <button
      type="button"
      onClick={() => {
        if (muted) {
          setSoundEnabled(true)
          setHumEnabled(true)
        } else setHumEnabled(!on)
      }}
      aria-label={playing ? 'Turn off theme song' : 'Turn on theme song'}
      className={className}
    >
      <span className="relative">
        <Music size={18} className={playing ? 'text-mint' : ''} />
        {!playing && <span className="absolute left-1/2 top-1/2 h-[2px] w-5 -translate-x-1/2 -translate-y-1/2 -rotate-45 rounded bg-current" />}
      </span>
      {withLabel && (playing ? 'Theme on' : 'Theme off')}
    </button>
  )
}
