import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Trash2, X } from 'lucide-react'
import { registerModal } from '../../utils/modalStack'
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
  confirmDisabled = false,
  children = null,
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null)

  useEffect(() => {
    if (!open) return

    const opener = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()

    const unregister = registerModal('confirm-modal', () => {
      if (!busy) onCancel?.()
    })

    return () => {
      unregister()
      document.body.style.overflow = previousOverflow
      if (opener instanceof HTMLElement) {
        opener.focus()
      }
    }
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
        ref={dialogRef}
        tabIndex={-1}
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

        {children}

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
            disabled={busy || confirmDisabled}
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
