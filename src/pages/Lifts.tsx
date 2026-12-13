import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Dumbbell, Play, Plus, Star, TrendingUp } from 'lucide-react'
import { GymMode } from '../components/GymMode'
import { must, supabase } from '../lib/supabase'
import { chrome } from '../lib/sound'
import { celebrate } from '../components/Flair'
import type { Lift, LiftSet, Session, SplitDay } from '../lib/supabase'
import { liftsForSession } from '../lib/plan'
import { isOwnVideo, todayISO } from '../lib/format'
import { EditSheet, GlowButton, Loading, PageTitle, numOrNull, str, textOrNull, useData } from '../components/ui'
import type { Field } from '../components/ui'
import { Sparkline } from '../components/TrendChart'


const LIFT_FIELDS: Field[] = [
  { key: 'exercise', label: 'Exercise', type: 'text' },
  { key: 'form_cue', label: 'Form cue', type: 'text' },
  { key: 'days', label: 'Days', type: 'text', placeholder: 'Push, SAL' },
  { key: 'target_sets', label: 'Recommended sets', type: 'number', step: '1', placeholder: '3' },
  { key: 'target_reps', label: 'Recommended reps', type: 'text', placeholder: '8–12' },
  { key: 'weight_lb', label: 'Weight (lb) — blank for bodyweight', type: 'number', step: '0.5' },
  { key: 'reps', label: 'Last reps', type: 'number', step: '1' },
  { key: 'video_url', label: 'Video link', type: 'url', placeholder: 'https://www.tiktok.com/…' },
  { key: 'sort_order', label: 'Order', type: 'number', step: '1' },
]

const SET_FIELDS: Field[] = [
  { key: 'date', label: 'Date', type: 'date' },
  { key: 'weight_lb', label: 'Weight (lb)', type: 'number', step: '0.5' },
  { key: 'reps', label: 'Reps', type: 'number', step: '1' },
]

async function load() {
  const [lifts, sets, sessions, split] = await Promise.all([
    supabase.from('lifts').select('*').order('sort_order'),
    supabase.from('lift_sets').select('*').order('date'),
    supabase.from('sessions').select('*').order('sort_order'),
    supabase.from('training_split').select('*').order('sort_order'),
  ])
  return { lifts: must<Lift[]>(lifts), sets: must<LiftSet[]>(sets), sessions: must<Session[]>(sessions), split: must<SplitDay[]>(split) }
}

