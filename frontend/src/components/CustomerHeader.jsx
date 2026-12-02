import { ArrowRight, ShoppingBag } from 'lucide-react'
import NotificationBell from './NotificationBell'
import ThemeToggle from './ui/ThemeToggle'
import '../pages/LandingPage.css'

const ACTIVE_LINK = {
  landing: 'landing',
  menu: 'menu',
  orders: 'orders',
  confirmation: 'orders',
  'payment-success': 'orders',
  'payment-cancelled': 'orders',
  feedback: 'feedback',
}

export default function CustomerHeader({ page = 'landing', user = null, itemCount = 0, onNavigate }) {
  const loggedIn = Boolean(user)
  const isStaff = user?.role === 'cafeteria_staff' || user?.role === 'super_admin' || user?.role === 'admin'
  const activeLink = ACTIVE_LINK[page]
  const cartActive = page === 'cart' || page === 'checkout'

  function handleLinkClick(event, nextPage) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return
    }

    event.preventDefault()
    onNavigate(nextPage)
  }

  return (
    <>
      <div className="landing-topbar">
        <div className="landing-container">
          <span>Campus Cafeteria Pre-order System</span>
          <span>Browse the menu without an account</span>
        </div>
      </div>

      <header className="landing-container landing-header">
        <a
          className="landing-brand"
          href="/"
          aria-label="Queu home"
          onClick={(event) => handleLinkClick(event, 'landing')}
        >
          Que<span>u</span>
          <small>Campus Cafeteria</small>
        </a>

        <nav className="landing-nav" aria-label="Main navigation">
          <a
            href="/"
            aria-current={activeLink === 'landing' ? 'page' : undefined}
            onClick={(event) => handleLinkClick(event, 'landing')}
          >
            Home
          </a>
          <a
            href="/menu"
            aria-current={activeLink === 'menu' ? 'page' : undefined}
            onClick={(event) => handleLinkClick(event, 'menu')}
          >
            Menu
          </a>
          {loggedIn && !isStaff && (
            <>
              <a
                href="/orders"
                aria-current={activeLink === 'orders' ? 'page' : undefined}
                onClick={(event) => handleLinkClick(event, 'orders')}
              >
                My orders
              </a>
              <a
                href="/feedback"
                aria-current={activeLink === 'feedback' ? 'page' : undefined}
                onClick={(event) => handleLinkClick(event, 'feedback')}
              >
                Feedback
              </a>
            </>
          )}
          {loggedIn && isStaff && (
            <a href="/staff" onClick={(event) => handleLinkClick(event, 'home')}>
              Dashboard
            </a>
          )}
          {!loggedIn && (
            <a
              href="/login"
              onClick={(event) => handleLinkClick(event, 'login')}
            >
              Log in
            </a>
          )}
        </nav>

        {!loggedIn && (
          <div className="landing-user">
            <ThemeToggle />
            <a
              className="landing-pill"
              href="/register"
              onClick={(event) => handleLinkClick(event, 'register')}
            >
              Sign up{' '}
              <span aria-hidden="true">
                <ArrowRight size={15} strokeWidth={2.2} />
              </span>
            </a>
          </div>
        )}

        {loggedIn && (
          <div className="landing-user">
            <span className="landing-user-name">
              Hi, <strong>{user.fname || 'there'}</strong>
            </span>
            <ThemeToggle />
            {!isStaff && <NotificationBell user={user} onNavigate={onNavigate} />}
            {!isStaff && (
              <a
                className="landing-cart"
                href="/cart"
                aria-current={cartActive ? 'page' : undefined}
                onClick={(event) => handleLinkClick(event, 'cart')}
              >
                <ShoppingBag size={16} strokeWidth={2} aria-hidden="true" /> Cart
                {itemCount > 0 && <span className="landing-cart-count">{itemCount}</span>}
              </a>
            )}
            <button
              type="button"
              className="landing-logout"
              onClick={() => onNavigate('login')}
            >
              Log out
            </button>
          </div>
        )}
      </header>
    </>
  )
}
