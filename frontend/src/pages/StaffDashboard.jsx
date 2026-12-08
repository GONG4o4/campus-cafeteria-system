import { API_ORIGIN } from '../apiConfig'
import { useLiveRefresh } from '../hooks/useOrderEvents'
import { useCallback, useEffect, useState } from 'react'
import {
  BarChart3,
  CheckCircle2,
  ChefHat,
  ClipboardList,
  Clock,
  RefreshCw,
  UtensilsCrossed,
} from 'lucide-react'
import Button from '../components/ui/Button'
import { Alert } from '../components/ui/Feedback'
import AnimatedCounter from '../components/ui/AnimatedCounter'
import StaffAnalytics from '../components/StaffAnalytics'
import StaffTopPicks from '../components/StaffTopPicks'
import './StaffDashboard.css'
const statuses = [
  { key: 'pending', label: 'Pending', Icon: Clock },
  { key: 'preparing', label: 'Preparing', Icon: ChefHat },
  { key: 'ready', label: 'Ready for pickup', Icon: CheckCircle2 },
]
function getTodayInManila() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const date = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${date.year}-${date.month}-${date.day}`
}
export default function StaffDashboard({ onNavigate, showTasks = true }) {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const loadOrders = useCallback(async (signal) => {
    try {
      const token = localStorage.getItem('token')
      if (!token) {
        throw new Error('Please log in as cafeteria staff.')
      }

      const response = await fetch(`${API_ORIGIN}/api/staff/orders`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        signal,
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load orders.')
      }

      if (!Array.isArray(data)) {
        throw new Error('Invalid order data received.')
      }

      if (!signal?.aborted) {
        setOrders(data)
        setError('')
      }
    } catch (err) {
      if (!signal?.aborted) {
        setError(err.message || 'Unable to connect to the backend.')
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false)
      }
    }
  }, [])
  useLiveRefresh(() => loadOrders())

  useEffect(() => {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => {
      loadOrders(controller.signal)
    }, 0)

    const interval = setInterval(() => {
      loadOrders(controller.signal)
    }, 10000)

    return () => {
      clearTimeout(timeoutId)
      clearInterval(interval)
      controller.abort()
    }
  }, [loadOrders])
  const today = getTodayInManila()
  const todaysOrders = orders.filter((order) => order.order_date === today)
  const tasks = [
    {
      title: 'Order queue',
      description: 'Check incoming orders and see what needs preparing.',
      page: 'staff-orders',
      path: '/staff/orders',
      label: 'Open order queue',
      Icon: ClipboardList,
    },
    {
      title: 'Menu management',
      description: 'Check the meals, prices, and availability on your menu.',
      page: 'staff-menu',
      path: '/staff/menu',
      label: 'View menu',
      Icon: UtensilsCrossed,
    },
    {
      title: 'Sales statistics',
      description: 'See daily, weekly, monthly and yearly sales and top orders.',
      page: 'staff-summary',
      path: '/staff/summary',
      label: 'View sales statistics',
      Icon: BarChart3,
    },
  ]
  return (
    <main className="student-page staff-page">
      <div className="page-intro staff-page-intro">
        <div>
          <h1>
            Staff <span className="staff-heading-accent">dashboard</span>
          </h1>
          <p>Welcome back. Here is where you can check the cafeteria for the day.</p>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            loadOrders()
            setRefreshKey((key) => key + 1)
          }}
        >
          <RefreshCw size={15} aria-hidden="true" />
          <span>Refresh dashboard</span>
        </Button>
      </div>

      <section aria-labelledby="staff-orders-heading">
        <h2 id="staff-orders-heading">
          Orders at a <span className="staff-heading-accent">glance</span>
        </h2>

        <div className="staff-counts">
          {statuses.map((status) => {
            const count = todaysOrders.filter((order) => order.status === status.key).length
            const StatusIcon = status.Icon

            return (
              <article
                className={`staff-count staff-stat-card staff-count--${status.key}`}
                key={status.key}
              >
                <div className="staff-count-top">
                  <h3>{status.label}</h3>
                  <span className="staff-count-icon" aria-hidden="true">
                    <StatusIcon size={16} />
                  </span>
                </div>

                <p className="staff-count-value">
                  {loading ? '...' : <AnimatedCounter value={count} />}
                </p>

                <p>Orders today</p>
              </article>
            )
          })}
        </div>

        {error ? (
          <Alert error>{error}</Alert>
        ) : (
          <Alert>
            Showing cafeteria orders for {today}. Counts refresh automatically every 10 seconds.
          </Alert>
        )}
      </section>

      <div className="staff-pass-divider" aria-hidden="true" />

      <StaffAnalytics today={today} refreshKey={refreshKey} />

      <div className="staff-pass-divider" aria-hidden="true" />

      <StaffTopPicks refreshKey={refreshKey} onNavigate={onNavigate} />

      {showTasks && (
        <>
          <div className="staff-pass-divider" aria-hidden="true" />
          <section aria-labelledby="staff-tasks-heading">
            <h2 id="staff-tasks-heading">
              What do you <span className="staff-heading-accent">need</span> to do?
            </h2>

            <div className="staff-tasks">
              {tasks.map((task) => {
                const TaskIcon = task.Icon
                return (
                  <article className="staff-task" key={task.page}>
                    <div className="staff-count-top">
                      <h3>{task.title}</h3>
                      <span className="staff-count-icon" aria-hidden="true">
                        <TaskIcon size={16} />
                      </span>
                    </div>
                    <p>{task.description}</p>

                    <a
                      className="app-button app-button--secondary"
                      href={task.path}
                      onClick={(event) => {
                        event.preventDefault()
                        onNavigate(task.page)
                      }}
                    >
                      {task.label}
                    </a>
                  </article>
                )
              })}
            </div>
          </section>
        </>
      )}
    </main>
  )
}
