import { motion } from 'framer-motion'
import orb from '../assets/orb.png'

/**
 * A chrome orb that streaks across the top of the page every so often, trail behind it,
 * the way a sleigh floats across a holiday storefront. Purely decorative.
 */
export function FloatingOrb() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+44px)] z-40 h-16 overflow-hidden lg:top-[-10px]">
      <motion.img
        src={orb}
        alt=""
        className="absolute h-12 w-auto drop-shadow-[0_0_14px_rgb(255_255_255_/_0.35)]"
        initial={{ x: '110vw' }}
        animate={{ x: ['110vw', '-40vw'], y: [4, -2, 5, -1, 4], rotate: [0, -2, 1, 0] }}
        transition={{ duration: 9, ease: [0.45, 0, 0.55, 1], repeat: Infinity, repeatDelay: 20, delay: 2.5 }}
      />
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
