import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  ClipboardList,
  Home,
  LayoutDashboard,
  LogIn,
  LogOut,
  MessageSquare,
  ShoppingBag,
  UserPlus,
  UserRound,
  UtensilsCrossed,
} from 'lucide-react'
import NotificationBell from './NotificationBell'
import ThemeToggle from './ui/ThemeToggle'
import MobileNavDrawer, { BurgerButton } from './ui/MobileNavDrawer'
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

function getAccountTarget(role) {
  if (role === 'cafeteria_staff') return { page: 'staff-account', path: '/staff/account' }
  if (role === 'admin' || role === 'super_admin') return { page: 'admin-account', path: '/admin/account' }
  return { page: 'account', path: '/account' }
}

export default function CustomerHeader({ page = 'landing', user = null, itemCount = 0, onNavigate }) {
  const [openForPage, setOpenForPage] = useState(null)
  const drawerOpen = openForPage === page
  const loggedIn = Boolean(user)
  const isStaff = user?.role === 'cafeteria_staff' || user?.role === 'super_admin' || user?.role === 'admin'
  const activeLink = ACTIVE_LINK[page]
  const cartActive = page === 'cart' || page === 'checkout'
  const account = getAccountTarget(user?.role)

  useEffect(() => {
    const media = window.matchMedia('(min-width: 861px)')
    function handleChange(event) {
      if (event.matches) setOpenForPage(null)
    }
    media.addEventListener('change', handleChange)
    return () => media.removeEventListener('change', handleChange)
  }, [])

  function handleLinkClick(event, nextPage) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return
    }

    event.preventDefault()
    setOpenForPage(null)
    onNavigate(nextPage)
  }

  const drawerLinks = [
    { key: 'landing', page: 'landing', path: '/', label: 'Home', Icon: Home, active: activeLink === 'landing' },
    { key: 'menu', page: 'menu', path: '/menu', label: 'Menu', Icon: UtensilsCrossed, active: activeLink === 'menu' },
  ]

  if (loggedIn && !isStaff) {
    drawerLinks.push(
      { key: 'orders', page: 'orders', path: '/orders', label: 'My orders', Icon: ClipboardList, active: activeLink === 'orders' },
      { key: 'cart', page: 'cart', path: '/cart', label: 'My cart', Icon: ShoppingBag, active: cartActive, badge: itemCount },
      { key: 'feedback', page: 'feedback', path: '/feedback', label: 'Feedback', Icon: MessageSquare, active: activeLink === 'feedback' },
    )
  }

  if (loggedIn && isStaff) {
    drawerLinks.push({
      key: 'home',
      page: 'home',
      path: user?.role === 'super_admin' || user?.role === 'admin' ? '/admin' : '/staff',
      label: 'Dashboard',
      Icon: LayoutDashboard,
      active: false,
    })
  }

  const drawerUserCard = loggedIn ? (
    <a
      className="mobile-drawer-account-card"
      href={account.path}
      onClick={(event) => handleLinkClick(event, account.page)}
    >
      <span className="mobile-drawer-account-avatar" aria-hidden="true">
        <UserRound size={18} strokeWidth={2.1} />
      </span>
      <span className="mobile-drawer-account-meta">
        <span className="mobile-drawer-account-name">{user.fname || 'My Account'}</span>
        <span className="mobile-drawer-account-hint">Account settings</span>
      </span>
      <ChevronRight size={15} strokeWidth={2.2} className="mobile-drawer-link-chevron" aria-hidden="true" />
    </a>
  ) : null

  const drawerFooter = (
    <>
      <div className="mobile-drawer-theme-row">
        <span>Appearance</span>
        <ThemeToggle />
      </div>
      {!loggedIn ? (
        <>
          <a
            className="mobile-drawer-cta mobile-drawer-cta--primary"
            href="/register"
            onClick={(event) => handleLinkClick(event, 'register')}
          >
            <UserPlus size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>Create account</span>
          </a>
          <a
            className="mobile-drawer-cta mobile-drawer-cta--ghost"
            href="/login"
            onClick={(event) => handleLinkClick(event, 'login')}
          >
            <LogIn size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>Log in</span>
          </a>
        </>
      ) : (
        <button
          type="button"
          className="mobile-drawer-cta mobile-drawer-cta--ghost"
          onClick={() => {
            setOpenForPage(null)
            onNavigate('login')
          }}
        >
          <LogOut size={16} strokeWidth={2.2} aria-hidden="true" />
          <span>Log out</span>
        </button>
      )}
    </>
  )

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

        <div className="landing-header-end">
          {!loggedIn && (
            <div className="landing-user landing-user--desktop-only">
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
                className="landing-account landing-desktop-control"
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
              <span className="landing-desktop-control">
                <ThemeToggle />
              </span>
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
                  {itemCount > 0 && (
                    <span key={itemCount} className="landing-cart-count queu-badge-bump">
                      {itemCount}
                    </span>
                  )}
                </a>
              )}
              <button
                type="button"
                className="landing-logout landing-desktop-control"
                onClick={() => onNavigate('login')}
              >
                <LogOut className="landing-logout-icon" size={16} strokeWidth={2} aria-hidden="true" />
                <span className="landing-logout-label">Log out</span>
              </button>
            </div>
          )}

          <BurgerButton
            open={drawerOpen}
            onClick={() => setOpenForPage((prev) => (prev === page ? null : page))}
            ariaControls="customer-mobile-drawer"
            variant="light"
            className="landing-burger-trigger"
          />
        </div>
      </header>

      <MobileNavDrawer
        id="customer-mobile-drawer"
        open={drawerOpen}
        onClose={() => setOpenForPage(null)}
        brandSubtitle="Campus Cafeteria"
        userCard={drawerUserCard}
        links={drawerLinks}
        onSelectLink={(link) => onNavigate(link.page)}
        footer={drawerFooter}
        variant="light"
      />
    </>
  )
}
