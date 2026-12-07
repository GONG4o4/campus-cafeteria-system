import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Trash2, X } from 'lucide-react'
import './ConfirmModal.css'

export default function ConfirmModal({
  open,
  eyebrow = 'Please confirm',
  title,
  message,
  note = '',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  icon = 'warning',
  busy = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return

    function handleKeyDown(event) {
      if (event.key === 'Escape' && !busy) {
        onCancel?.()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, busy, onCancel])

  if (!open) {
    return null
  }

  return createPortal(
    <div
      className="confirm-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel?.()
        }
      }}
    >
      <div
        className={`confirm-modal confirm-modal--${tone}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        aria-describedby="confirm-modal-desc"
      >
        <button
          type="button"
          className="confirm-modal-close"
          aria-label="Close confirmation dialog"
          disabled={busy}
          onClick={() => onCancel?.()}
        >
          <X size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>

        <div className="confirm-modal-header">
          <span className={`confirm-modal-icon confirm-modal-icon--${tone}`} aria-hidden="true">
            {icon === 'trash' ? (
              <Trash2 size={22} strokeWidth={2} />
            ) : icon === 'success' ? (
              <CheckCircle2 size={22} strokeWidth={2} />
            ) : (
              <AlertTriangle size={22} strokeWidth={2} />
            )}
          </span>
          <div>
            <p className="confirm-modal-eyebrow">{eyebrow}</p>
            <h2 id="confirm-modal-title">{title}</h2>
          </div>
        </div>

        <p id="confirm-modal-desc" className="confirm-modal-message">
          {message}
        </p>

        {note && <p className="confirm-modal-note">{note}</p>}

        <div className="confirm-modal-actions">
          <button
            type="button"
            className="confirm-modal-btn confirm-modal-btn--cancel"
            disabled={busy}
            onClick={() => onCancel?.()}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`confirm-modal-btn confirm-modal-btn--${tone}`}
            disabled={busy}
            onClick={() => onConfirm?.()}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
