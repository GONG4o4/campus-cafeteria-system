import AuthLayout from '../components/AuthLayout.jsx'
import './login.css'

export default function NotFound({ onNavigate }) {
  return (
    <AuthLayout
      onNavigate={onNavigate}
      title="Page not found"
      subtitle="We could not find that page. The link may be wrong or the page may have moved."
    >
      <div className="not-found-illustration" aria-hidden="true">
        <svg width="72" height="72" viewBox="0 0 72 72" fill="none">
          <path
            d="M18 14h36v18l-6 4 6 4v18H18V40l6-4-6-4V14z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M26 25h20M26 47h14"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeDasharray="3 3"
          />
        </svg>
      </div>
      <button className="submit-button" type="button" onClick={() => onNavigate('menu')}>
        Browse the menu
      </button>

      <p className="other-account">
        Or go back to the{' '}
        <a href="/" onClick={(event) => {
          event.preventDefault()
          onNavigate('landing')
        }}>
          home page
        </a>
        .
      </p>
    </AuthLayout>
  )
}
