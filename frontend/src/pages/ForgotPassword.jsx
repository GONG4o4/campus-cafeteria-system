import { useRef, useState } from 'react'
import { isValidEmail, submitAuthRequest } from '../authApi.js'
import AuthLayout from '../components/AuthLayout.jsx'
import './login.css'

export default function ForgotPassword({ onNavigate }) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const submitting = useRef(false)

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting.current) return

    setError('')
    setMessage('')

    const trimmed = email.trim()
    if (!trimmed) {
      setError('Please enter your email address.')
      return
    }

    if (!isValidEmail(trimmed)) {
      setError('Please enter a valid email address.')
      return
    }

    submitting.current = true
    setLoading(true)

    try {
      const result = await submitAuthRequest(
        '/api/auth/forgot-password',
        { email: trimmed },
        'If an active account exists for that email, a password reset link has been sent.',
      )
      setMessage(result.message)
    } catch (requestError) {
      setError(requestError.message || 'Unable to send reset link right now. Please try again.')
    } finally {
      submitting.current = false
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      onNavigate={onNavigate}
      title="Forgot your password?"
      subtitle="Enter the email on your account and we'll send you a one-time reset link."
    >
      <form className="account-form" onSubmit={handleSubmit} noValidate>
        <div className="form-field">
          <label htmlFor="forgot-email">Email</label>
          <input
            id="forgot-email"
            type="email"
            autoComplete="email"
            placeholder="email@wmsu.edu.ph"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>

        <div className="form-feedback" aria-live="polite">
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="form-success" role="status">
              {message}
            </p>
          )}
        </div>

        <button className="submit-button" type="submit" disabled={loading}>
          {loading && <span className="loading-mark" aria-hidden="true" />}
          {loading ? 'Sending reset link...' : 'Send reset link'}
        </button>
      </form>

      <p className="other-account">
        Remembered your password?{' '}
        <a
          href="/login"
          onClick={(event) => {
            event.preventDefault()
            onNavigate('login')
          }}
        >
          Back to sign in
        </a>
      </p>
    </AuthLayout>
  )
}
