// Use the current origin by default. Vite and the packaged Nginx server proxy
// /api to FastAPI, so localhost, LAN access, and deployed URLs stay aligned.
const base = import.meta.env.VITE_API_BASE_URL || '/api/v1'

async function request(path, options = {}) {
  const response = await fetch(`${base}${path}`, {
    ...options,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...options.headers },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.detail || `Request failed (${response.status})`)
  return data
}

export const api = {
  health: () => request('/health'),
  signUp: (payload) => request('/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),
  signIn: (payload) => request('/auth/signin', { method: 'POST', body: JSON.stringify(payload) }),
  authMe: () => request('/auth/me'),
  signOut: () => request('/auth/logout', { method: 'POST' }),
  resendVerification: (email) => request('/auth/resend-verification', { method: 'POST', body: JSON.stringify({ email }) }),
  verifyEmail: (token) => request('/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) }),
  requestPasswordReset: (email) => request('/auth/password-reset/request', { method: 'POST', body: JSON.stringify({ email }) }),
  completePasswordReset: (token, newPassword) => request('/auth/password-reset/complete', { method: 'POST', body: JSON.stringify({ token, new_password: newPassword }) }),
  accountProgress: () => request('/account/progress'),
  learningDashboard: () => request('/learning/dashboard'),
  learningLibrary: () => request('/learning/library'),
  saveDraft: (key, sourceCode) => request('/account/drafts', { method: 'PUT', body: JSON.stringify({ key, source_code: sourceCode }) }),
  saveProblems: (slugs) => request('/account/saved-problems', { method: 'PUT', body: JSON.stringify({ slugs }) }),
  leaderboard: () => request('/leaderboard'),
  recentSubmissions: () => request('/submissions/mine'),
  startQuiz: () => request('/games/quiz/start', { method: 'POST' }),
  problems: () => request('/problems'),
  languages: () => request('/languages'),
  quizQuestions: () => request('/games/quiz'),
  quizAnswer: (attemptId, questionId, selectedIndex) => request('/games/quiz/answer', {
    method: 'POST', body: JSON.stringify({ attempt_id: attemptId, question_id: questionId, selected_index: selectedIndex }),
  }),
  run: (payload) => request('/submissions', { method: 'POST', body: JSON.stringify(payload) }),
  ask: (payload) => request('/assistant', { method: 'POST', body: JSON.stringify(payload) }),
}
