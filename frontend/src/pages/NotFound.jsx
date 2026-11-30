import AuthLayout from '../components/AuthLayout.jsx'
import './login.css'

// Shown for any address the app does not know, instead of the login form.
export default function NotFound({ onNavigate }) {
  return (
    <AuthLayout
      onNavigate={onNavigate}
      title="Page not found"
      subtitle="We could not find that page. The link may be wrong or the page may have moved."
    >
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
