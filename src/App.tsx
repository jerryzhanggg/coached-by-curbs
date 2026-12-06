import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { BrowserRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ChartLine, Dumbbell, House, LogOut, NotebookPen, Salad } from 'lucide-react'
import { supabase } from './lib/supabase'
import { Logo } from './components/ui'
import Login from './pages/Login'
import Home from './pages/Home'
import Log from './pages/Log'
import Progress from './pages/Progress'
import Lifts from './pages/Lifts'
import Plan from './pages/Plan'

const TABS = [
  { to: '/', label: 'Home', icon: House },
  { to: '/log', label: 'Log', icon: NotebookPen },
  { to: '/progress', label: 'Progress', icon: ChartLine },
  { to: '/lifts', label: 'Lifts', icon: Dumbbell },
  { to: '/plan', label: 'Plan', icon: Salad },
]

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  return (
    <>
      <div className="aurora" />
      <div className="relative z-10 min-h-svh">
        {session === undefined ? null : session ? (
          <BrowserRouter>
            <Shell />
          </BrowserRouter>
        ) : (
          <Login />
        )}
      </div>
    </>
  )
}

function Shell() {
  const location = useLocation()
  return (
    <div className="mx-auto flex min-h-svh max-w-lg flex-col">
      <header className="pt-safe sticky top-0 z-30 bg-ink/60 backdrop-blur-xl">
        <div className="flex items-center justify-between px-5 py-3">
          <NavLink to="/" aria-label="Home">
            <Logo className="h-8" />
          </NavLink>
          <button type="button" onClick={() => void supabase.auth.signOut()} className="rounded-full p-2 text-dim hover:text-text" aria-label="Sign out">
            <LogOut size={18} />
          </button>
        </div>
      </header>
      <main className="flex-1 px-4 pb-32 pt-2">
        <AnimatePresence mode="wait">
          <motion.div key={location.pathname} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }}>
            <Routes location={location}>
              <Route path="/" element={<Home />} />
              <Route path="/log" element={<Log />} />
              <Route path="/progress" element={<Progress />} />
              <Route path="/lifts" element={<Lifts />} />
              <Route path="/plan" element={<Plan />} />
              <Route path="*" element={<Home />} />
            </Routes>
          </motion.div>
        </AnimatePresence>
      </main>
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-lg justify-around px-2 pt-2">
          {TABS.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `relative flex w-16 flex-col items-center gap-1 pb-2 text-[11px] font-semibold ${isActive ? 'text-chrome' : 'text-dim'}`}>
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId="tab-glow" className="absolute -top-2 h-0.5 w-8 rounded-full bg-chrome shadow-[0_0_12px_2px_rgb(255_255_255_/_0.6)]" />}
                  <Icon size={22} className={isActive ? 'drop-shadow-[0_0_8px_rgb(255_255_255_/_0.7)]' : ''} />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
