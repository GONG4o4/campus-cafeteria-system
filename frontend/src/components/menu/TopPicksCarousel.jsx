import { useEffect, useRef, useState } from 'react'
import Button from '../ui/Button'
import { Alert } from '../ui/Feedback'
import MealImage from './MealImage'
import { formatMoney } from '../../utils/orders'
import { getPickLabel } from '../../utils/topPicks'
import './TopPicksCarousel.css'

// Slideshow of the Top Picks from GET /api/menu/top-picks.
// It shows the meals in the order the backend sends them and never ranks them itself.
//
// picks       - list from getTopPicks(), already in rank order
// loading     - true while the list is loading
// error       - message to show with a retry button
// onRetry     - called by the retry button
// onAdd(pick) - adds the meal to the cart through the normal cart flow
// isAvailable(pick) - optional live availability check (defaults to pick.is_available)
export default function TopPicksCarousel({
  picks,
  loading,
  error,
  onRetry,
  onAdd,
  isAvailable = (pick) => pick.is_available === true,
}) {
  const trackRef = useRef(null)
  // The slide asked for by a button, dot or arrow key. On wide screens the
  // last slides cannot scroll to the left edge, so this keeps the right dot active.
  const requestedRef = useRef(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [atStart, setAtStart] = useState(true)
  const [atEnd, setAtEnd] = useState(true)

  const count = picks.length

  // Work out which slide is in view, and whether the ends are reached.
  function updatePosition() {
    const track = trackRef.current

    if (!track || track.children.length === 0) return

    const slides = Array.from(track.children)
    let closest = 0
    let closestDistance = Infinity

    slides.forEach((slide, index) => {
      const distance = Math.abs(slide.offsetLeft - track.scrollLeft)

      if (distance < closestDistance) {
        closest = index
        closestDistance = distance
      }
    })

    const reachedEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2
    const requested = requestedRef.current

    if (reachedEnd && requested !== null && requested > closest) {
      closest = requested
    }

    setActiveIndex(closest)
    setAtStart(track.scrollLeft <= slides[0].offsetLeft + 2)
    setAtEnd(reachedEnd)
  }

  useEffect(() => {
    updatePosition()
    window.addEventListener('resize', updatePosition)
    return () => window.removeEventListener('resize', updatePosition)
  }, [count])

  function goTo(index) {
    const track = trackRef.current

    if (!track || count === 0) return

    const target = Math.max(0, Math.min(index, count - 1))
    const slide = track.children[target]

    // Jump straight to the slide. Smooth scrolling inside a snapping list
    // does not run in every browser, and an instant move always works.
    requestedRef.current = target
    track.scrollLeft = slide.offsetLeft
    updatePosition()
  }

  function handleScroll() {
    updatePosition()
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      goTo(activeIndex + 1)
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      goTo(activeIndex - 1)
    }
  }

  let body

  if (loading && count === 0) {
    body = (
      <ul className="top-picks-track" aria-busy="true" aria-label="Loading top picks">
        {[1, 2, 3].map((number) => (
          <li key={number} className="top-pick-slide top-pick-slide--skeleton" aria-hidden="true">
            <div className="skeleton-block skeleton-image" />
            <div className="skeleton-block skeleton-badge" />
            <div className="skeleton-block skeleton-title" />
            <div className="skeleton-block skeleton-button" />
          </li>
        ))}
      </ul>
    )
  } else if (error) {
    body = (
      <Alert error>
        <p>{error}</p>
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      </Alert>
    )
  } else if (count === 0) {
    body = (
      <p className="top-picks-empty">
        No top picks right now. Browse the full menu below.
      </p>
    )
  } else {
    body = (
      <>
        <ul
          ref={trackRef}
          className="top-picks-track"
          tabIndex={0}
          aria-label="Top picks. Use the left and right arrow keys to move between meals."
          onScroll={handleScroll}
          onPointerDown={() => { requestedRef.current = null }}
          onWheel={() => { requestedRef.current = null }}
          onKeyDown={handleKeyDown}
        >
          {picks.map((pick, index) => {
            const available = isAvailable(pick)

            return (
              <li
                key={pick.menu_item_id}
                className="top-pick-slide"
                aria-roledescription="slide"
                aria-label={`${index + 1} of ${count}: ${pick.name}`}
              >
                <MealImage src={pick.image_url || ''} alt={`Photo of ${pick.name}`} />
                <div className="top-pick-labels">
                  <span className="top-pick-rank">★ Top Pick #{pick.rank}</span>
                  <span className="top-pick-reason">{getPickLabel(pick)}</span>
                </div>
                <h3>{pick.name}</h3>
                <p className={available ? 'top-pick-status' : 'top-pick-status top-pick-status--off'}>
                  {available ? 'Available now' : 'Unavailable right now'}
                </p>
                <div className="top-pick-footer">
                  <strong>{formatMoney(pick.price)}</strong>
                  <Button
                    disabled={!available}
                    onClick={() => onAdd(pick)}
                    aria-label={available ? `Add ${pick.name} to cart` : `${pick.name} is unavailable`}
                  >
                    {available ? 'Add' : 'Unavailable'}
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>

        {count > 1 && (
          <div className="top-picks-controls">
            <button
              type="button"
              className="top-picks-arrow"
              onClick={() => goTo(activeIndex - 1)}
              disabled={atStart}
              aria-label="Previous top pick"
            >
              ‹
            </button>

            <div className="top-picks-dots" role="group" aria-label="Choose a top pick">
              {picks.map((pick, index) => (
                <button
                  key={pick.menu_item_id}
                  type="button"
                  className="top-picks-dot"
                  aria-label={`Show top pick ${index + 1}: ${pick.name}`}
                  aria-current={index === activeIndex ? 'true' : undefined}
                  onClick={() => goTo(index)}
                />
              ))}
            </div>

            <button
              type="button"
              className="top-picks-arrow"
              onClick={() => goTo(activeIndex + 1)}
              disabled={atEnd}
              aria-label="Next top pick"
            >
              ›
            </button>
          </div>
        )}

        <p className="sr-only" aria-live="polite">
          {`Showing top pick ${activeIndex + 1} of ${count}`}
        </p>
      </>
    )
  }

  return (
    <section
      className="top-picks"
      aria-roledescription="carousel"
      aria-labelledby="top-picks-heading"
    >
      <div className="top-picks-heading">
        <h2 id="top-picks-heading">Top picks for you</h2>
        <p>Featured meals and this month's best sellers.</p>
      </div>

      {body}
    </section>
  )
}
