import { useEffect, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { onSoundChange, setSoundEnabled, sound } from '../lib/sound'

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
