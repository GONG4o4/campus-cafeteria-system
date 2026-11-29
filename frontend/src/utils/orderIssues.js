// Helpers for missing / incorrect item reports (issue #101).
// The backend checks every rule; these only describe things for the pages.

export const MAX_PHOTO_BYTES = 3 * 1024 * 1024
export const MAX_PHOTOS = 3
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_TEXT = 500

export const issueTypeLabels = {
  missing: 'Missing item',
  incorrect: 'Incorrect item',
}

export const issueStatusLabels = {
  open: 'Sent',
  under_review: 'Being checked',
  awaiting_customer: 'Waiting for your answer',
  resolved: 'Resolved',
  rejected: 'Rejected',
}

// Staff see the same statuses, worded for them.
export const staffStatusLabels = {
  open: 'New',
  under_review: 'Under review',
  awaiting_customer: 'Waiting for customer',
  resolved: 'Resolved',
  rejected: 'Rejected',
}

export function isActive(issue) {
  return ['open', 'under_review', 'awaiting_customer'].includes(issue.status)
}

// What the customer is being offered, in plain words.
export function describeOffer(issue) {
  if (issue.resolution_type === 'replacement') {
    return `The cafeteria will give you ${issue.item_name} again.`
  }
  if (issue.resolution_type === 'alternative') {
    return `The cafeteria offers ${issue.alternative_name || 'a different meal'} instead of ${issue.item_name}.`
  }
  return ''
}

// The final result, in plain words.
export function describeOutcome(issue) {
  if (issue.status === 'rejected') {
    return `Rejected: ${issue.rejection_reason}`
  }
  if (issue.status !== 'resolved') return ''
  if (issue.resolution_type === 'refund') {
    return `Refunded ₱${Number(issue.refund_amount).toFixed(2)}.`
  }
  if (issue.resolution_type === 'alternative') {
    return `You accepted ${issue.alternative_name || 'a different meal'} instead.`
  }
  return `You accepted ${issue.item_name} again.`
}

// Which staff buttons to show. The backend checks the same rules again.
export function getStaffActions(issue) {
  const refundPending = issue.refund_status === 'pending'

  switch (issue.status) {
    case 'open':
      return ['start_review', 'offer_replacement', 'offer_alternative', 'start_refund', 'reject']
    case 'under_review':
      return refundPending
        ? ['confirm_refund']
        : ['offer_replacement', 'offer_alternative', 'start_refund', 'reject']
    case 'awaiting_customer':
      return ['start_refund', 'reject']
    default:
      return []
  }
}

// Client-side checks before sending a report. Returns an error message or ''.
export function validateReport({ orderItemId, issueType, quantity, maxQuantity, description }) {
  if (!Number.isInteger(orderItemId) || orderItemId < 1) return 'Choose the item with the problem.'
  if (issueType !== 'missing' && issueType !== 'incorrect') return 'Choose whether the item was missing or incorrect.'
  if (!Number.isInteger(quantity) || quantity < 1) return 'Enter how many were affected.'
  if (quantity > maxQuantity) return `You ordered ${maxQuantity} of this item.`
  if (description && description.length > MAX_TEXT) return `Keep the description under ${MAX_TEXT} characters.`
  return ''
}

// Checks a chosen photo file. Returns an error message or ''.
export function validatePhoto(file) {
  if (!file) return ''
  if (!PHOTO_TYPES.includes(file.type)) return 'The photo must be a JPG, PNG or WebP image.'
  if (file.size > MAX_PHOTO_BYTES) return 'The photo must be 3 MB or smaller.'
  return ''
}

// Groups the customer's reports by order ID.
export function groupIssuesByOrder(issues) {
  const byOrder = {}
  for (const issue of issues) {
    if (!byOrder[issue.order_id]) byOrder[issue.order_id] = []
    byOrder[issue.order_id].push(issue)
  }
  return byOrder
}

// "2026-11-29T14:05:00" -> "Nov 29, 2:05 PM" (the server sends Manila time).
export function formatIssueTime(text) {
  if (!text) return ''
  const [date, time] = text.split('T')
  const [, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const suffix = hour < 12 ? 'AM' : 'PM'
  const shownHour = hour % 12 === 0 ? 12 : hour % 12
  return `${months[month - 1]} ${day}, ${shownHour}:${String(minute).padStart(2, '0')} ${suffix}`
}
