import { motion } from 'framer-motion'
import katana from '../assets/katana.svg'

/**
 * The katana that glides across the top of the page every so often, leaving a few sparkles,
 * the way a sleigh floats across a holiday storefront. Purely decorative.
 */
export function FloatingKatana() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+50px)] z-40 h-12 overflow-hidden lg:top-[-6px]">
      <motion.div
        className="absolute flex items-center"
        initial={{ x: '-30vw' }}
        animate={{ x: ['-30vw', '120vw'], y: [0, -3, 2, -3, 0] }}
        transition={{ duration: 14, ease: 'linear', repeat: Infinity, repeatDelay: 18, delay: 3 }}
      >
        <div className="mr-2 flex gap-3">
          {[0, 1, 2].map((i) => (
            <motion.span
              key={i}
              className="block h-1.5 w-1.5 rotate-45 bg-white"
              animate={{ opacity: [0, 1, 0], scale: [0.4, 1, 0.4] }}
              transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.3 }}
            />
          ))}
        </div>
        <img src={katana} alt="" className="h-3 w-auto opacity-90 drop-shadow-[0_0_10px_rgb(255_255_255_/_0.5)]" />
      </motion.div>
    </div>
  )
}

const LINES = ['COACHED BY CURBS', 'SELF-COACHED', 'EST. 2026', 'TRUST THE WEEKLY AVERAGE', 'PROTEIN FIRST', 'STEPS EVERY DAY', 'NO EGO LIFTING']

/** A thin strip of slowly scrolling text under the header. */
export function Ticker() {
  const row = LINES.join('  ✦  ') + '  ✦  '
  return (
    <div aria-hidden className="relative overflow-hidden border-y border-line bg-ink/50 py-1.5">
      <div className="ticker flex w-max whitespace-nowrap font-display text-[11px] font-semibold tracking-[0.3em] text-dim">
        <span className="px-2">{row}</span>
        <span className="px-2">{row}</span>
      </div>
    </div>
  )
}

/** A heading whose letters rise in one after another, in shimmering chrome. */
export function RevealText({ text, className = '' }: { text: string; className?: string }) {
  return (
    <span className={`inline-block ${className}`} aria-label={text}>
      {text.split('').map((ch, i) => (
        <motion.span
          key={`${ch}-${i}`}
          aria-hidden
          className="chrome-text inline-block"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.04, duration: 0.45, ease: 'easeOut' }}
        >
          {ch === ' ' ? ' ' : ch}
        </motion.span>
      ))}
    </span>
  )
}
