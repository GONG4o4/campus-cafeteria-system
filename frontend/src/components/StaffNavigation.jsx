import { useEffect, useState } from 'react'
import {
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  UserRound,
  UtensilsCrossed,
} from 'lucide-react'
import Button from './ui/Button'
import ThemeToggle from './ui/ThemeToggle'
import MobileNavDrawer, { BurgerButton } from './ui/MobileNavDrawer'
import { getStaffResolutions } from '../requestApi'
import LiveOrderNotifications from './LiveOrderNotifications'
import { useLiveRefresh } from '../hooks/useOrderEvents'

function useAttentionCount() {
  const [count, setCount] = useState(0)
  const [refreshKey, setRefreshKey] = useState(0)
  useLiveRefresh(() => setRefreshKey((key) => key + 1), { delay: 1000 })
  useEffect(() => {
    let active = true
    async function check() {
      try {
        const data = await getStaffResolutions()

        if (active) {
          setCount((data.orders?.length || 0) + (data.payment_reviews?.length || 0))
        }
      } catch {
        if (active) setCount(0)
      }
    }

    check()
    const timer = setInterval(check, 60000)

    return () => {
      active = false
      clearInterval(timer)
    }
  }, [refreshKey])
  return count
}

const navIcons = {
  'staff-dashboard': LayoutDashboard,
  'staff-orders': ClipboardList,
  'staff-menu': UtensilsCrossed,
  'staff-summary': BarChart3,
  'staff-feedback': MessageSquare,
}

function getSignedInUserName() {
  try {
    const raw = localStorage.getItem('user')
    const saved = raw ? JSON.parse(raw) : null
    const fullName = [saved?.fname, saved?.lname].filter(Boolean).join(' ').trim()
    return fullName || saved?.email || ''
  } catch {
    return ''
  }
}

export default function StaffNavigation({ page, onNavigate, children }) {
  const staffName = getSignedInUserName()
  const [openForPage, setOpenForPage] = useState(null)
  const drawerOpen = openForPage === page
  const attentionCount = useAttentionCount()
  const links = [
    { page: 'staff-dashboard', path: '/staff', label: 'Dashboard' },
    { page: 'staff-orders', path: '/staff/orders', label: 'Order queue' },
    { page: 'staff-menu', path: '/staff/menu', label: 'Menu management' },
    { page: 'staff-summary', path: '/staff/summary', label: 'Sales statistics' },
    { page: 'staff-feedback', path: '/staff/feedback', label: 'Feedback & reports' },
  ]

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1101px)')
    function handleChange(event) {
      if (event.matches) setOpenForPage(null)
    }
    media.addEventListener('change', handleChange)
    return () => media.removeEventListener('change', handleChange)
  }, [])

  function handleLink(event, nextPage) {
    event.preventDefault()
    setOpenForPage(null)
    onNavigate(nextPage)
  }

  const drawerLinks = [
    ...links.map((link) => ({
      key: link.page,
      page: link.page,
      path: link.path,
      label: link.label,
      Icon: navIcons[link.page],
      active: page === link.page,
      badge: link.page === 'staff-orders' ? attentionCount : 0,
    })),
    {
      key: 'staff-account',
      page: 'staff-account',
      path: '/staff/account',
      label: 'My account',
      Icon: UserRound,
      active: page === 'staff-account',
    },
  ]

  const drawerFooter = (
    <>
      <div className="mobile-drawer-theme-row">
        <span>Appearance</span>
        <ThemeToggle />
      </div>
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
    </>
  )

  return (
    <div className="cafeteria-layout staff-layout">
      <aside className="cafeteria-sidebar staff-sidebar">
        <div className="staff-sidebar-brand-wrap">
          <a
            className="cafeteria-brand staff-brand"
            href="/staff"
            onClick={(event) => handleLink(event, 'staff-dashboard')}
          >
            Que<span>u</span>
          </a>
          <p className="staff-sidebar-label">Cafeteria staff</p>
        </div>
        <div className="staff-rail-divider" aria-hidden="true" />

        <a
          className={`staff-account-bubble${page === 'staff-account' ? ' is-active' : ''}`}
          href="/staff/account"
          aria-current={page === 'staff-account' ? 'page' : undefined}
          onClick={(event) => handleLink(event, 'staff-account')}
        >
          <span className="staff-account-bubble-avatar" aria-hidden="true">
            <UserRound size={16} strokeWidth={2.2} />
          </span>
          <span className="staff-account-bubble-copy">
            <span className="staff-account-bubble-text">My account</span>
            {staffName && <span className="staff-account-bubble-name">{staffName}</span>}
          </span>
        </a>

        <nav className="staff-nav-list" aria-label="Staff navigation">
          {links.map((link) => {
            const Icon = navIcons[link.page]
            const isActive = page === link.page
            return (
              <a
                key={link.page}
                className={`sidebar-link staff-nav-link${isActive ? ' is-active' : ''}`}
                href={link.path}
                aria-current={isActive ? 'page' : undefined}
                onClick={(event) => handleLink(event, link.page)}
              >
                <span className="staff-nav-icon" aria-hidden="true">
                  {Icon ? <Icon size={17} /> : null}
                </span>
                <span className="staff-nav-text">{link.label}</span>
                {link.page === 'staff-orders' && attentionCount > 0 && (
                  <span
                    className="sidebar-badge staff-attention-badge"
                    aria-label={`${attentionCount} need attention`}
                  >
                    {attentionCount}
                  </span>
                )}
              </a>
            )
          })}
        </nav>

        <div className="staff-sidebar-footer">
          <ThemeToggle variant="sidebar" />
          <Button
            className="cafeteria-logout staff-logout-btn"
            variant="secondary"
            onClick={() => onNavigate('login')}
          >
            <LogOut size={16} aria-hidden="true" />
            <span>Log out</span>
          </Button>
        </div>

        <BurgerButton
          open={drawerOpen}
          onClick={() => setOpenForPage((prev) => (prev === page ? null : page))}
          ariaControls="staff-mobile-drawer"
          variant="dark"
          badgeCount={attentionCount}
          className="staff-burger-trigger"
        />
      </aside>
      <div className="staff-content-shell">{children}</div>
      <LiveOrderNotifications role="cafeteria_staff" onNavigate={onNavigate} />
      <MobileNavDrawer
        id="staff-mobile-drawer"
        open={drawerOpen}
        onClose={() => setOpenForPage(null)}
        roleBadge="Cafeteria staff"
        links={drawerLinks}
        onSelectLink={(link) => onNavigate(link.page)}
        footer={drawerFooter}
        variant="dark"
      />
    </div>
  )
}
