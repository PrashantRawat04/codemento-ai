import { Award, Crown, LoaderCircle, Medal, RefreshCw, Sparkles, Trophy } from 'lucide-react'

const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

export default function LeaderboardView({ entries, account, progress, loading, error, onRefresh }) {
  const myPlace = entries.find((entry) => entry.user_id === account.id)?.rank
  const medals = [<Crown size={18}/>, <Medal size={18}/>, <Award size={18}/>]
  return <div className="leaderboard-view">
    <div className="leaderboard-head">
      <div><div className="leaderboard-kicker"><Sparkles size={15}/> CODEMENTO COMMUNITY</div><h1>Small wins.<br/><span>Big momentum.</span></h1><p>Practice a little, earn XP, and see how far you’ve come.</p></div>
      <div className="leaderboard-art"><Trophy size={35}/><span>✦</span></div>
    </div>
    <div className="leaderboard-stats">
      <div className="leaderboard-stat"><span>YOUR TOTAL XP</span><strong>{progress?.total_xp || 0}<small> XP</small></strong></div>
      <div className="leaderboard-stat"><span>PERSONAL BEST</span><strong>{progress?.best_quiz_score || 0}<small> XP</small></strong></div>
      <div className="leaderboard-stat"><span>QUIZ SPRINTS</span><strong>{progress?.quiz_runs || 0}</strong></div>
      <div className="leaderboard-stat my-rank"><span>YOUR RANK</span><strong>{myPlace ? `#${myPlace}` : '—'}</strong></div>
    </div>
    <section className="leaderboard-card">
      <div className="leaderboard-card-head"><div><span className="leaderboard-eyebrow">ALL-TIME</span><h2>Leaderboard</h2></div><button className="leaderboard-refresh" onClick={onRefresh} disabled={loading} aria-label="Refresh leaderboard">{loading ? <LoaderCircle size={16} className="spin"/> : <RefreshCw size={16}/>} Refresh</button></div>
      <div className="leaderboard-columns"><span>RANK & LEARNER</span><span>BEST SPRINT</span><span>TOTAL XP</span></div>
      {loading && !entries.length ? <div className="leaderboard-empty"><LoaderCircle className="spin" size={20}/> Loading the standings…</div> : error ? <div className="leaderboard-empty leaderboard-error">{error}</div> : !entries.length ? <div className="leaderboard-empty"><Trophy size={22}/> Your first quiz score will start the leaderboard.</div> : <div className="leaderboard-rows">{entries.map((entry) => <div className={`leaderboard-row ${entry.user_id === account.id ? 'is-you' : ''}`} key={entry.user_id}><div className="leaderboard-person"><span className={`leaderboard-rank rank-${entry.rank}`}>{entry.rank <= 3 ? medals[entry.rank - 1] : entry.rank}</span><span className="leaderboard-avatar">{initials(entry.full_name)}</span><span className="leaderboard-name">{entry.full_name}{entry.user_id === account.id && <small>YOU</small>}</span></div><span className="leaderboard-best">{entry.best_quiz_score} XP <small>· {entry.quiz_runs} {entry.quiz_runs === 1 ? 'sprint' : 'sprints'}</small></span><strong className="leaderboard-total">{entry.total_xp} <small>XP</small></strong></div>)}</div>}
      <p className="leaderboard-note">Earn XP in completed Code Arcade sprints and first-time accepted challenge runs. Practice consistently to grow your total.</p>
    </section>
  </div>
}
