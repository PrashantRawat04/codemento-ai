import { useEffect, useState } from 'react'
import { Award, BookOpen, CalendarDays, Check, Flame, Gamepad2, LoaderCircle, RefreshCw, Sparkles, Terminal, TrendingUp } from 'lucide-react'
import { api } from './api'

const badgeIcons = { terminal: Terminal, check: Check, flame: Flame, repeat: RefreshCw, gamepad: Gamepad2, calendar: CalendarDays }

export default function PhaseTwoView({ onSelectProblem }) {
  const [data, setData] = useState(null)
  const [library, setLibrary] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true); setError('')
    const results = await Promise.allSettled([api.learningDashboard(), api.learningLibrary()])
    if (results[0].status === 'fulfilled') setData(results[0].value)
    else setError(results[0].reason.message)
    if (results[1].status === 'fulfilled') setLibrary(results[1].value)
    setLoading(false)
  }

  useEffect(() => { load() }, [])
  const stats = data?.stats || {}
  const maxRuns = Math.max(1, ...(data?.activity || []).map((day) => day.runs))

  return <div className="phase-two-view">
    <header className="phase-head">
      <div><div className="phase-kicker"><Sparkles size={15}/> YOUR PERSONAL LEARNING PLAN</div><h1>Make room for <span>aha.</span></h1><p>Practice signals shape your next steps. Your activity and completed challenges stay tied to your account.</p></div>
      <button className="leaderboard-refresh" onClick={load} disabled={loading}>{loading ? <LoaderCircle size={16} className="spin"/> : <RefreshCw size={16}/>} Refresh</button>
    </header>
    {error && <div className="phase-error">{error} <button onClick={load}>Try again</button></div>}
    <section className="phase-metrics">
      <article><span>Challenges solved</span><strong>{stats.solved_problems || 0}</strong><small>of the current problem set</small></article>
      <article><span>Accepted runs</span><strong>{stats.success_rate || 0}<i>%</i></strong><small>{stats.accepted_runs || 0} successful compiler submissions</small></article>
      <article><span>Practice days</span><strong>{stats.active_days || 0}</strong><small>different days with a run</small></article>
      <article><span>Learning XP</span><strong>{stats.total_xp || 0}</strong><small>{stats.quiz_runs || 0} quiz sprints completed</small></article>
    </section>
    <div className="phase-grid">
      <section className="phase-card phase-recommendations"><div className="phase-card-heading"><div><span className="phase-eyebrow">YOUR NEXT STEPS</span><h2>Recommended practice</h2></div><TrendingUp size={20}/></div>
        {!data?.recommendations?.length ? <p className="phase-empty">Run a challenge to start shaping recommendations. Your daily challenge is ready in the left rail.</p> : <div className="phase-recommendation-list">{data.recommendations.map((item) => <button key={item.slug} onClick={() => onSelectProblem(item.slug)}><span className="phase-rec-icon"><BookOpen size={16}/></span><span className="phase-rec-copy"><strong>{item.title}</strong><small>{item.topic} · {item.difficulty} · {item.reason}</small></span><span className="phase-rec-action">Practice →</span></button>)}</div>}
      </section>
      <section className="phase-card"><div className="phase-card-heading"><div><span className="phase-eyebrow">LAST 14 DAYS</span><h2>Your practice rhythm</h2></div><CalendarDays size={20}/></div><div className="phase-activity" aria-label="Code submissions per day">{(data?.activity || []).map((day) => <div key={day.date} title={`${day.date}: ${day.runs} runs`}><span style={{height: `${Math.max(day.runs ? 14 : 5, day.runs / maxRuns * 100)}%`}} className={day.runs ? 'has-runs' : ''}/><small>{new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, {weekday:'narrow'})}</small></div>)}</div><p className="phase-card-foot">{stats.total_runs || 0} total compiler runs · {stats.saved_problems || 0} saved challenges</p></section>
    </div>
    <div className="phase-grid phase-grid-bottom">
      <section className="phase-card"><div className="phase-card-heading"><div><span className="phase-eyebrow">SKILL MAP</span><h2>Learning paths</h2></div><BookOpen size={20}/></div>{loading && !data ? <div className="phase-loading"><LoaderCircle size={17} className="spin"/> Calculating your paths…</div> : <div className="phase-path-list">{(data?.paths || []).map((path) => <div key={path.topic}><div><strong>{path.topic}</strong><span>{path.completed}/{path.problem_count} challenges · {path.recommendation}</span></div><b>{path.completion_percent}%</b><i><span style={{width:`${path.completion_percent}%`}}/></i></div>)}</div>}</section>
      <section className="phase-card"><div className="phase-card-heading"><div><span className="phase-eyebrow">MILESTONES</span><h2>Badges</h2></div><Award size={20}/></div><div className="phase-badge-grid">{(data?.badges || []).map((badge) => { const Icon = badgeIcons[badge.icon] || Award; return <article className={badge.earned ? 'earned' : ''} key={badge.id}><span><Icon size={16}/></span><strong>{badge.name}</strong><small>{badge.description}</small>{badge.earned && <i>Earned</i>}</article> })}</div></section>
    </div>
    <section className="phase-card phase-library"><div className="phase-card-heading"><div><span className="phase-eyebrow">GROUNDED AI TUTOR</span><h2>{library?.title || 'Learning library'}</h2></div><Sparkles size={20}/></div><div className="phase-library-summary"><strong>{library?.lesson_count || '—'} learning notes</strong><span>{library?.word_count?.toLocaleString() || '—'} words · LangChain retrieval · BGE embeddings · FAISS vector search</span></div><div className="phase-topic-cloud">{(library?.topics || []).map((topic) => <span key={topic}>{topic}</span>)}</div><p className="phase-card-foot">Notes are split into focused passages and retrieved for AI tutor questions. Index and embedding-model details appear in workspace settings.</p></section>
  </div>
}
