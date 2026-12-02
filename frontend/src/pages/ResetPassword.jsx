import { useRef, useState } from 'react'
import { submitAuthRequest } from '../authApi.js'
import AuthLayout, { PasswordField } from '../components/AuthLayout.jsx'
import './login.css'

const TOKEN_PATTERN = /^[0-9a-f]{64}$/i

export default function ResetPassword({ onNavigate, onPasswordReset }) {
  const queryParams = new URLSearchParams(window.location.search)
  const token = (queryParams.get('token') || '').trim()
  const hasValidToken = TOKEN_PATTERN.test(token)

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const submitting = useRef(false)

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting.current) return

    setError('')

    if (password.length < 8 || password.length > 72) {
      setError('Password must be 8 to 72 characters.')
      return
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    submitting.current = true
    setLoading(true)

    try {
      const result = await submitAuthRequest(
        '/api/auth/reset-password',
        { token, password },
        'Password updated! Sign in with your new password.',
      )
      onPasswordReset?.(result.email || '')
    } catch (requestError) {
      setError(
        requestError.message || 'This reset link is invalid or has expired. Please request a new one.',
      )
    } finally {
      submitting.current = false
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      onNavigate={onNavigate}
      title="Set a new password"
      subtitle="Choose a new password between 8 and 72 characters for your account."
    >
      {!hasValidToken ? (
        <div className="account-form">
          <p className="form-error" role="alert">
            This password reset link is missing or invalid. Please request a fresh link.
          </p>
          <button
            type="button"
            className="submit-button"
            onClick={() => onNavigate('forgot-password')}
          >
            Request a new reset link
          </button>
        </div>
      ) : (
        <form className="account-form" onSubmit={handleSubmit} noValidate>
          <PasswordField
            id="reset-password"
            label="New password"
            autoComplete="new-password"
            placeholder="8 to 72 characters"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />

          <PasswordField
            id="reset-confirm-password"
            label="Confirm new password"
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />

          <div className="form-feedback" aria-live="polite">
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </div>

          <button className="submit-button" type="submit" disabled={loading}>
            {loading && <span className="loading-mark" aria-hidden="true" />}
            {loading ? 'Updating password...' : 'Update password'}
          </button>
        </form>
      )}

      <p className="other-account">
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
