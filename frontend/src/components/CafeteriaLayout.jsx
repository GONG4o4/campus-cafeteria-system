import CustomerHeader from './CustomerHeader'
import LiveOrderNotifications from './LiveOrderNotifications'

export default function CafeteriaLayout({
  page,
  itemCount,
  onNavigate,
  children,
  authenticated = true,
  user = null,
}) {
  const headerUser = user || (authenticated ? {} : null)

  return (
    <div className="cafeteria-layout customer-layout">
      <div className="landing-page customer-header">
        <CustomerHeader
          page={page}
          user={headerUser}
          itemCount={itemCount}
          onNavigate={onNavigate}
        />
      </div>
      {children}
      {user?.role === 'student' && <LiveOrderNotifications role="student" onNavigate={onNavigate} />}
    </div>
  )
}
