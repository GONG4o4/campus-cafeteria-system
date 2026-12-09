import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, X } from 'lucide-react'
import { registerModal } from '../../utils/modalStack'
import './MobileNavDrawer.css'

export function BurgerButton({
  open = false,
  onClick,
  ariaControls,
  ariaLabel,
  variant = 'light',
  badgeCount = 0,
  className = '',
}) {
  return (
    <button
      type="button"
      className={`mobile-burger-btn mobile-burger-btn--${variant}${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
      aria-expanded={open}
      aria-controls={ariaControls}
      aria-label={ariaLabel || (open ? 'Close navigation menu' : 'Open navigation menu')}
      onClick={onClick}
    >
      <span className="mobile-burger-lines" aria-hidden="true">
        <span className="mobile-burger-line mobile-burger-line--top" />
        <span className="mobile-burger-line mobile-burger-line--mid" />
        <span className="mobile-burger-line mobile-burger-line--bot" />
      </span>
      {badgeCount > 0 && !open && (
        <span className="mobile-burger-dot" aria-label={`${badgeCount} items need attention`}>
          {badgeCount > 9 ? '9+' : badgeCount}
        </span>
      )}
    </button>
  )
}

export default function MobileNavDrawer({
  id,
  open,
  onClose,
  brandSubtitle = 'Campus Cafeteria',
  roleBadge = '',
  userCard = null,
  links = [],
  onSelectLink,
  footer = null,
  variant = 'light',
}) {
  const closeBtnRef = useRef(null)

  useEffect(() => {
    if (!open) return

    const opener = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeBtnRef.current?.focus()

    const unregister = registerModal(id || 'mobile-nav-drawer', onClose)
    return () => {
      unregister()
      document.body.style.overflow = previousOverflow
      if (opener instanceof HTMLElement) {
        opener.focus()
      }
    }
  }, [open, onClose, id])

  return createPortal(
    <div
      id={id}
      className={`mobile-drawer-root mobile-drawer-root--${variant}${open ? ' is-open' : ''}`}
      role="dialog"
      aria-modal={open ? 'true' : undefined}
      aria-hidden={open ? 'false' : 'true'}
      aria-label="Navigation menu"
    >
      <div className="mobile-drawer-backdrop" onClick={onClose} aria-hidden="true" />

      <div className="mobile-drawer-sheet">
        <div className="mobile-drawer-glow" aria-hidden="true" />

        <div className="mobile-drawer-header">
          <div className="mobile-drawer-brand-group">
            <span className="mobile-drawer-brand">
              Que<span>u</span>
            </span>
            {roleBadge ? (
              <span className="mobile-drawer-role-pill">{roleBadge}</span>
            ) : (
              <span className="mobile-drawer-subtitle">{brandSubtitle}</span>
            )}
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            className="mobile-drawer-close"
            onClick={onClose}
            aria-label="Close navigation menu"
          >
            <X size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        {userCard && <div className="mobile-drawer-user">{userCard}</div>}

        <nav className="mobile-drawer-nav" aria-label="Mobile navigation">
          {links.map((link, index) => {
            const Icon = link.Icon
            return (
              <a
                key={link.key || link.page || link.label}
                href={link.path || '#'}
                className={`mobile-drawer-link${link.active ? ' is-active' : ''}`}
                style={{ '--stagger-i': index }}
                aria-current={link.active ? 'page' : undefined}
                onClick={(event) => {
                  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
                    return
                  }
                  event.preventDefault()
                  onClose()
                  onSelectLink(link)
                }}
              >
                <span className="mobile-drawer-link-icon" aria-hidden="true">
                  {Icon ? <Icon size={18} strokeWidth={2} /> : null}
                </span>
                <span className="mobile-drawer-link-label">{link.label}</span>
                {link.badge > 0 && (
                  <span className="mobile-drawer-link-badge">{link.badge}</span>
                )}
                <ChevronRight
                  size={15}
                  strokeWidth={2.2}
                  className="mobile-drawer-link-chevron"
                  aria-hidden="true"
                />
              </a>
            )
          })}
        </nav>

        {footer && <div className="mobile-drawer-footer">{footer}</div>}
      </div>
    </div>,
    document.body
  )
}
