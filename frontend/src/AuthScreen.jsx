import { useEffect, useState } from 'react'
import { ArrowRight, Braces, Check, Code2, Eye, EyeOff, LockKeyhole, Mail, Sparkles, Terminal } from 'lucide-react'
import { api } from './api'

export default function AuthScreen({ onAuthenticated }) {
  const initialParams = new URLSearchParams(window.location.search)
  const resetLinkToken = initialParams.get('reset') || ''
  const verifyLinkToken = initialParams.get('verify') || ''
  const [mode, setMode] = useState(resetLinkToken ? 'reset' : 'signin')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [verificationEmail, setVerificationEmail] = useState('')

  useEffect(() => {
    if (!verifyLinkToken) return
    setNotice('Checking your email verification link…')
    api.verifyEmail(verifyLinkToken).then((account) => {
      window.history.replaceState(null, '', window.location.pathname)
      onAuthenticated(account)
    }).catch((err) => {
      setError(err.message || 'This verification link is invalid or expired.')
      setNotice('')
      window.history.replaceState(null, '', window.location.pathname)
    })
  }, [verifyLinkToken, onAuthenticated])

  async function submit(event) {
    event.preventDefault()
    setError('')
    if ((mode === 'signup' || mode === 'reset') && password !== confirmPassword) {
      setError('Those passwords do not match yet.')
      return
    }
    setBusy(true)
    try {
      if (mode === 'signup') {
        const result = await api.signUp({ full_name: fullName, email, password })
        if (result.verification_required) {
          setVerificationEmail(email); setNotice(result.message); setMode('signin')
          setPassword(''); setConfirmPassword('')
        } else onAuthenticated(result.account)
      } else if (mode === 'signin') {
        onAuthenticated(await api.signIn({ email, password }))
      } else if (mode === 'forgot') {
        const result = await api.requestPasswordReset(email)
        setNotice(result.message)
      } else {
        await api.completePasswordReset(resetLinkToken, password)
        setMode('signin'); setPassword(''); setConfirmPassword('')
        setNotice('Your password has been changed. Sign in with your new password.')
        window.history.replaceState(null, '', window.location.pathname)
      }
    } catch (err) {
      setError(err.message || 'We could not sign you in. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode)
    setError('')
    setNotice('')
  }

  async function resendVerification(emailToUse = verificationEmail || email) {
    setBusy(true); setError('')
    try {
      const result = await api.resendVerification(emailToUse)
      setVerificationEmail(emailToUse); setNotice(result.message)
    } catch (err) { setError(err.message || 'Could not resend the verification link.') }
    finally { setBusy(false) }
  }

  const modeTitle = mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : mode === 'reset' ? 'Choose a new password' : 'Good to see you'
  const modeDescription = mode === 'signup' ? 'Your next coding breakthrough starts with a simple hello.' : mode === 'forgot' ? 'We’ll email you a private link to reset your password.' : mode === 'reset' ? 'Choose a fresh password for your CodeMento account.' : 'Sign in and get back to making progress.'
  const modeKicker = mode === 'signup' ? 'A FRESH START' : mode === 'reset' ? 'SECURE YOUR ACCOUNT' : mode === 'forgot' ? 'ACCOUNT RECOVERY' : 'WELCOME BACK'

  return <main className="auth-screen">
    <section className="auth-story">
      <a className="auth-brand" href="#" aria-label="CodeMento"><span className="auth-brand-mark"><Code2 size={20}/></span><span>CodeMento</span></a>
      <div className="story-copy">
        <div className="story-eyebrow"><Sparkles size={15}/> YOUR NEXT CHAPTER STARTS HERE</div>
        <h1>Make room<br/>for <span>aha.</span></h1>
        <p>A calm place to practice, experiment and get unstuck. One small win at a time.</p>
        <div className="story-code-card"><div className="story-card-top"><span><i/> <i/> <i/></span><small>today.js</small><span className="story-card-live"><Check size={12}/> ready</span></div><pre><span className="code-purple">const</span> progress = <span className="code-yellow">"your pace"</span>;{'\n'}<span className="code-purple">while</span> (curious) {'{'}{'\n'}  <span className="code-blue">learn</span>();{'\n'}  <span className="code-green">keepGoing</span>();{'\n'}{'}'}</pre><div className="story-code-foot"><span><Terminal size={13}/> Real compiler feedback</span><span><Sparkles size={13}/> AI when you need it</span></div></div>
      </div>
      <div className="story-footer"><span>Built for curious minds</span><span className="story-footer-dot"/><span>Start where you are</span></div>
      <span className="story-orb story-orb-one"/><span className="story-orb story-orb-two"/>
    </section>

    <section className="auth-panel">
      <div className="auth-panel-inner">
        <div className="auth-mobile-brand"><span className="auth-brand-mark"><Code2 size={19}/></span> CodeMento</div>
        <div className="auth-welcome"><span className="auth-welcome-mark"><Braces size={19}/></span><div><strong>{mode === 'signin' ? 'Your workspace is waiting.' : 'A little progress goes a long way.'}</strong><small>{mode === 'signin' ? 'Sign in to pick up where you left off.' : 'Your code practice, saved to your account.'}</small></div></div>
        <div className="auth-heading"><span className="auth-kicker">{modeKicker}</span><h2>{modeTitle}</h2><p>{modeDescription}</p></div>
        {(mode === 'signin' || mode === 'signup') && <div className="auth-tabs" role="tablist" aria-label="Account access"><button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'selected' : ''} onClick={() => switchMode('signin')}>Sign in</button><button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'selected' : ''} onClick={() => switchMode('signup')}>Create account</button></div>}
        <form className="auth-form" onSubmit={submit}>
          {mode === 'signup' && <label className="auth-field"><span>Your name</span><div className="auth-input-wrap"><input autoComplete="name" name="name" value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="What should we call you?" required minLength={2} maxLength={80}/></div></label>}
          {mode !== 'reset' && <label className="auth-field"><span>Email address</span><div className="auth-input-wrap"><Mail size={17}/><input type="email" autoComplete="email" name="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required maxLength={254}/></div></label>}
          {(mode === 'signin' || mode === 'signup' || mode === 'reset') && <label className="auth-field"><span>{mode === 'reset' ? 'New password' : 'Password'}</span><div className="auth-input-wrap"><LockKeyhole size={17}/><input type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} name="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === 'signin' ? 'Enter your password' : 'At least 8 characters'} required minLength={mode === 'signin' ? 1 : 8} maxLength={256}/><button className="password-toggle" type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>}
          {(mode === 'signup' || mode === 'reset') && <label className="auth-field"><span>Confirm password</span><div className="auth-input-wrap"><LockKeyhole size={17}/><input type={showPassword ? 'text' : 'password'} autoComplete="new-password" name="confirm-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter it one more time" required minLength={8} maxLength={256}/></div></label>}
          {mode === 'signin' && <button className="forgot-link" type="button" onClick={() => switchMode('forgot')}>Forgot password?</button>}
          {error && <div className="auth-error" role="alert">{error}</div>}
          {notice && <div className="auth-notice" role="status">{notice}</div>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'One moment…' : mode === 'signup' ? 'Create my account' : mode === 'forgot' ? 'Send recovery link' : mode === 'reset' ? 'Save new password' : 'Sign in to CodeMento'}{!busy && <ArrowRight size={17}/>}</button>
          {(verificationEmail || (error.toLowerCase().includes('verify') && email)) && mode === 'signin' && <button className="resend-link" type="button" disabled={busy} onClick={() => resendVerification()}>{busy ? 'Sending…' : 'Resend verification email'}</button>}
        </form>
        {mode !== 'forgot' && <p className="auth-security"><LockKeyhole size={13}/> Your password is securely hashed and your session stays private.</p>}
        {mode === 'signup' && <p className="auth-switch">Already have an account? <button type="button" onClick={() => switchMode('signin')}>Sign in</button></p>}
        {mode === 'signin' && <p className="auth-switch">New to CodeMento? <button type="button" onClick={() => switchMode('signup')}>Create an account</button></p>}
        {(mode === 'forgot' || mode === 'reset') && <p className="auth-switch"><button type="button" onClick={() => switchMode('signin')}>Back to sign in</button></p>}
      </div>
      <div className="auth-terms">By continuing, you agree to use CodeMento respectfully and keep your account details private.</div>
    </section>
  </main>
}
