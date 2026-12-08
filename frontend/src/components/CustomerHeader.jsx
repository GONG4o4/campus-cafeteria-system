import { ArrowRight, LogOut, ShoppingBag, UserRound } from 'lucide-react'
import NotificationBell from './NotificationBell'
import ThemeToggle from './ui/ThemeToggle'
import '../pages/LandingPage.css'
import '../pages/AccountSettings.css'

const ACTIVE_LINK = {
  landing: 'landing',
  menu: 'menu',
  orders: 'orders',
  confirmation: 'orders',
  'payment-success': 'orders',
  'payment-cancelled': 'orders',
  feedback: 'feedback',
}

// Each role has its own Account settings page inside its own layout.
function getAccountTarget(role) {
  if (role === 'cafeteria_staff') return { page: 'staff-account', path: '/staff/account' }
  if (role === 'admin' || role === 'super_admin') return { page: 'admin-account', path: '/admin/account' }
  return { page: 'account', path: '/account' }
}

export default function CustomerHeader({ page = 'landing', user = null, itemCount = 0, onNavigate }) {
  const loggedIn = Boolean(user)
  const isStaff = user?.role === 'cafeteria_staff' || user?.role === 'super_admin' || user?.role === 'admin'
  const activeLink = ACTIVE_LINK[page]
  const cartActive = page === 'cart' || page === 'checkout'
  const account = getAccountTarget(user?.role)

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
            <a
              className="landing-account"
              href={account.path}
              title="Account settings"
              aria-label={user.fname ? `Account settings for ${user.fname}` : 'Account settings'}
              aria-current={page === 'account' ? 'page' : undefined}
              onClick={(event) => handleLinkClick(event, account.page)}
            >
              <span className="landing-account-avatar" aria-hidden="true">
                <UserRound size={17} strokeWidth={2} />
              </span>
              <span className="landing-account-name">{user.fname || 'Account'}</span>
            </a>
            <ThemeToggle />
            {!isStaff && <NotificationBell user={user} onNavigate={onNavigate} />}
            {!isStaff && (
              <a
                className="landing-cart"
                href="/cart"
                aria-current={cartActive ? 'page' : undefined}
                onClick={(event) => handleLinkClick(event, 'cart')}
              >
                <ShoppingBag size={16} strokeWidth={2} aria-hidden="true" />{' '}
                <span className="landing-cart-label">Cart</span>
                {itemCount > 0 && <span className="landing-cart-count">{itemCount}</span>}
              </a>
            )}
            <button
              type="button"
              className="landing-logout"
              onClick={() => onNavigate('login')}
            >
              <LogOut className="landing-logout-icon" size={16} strokeWidth={2} aria-hidden="true" />
              <span className="landing-logout-label">Log out</span>
            </button>
          </div>
        )}
      </header>
    </>
  )
}
