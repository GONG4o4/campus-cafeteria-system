import { useEffect, useState } from 'react'
import {
  BarChart3,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  ScrollText,
  Settings,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-react'
import Button from './ui/Button'
import ThemeToggle from './ui/ThemeToggle'
import MobileNavDrawer, { BurgerButton } from './ui/MobileNavDrawer'

const navIcons = {
  'admin-overview': LayoutDashboard,
  'admin-users': Users,
  'admin-staff': UserPlus,
  'admin-reports': BarChart3,
  'admin-logs': ScrollText,
  'admin-feedback': MessageSquare,
  'admin-settings': Settings,
}

const adminLinks = [
  { page: 'admin-overview', path: '/admin', label: 'Overview' },
  { page: 'admin-users', path: '/admin/users', label: 'User management' },
  { page: 'admin-staff', path: '/admin/staff', label: 'Staff management' },
  { page: 'admin-reports', path: '/admin/reports', label: 'Reports' },
  { page: 'admin-logs', path: '/admin/logs', label: 'Audit logs' },
  { page: 'admin-feedback', path: '/admin/feedback', label: 'Feedback & reports' },
  { page: 'admin-settings', path: '/admin/settings', label: 'System settings' },
]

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

export default function AdminNavigation({ page, onNavigate, children }) {
  const adminName = getSignedInUserName()
  const [openForPage, setOpenForPage] = useState(null)
  const drawerOpen = openForPage === page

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
    ...adminLinks.map((link) => ({
      key: link.page,
      page: link.page,
      path: link.path,
      label: link.label,
      Icon: navIcons[link.page],
      active: page === link.page,
    })),
    {
      key: 'admin-account',
      page: 'admin-account',
      path: '/admin/account',
      label: 'My account',
      Icon: UserRound,
      active: page === 'admin-account',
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
            href="/admin"
            onClick={(event) => handleLink(event, 'admin-overview')}
          >
            Que<span>u</span>
          </a>
          <p className="staff-sidebar-label">Super admin</p>
        </div>
        <div className="staff-rail-divider" aria-hidden="true" />

        <a
          className={`staff-account-bubble${page === 'admin-account' ? ' is-active' : ''}`}
          href="/admin/account"
          aria-current={page === 'admin-account' ? 'page' : undefined}
          onClick={(event) => handleLink(event, 'admin-account')}
        >
          <span className="staff-account-bubble-avatar" aria-hidden="true">
            <UserRound size={16} strokeWidth={2.2} />
          </span>
          <span className="staff-account-bubble-copy">
            <span className="staff-account-bubble-text">My account</span>
            {adminName && <span className="staff-account-bubble-name">{adminName}</span>}
          </span>
        </a>

        <nav className="staff-nav-list" aria-label="Super admin navigation">
          {adminLinks.map((link) => {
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
          ariaControls="admin-mobile-drawer"
          variant="dark"
          className="staff-burger-trigger"
        />
      </aside>
      <div className="staff-content-shell">{children}</div>
      <MobileNavDrawer
        id="admin-mobile-drawer"
        open={drawerOpen}
        onClose={() => setOpenForPage(null)}
        roleBadge="Super admin"
        links={drawerLinks}
        onSelectLink={(link) => onNavigate(link.page)}
        footer={drawerFooter}
        variant="dark"
      />
    </div>
  )
}
