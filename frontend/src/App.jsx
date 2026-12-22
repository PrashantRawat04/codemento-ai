import { useEffect, useMemo, useRef, useState } from 'react'
import Editor from '@monaco-editor/react'
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Bot, CalendarDays, Check, ChevronDown,
  CircleHelp, Clock3, Code2, Command, Compass, FileCode2, Gamepad2, History, Lightbulb,
  LoaderCircle, LogOut, Menu, MessageCircle, MoreHorizontal, Play, Plus, Search,
  Send, Settings2, Sparkles, Terminal, Trophy, X,
} from 'lucide-react'
import { api } from './api'
import AuthScreen from './AuthScreen'
import LeaderboardView from './LeaderboardView'
import SubmissionsView from './SubmissionsView'
import PhaseTwoView from './PhaseTwoView'

const escapeCode = (text) => text || ''
const languageFamilies = [
  ['python', /python/i], ['javascript', /javascript|node\.js/i], ['typescript', /typescript/i],
  ['java', /java(?!script|fx)/i], ['cpp', /c\+\+|cpp/i], ['c', /^c\s*\(/i],
  ['csharp', /c#|c sharp/i], ['go', /^go\b/i], ['rust', /rust/i], ['kotlin', /kotlin/i],
  ['swift', /swift/i], ['ruby', /ruby/i], ['php', /php/i], ['dart', /dart/i], ['sql', /^sql/i],
]
const rankLanguages = (items) => {
  const families = new Map()
  for (const item of items) {
    const family = languageFamilies.find(([, pattern]) => pattern.test(item.name))?.[0]
    if (!family) continue
    const current = families.get(family)
    const version = (name) => (name.match(/\d+(?:\.\d+)*/g) || []).flatMap((part) => part.split('.')).map(Number)
    const compareVersion = (left, right) => {
      const a = version(left); const b = version(right)
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0)
      }
      return 0
    }
    const preferredCompiler = (name) => family === 'cpp' || family === 'c' ? (/gcc/i.test(name) ? 1 : 0) : 0
    if (!current || preferredCompiler(item.name) > preferredCompiler(current.name)
      || (preferredCompiler(item.name) === preferredCompiler(current.name) && compareVersion(item.name, current.name) > 0)) families.set(family, item)
  }
  return languageFamilies.map(([family]) => families.get(family)).filter(Boolean)
}
const findStarter = (starter, languageName = '') => {
  const keys = Object.keys(starter)
  const exact = keys.find((key) => key.toLowerCase() === languageName.toLowerCase())
  if (exact) return exact
  const direct = keys.find((key) => languageName.toLowerCase().includes(key.toLowerCase()))
  if (direct) return direct
  const family = languageFamilies.find(([, pattern]) => pattern.test(languageName))?.[0]
  if (!family) return undefined
  return keys.find((key) => languageFamilies.find(([, pattern]) => pattern.test(key))?.[0] === family)
}
const editorSyntax = (languageName = '') => {
  const family = languageFamilies.find(([, pattern]) => pattern.test(languageName))?.[0]
  return ({ python: 'python', javascript: 'javascript', typescript: 'typescript', java: 'java', cpp: 'cpp', c: 'c', csharp: 'csharp', go: 'go', rust: 'rust', kotlin: 'kotlin', swift: 'swift', ruby: 'ruby', php: 'php', dart: 'dart', sql: 'sql' })[family] || 'plaintext'
}
const sourceFilename = (languageName = '') => {
  const family = languageFamilies.find(([, pattern]) => pattern.test(languageName))?.[0]
  return ({ python: 'solution.py', javascript: 'solution.js', typescript: 'solution.ts', java: 'Main.java', cpp: 'solution.cpp', c: 'solution.c', csharp: 'Program.cs', go: 'solution.go', rust: 'solution.rs', kotlin: 'Main.kt', swift: 'solution.swift', ruby: 'solution.rb', php: 'solution.php', dart: 'solution.dart', sql: 'solution.sql' })[family] || 'solution.txt'
}

