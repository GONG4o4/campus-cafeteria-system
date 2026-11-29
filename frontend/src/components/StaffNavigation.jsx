import { useEffect, useState } from 'react'
import Button from './ui/Button'
import { getStaffResolutions } from '../requestApi'

// How many paid orders / payments need staff attention (not in the order queue).
// Checked when the staff layout opens and then every minute. A failed check
// simply shows no badge.
function useAttentionCount() {
  const [count, setCount] = useState(0)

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
  }, [])

  return count
}

export default function StaffNavigation({ page, onNavigate, children }) {
  const attentionCount = useAttentionCount()
  const links = [
    { page: 'staff-dashboard', path: '/staff', label: 'Dashboard' },
    { page: 'staff-orders', path: '/staff/orders', label: 'Order queue' },
    { page: 'staff-menu', path: '/staff/menu', label: 'Menu management' },
    { page: 'staff-summary', path: '/staff/summary', label: 'Sales statistics' },
    { page: 'staff-feedback', path: '/staff/feedback', label: 'Feedback & reports' },
  ]

  function handleLink(event, nextPage) {
    event.preventDefault()
    onNavigate(nextPage)
  }

  return (
    <div className="cafeteria-layout staff-layout">
      <aside className="cafeteria-sidebar">
        <a
          className="cafeteria-brand"
          href="/staff"
          onClick={(event) => handleLink(event, 'staff-dashboard')}
        >
          Que<span>u</span>
        </a>
        <p className="staff-sidebar-label">Cafeteria staff</p>
        <nav aria-label="Staff navigation">
          {links.map((link) => (
            <a
              key={link.page}
              className="sidebar-link"
              href={link.path}
              aria-current={page === link.page ? 'page' : undefined}
              onClick={(event) => handleLink(event, link.page)}
            >
              {link.label}
              {link.page === 'staff-orders' && attentionCount > 0 && (
                <span
                  className="sidebar-badge"
                  aria-label={`${attentionCount} need attention`}
                  style={{
                    marginLeft: '8px',
                    padding: '1px 8px',
                    color: '#fff',
                    fontSize: '12px',
                    fontWeight: 700,
                    background: '#ac080c',
                    borderRadius: '999px',
                  }}
                >
                  {attentionCount}
                </span>
              )}
            </a>
          ))}
        </nav>
        <Button
          className="cafeteria-logout"
          variant="secondary"
          onClick={() => onNavigate('login')}
        >
          Log out
        </Button>
      </aside>
      {children}
    </div>
  )
}
