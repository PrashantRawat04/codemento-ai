import { Clock3, History, LoaderCircle, RefreshCw, Terminal } from 'lucide-react'

const labelFor = (slug = '') => slug.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())

export default function SubmissionsView({ runs, loading, error, onRefresh }) {
  return <div className="submissions-view">
    <header className="submissions-head"><div><div className="leaderboard-kicker"><History size={15}/> YOUR PRACTICE</div><h1>Every run<br/><span>moves you forward.</span></h1><p>Your recent compiler feedback, all in one place.</p></div><div className="submissions-art"><Terminal size={31}/></div></header>
    <section className="submissions-card"><div className="leaderboard-card-head"><div><span className="leaderboard-eyebrow">LATEST ACTIVITY</span><h2>Recent runs</h2></div><button className="leaderboard-refresh" onClick={onRefresh} disabled={loading}>{loading ? <LoaderCircle size={16} className="spin"/> : <RefreshCw size={16}/>} Refresh</button></div>
      {loading && !runs.length ? <div className="leaderboard-empty"><LoaderCircle className="spin" size={20}/> Loading your runs…</div> : error ? <div className="leaderboard-empty leaderboard-error">{error}</div> : !runs.length ? <div className="leaderboard-empty"><Terminal size={22}/> Run your first program and it will show up here.</div> : <div className="submission-list">{runs.map((run) => <article className="submission-row" key={run.id}><span className={`submission-icon ${run.status?.toLowerCase().includes('accepted') ? 'accepted' : run.status?.toLowerCase().includes('error') ? 'failed' : ''}`}><Terminal size={17}/></span><div className="submission-main"><strong>{labelFor(run.problem_slug) || 'Playground'}</strong><span>{run.language_name}</span></div><div className="submission-status"><strong>{run.status}</strong><span>{run.time ? `${run.time}s` : '—'}</span></div><time><Clock3 size={13}/>{new Date(run.created_at).toLocaleString([], {dateStyle:'medium',timeStyle:'short'})}</time></article>)}</div>}
    </section>
  </div>
}