export default function Lifts() {
  const { data, error, reload } = useData(load)
  const [chip, setChip] = useState<string>('All')
  const [editing, setEditing] = useState<Partial<Lift> | null>(null)
  const [logging, setLogging] = useState<Lift | null>(null)
  const [params, setParams] = useSearchParams()
  const gym = params.get('gym') === '1'
  const setGym = (on: boolean) => setParams(on ? { gym: '1' } : {}, { replace: true })
  if (!data) return <Loading error={error} />

  const chips = ['All', ...data.sessions.map((s) => s.name)]
  const chosen = data.sessions.find((s) => s.name === chip)
  const shown = chosen ? liftsForSession(data.lifts, chosen) : data.lifts

  return (
    <div>
      <PageTitle
        right={
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing({})} aria-label="Add a lift" className="pill grid h-10 w-10 place-items-center rounded-full border border-line text-dim">
              <Plus size={18} />
            </button>
            <GlowButton onClick={() => setGym(true)}>
              <Dumbbell size={16} /> Gym mode
            </GlowButton>
          </div>
        }
      >
        Lifts
      </PageTitle>
      <AnimatePresence>{gym && <GymMode lifts={data.lifts} sets={data.sets} sessions={data.sessions} split={data.split} onClose={() => setGym(false)} onSaved={reload} />}</AnimatePresence>
      <div className="no-scrollbar -mx-3 -mt-3 mb-1 flex gap-2 overflow-x-auto px-3 pb-3 pt-3">
        {chips.map((c) => (
          <button key={c} type="button" onClick={() => setChip(c)} className={`pill rounded-full px-4 py-1.5 text-sm font-semibold ${c === chip ? 'glow-btn chrome-fill text-chrome-ink' : 'border border-line text-dim'}`}>
            {c}
          </button>
        ))}
      </div>
      <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
        {shown.map((l, i) => {
          const history = data.sets.filter((s) => s.lift_id === l.id && s.weight_lb !== null).map((s) => Number(s.weight_lb))
          return (
            <motion.li key={l.id} className="card p-4" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
              <div className="flex items-start justify-between gap-3">
                <button type="button" onClick={() => setEditing(l)} className="min-w-0 text-left">
                  <p className="font-semibold">{l.exercise}</p>
                  {l.target_sets && l.target_reps && (
                    <p className="mt-1 inline-flex rounded-full border border-white/25 bg-white/5 px-2 py-0.5 text-xs font-semibold tabular-nums">
                      {l.target_sets} × {l.target_reps}
                    </p>
                  )}
                  {l.form_cue && <p className="mt-0.5 text-sm text-dim">{l.form_cue}</p>}
                </button>
                <div className="shrink-0 text-right">
                  <p className="font-display text-lg font-bold tabular-nums">{l.weight_lb === null ? 'BW' : `${Number(l.weight_lb)}`}<span className="text-xs text-dim">{l.weight_lb === null ? '' : ' lb'}</span></p>
                  <p className="text-xs text-dim">last: {l.reps ?? '—'} reps</p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-dim">{l.days}</span>
                  <Sparkline values={history} />
                </div>
                <div className="flex items-center gap-2">
                  {l.video_url && (
                    <a href={l.video_url} target="_blank" rel="noopener noreferrer" className={`pill inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${isOwnVideo(l.video_url) ? 'bg-white/10 text-chrome ring-1 ring-white/30' : 'border border-line text-dim'}`}>
                      {isOwnVideo(l.video_url) ? <Star size={13} /> : <Play size={13} />}
                      {isOwnVideo(l.video_url) ? 'Your video' : 'Form'}
                    </a>
                  )}
                  <button type="button" onClick={() => setLogging(l)} className="pill inline-flex items-center gap-1 rounded-full border border-white/30 px-3 py-1 text-xs font-semibold text-chrome">
                    <TrendingUp size={13} /> Log set
                  </button>
                </div>
              </div>
            </motion.li>
          )
        })}
      </ul>

      <EditSheet
        open={editing !== null}
        title={editing?.id ? 'Edit lift' : 'New lift'}
        fields={LIFT_FIELDS}
        initial={{
          exercise: str(editing?.exercise),
          form_cue: str(editing?.form_cue),
          days: str(editing?.days),
          weight_lb: str(editing?.weight_lb),
          target_sets: str(editing?.target_sets),
          target_reps: str(editing?.target_reps),
          reps: str(editing?.reps),
          video_url: str(editing?.video_url),
          sort_order: str(editing?.sort_order ?? data.lifts.length + 1),
        }}
        onClose={() => setEditing(null)}
        onSave={async (v) => {
          const exercise = textOrNull(v.exercise)
          if (!exercise) throw new Error('Give the lift a name')
          const row = {
            exercise,
            form_cue: textOrNull(v.form_cue),
            days: textOrNull(v.days),
            weight_lb: numOrNull(v.weight_lb),
            target_sets: numOrNull(v.target_sets),
            target_reps: textOrNull(v.target_reps),
            reps: numOrNull(v.reps),
            video_url: textOrNull(v.video_url),
            sort_order: numOrNull(v.sort_order),
          }
          if (editing?.id) must(await supabase.from('lifts').update(row).eq('id', editing.id))
          else must(await supabase.from('lifts').insert(row))
          reload()
        }}
        onDelete={
          editing?.id
            ? async () => {
                must(await supabase.from('lifts').delete().eq('id', editing.id as number))
                reload()
              }
            : undefined
        }
      />

      <EditSheet
        open={logging !== null}
        title={logging ? `Best set · ${logging.exercise}` : ''}
        fields={SET_FIELDS}
        initial={{ date: todayISO(), weight_lb: str(logging?.weight_lb), reps: str(logging?.reps) }}
        saveLabel="Log it"
        onClose={() => setLogging(null)}
        onSave={async (v) => {
          if (!logging) return
          const set = { lift_id: logging.id, date: String(v.date), weight_lb: numOrNull(v.weight_lb), reps: numOrNull(v.reps) }
          const best = Math.max(0, ...data.sets.filter((s) => s.lift_id === logging.id && s.weight_lb !== null).map((s) => Number(s.weight_lb)))
          if (set.weight_lb !== null && best > 0 && set.weight_lb > best) {
            setTimeout(() => {
              chrome.win()
              celebrate(`New PR · ${set.weight_lb} lb`, true)
            }, 450)
          }
          must(await supabase.from('lift_sets').insert(set))
          must(await supabase.from('lifts').update({ weight_lb: set.weight_lb, reps: set.reps }).eq('id', logging.id))
          reload()
        }}
      />
    </div>
  )
}
