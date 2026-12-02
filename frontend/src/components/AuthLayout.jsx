import { useState } from 'react'

import { Check, Eye, EyeOff } from 'lucide-react'
import ThemeToggle from './ui/ThemeToggle'
const points = [
  'Browse the menu anytime',
  'Order ahead between classes',
  'Get a queue number and skip the line',
]

export default function AuthLayout({ onNavigate, title, subtitle, children }) {
  function goHome(event) {
    event.preventDefault()
    onNavigate('landing')
  }

  return (
    <main className="auth-page">
      <ThemeToggle className="auth-theme-toggle" />
      <section className="auth-showcase" aria-hidden="true">
        <a className="auth-showcase-brand" href="/" tabIndex={-1} onClick={goHome}>
          Que<span>u</span>
        </a>

        <div className="auth-showcase-photo">
          <img src="/image.png" alt="" width="480" height="640" />
        </div>

        <div className="auth-showcase-text">
          <h2>Good food. Less waiting.</h2>
          <ul>
            {points.map((point) => (
              <li key={point}>
                <span>
                  <Check size={13} strokeWidth={2.6} />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <a className="auth-brand" href="/" onClick={goHome}>
            Que<span>u</span>
          </a>
          <p className="auth-caption">Campus Cafeteria</p>
          <h1>{title}</h1>
          {subtitle && <p className="auth-subtitle">{subtitle}</p>}
          {children}
        </div>
        <footer className="auth-mobile-footer">
          <a
            href="/menu"
            onClick={(event) => {
              event.preventDefault()
              onNavigate('menu')
            }}
          >
            Browse the menu without an account
          </a>
          <span>Queu · Campus Cafeteria Pre-order System</span>
        </footer>
      </section>
    </main>
  )
}

export function PasswordField({ id, label, value, onChange, autoComplete, placeholder }) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-wrap">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          required
        />
        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        >
          {visible ? (
            <EyeOff size={14} strokeWidth={2} aria-hidden="true" />
          ) : (
            <Eye size={14} strokeWidth={2} aria-hidden="true" />
          )}
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  )
}
