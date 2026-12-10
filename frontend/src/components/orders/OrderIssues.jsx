import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, ChevronRight, X } from 'lucide-react'
import Button from '../ui/Button'
import ReportIssueForm from './ReportIssueForm'
import IssuePhotos from './IssuePhotos'
import { answerIssueOffer } from '../../requestApi'
import { registerModal } from '../../utils/modalStack'
import {
  describeOffer,
  describeOutcome,
  formatIssueTime,
  issueStatusLabels,
  issueTypeLabels,
} from '../../utils/orderIssues'
import './OrderIssues.css'

export default function OrderIssues({ order, deadline, issues, windowMinutes, onChanged }) {
  const [showForm, setShowForm] = useState(false)
  const [message, setMessage] = useState('')
  const [selectedIssueId, setSelectedIssueId] = useState(null)

  const canReport = deadline?.can_report === true
  const isWarningMessage = /unable|not added|failed|could not/i.test(message)
  const selectedIssue = issues.find((item) => item.issue_id === selectedIssueId) || null

  return (
    <section className="order-issues" aria-labelledby={`issues-title-${order.id}`}>
      <h3 id={`issues-title-${order.id}`}>Problem with your order?</h3>

      {message && (
        <div
          className={isWarningMessage ? 'order-issues-warning' : 'order-issues-message'}
          role={isWarningMessage ? 'alert' : 'status'}
        >
          {isWarningMessage && <AlertTriangle size={16} strokeWidth={2.2} aria-hidden="true" />}
          <span>{message}</span>
        </div>
      )}

      {canReport && !showForm && (
        <>
          <p className="order-issues-note">
            Tell us if an item was missing or wrong. You can report until {formatIssueTime(deadline.report_until)}.
          </p>
          <Button variant="secondary" onClick={() => { setMessage(''); setShowForm(true) }}>
            Report an issue
          </Button>
        </>
      )}

      {!canReport && (
        <p className="order-issues-note">
          {deadline
            ? `The time to report a problem ended at ${formatIssueTime(deadline.report_until)} (${windowMinutes} minutes after pickup).`
            : 'Problems can be reported only within a short time after pickup.'}
        </p>
      )}

      {showForm && (
        <ReportIssueForm
          order={order}
          onCancel={() => setShowForm(false)}
          onSubmitted={(text) => {
            setShowForm(false)
            setMessage(text)
            onChanged()
          }}
        />
      )}

      {issues.length > 0 && (
        <ul className="order-issue-list" aria-label="Your reports for this order">
          {issues.map((issue) => (
            <li key={issue.issue_id} className={`order-issue order-issue--${issue.status}`}>
              <button
                type="button"
                className="order-issue-card-btn"
                onClick={() => setSelectedIssueId(issue.issue_id)}
              >
                <div className="order-issue-head">
                  <strong>
                    {issueTypeLabels[issue.issue_type]}: {issue.quantity}{'\u00d7'} {issue.item_name}
                  </strong>
                  <span className={`order-issue-status order-issue-status--${issue.status}`}>
                    {issue.status === 'awaiting_customer' ? 'Action needed' : issueStatusLabels[issue.status]}
                  </span>
                </div>
                <div className="order-issue-compact-foot">
                  <span className="order-issue-meta">Reported {formatIssueTime(issue.created_at)}</span>
                  <span className="order-issue-tap-hint">
                    {issue.status === 'awaiting_customer' ? 'Review & confirm' : 'View details'}
                    <ChevronRight size={14} strokeWidth={2.2} aria-hidden="true" />
                  </span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selectedIssue && (
        <IssueDetailsModal
          issue={selectedIssue}
          onClose={() => setSelectedIssueId(null)}
          onChanged={onChanged}
        />
      )}
    </section>
  )
}

function IssueDetailsModal({ issue, onClose, onChanged }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const dialogRef = useRef(null)

  useEffect(() => {
    const opener = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()

    const unregister = registerModal(`issue-modal-${issue.issue_id}`, onClose)
    return () => {
      unregister()
      document.body.style.overflow = previousOverflow
      if (opener instanceof HTMLElement) {
        opener.focus()
      }
    }
  }, [issue.issue_id, onClose])

  async function answer(choice) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(choice)
    setError('')

    try {
      await answerIssueOffer(issue.issue_id, choice)
      onChanged()
    } catch (requestError) {
      setError(requestError.message || 'Unable to save your answer.')
    } finally {
      inFlight.current = false
      setBusy('')
    }
  }

  const outcome = describeOutcome(issue)

  return createPortal(
    <div
      className="issue-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose()
        }
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="issue-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="issue-modal-title"
      >
        <button
          type="button"
          className="issue-modal-close"
          onClick={onClose}
          disabled={busy !== ''}
          aria-label="Close issue details"
        >
          <X size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>

        <p className="issue-modal-eyebrow">Order issue details</p>
        <h2 id="issue-modal-title">
          {issueTypeLabels[issue.issue_type]}: {issue.quantity}{'\u00d7'} {issue.item_name}
        </h2>

        <div className="issue-modal-badges">
          <span className={`order-issue-status order-issue-status--${issue.status}`}>
            {issueStatusLabels[issue.status]}
          </span>
          <span className="order-issue-meta">Reported {formatIssueTime(issue.created_at)}</span>
        </div>

        {issue.description && (
          <div className="issue-modal-block">
            <span className="issue-modal-label">Your report</span>
            <p className="issue-modal-quote">“{issue.description}”</p>
          </div>
        )}

        <IssuePhotos issueId={issue.issue_id} photoIds={issue.photo_ids} />

        {issue.status === 'under_review' && issue.refund_status === 'pending' && (
          <div className="issue-modal-notice">
            A refund of ₱{Number(issue.refund_amount).toFixed(2)} is being processed by the cafeteria.
          </div>
        )}

        {issue.status === 'awaiting_customer' && (
          <div className="issue-modal-offer" role="group" aria-label="Cafeteria offer">
            <span className="issue-modal-label">Cafeteria response — confirmation needed</span>
            <p className="issue-modal-offer-text">{describeOffer(issue)}</p>
            {issue.staff_note && (
              <p className="issue-modal-staff-note">Staff note: {issue.staff_note}</p>
            )}
            <div className="issue-modal-actions">
              <Button onClick={() => answer('accept')} disabled={busy !== ''}>
                {busy === 'accept' ? 'Saving...' : 'Accept'}
              </Button>
              <Button variant="secondary" onClick={() => answer('decline')} disabled={busy !== ''}>
                {busy === 'decline' ? 'Saving...' : 'Decline'}
              </Button>
            </div>
          </div>
        )}

        {outcome && (
          <div className="issue-modal-outcome">
            <span className="issue-modal-label">Outcome</span>
            <p>{outcome}</p>
          </div>
        )}

        {error && <p className="order-issues-error" role="alert">{error}</p>}

        <div className="issue-modal-foot">
          <Button variant="secondary" onClick={onClose} disabled={busy !== ''}>
            Close
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
