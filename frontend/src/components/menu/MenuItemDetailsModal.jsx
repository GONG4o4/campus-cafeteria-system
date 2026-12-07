import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Heart, ShoppingBag, Star, X } from 'lucide-react'
import Button from '../ui/Button'
import MealImage from './MealImage'
import { formatMoney } from '../../utils/orders'
import { getCategoryLabel, getMealPhotos } from '../../utils/menu'
import { formatAverage, formatRatingCount } from '../../utils/ratings'
import './MenuItemDetailsModal.css'

function StarRow({ average }) {
  return (
    <span className="item-modal-stars" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((position) => {
        const fill = Math.max(0, Math.min(1, average - (position - 1)))

        return (
          <span key={position} className="item-modal-star">
            <Star size={18} strokeWidth={1.8} />
            <span className="item-modal-star-fill" style={{ width: `${fill * 100}%` }}>
              <Star size={18} strokeWidth={1.8} />
            </span>
          </span>
        )
      })}
    </span>
  )
}

// Swipe (touch or trackpad), drag (mouse), arrow buttons, dots or Left/Right keys.
function PhotoGallery({ photos, name }) {
  const trackRef = useRef(null)
  const dragRef = useRef(null)
  const [index, setIndex] = useState(0)
  const count = photos.length

  if (count <= 1) {
    return <MealImage src={photos[0] || ''} alt={`Photo of ${name}`} />
  }

  function goTo(next) {
    const track = trackRef.current
    if (!track) return

    const target = Math.max(0, Math.min(count - 1, next))
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    track.scrollTo({ left: target * track.clientWidth, behavior: reduceMotion ? 'auto' : 'smooth' })
    setIndex(target)
  }

  function handleScroll() {
    const track = trackRef.current
    if (!track || track.clientWidth === 0) return

    setIndex(Math.round(track.scrollLeft / track.clientWidth))
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      goTo(index - 1)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      goTo(index + 1)
    }
  }

  function handlePointerDown(event) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    dragRef.current = { x: event.clientX, start: trackRef.current.scrollLeft }
    trackRef.current.style.scrollSnapType = 'none'
    trackRef.current.setPointerCapture(event.pointerId)
  }

  function handlePointerMove(event) {
    if (!dragRef.current) return
    trackRef.current.scrollLeft = dragRef.current.start - (event.clientX - dragRef.current.x)
  }

  function handlePointerUp(event) {
    if (!dragRef.current) return

    const moved = event.clientX - dragRef.current.x
    dragRef.current = null
    trackRef.current.style.scrollSnapType = ''

    if (Math.abs(moved) > 40) {
      goTo(moved < 0 ? index + 1 : index - 1)
    } else {
      goTo(index)
    }
  }

  return (
    <div className="item-gallery" aria-roledescription="carousel" aria-label={`Photos of ${name}`}>
      <div
        ref={trackRef}
        className="item-gallery-track"
        tabIndex={0}
        aria-label={`Photos of ${name}. Use the left and right arrow keys to see more.`}
        onScroll={handleScroll}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {photos.map((src, position) => (
          <div
            key={src}
            className="item-gallery-slide"
            aria-roledescription="slide"
            aria-label={`${position + 1} of ${count}`}
            aria-hidden={position !== index}
          >
            <MealImage src={src} alt={`Photo ${position + 1} of ${name}`} />
          </div>
        ))}
      </div>

      <button
        type="button"
        className="item-gallery-arrow item-gallery-arrow--prev"
        aria-label="Previous photo"
        disabled={index === 0}
        onClick={() => goTo(index - 1)}
      >
        <ChevronLeft size={20} strokeWidth={2.4} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="item-gallery-arrow item-gallery-arrow--next"
        aria-label="Next photo"
        disabled={index === count - 1}
        onClick={() => goTo(index + 1)}
      >
        <ChevronRight size={20} strokeWidth={2.4} aria-hidden="true" />
      </button>

      <p className="item-gallery-count" aria-live="polite">
        {index + 1} / {count}
      </p>

      <div className="item-gallery-dots">
        {photos.map((src, position) => (
          <button
            key={src}
            type="button"
            className={position === index ? 'is-active' : ''}
            aria-label={`Show photo ${position + 1}`}
            aria-current={position === index ? 'true' : undefined}
            onClick={() => goTo(position)}
          />
        ))}
      </div>
    </div>
  )
}

