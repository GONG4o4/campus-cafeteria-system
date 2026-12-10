import { useRef, useState } from 'react'
import { isValidEmail, submitAuthRequest } from '../authApi.js'
import AuthLayout, { PasswordField } from '../components/AuthLayout.jsx'
import './login.css'

function Login({ onNavigate, sessionError = '', notice = '', initialEmail = '' }) {
  const [email, setEmail] = useState(initialEmail)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const submitting = useRef(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting.current) return

    setError('')
    setMessage('')

    if (!email.trim() || !password.trim()) {
      setError('Please enter your email and password.')
      return
    }

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.')
      return
    }

    submitting.current = true
    setLoading(true)

    try {
      const result = await submitAuthRequest(
        '/api/auth/login',
        { email: email.trim(), password },
        'Login successful',
      )

      if (!result.token) {
        throw new Error('Login succeeded, but no authentication token was returned.')
      }

      if (
        !Number.isInteger(result.user?.user_id) ||
        result.user.user_id < 1 ||
        typeof result.user.role !== 'string'
      ) {
        throw new Error('Login succeeded, but your account details were incomplete.')
      }

      localStorage.setItem('token', result.token)
      localStorage.setItem('user', JSON.stringify(result.user))

      try {
        const userEmail = String(result.user?.email || '').trim().toLowerCase()
        const justRegistered = sessionStorage.getItem('queu:just-registered')
        const greetingType = justRegistered && justRegistered === userEmail ? 'new' : 'back'
        sessionStorage.removeItem('queu:just-registered')
        sessionStorage.setItem(
          'queu:pending-greeting',
          JSON.stringify({ type: greetingType, email: userEmail }),
        )
      } catch {
        // ignore storage errors
      }

      setMessage('Login successful')
      onNavigate('home', result.user)
    } catch (requestError) {
      setError(requestError.message || 'Unable to sign in right now. Please try again.')
    } finally {
      submitting.current = false
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      onNavigate={onNavigate}
      title="Welcome back"
      subtitle="Sign in to order your meals and check your queue number."
    >
      {notice && !error && !message && (
        <p className="form-success" role="status">{notice}</p>
      )}

      <form className="account-form" onSubmit={handleSubmit}>
        <div className="form-field">
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="email@wmsu.edu.ph"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>

        <PasswordField
          id="login-password"
          label="Password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        <div className="forgot-link-row">
          <a
            href="/forgot-password"
            onClick={(event) => {
              event.preventDefault()
              onNavigate('forgot-password')
            }}
          >
            Forgot password?
          </a>
        </div>

        <div className="form-feedback" aria-live="polite">
          {(error || sessionError) && (
            <p className="form-error" role="alert">{error || sessionError}</p>
          )}
          {message && <p className="form-notice" role="status">{message}</p>}
        </div>

        <button className="submit-button" type="submit" disabled={loading}>
          {loading && <span className="loading-mark" aria-hidden="true" />}
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </form>

      <p className="other-account">
        New to Queu?{' '}
        <a href="/register" onClick={(event) => {
          event.preventDefault()
          onNavigate('register')
        }}>
          Create an account
        </a>
      </p>
    </AuthLayout>
  )
}

export default Login