function App() {
  const [account, setAccount] = useState(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [problems, setProblems] = useState([])
  const [languages, setLanguages] = useState([])
  const [selectedProblem, setSelectedProblem] = useState(null)
  const [language, setLanguage] = useState(null)
  const [source, setSource] = useState('')
  const [stdin, setStdin] = useState('')
  const [output, setOutput] = useState(null)
  const [activeTab, setActiveTab] = useState('description')
  const [rightTab, setRightTab] = useState('assistant')
  const [message, setMessage] = useState('')
  const [conversation, setConversation] = useState([])
  const [isRunning, setIsRunning] = useState(false)
  const [isAsking, setIsAsking] = useState(false)
  const [loading, setLoading] = useState(true)
  const [configured, setConfigured] = useState({ execution: false, assistant: false })
  const [mobilePanel, setMobilePanel] = useState(false)
  const [search, setSearch] = useState('')
  const [difficultyFilter, setDifficultyFilter] = useState('All')
  const [showProblemList, setShowProblemList] = useState(false)
  const [error, setError] = useState('')
  const [saveState, setSaveState] = useState('Saved on this device')
  const [compilerNotice, setCompilerNotice] = useState('')
  const [quizQuestions, setQuizQuestions] = useState([])
  const [quizOrder, setQuizOrder] = useState([])
  const [quizIndex, setQuizIndex] = useState(0)
  const [quizSelected, setQuizSelected] = useState(null)
  const [quizResult, setQuizResult] = useState(null)
  const [quizScore, setQuizScore] = useState(0)
  const [quizStreak, setQuizStreak] = useState(0)
  const [quizFinished, setQuizFinished] = useState(false)
  const [quizAnswering, setQuizAnswering] = useState(false)
  const [quizBest, setQuizBest] = useState(0)
  const [quizAttemptId, setQuizAttemptId] = useState('')
  const [quizStarting, setQuizStarting] = useState(false)
  const [savedProblems, setSavedProblems] = useState([])
  const [loadedStorageAccount, setLoadedStorageAccount] = useState(null)
  const [remoteDrafts, setRemoteDrafts] = useState({})
  const [accountProgress, setAccountProgress] = useState(null)
  const [leaderboard, setLeaderboard] = useState([])
  const [leaderboardLoading, setLeaderboardLoading] = useState(false)
  const [leaderboardError, setLeaderboardError] = useState('')
  const [recentRuns, setRecentRuns] = useState([])
  const [runsLoading, setRunsLoading] = useState(false)
  const [runsError, setRunsError] = useState('')
  const [problemMenu, setProblemMenu] = useState(false)
  const [editorMenu, setEditorMenu] = useState(false)
  const [consoleCollapsed, setConsoleCollapsed] = useState(false)
  const [activeSection, setActiveSection] = useState('workspace')
  const [dialog, setDialog] = useState('')
  const loadedDraft = useRef('')

  useEffect(() => {
    api.authMe().then(setAccount).catch(() => {}).finally(() => setAuthChecking(false))
  }, [])

  useEffect(() => {
    if (!account) return
    Promise.allSettled([api.problems(), api.languages(), api.health(), api.quizQuestions(), api.accountProgress()]).then((results) => {
      const [problemResult, languageResult, healthResult, quizResult, progressResult] = results
      if (problemResult.status === 'rejected') throw problemResult.reason
      const problemData = problemResult.value
      const languageData = languageResult.status === 'fulfilled' ? languageResult.value : { items: [], configured: false, error: 'Could not reach the compiler service.' }
      const health = healthResult.status === 'fulfilled' ? healthResult.value : { services: {} }
      setProblems(problemData)
      setSelectedProblem(problemData[0] || null)
      const ordered = rankLanguages(languageData.items || [])
      setLanguages(ordered)
      setLanguage(ordered.find((item) => /python/i.test(item.name)) || ordered[0] || null)
      setConfigured({ ...health.services, execution: !!health.services?.execution && !!languageData.configured })
      setCompilerNotice(languageData.error || '')
      if (quizResult.status === 'fulfilled') setQuizQuestions(quizResult.value)
      if (progressResult.status === 'fulfilled') {
        const progress = progressResult.value
        setAccountProgress(progress); setRemoteDrafts(progress.drafts || {})
        setSavedProblems(progress.saved_problem_slugs || []); setQuizBest(progress.best_quiz_score || 0)
      } else {
        setAccountProgress(null)
        try { setSavedProblems(JSON.parse(localStorage.getItem(`codemento:saved-problems:${account.id}`) || '[]')) } catch { setSavedProblems([]) }
        try { setQuizBest(Number(localStorage.getItem(`codemento:arcade-best:${account.id}`) || 0)) } catch { setQuizBest(0) }
      }
      setLoadedStorageAccount(account.id)
    }).catch((err) => setError(`Could not connect to CodeMento: ${err.message}`)).finally(() => setLoading(false))
  }, [account?.id])

  useEffect(() => {
    if (!selectedProblem) return
    const key = `codemento:draft:${selectedProblem.slug}:${language?.id ?? language?.name ?? 'default'}`
    const starter = selectedProblem.starter_code || {}
    const match = findStarter(starter, language?.name || '')
    try {
      const saved = Object.prototype.hasOwnProperty.call(remoteDrafts, key) ? remoteDrafts[key] : localStorage.getItem(`codemento:draft:${account?.id}:v4:${selectedProblem.slug}:${language?.id ?? language?.name ?? 'default'}`)
      setSource(saved !== null && saved !== undefined ? saved : (match ? escapeCode(starter[match]) : ''))
    } catch { setSource(match ? escapeCode(starter[match]) : '') }
    loadedDraft.current = key
    setOutput(null)
  }, [account?.id, selectedProblem, language, remoteDrafts])

  useEffect(() => {
    if (!loadedDraft.current || !account?.id) return
    const key = loadedDraft.current
    setSaveState('Saving…')
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(`codemento:draft:${account.id}:v4:${key}`, source) } catch {}
      api.saveDraft(key, source).then(() => setSaveState('Synced to your account')).catch(() => setSaveState('Saved on this device'))
    }, 500)
    return () => window.clearTimeout(timer)
  }, [account?.id, source])

  useEffect(() => {
    if (!account?.id || loadedStorageAccount !== account.id) return
    try { localStorage.setItem(`codemento:saved-problems:${account.id}`, JSON.stringify(savedProblems)) } catch {}
  }, [account?.id, loadedStorageAccount, savedProblems])

  useEffect(() => {
    const handleShortcut = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        document.querySelector('.run-button')?.click()
      }
      if ((event.metaKey || event.ctrlKey) && event.key === '/') {
        event.preventDefault()
        setDialog('help')
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  const filteredProblems = useMemo(() => problems.filter((problem) =>
    (difficultyFilter === 'All' || problem.difficulty === difficultyFilter)
    && `${problem.title} ${problem.topic}`.toLowerCase().includes(search.toLowerCase())), [problems, search, difficultyFilter])
  const dailyChallenge = useMemo(() => {
    if (!problems.length) return null
    const now = new Date()
    const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000)
    return problems[(day % problems.length + problems.length) % problems.length]
  }, [problems])
  const lineCount = source.split('\n').length
  const problemIndex = problems.findIndex((problem) => problem.slug === selectedProblem?.slug)
  const problemIsSaved = savedProblems.includes(selectedProblem?.slug)
  const currentQuiz = quizQuestions.find((question) => question.id === quizOrder[quizIndex])

  function navigateProblem(direction) {
    if (!problems.length) return
    const index = (problemIndex + direction + problems.length) % problems.length
    setSelectedProblem(problems[index])
    setActiveTab('description')
    setProblemMenu(false)
  }

  function toggleSavedProblem() {
    if (!selectedProblem) return
    const next = savedProblems.includes(selectedProblem.slug)
      ? savedProblems.filter((slug) => slug !== selectedProblem.slug)
      : [...savedProblems, selectedProblem.slug]
    setSavedProblems(next)
    api.saveProblems(next).then((result) => setSavedProblems(result.saved_problem_slugs)).catch(() => {})
  }

  function getStarterCode() {
    const starter = selectedProblem?.starter_code || {}
    const match = findStarter(starter, language?.name || '')
    return match ? starter[match] : ''
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text)
      setProblemMenu(false); setEditorMenu(false); setDialog(`${label} copied to clipboard`)
      window.setTimeout(() => setDialog(''), 2200)
    } catch { setError('Clipboard access is unavailable in this browser.') }
  }

  async function startArcade() {
    setQuizStarting(true); setError('')
    try {
      const round = await api.startQuiz()
      setQuizAttemptId(round.attempt_id); setQuizQuestions(round.questions)
      setQuizOrder(round.questions.map((question) => question.id)); setQuizIndex(0); setQuizSelected(null); setQuizResult(null)
      setQuizScore(0); setQuizStreak(0); setQuizFinished(false); setActiveSection('arcade')
    } catch (err) { setError(err.message) }
    finally { setQuizStarting(false) }
  }

  async function chooseQuizAnswer(choiceIndex) {
    if (!currentQuiz || quizResult || quizAnswering) return
    setQuizSelected(choiceIndex); setQuizAnswering(true); setError('')
    try {
      const result = await api.quizAnswer(quizAttemptId, currentQuiz.id, choiceIndex)
      setQuizResult(result)
      setQuizScore((score) => score + result.points)
      setQuizStreak((streak) => result.correct ? streak + 1 : 0)
      if (result.completed) {
        setQuizBest((best) => Math.max(best, result.round_score))
        setAccountProgress((progress) => ({ ...(progress || {}), total_xp: (progress?.total_xp || 0) + result.round_score,
          best_quiz_score: Math.max(progress?.best_quiz_score || 0, result.round_score), quiz_runs: (progress?.quiz_runs || 0) + 1 }))
      }
    } catch (err) { setError(err.message); setQuizSelected(null) }
    finally { setQuizAnswering(false) }
  }

  function nextQuizQuestion() {
    if (quizIndex + 1 >= quizOrder.length) {
      setQuizFinished(true)
      return
    }
    setQuizIndex((index) => index + 1); setQuizSelected(null); setQuizResult(null)
  }

  async function runCode(submitSolution = false) {
    if (!language) { setError('Connect Judge0 to load compiler languages and run code.'); return }
    setIsRunning(true); setError(''); setActiveTab('output')
    try {
      const result = await api.run({ source_code: source, language_id: language.id, language_name: language.name, problem_slug: selectedProblem?.slug || 'playground', stdin, submit_solution: submitSolution })
      setOutput(result)
      if (result.xp_earned) {
        setAccountProgress((progress) => ({ ...(progress || {}), total_xp: (progress?.total_xp || 0) + result.xp_earned,
          completed_problem_slugs: [...new Set([...(progress?.completed_problem_slugs || []), selectedProblem?.slug])] }))
      }
    } catch (err) { setError(err.message); setOutput(null) }
    finally { setIsRunning(false) }
  }

  async function sendMessage(content = message) {
    const text = content.trim()
    if (!text || isAsking) return
    const updated = [...conversation, { role: 'user', content: text }]
    setConversation(updated); setMessage(''); setIsAsking(true); setError('')
    try {
      const result = await api.ask({ message: text, source_code: source, language: language?.name || '', problem_slug: selectedProblem?.title || '', history: conversation.slice(-8), error_output: output ? [output.compile_output, output.stderr, output.test_results ? output.stdout : ''].filter(Boolean).join('\n') : '' })
      setConversation([...updated, { role: 'assistant', content: result.answer }])
    } catch (err) { setError(err.message); setConversation(conversation); setMessage(text) }
    finally { setIsAsking(false) }
  }

  async function signOut() {
    try { await api.signOut() } catch {}
    loadedDraft.current = ''
    setAccount(null); setDialog(''); setConversation([]); setSource(''); setOutput(null)
  }

  async function refreshLeaderboard() {
    setLeaderboardLoading(true); setLeaderboardError('')
    try { setLeaderboard(await api.leaderboard()) }
    catch (err) { setLeaderboardError(err.message) }
    finally { setLeaderboardLoading(false) }
  }

  async function refreshRuns() {
    setRunsLoading(true); setRunsError('')
    try { setRecentRuns(await api.recentSubmissions()) }
    catch (err) { setRunsError(err.message) }
    finally { setRunsLoading(false) }
  }

  useEffect(() => {
    if (activeSection === 'leaderboard') refreshLeaderboard()
    if (activeSection === 'history') refreshRuns()
  }, [activeSection])

  const statusLabel = output?.status || (isRunning ? 'Running' : 'Ready')

  if (authChecking) return <div className="auth-loading"><span className="auth-brand-mark"><Code2 size={20}/></span><span>Opening your workspace…</span></div>
  if (!account) return <AuthScreen onAuthenticated={setAccount}/>

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#" aria-label="CodeMento home"><span className="brand-mark"><Code2 size={17} strokeWidth={2.5} /></span><span>code<span>mento</span></span><span className="beta-tag">BETA</span></a>
      <div className="topbar-center"><div className="workspace-crumb"><span className="crumb-dot" /> Learning workspace <ChevronDown size={14} /></div><span className="top-divider" /><span className="saved-status"><span className="saved-dot" /> {saveState}</span></div>
      <div className="top-actions"><button className="icon-button mobile-menu" onClick={() => setMobilePanel(!mobilePanel)} aria-label="Toggle assistant"><Menu size={18} /></button><button className="icon-button help-shortcut" onClick={() => setDialog('help')} aria-label="Help"><CircleHelp size={17} /></button><span className="top-divider" /><button className="profile-button" onClick={() => setDialog('profile')} aria-label={`Your profile, ${account.full_name}`}>{account.full_name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</button></div>
    </header>

    <div className="body-layout">
      <aside className="rail">
        <button className={`rail-item ${activeSection === 'workspace' ? 'active' : ''}`} onClick={() => setActiveSection('workspace')} title="Workspace"><Code2 size={19} /></button>
        <button className={`rail-item ${activeSection === 'explore' ? 'active' : ''}`} onClick={() => { setActiveSection('explore'); setShowProblemList(true); setSearch('') }} title="Explore"><Compass size={19} /></button>
        <button className="rail-item" onClick={() => { if (dailyChallenge) { setSelectedProblem(dailyChallenge); setActiveSection('workspace'); setActiveTab('description') } }} title={`Daily challenge${dailyChallenge ? `: ${dailyChallenge.title}` : ''}`}><CalendarDays size={19} /></button>
        <button className={`rail-item ${activeSection === 'learn' ? 'active' : ''}`} onClick={() => setActiveSection('learn')} title="Learning paths & progress"><BookOpen size={19} /></button>
        <button className={`rail-item ${activeSection === 'arcade' ? 'active' : ''}`} onClick={() => setActiveSection('arcade')} title="Code Arcade"><Gamepad2 size={19} /></button>
        <button className={`rail-item ${activeSection === 'leaderboard' ? 'active' : ''}`} onClick={() => setActiveSection('leaderboard')} title="Leaderboard"><Trophy size={19} /></button>
        <button className={`rail-item ${activeSection === 'history' ? 'active' : ''}`} onClick={() => setActiveSection('history')} title="Recent runs"><History size={19} /></button>
        <div className="rail-spacer" />
        <button className="rail-item" onClick={() => setDialog('settings')} title="Settings"><Settings2 size={19} /></button>
        <div className="rail-avatar">P</div>
      </aside>

      <main className="workspace">
        <section className={`problem-pane ${activeSection === 'arcade' ? 'arcade-pane' : ''} ${activeSection === 'leaderboard' ? 'leaderboard-pane' : ''} ${activeSection === 'history' ? 'history-pane' : ''} ${activeSection === 'learn' ? 'learning-pane' : ''}`}>
          {activeSection === 'learn' ? <PhaseTwoView onSelectProblem={(slug) => { const item = problems.find((problem) => problem.slug === slug); if (item) { setSelectedProblem(item); setActiveSection('workspace'); setActiveTab('description') } }} /> :
          activeSection === 'arcade' ? <div className="arcade-view">
            <div className="arcade-topline"><span className="arcade-logo"><Gamepad2 size={18} /></span><span>CODE ARCADE</span><span className="arcade-top-spacer"/><span className="arcade-live"><i/> QUICK PLAY</span></div>
            {!quizQuestions.length ? <div className="arcade-intro"><div className="arcade-orbit"><Sparkles size={25}/></div><h1>Brain break,<br/><span>level up.</span></h1><p>Five quick questions on code, logic and debugging. Pick up XP while you sharpen your instincts.</p><button className="arcade-start" disabled><LoaderCircle size={16} className="spin"/> Loading your game…</button></div> : !quizOrder.length ? <div className="arcade-intro"><div className="arcade-orbit"><Sparkles size={25}/></div><h1>Brain break,<br/><span>level up.</span></h1><p>Five quick questions on code, logic and debugging. Pick up XP while you sharpen your instincts.</p><div className="arcade-highscore"><span><Trophy size={16}/><strong>PERSONAL BEST</strong></span><b>{quizBest}<small> XP</small></b></div><button className="arcade-start" onClick={startArcade}><Play size={15} fill="currentColor"/> Start a 5-question sprint <ArrowRight size={15}/></button><small className="arcade-footnote">No pressure. Just a little practice that adds up.</small></div> : quizFinished ? <div className="arcade-intro arcade-finish"><div className="arcade-orbit celebration"><Trophy size={25}/></div><div className="arcade-kicker">SPRINT COMPLETE</div><h1>{quizScore >= quizBest && quizScore > 0 ? 'New personal best!' : 'Nice work.'}</h1><p>You scored <strong>{quizScore} XP</strong> across five quick questions{quizStreak > 1 ? ` and finished with a ${quizStreak} answer streak` : ''}.</p><div className="arcade-highscore"><span><Trophy size={16}/><strong>PERSONAL BEST</strong></span><b>{Math.max(quizBest, quizScore)}<small> XP</small></b></div><button className="arcade-start" onClick={startArcade}><Play size={15} fill="currentColor"/> Play another round</button></div> : currentQuiz && <div className="quiz-stage"><div className="quiz-score-row"><span>QUESTION <b>{quizIndex + 1}</b><i> / 5</i></span><span className="quiz-points"><Sparkles size={14}/> {quizScore} XP</span></div><div className="quiz-progress"><span style={{width:`${((quizIndex + (quizResult ? 1 : 0)) / 5) * 100}%`}}/></div><div className="quiz-topic"><span>{currentQuiz.category}</span><i/> {currentQuiz.difficulty}</div><h1 className="quiz-question">{currentQuiz.prompt}</h1><div className="quiz-choices">{currentQuiz.choices.map((choice, index) => { const isAnswer = quizResult && quizResult.answer_index === index; const isWrong = quizResult && quizSelected === index && !quizResult.correct; return <button key={`${currentQuiz.id}-${index}`} className={`quiz-choice ${isAnswer ? 'correct' : ''} ${isWrong ? 'incorrect' : ''}`} onClick={() => chooseQuizAnswer(index)} disabled={!!quizResult || quizAnswering}><span className="choice-letter">{String.fromCharCode(65 + index)}</span><span>{choice}</span>{isAnswer && <Check size={16}/>}</button> })}</div>{quizAnswering && <div className="quiz-feedback waiting"><LoaderCircle size={15} className="spin"/> Checking your answer…</div>}{quizResult && <div className={`quiz-feedback ${quizResult.correct ? 'right' : 'try-again'}`}><strong>{quizResult.correct ? `Correct · +${quizResult.points} XP` : 'Not quite — keep going!'}</strong><p>{quizResult.explanation}</p></div>}{error && <div className="inline-error"><CircleHelp size={14}/>{error}</div>}{quizResult && <button className="arcade-next" onClick={nextQuizQuestion}>{quizIndex === 4 ? 'See my score' : 'Next question'} <ArrowRight size={15}/></button>}</div>}
          </div> : activeSection === 'leaderboard' ? <LeaderboardView entries={leaderboard} account={account} progress={accountProgress} loading={leaderboardLoading} error={leaderboardError} onRefresh={refreshLeaderboard} /> : activeSection === 'history' ? <SubmissionsView runs={recentRuns} loading={runsLoading} error={runsError} onRefresh={refreshRuns} /> : <>
          <div className="pane-toolbar">
            <button className="problem-switcher" onClick={() => setShowProblemList(!showProblemList)}>
              <span className="switcher-icon"><FileCode2 size={16} /></span>
              <span className="switcher-text"><small>YOUR WORKSPACE</small><strong>{selectedProblem?.title || 'Loading problems…'}</strong></span>
              <ChevronDown size={15} />
            </button>
            <button className="icon-button subtle" aria-label="Problem options" onClick={() => setProblemMenu(!problemMenu)}><MoreHorizontal size={19} /></button>
            {problemMenu && <div className="action-menu"><button onClick={toggleSavedProblem}><Plus size={14} /> {problemIsSaved ? 'Remove saved problem' : 'Save this problem'}</button><button onClick={() => copyText(selectedProblem?.title || '', 'Problem title')}><ArrowUpRight size={14} /> Copy problem title</button></div>}
            {showProblemList && <div className="problem-menu"><div className="search-field"><Search size={15} /><input placeholder="Find a challenge" value={search} onChange={(event) => setSearch(event.target.value)} autoFocus /></div><div className="difficulty-filters">{['All', 'Easy', 'Medium', 'Hard'].map((level) => <button key={level} className={difficultyFilter === level ? 'selected' : ''} onClick={() => setDifficultyFilter(level)}>{level}<span>{level === 'All' ? problems.length : problems.filter((item) => item.difficulty === level).length}</span></button>)}</div>{filteredProblems.length ? filteredProblems.map((item) => <button key={item.slug} className="problem-option" onClick={() => { setSelectedProblem(item); setShowProblemList(false) }}><span><strong>{item.title}</strong><small>{item.topic}</small></span><span className="easy-pill">{item.difficulty}</span></button>) : <div className="problem-empty">No challenges match. Try another search or level.</div>}</div>}
          </div>

          <div className="problem-tabs"><button onClick={() => setActiveTab('description')} className={activeTab === 'description' ? 'selected' : ''}><FileCode2 size={15} /> Problem</button><button onClick={() => setActiveTab('hints')} className={activeTab === 'hints' ? 'selected' : ''}><Lightbulb size={15} /> Hints</button><span className="tabs-spacer" /><button className="problem-nav" onClick={() => navigateProblem(-1)} aria-label="Previous problem"><ArrowLeft size={14} /></button><button className="problem-nav" onClick={() => navigateProblem(1)} aria-label="Next problem"><ArrowRight size={14} /></button></div>

          <div className="problem-content">
            {activeTab === 'hints' ? <div className="hint-card"><div className="hint-icon"><Sparkles size={18} /></div><div><h3>Need a nudge?</h3><p>Try asking the CodeMento assistant for a small hint. It can guide your thinking without giving away the whole solution.</p><button className="text-button" onClick={() => { setRightTab('assistant'); sendMessage('Give me a gentle first hint for this problem.') }}>Ask for a hint <ArrowRight size={14} /></button></div></div> : <>
              <div className="title-row"><h1>{selectedProblem?.title || 'Choose a challenge'}</h1><span className="difficulty-pill"><span /> {selectedProblem?.difficulty || '—'}</span><button className={`bookmark-button ${problemIsSaved ? 'is-saved' : ''}`} onClick={toggleSavedProblem} aria-label={problemIsSaved ? 'Unsave problem' : 'Save problem'}>{problemIsSaved ? <Check size={16} /> : <Plus size={16} />}</button></div>
              <p className="topic-label"><span className="topic-dot" /> {selectedProblem?.topic || 'Programming practice'}</p>
              <p className="problem-summary">{selectedProblem?.summary}</p>
              <div className="section-divider" />
              <h2 className="section-heading">The challenge</h2>
              <p className="statement">{selectedProblem?.statement}</p>
              {selectedProblem?.examples?.map((example, index) => <div className="example-block" key={index}><div className="example-heading">Example {index + 1}</div><div className="example-code"><div><span>Input</span><code>{example.input}</code></div><div><span>Output</span><code>{example.output}</code></div>{example.explanation && <div><span>Why</span><code>{example.explanation}</code></div>}</div></div>)}
              {!!selectedProblem?.constraints?.length && <><div className="section-divider compact"/><h2 className="section-heading">A few constraints</h2><ul className="constraints">{selectedProblem.constraints.map((constraint) => <li key={constraint}>{constraint}</li>)}</ul></>}
              <div className="learn-card"><div className="learn-icon"><BookOpen size={16} /></div><div><strong>Learning as you go</strong><p>Start with what you know. The assistant can help you find the next step.</p></div><ArrowUpRight size={15} /></div>
            </>}
          </div>
          <div className="problem-footer"><span><Clock3 size={14} /> A good one to warm up with</span><button className="text-button" onClick={() => { setRightTab('assistant'); sendMessage('Help me understand the problem statement in plain language.') }}>Explain this problem <Sparkles size={14} /></button></div>
          </>}
        </section>

        <section className="editor-pane">
          <div className="editor-toolbar"><div className="language-select"><span className="language-icon">{language?.name?.slice(0, 2) || '⌘'}</span><select aria-label="Programming language" value={language?.id ?? language?.name ?? ''} onChange={(event) => setLanguage(languages.find((item) => String(item.id ?? item.name) === event.target.value) || null)} disabled={!languages.length}><option value="">Choose language</option>{languages.map((item) => <option key={item.id ?? item.name} value={item.id ?? item.name}>{item.name}</option>)}</select><ChevronDown size={14} /></div><div className="editor-tools"><span className="editor-file"><span className="file-dot" /> {language?.source_file || sourceFilename(language?.name)}</span><button className="icon-button subtle editor-more" onClick={() => setEditorMenu(!editorMenu)} aria-label="Editor options"><MoreHorizontal size={18} /></button>{editorMenu && <div className="action-menu editor-action-menu"><button onClick={() => { setSource(getStarterCode()); setOutput(null); setEditorMenu(false) }}><Terminal size={14} /> Reset to starter code</button><button onClick={() => copyText(source, 'Code')}><Code2 size={14} /> Copy code</button></div>}</div></div>
          <div className="code-wrap"><div className="line-count" aria-hidden="true">{Array.from({ length: Math.max(lineCount, 17) }, (_, index) => <span key={index}>{index + 1}</span>)}</div><Editor height="100%" language={editorSyntax(language?.name)} value={source} onChange={(value) => setSource(value || '')} theme="vs-dark" options={{ minimap: { enabled: false }, fontSize: 16, lineHeight: 27, fontFamily: 'DM Mono, monospace', padding: { top: 22, bottom: 30 }, scrollBeyondLastLine: false, wordWrap: 'on', renderLineHighlight: 'gutter', lineNumbers: 'off', glyphMargin: false, folding: false, overviewRulerLanes: 0, scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 }, automaticLayout: true }} />{!configured.execution && <div className="service-note"><span className="note-spark"><Command size={14} /></span><div><strong>{compilerNotice ? 'Compiler connection needs attention' : 'Make it runnable'}</strong><span>{compilerNotice || 'Connect Judge0 in your server settings to unlock code execution.'}</span></div></div>}</div>
          <div className={`console-pane ${consoleCollapsed ? 'console-is-collapsed' : ''}`}><div className="console-tabs"><button className={activeTab === 'output' ? 'console-active' : ''} onClick={() => { setConsoleCollapsed(false); setActiveTab('output') }}><Terminal size={14} /> Output{output?.status?.includes('Error') && <span className="error-dot" />}</button><button className={activeTab === 'input' ? 'console-active' : ''} onClick={() => { setConsoleCollapsed(false); setActiveTab('input') }}>Input</button><span className="tabs-spacer" /><span className="run-status"><i className={isRunning ? 'busy' : ''} />{statusLabel}</span><button className="console-collapse" onClick={() => setConsoleCollapsed(!consoleCollapsed)} aria-label={consoleCollapsed ? 'Expand output' : 'Collapse output'}><ArrowDown size={15} /></button></div>
            <div className="console-content">{activeTab === 'input' ? <textarea className="stdin-input" value={stdin} onChange={(event) => setStdin(event.target.value)} placeholder="Add input for your program here…" /> : output ? <div className="run-result"><div className={`result-status ${output.status?.toLowerCase().includes('accepted') ? 'good' : output.status?.toLowerCase().includes('error') || output.status?.toLowerCase().includes('wrong') ? 'bad' : ''}`}><span className="result-icon">{output.status?.toLowerCase().includes('accepted') ? <Check size={14} /> : <Terminal size={14} />}</span><strong>{output.status}</strong>{output.time && <span className="metric">{output.time}s</span>}{output.memory && <span className="metric">{Math.round(output.memory / 1024)} MB</span>}{output.test_results && <span className="metric">{output.test_results.passed}/{output.test_results.total} tests</span>}{output.xp_earned > 0 && <span className="xp-earned">+{output.xp_earned} XP</span>}</div><pre className="output-text">{output.stdout || output.compile_output || output.stderr || 'Program finished with no output.'}</pre>{output.stderr && output.stdout && <pre className="output-text error-text">{output.stderr}</pre>}{!output.status?.toLowerCase().includes('accepted') && (output.compile_output || output.stderr || output.test_results) && <button className="debug-with-ai" onClick={() => { setRightTab('assistant'); setMobilePanel(true); sendMessage('Please diagnose the compiler error or failed test case. Explain the first issue and give me one small next step.') }}><Sparkles size={13}/> Explain this error with CodeMento AI</button>}</div> : <div className="empty-output"><span className="output-pulse"><Terminal size={16} /></span><div><strong>Your output will appear here</strong><span>Run your code to see what happens.</span></div></div>}</div>
          </div>
          <div className="editor-bottom"><span className="editor-hint">{lineCount} lines <span>·</span> UTF-8</span><div className="run-controls"><button className="submit-button" onClick={() => runCode(true)} disabled={isRunning || !configured.execution}><Check size={15} /> Submit</button><button className="run-button" onClick={() => runCode(false)} disabled={isRunning || !configured.execution}>{isRunning ? <LoaderCircle size={16} className="spin" /> : <Play size={15} fill="currentColor" />} Run code <span className="run-shortcut">⌘ ↵</span></button></div></div>
        </section>

        {mobilePanel && <button className="assistant-backdrop" aria-label="Close assistant panel" onClick={() => setMobilePanel(false)} />}
        <aside className={`assistant-pane ${mobilePanel ? 'mobile-open' : ''}`}>
          <div className="assistant-head"><div className="assistant-title"><div className="assistant-mark"><Sparkles size={16} /></div><div><strong>CodeMento AI</strong><span><i className={configured.assistant ? 'connected' : ''} /> {configured.assistant ? 'Ready to help' : 'Setup needed'}</span></div></div><button className="icon-button subtle mobile-close" onClick={() => setMobilePanel(false)} aria-label="Close assistant"><X size={18} /></button><button className="icon-button subtle assistant-more" onClick={() => { setConversation([]); setError('') }} aria-label="Start a new conversation"><MoreHorizontal size={18} /></button></div>
          <div className="assistant-mode"><button className={rightTab === 'assistant' ? 'mode-active' : ''} onClick={() => setRightTab('assistant')}><MessageCircle size={14} /> Ask</button><button className={rightTab === 'learn' ? 'mode-active' : ''} onClick={() => setRightTab('learn')}><BookOpen size={14} /> Learn</button></div>
          <div className="chat-scroll"><div className="welcome-block"><div className="welcome-icon"><Sparkles size={18} /></div><div className="welcome-eyebrow">YOUR CODING COMPANION</div><h2>{rightTab === 'learn' ? 'Let’s learn together.' : 'Hey, there.'}<br /><span>What are you working on?</span></h2><p>Share where you’re stuck. I’ll help you reason it out, one step at a time.</p></div>
            {!configured.assistant && <div className="connect-card"><div className="connect-icon"><Sparkles size={16} /></div><strong>Bring your AI tutor online</strong><p>Add a Gemini API key to the backend settings to enable contextual help, code explanations and debugging.</p><a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">Get a Gemini API key <ArrowUpRight size={13} /></a></div>}
            <div className="suggestion-heading"><span>TRY ASKING</span><span className="suggestion-line" /></div><div className="suggestion-list">{[
              { icon: <Lightbulb size={15} />, text: 'Give me a gentle hint' },
              { icon: <Code2 size={15} />, text: 'Explain my code so far' },
              { icon: <Search size={15} />, text: 'What edge cases should I test?' },
            ].map((suggestion) => <button key={suggestion.text} className="suggestion-button" onClick={() => sendMessage(suggestion.text)}><span>{suggestion.icon}</span>{suggestion.text}<ArrowRight size={14} /></button>)}</div>
            {!!conversation.length && <div className="conversation">{conversation.map((turn, index) => <div className={`chat-bubble ${turn.role}`} key={index}>{turn.role === 'assistant' && <span className="tiny-assistant"><Sparkles size={12} /></span>}<div>{turn.content}</div></div>)}{isAsking && <div className="chat-bubble assistant"><span className="tiny-assistant"><Sparkles size={12} /></span><div className="thinking"><i /><i /><i /></div></div>}</div>}
            {error && <div className="inline-error"><CircleHelp size={14} /><span>{error}</span>{message && <button className="inline-retry" onClick={() => sendMessage()} disabled={isAsking}>Try again</button>}<button onClick={() => setError('')} aria-label="Dismiss error"><X size={14} /></button></div>}
          </div>
          <div className="composer-wrap"><div className="composer"><textarea value={message} onChange={(event) => setMessage(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage() } }} placeholder="Ask anything about your code…" rows={2} /><div className="composer-actions"><span><Sparkles size={12} /> Context aware</span><button onClick={() => sendMessage()} disabled={!message.trim() || isAsking} aria-label="Send message"><Send size={15} /></button></div></div><div className="privacy-note"><span><Bot size={12} /> Powered by Gemini</span><span>AI can make mistakes</span></div></div>
        </aside>
      </main>
    </div>
    {dialog && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog('') }}><section className="dialog-card" role="dialog" aria-modal="true" aria-label={dialog === 'settings' ? 'Workspace settings' : dialog === 'help' ? 'Help and shortcuts' : dialog === 'profile' ? 'Your account' : 'Notice'}><button className="dialog-close" onClick={() => setDialog('')} aria-label="Close dialog"><X size={18} /></button>{dialog === 'settings' ? <><div className="dialog-kicker">WORKSPACE SETTINGS</div><h2>Services & connection</h2><p className="dialog-intro">Your API keys stay on the backend and are never sent to the browser.</p><div className="service-row"><span><Terminal size={16} /> Code execution</span><strong className={configured.execution ? 'service-ready' : ''}>{configured.execution ? 'Connected' : 'Not connected'}</strong></div><div className="service-row"><span><Sparkles size={16} /> Gemini assistant</span><strong className={configured.assistant ? 'service-ready' : ''}>{configured.assistant ? 'Connected' : 'Not connected'}</strong></div><div className="service-row"><span><BookOpen size={16} /> Learning retrieval</span><strong className={configured.retrieval?.enabled ? 'service-ready' : ''}>{configured.retrieval?.enabled ? 'LangChain · BGE · FAISS' : 'Keyword fallback'}</strong></div><p className="dialog-footnote">Set JUDGE0_BASE_URL and GEMINI_API_KEY in backend/.env, then restart the API server.</p></> : dialog === 'help' ? <><div className="dialog-kicker">QUICK HELP</div><h2>Make yourself at home</h2><p className="dialog-intro">Pick a challenge, choose a language, then work in the editor. Your drafts are saved to this browser account.</p><div className="shortcut-row"><span>Run code</span><kbd>⌘ Enter</kbd></div><div className="shortcut-row"><span>Search challenges</span><kbd>Open problem menu</kbd></div><div className="shortcut-row"><span>Ask your tutor</span><kbd>⌘ /</kbd></div></> : dialog === 'profile' ? <><div className="dialog-kicker">YOUR ACCOUNT</div><h2>{account.full_name}</h2><p className="dialog-intro">{account.email}</p><div className="service-row"><span><Check size={16} /> Saved challenges</span><strong>{savedProblems.length}</strong></div><button className="sign-out-button" onClick={signOut}><LogOut size={16}/> Sign out</button></> : <><div className="dialog-kicker">CODEMENTO</div><h2>{dialog}</h2></>}</section></div>}
    {loading && <div className="loading-toast"><LoaderCircle className="spin" size={14} /> Getting your workspace ready…</div>}
  </div>
}

export default App
