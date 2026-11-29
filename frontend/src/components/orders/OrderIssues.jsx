import { useRef, useState } from 'react'
import Button from '../ui/Button'
import ReportIssueForm from './ReportIssueForm'
import IssuePhotos from './IssuePhotos'
import { answerIssueOffer } from '../../requestApi'
import {
  describeOffer,
  describeOutcome,
  formatIssueTime,
  issueStatusLabels,
  issueTypeLabels,
} from '../../utils/orderIssues'
import './OrderIssues.css'

// "Report an issue" section on a picked-up order (issue #101).
//   deadline - { can_report, report_until } for this order, or undefined if no pickup time is saved
//   issues   - the customer's reports for this order
//   onChanged() - reloads reports after a change
export default function OrderIssues({ order, deadline, issues, windowMinutes, onChanged }) {
  const [showForm, setShowForm] = useState(false)
  const [message, setMessage] = useState('')

  const canReport = deadline?.can_report === true

  return (
    <section className="order-issues" aria-labelledby={`issues-title-${order.id}`}>
      <h3 id={`issues-title-${order.id}`}>Problem with your order?</h3>

      {message && <p className="order-issues-message" role="status">{message}</p>}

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
            <IssueRow key={issue.issue_id} issue={issue} onChanged={onChanged} />
          ))}
        </ul>
      )}
    </section>
  )
}

function IssueRow({ issue, onChanged }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const inFlight = useRef(false)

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

  return (
    <li className={`order-issue order-issue--${issue.status}`}>
      <div className="order-issue-head">
        <strong>
          {issueTypeLabels[issue.issue_type]}: {issue.quantity}× {issue.item_name}
        </strong>
        <span className="order-issue-status">{issueStatusLabels[issue.status]}</span>
      </div>

      <p className="order-issue-meta">Reported {formatIssueTime(issue.created_at)}</p>
      {issue.description && <p className="order-issue-text">“{issue.description}”</p>}
      <IssuePhotos issueId={issue.issue_id} photoIds={issue.photo_ids} />

      {issue.status === 'under_review' && issue.refund_status === 'pending' && (
        <p className="order-issue-text">
          A refund of ₱{Number(issue.refund_amount).toFixed(2)} is being processed by the cafeteria.
        </p>
      )}

      {issue.status === 'awaiting_customer' && (
        <div className="order-issue-offer" role="group" aria-label="Offer from the cafeteria">
          <p>{describeOffer(issue)}</p>
          {issue.staff_note && <p className="order-issue-meta">Note: {issue.staff_note}</p>}
          <div className="order-issue-actions">
            <Button onClick={() => answer('accept')} disabled={busy !== ''}>
              {busy === 'accept' ? 'Saving...' : 'Accept'}
            </Button>
            <Button variant="secondary" onClick={() => answer('decline')} disabled={busy !== ''}>
              {busy === 'decline' ? 'Saving...' : 'Decline'}
            </Button>
          </div>
        </div>
      )}

      {outcome && <p className="order-issue-outcome">{outcome}</p>}
      {error && <p className="order-issues-error" role="alert">{error}</p>}
    </li>
  )
}