function DetailsRating({ rating }) {
  if (rating === undefined) return null

  if (rating === null) {
    return <p className="item-modal-rating item-modal-rating--none">No ratings yet</p>
  }

  return (
    <p className="item-modal-rating">
      <StarRow average={Number(rating.average)} />
      <strong>{formatAverage(rating.average)}</strong>
      <span className="sr-only"> out of 5 stars</span>
      <span className="item-modal-rating-count">({formatRatingCount(rating.count)})</span>
    </p>
  )
}

export default function MenuItemDetailsModal({
  item,
  rating,
  isBestSeller = false,
  onAdd,
  onClose,
}) {
  const dialogRef = useRef(null)
  const available = item.is_available === true
  const isFeatured = item.is_featured === true
  const description = item.description ? item.description.trim() : ''
  const photos = getMealPhotos(item)

  useEffect(() => {
    const opener = document.activeElement
    const previousOverflow = document.body.style.overflow

    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()

    return () => {
      document.body.style.overflow = previousOverflow
      if (opener instanceof HTMLElement) {
        opener.focus()
      }
    }
  }, [])

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
      return
    }

    if (event.key === 'Tab') {
      const focusable = dialogRef.current.querySelectorAll(
        'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      )

      if (focusable.length === 0) return

      const first = focusable[0]
      const last = focusable[focusable.length - 1]

      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  return createPortal(
    <div
      className="item-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        ref={dialogRef}
        className="item-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="item-modal-title"
        aria-describedby="item-modal-description"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <div className={available ? 'item-modal-photo' : 'item-modal-photo item-modal-photo--off'}>
          <PhotoGallery key={item.menu_item_id} photos={photos} name={item.name} />
          <button type="button" className="item-modal-close" aria-label="Close" onClick={onClose}>
            <X size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <div className="item-modal-body">
          <div className="item-modal-tags">
            <span className={available ? 'item-modal-status' : 'item-modal-status item-modal-status--off'}>
              {available ? 'Available' : 'Unavailable'}
            </span>
            {isFeatured && (
              <span className="featured-badge">
                <Heart size={12} strokeWidth={2.2} aria-hidden="true" />
                Featured
              </span>
            )}
            {isBestSeller && (
              <span className="best-seller-badge">
                <Star size={12} strokeWidth={2.2} aria-hidden="true" />
                Best Seller
              </span>
            )}
          </div>

          <p className="item-modal-category">{getCategoryLabel(item.category)}</p>
          <h2 id="item-modal-title">{item.name}</h2>
          <DetailsRating rating={rating} />

          <section className="item-modal-section">
            <h3>About this meal</h3>
            <p
              id="item-modal-description"
              className={description ? 'item-modal-description' : 'item-modal-description item-modal-description--empty'}
            >
              {description || 'The cafeteria has not added a description for this item yet.'}
            </p>
          </section>

          <dl className="item-modal-facts">
            <div>
              <dt>Price</dt>
              <dd>{formatMoney(item.price)}</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{getCategoryLabel(item.category)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd className={available ? 'is-on' : 'is-off'}>
                {available ? 'Ready to order' : 'Not available now'}
              </dd>
            </div>
          </dl>
        </div>

        <footer className="item-modal-footer">
          <div className="item-modal-price">
            <span>Price</span>
            <strong>{formatMoney(item.price)}</strong>
          </div>
          <div className="item-modal-actions">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Button disabled={!available} onClick={() => onAdd(item)}>
              {available && <ShoppingBag size={16} strokeWidth={2.2} aria-hidden="true" />}
              {available ? 'Add to cart' : 'Unavailable'}
            </Button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
