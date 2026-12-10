import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Star,
} from 'lucide-react'
import Button from '../components/ui/Button'
import { Alert, Loading } from '../components/ui/Feedback'
import Pagination from '../components/ui/Pagination'
import { getAllFeedback, setFeedbackStatus } from '../requestApi'
import './Feedback.css'
import '../components/SalesStats.css'

const typeFilters = [
  { key: '', label: 'All' },
  { key: 'feedback', label: 'Feedback' },
  { key: 'report', label: 'Reports' },
]

const statusFilters = [
  { key: '', label: 'Any status' },
  { key: 'new', label: 'New' },
  { key: 'resolved', label: 'Resolved' },
]

function formatDate(value) {
  if (!value) return ''

  return new Date(value).toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

const FEEDBACK_PAGE_SIZE = 6

export default function FeedbackInbox() {
  const [type, setType] = useState('')
  const [status, setStatus] = useState('new')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [updatingId, setUpdatingId] = useState(null)
  const [reload, setReload] = useState(0)
  const [page, setPage] = useState(1)
  const inboxTopRef = useRef(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError('')

      try {
        const result = await getAllFeedback(type, status)
        if (!cancelled) setData(result)
      } catch (requestError) {
        if (!cancelled) setError(requestError.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()

    return () => {
      cancelled = true
    }
  }, [type, status, reload])

  async function handleStatus(item, nextStatus) {
    setUpdatingId(item.feedback_id)
    setError('')

    try {
      await setFeedbackStatus(item.feedback_id, nextStatus)
      setReload(reload + 1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <main className="student-page staff-page staff-inbox-page">
      <div className="page-intro staff-page-intro">
        <div>
          <h1>
            Feedback and <span className="staff-heading-accent">reports</span>
          </h1>
          <p>Read what customers say and follow up on reported problems.</p>
        </div>
        <Button variant="secondary" disabled={loading} onClick={() => setReload(reload + 1)}>
          <RefreshCw size={15} aria-hidden="true" />
          <span>Refresh</span>
        </Button>
      </div>

      {data && (
        <div className="admin-cards feedback-summary">
          <article className="staff-count">
            <div className="staff-count-top">
              <h3>New messages</h3>
              <span className="staff-count-icon" aria-hidden="true">
                <MessageSquare size={16} />
              </span>
            </div>
            <p className="staff-count-value">{data.summary.new_count}</p>
          </article>
          <article className="staff-count staff-count--preparing">
            <div className="staff-count-top">
              <h3>Open problem reports</h3>
              <span className="staff-count-icon" aria-hidden="true">
                <AlertTriangle size={16} />
              </span>
            </div>
            <p className="staff-count-value">{data.summary.open_reports}</p>
          </article>
          <article className="staff-count">
            <div className="staff-count-top">
              <h3>Average rating</h3>
              <span className="staff-count-icon" aria-hidden="true">
                <Star size={16} />
              </span>
            </div>
            <p className="staff-count-value">
              {data.summary.average_rating === null ? '-' : `${data.summary.average_rating} ★`}
            </p>
          </article>
        </div>
      )}

      <div className="feedback-filters" ref={inboxTopRef}>
        <div className="stats-tabs staff-inbox-tabs" role="group" aria-label="Filter by type">
          {typeFilters.map((item) => (
            <button
              key={item.key || 'all'}
              type="button"
              aria-pressed={type === item.key}
              onClick={() => {
                setType(item.key)
                setPage(1)
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        <label className="feedback-status-filter">
          Status
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value)
              setPage(1)
            }}
          >
            {statusFilters.map((item) => (
              <option key={item.key || 'any'} value={item.key}>{item.label}</option>
            ))}
          </select>
        </label>
      </div>

      {error && <Alert error>{error}</Alert>}
      {loading && !data && <Loading variant="rows" count={4}>Loading feedback...</Loading>}

      {data && data.items.length === 0 && (
        <div className="student-empty staff-inbox-empty">
          <svg
            className="staff-empty-svg"
            viewBox="0 0 64 64"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="12" y="14" width="40" height="36" rx="4" />
            <path d="M22 26h20M22 34h14M22 42h18" />
          </svg>
          <h2>Nothing here</h2>
          <p>No feedback matches these filters.</p>
        </div>
      )}

      {data && data.items.length > 0 && (() => {
        const totalPages = Math.max(1, Math.ceil(data.items.length / FEEDBACK_PAGE_SIZE))
        const safePage = Math.min(page, totalPages)
        const pagedItems = data.items.slice(
          (safePage - 1) * FEEDBACK_PAGE_SIZE,
          safePage * FEEDBACK_PAGE_SIZE,
        )

        return (
          <>
            <ul className="feedback-list feedback-list--inbox">
              {pagedItems.map((item) => (
            <li
              key={item.feedback_id}
              className={`feedback-item feedback-item--${item.type}${item.status === 'resolved' ? ' feedback-item--resolved' : ''}`}
            >
              <div className="feedback-item-top">
                <span className={item.type === 'report' ? 'feedback-tag feedback-tag--report' : 'feedback-tag'}>
                  {item.type === 'report' ? (
                    <AlertTriangle size={12} aria-hidden="true" />
                  ) : (
                    <MessageSquare size={12} aria-hidden="true" />
                  )}
                  <span>{item.type === 'report' ? 'Report' : 'Feedback'}</span>
                </span>
                <span className={item.status === 'resolved' ? 'feedback-status feedback-status--done' : 'feedback-status'}>
                  {item.status === 'resolved' ? (
                    <CheckCircle2 size={12} aria-hidden="true" />
                  ) : (
                    <Clock size={12} aria-hidden="true" />
                  )}
                  <span>{item.status === 'resolved' ? 'Resolved' : 'New'}</span>
                </span>
              </div>
              <h3>{item.subject}</h3>
              {item.rating && (
                <p className="feedback-stars" aria-label={`${item.rating} out of 5 stars`}>
                  {'★'.repeat(item.rating)}{'☆'.repeat(5 - item.rating)}
                </p>
              )}
              <p className="staff-inbox-message">{item.message}</p>
              <small>
                {item.fname} {item.lname} ({item.email}) · {formatDate(item.created_at)}
                {item.order_id ? ` · Order #${item.order_id}` : ''}
              </small>
              <div className="feedback-item-actions">
                {item.status === 'new' ? (
                  <Button
                    disabled={updatingId === item.feedback_id}
                    onClick={() => handleStatus(item, 'resolved')}
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>{updatingId === item.feedback_id ? 'Saving...' : 'Mark resolved'}</span>
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    disabled={updatingId === item.feedback_id}
                    onClick={() => handleStatus(item, 'new')}
                  >
                    <RotateCcw size={15} aria-hidden="true" />
                    <span>{updatingId === item.feedback_id ? 'Saving...' : 'Reopen'}</span>
                  </Button>
                )}
              </div>
            </li>
              ))}
            </ul>
            <Pagination
              currentPage={safePage}
              totalItems={data.items.length}
              pageSize={FEEDBACK_PAGE_SIZE}
              onPageChange={setPage}
              itemLabel="entries"
              scrollTargetRef={inboxTopRef}
            />
          </>
        )
      })()}
    </main>
  )
}
