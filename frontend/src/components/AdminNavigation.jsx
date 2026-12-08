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

export default function AdminNavigation({ page, onNavigate, children }) {
  function handleLink(event, nextPage) {
    event.preventDefault()
    onNavigate(nextPage)
  }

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
          <a
            className={`sidebar-link staff-nav-link staff-account-link${page === 'admin-account' ? ' is-active' : ''}`}
            href="/admin/account"
            aria-current={page === 'admin-account' ? 'page' : undefined}
            onClick={(event) => handleLink(event, 'admin-account')}
          >
            <span className="staff-nav-icon" aria-hidden="true">
              <UserRound size={17} />
            </span>
            <span className="staff-nav-text">My account</span>
          </a>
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
      </aside>
      <div className="staff-content-shell">{children}</div>
    </div>
  )
}
