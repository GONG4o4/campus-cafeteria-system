import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  XCircle,
} from 'lucide-react'
import Button from '../ui/Button'
import { Alert, Loading } from '../ui/Feedback'
import IssuePhotos from './IssuePhotos'
import { applyIssueAction, getStaffIssues } from '../../requestApi'
import { getMenu } from '../../menuApi'
import {
  formatIssueTime,
  getStaffActions,
  issueTypeLabels,
  MAX_TEXT,
  staffStatusLabels,
} from '../../utils/orderIssues'
import './OrderIssues.css'
import './FoodDisposalPanel.css'

const issueStatusIcons = {
  reported: AlertCircle,
  under_review: Clock,
  awaiting_customer: Clock,
  resolved: CheckCircle2,
  rejected: XCircle,
}

export default function StaffIssuesPanel({ canAct, refreshKey }) {
  const [view, setView] = useState('active')
  const [issues, setIssues] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        setReloadKey((k) => k + 1)
      }
    }, 8000)

    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        setReloadKey((k) => k + 1)
      }
    }

    window.addEventListener('focus', handleVisibility)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      clearInterval(intervalId)
      window.removeEventListener('focus', handleVisibility)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  useEffect(() => {
    let active = true

    async function load() {
      setLoading(true)
      setError('')
      try {
        const data = await getStaffIssues(view)
        if (!Array.isArray(data?.issues)) throw new Error('The order issues service returned an invalid list.')
        if (active) setIssues(data.issues)
      } catch (requestError) {
        if (active) {
          setIssues(null)
          setError(requestError.message || 'Unable to load order issues.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    load()
    return () => {
      active = false
    }
  }, [view, refreshKey, reloadKey])

  return (
    <section className="food-disposal staff-issues-panel" aria-labelledby="staff-issues-heading">
      <div className="food-disposal-top">
        <div className="staff-issues-heading-group">
          <span className="staff-issues-icon" aria-hidden="true">
            <AlertCircle size={18} />
          </span>
          <div>
            <h2 id="staff-issues-heading">Order issues</h2>
            <p>Missing or incorrect items reported by customers after pickup.</p>
          </div>
        </div>
        <div className="food-disposal-tabs" role="group" aria-label="Show order issues">
          <button type="button" aria-pressed={view === 'active'} onClick={() => setView('active')}>
            Open{issues && view === 'active' ? ` (${issues.length})` : ''}
          </button>
          <button type="button" aria-pressed={view === 'closed'} onClick={() => setView('closed')}>
            Closed
          </button>
        </div>
      </div>

      {message && <Alert>{message}</Alert>}
      {loading && !issues && <Loading variant="rows" count={4}>Loading order issues...</Loading>}

      {!loading && error && (
        <Alert error>
          <p>{error}</p>
          <Button variant="secondary" onClick={() => setReloadKey((key) => key + 1)}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>Try again</span>
          </Button>
        </Alert>
      )}

      {!error && issues && issues.length === 0 && (
        <p className="food-disposal-empty">
          {view === 'active' ? 'No open reports.' : 'No closed reports yet.'}
        </p>
      )}

      {!error && issues && issues.length > 0 && (
        <ul className="staff-issue-list">
          {issues.map((issue) => (
            <StaffIssue
              key={issue.issue_id}
              issue={issue}
              canAct={canAct}
              onDone={(text) => {
                setMessage(text)
                setReloadKey((key) => key + 1)
              }}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

const actionLabels = {
  start_review: 'Start review',
  offer_replacement: 'Offer same item again',
  offer_alternative: 'Offer a different item',
  start_refund: 'Refund',
  confirm_refund: 'Refund done in HitPay',
  reject: 'Reject',
}

function StaffIssue({ issue, canAct, onDone }) {
  const [form, setForm] = useState('')
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')
  const [menuItemId, setMenuItemId] = useState('')
  const [meals, setMeals] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)

  const actions = canAct ? getStaffActions(issue) : []
  const refundAmount = (Number(issue.unit_price) * issue.quantity).toFixed(2)
  const StatusIcon = issueStatusIcons[issue.status] || AlertCircle

  async function openForm(action) {
    setError('')
    setForm(action)

    if (action === 'offer_alternative' && meals.length === 0) {
      try {
        const menu = await getMenu()
        setMeals(menu.filter((meal) => meal.available && meal.id !== issue.menu_item_id))
      } catch (requestError) {
        setError(requestError.message || 'Unable to load the menu.')
      }
    }
  }

  async function send(body, doneText) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')

    try {
      await applyIssueAction(issue.issue_id, body)
      setForm('')
      onDone(doneText)
    } catch (requestError) {
      setError(requestError.message || 'Unable to update this report.')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  function submit() {
    const label = `Report #${issue.issue_id}`
    const cleanNote = note.trim() || undefined

    switch (form) {
      case 'offer_replacement':
        return send({ action: form, ...(cleanNote && { note: cleanNote }) }, `${label}: replacement offered. Waiting for the customer.`)
      case 'offer_alternative':
        if (!menuItemId) return setError('Choose the meal to offer.')
        return send({ action: form, menu_item_id: Number(menuItemId), ...(cleanNote && { note: cleanNote }) }, `${label}: different item offered. Waiting for the customer.`)
      case 'start_refund':
        return send({ action: form, ...(cleanNote && { note: cleanNote }) }, `${label}: refund started. Refund ₱${refundAmount} in HitPay, then confirm.`)
      case 'confirm_refund':
        return send({ action: form, confirm_refund_done: true }, `${label}: refund confirmed. Report resolved.`)
      case 'reject':
        if (reason.trim().length < 5) return setError('Write a reason (at least 5 characters).')
        return send({ action: form, reason: reason.trim() }, `${label}: rejected.`)
      default:
        return undefined
    }
  }

  return (
    <li className={`staff-issue staff-issue--${issue.status}`}>
      <div className="order-issue-head">
        <strong>
          #{issue.issue_id} · Queue #{issue.queue_number ?? '—'} · Order #{issue.order_id}
        </strong>
        <span className="order-issue-status staff-issue-status-badge">
          <StatusIcon size={13} aria-hidden="true" />
          <span>{staffStatusLabels[issue.status]}</span>
        </span>
      </div>

      <p className="order-issue-text">
        <strong>{issueTypeLabels[issue.issue_type]}:</strong> {issue.quantity} of {issue.ordered_quantity}× {issue.item_name}
        {' '}(₱{Number(issue.unit_price).toFixed(2)} each)
      </p>
      <p className="order-issue-meta">
        {issue.customer_name || `Customer #${issue.customer_id}`} · reported {formatIssueTime(issue.created_at)}
        {issue.handled_by_name && ` · handled by ${issue.handled_by_name}`}
      </p>
      {issue.description && <p className="order-issue-text">“{issue.description}”</p>}
      <IssuePhotos issueId={issue.issue_id} photoIds={issue.photo_ids} />

      {issue.status === 'awaiting_customer' && (
        <p className="order-issue-text">
          Offered: {issue.resolution_type === 'alternative' ? `${issue.alternative_name} instead` : 'the same item again'}.
          Waiting for the customer to accept or decline.
        </p>
      )}
      {issue.customer_response === 'declined' && issue.status === 'under_review' && (
        <p className="order-issue-text">The customer declined the last offer. Choose another option.</p>
      )}
      {issue.refund_status === 'pending' && (
        <p className="order-issue-text">
          Refund of ₱{Number(issue.refund_amount).toFixed(2)} started. Do it in the HitPay dashboard, then confirm here.
        </p>
      )}
      {issue.status === 'resolved' && (
        <p className="order-issue-outcome">
          {issue.resolution_type === 'refund'
            ? `Refunded ₱${Number(issue.refund_amount).toFixed(2)}`
            : issue.resolution_type === 'alternative'
              ? `Customer accepted ${issue.alternative_name}`
              : 'Customer accepted the same item again'}
          {issue.closed_at && ` · ${formatIssueTime(issue.closed_at)}`}
        </p>
      )}
      {issue.status === 'rejected' && (
        <p className="order-issue-outcome">Rejected: {issue.rejection_reason}</p>
      )}
      {issue.staff_note && <p className="order-issue-meta">Staff note: {issue.staff_note}</p>}

      {actions.length > 0 && !form && (
        <div className="staff-issue-actions">
          {actions.map((action) => (
            <Button
              key={action}
              variant={action === 'reject' ? 'secondary' : 'primary'}
              disabled={busy}
              onClick={() => (action === 'start_review' ? send({ action }, `Report #${issue.issue_id}: review started.`) : openForm(action))}
            >
              {actionLabels[action]}
            </Button>
          ))}
        </div>
      )}

      {form && (
        <div className="food-disposal-confirm staff-issue-form" role="group" aria-label={actionLabels[form]}>
          {form === 'offer_alternative' && (
            <>
              <label htmlFor={`alt-${issue.issue_id}`}>Meal to offer instead</label>
              <select id={`alt-${issue.issue_id}`} value={menuItemId} onChange={(event) => setMenuItemId(event.target.value)} disabled={busy}>
                <option value="">Choose a meal</option>
                {meals.map((meal) => (
                  <option key={meal.id} value={meal.id}>{meal.name}</option>
                ))}
              </select>
            </>
          )}

          {form === 'start_refund' && (
            <p>Refund ₱{refundAmount} ({issue.quantity}× ₱{Number(issue.unit_price).toFixed(2)}, the price paid). After saving, do the refund in the HitPay dashboard, then press “Refund done in HitPay”.</p>
          )}

          {form === 'confirm_refund' && (
            <p><strong>Did you refund ₱{Number(issue.refund_amount).toFixed(2)} in the HitPay dashboard?</strong> This closes the report and cannot be undone.</p>
          )}

          {form === 'reject' && (
            <>
              <label htmlFor={`reason-${issue.issue_id}`}>Reason (the customer will see it)</label>
              <textarea id={`reason-${issue.issue_id}`} rows="2" maxLength={MAX_TEXT} value={reason} onChange={(event) => setReason(event.target.value)} disabled={busy} />
            </>
          )}

          {['offer_replacement', 'offer_alternative', 'start_refund'].includes(form) && (
            <>
              <label htmlFor={`note-${issue.issue_id}`}>Note for the customer (optional)</label>
              <textarea id={`note-${issue.issue_id}`} rows="2" maxLength={MAX_TEXT} value={note} onChange={(event) => setNote(event.target.value)} disabled={busy} />
            </>
          )}

          <div className="staff-issue-actions">
            <Button onClick={submit} disabled={busy}>
              {busy ? 'Saving...' : form === 'confirm_refund' ? 'Yes, refund done' : 'Save'}
            </Button>
            <Button variant="secondary" onClick={() => { setForm(''); setError('') }} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {error && <p className="order-issues-error" role="alert">{error}</p>}
    </li>
  )
}
