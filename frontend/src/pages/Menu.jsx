import { useEffect, useState } from 'react'
import MenuCard, { MenuCardSkeleton } from '../components/menu/MenuCard'
import Button from '../components/ui/Button'
import { Alert, Loading } from '../components/ui/Feedback'
import { getBestSellerIds, getRatingSummary, getTopPicks } from '../menuApi'
import TopPicksCarousel from '../components/menu/TopPicksCarousel'
import { categories } from '../utils/menu'
import PenaltyNotice from '../components/PenaltyNotice'

export default function Menu({ onAdd }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [message, setMessage] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [availabilityFilter, setAvailabilityFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  // Empty until the backend answers, so no badge shows while loading.
  const [bestSellerIds, setBestSellerIds] = useState([])
  // Top Picks come ready-ranked from GET /api/menu/top-picks (same list as the staff dashboard).
  const [topPicks, setTopPicks] = useState([])
  const [picksLoading, setPicksLoading] = useState(true)
  const [picksError, setPicksError] = useState('')
  // Average rating per menu item (issue #95). null = not loaded or failed,
  // so no rating text is shown instead of a wrong "No ratings yet".
  const [ratingSummary, setRatingSummary] = useState(null)

  const search = searchTerm.trim().toLowerCase()
  const filteredItems = items
    .filter((item) => item.name.toLowerCase().includes(search))
    .filter((item) => availabilityFilter === 'all' || item.is_available === true)
    .filter((item) => categoryFilter === 'all' || (item.category || 'rice_meals') === categoryFilter)

  // A Top Pick is added to the cart as the same menu item the menu grid uses,
  // so the cart, checkout and order checks stay exactly the same.
  function findMenuItem(pick) {
    return items.find((item) => item.menu_item_id === pick.menu_item_id)
  }

  // Uses the live menu row, so a meal turned off since the picks loaded
  // shows as unavailable and cannot be added.
  function isPickAvailable(pick) {
    const item = findMenuItem(pick)
    return item ? item.is_available === true : false
  }

  function handleAddPick(pick) {
    const item = findMenuItem(pick)
    if (item) handleAddItem(item)
  }

  // First load = nothing to show yet. Later refreshes keep the current cards on screen.
  const firstLoad = loading && items.length === 0

  function handleAddItem(item) {
    if (item.is_available !== true) return
    onAdd(item)
    setMessage(`${item.name} added to your cart.`)
  }

  function handleRetry() {
    setMessage('')
    setReload((current) => current + 1)
  }

  useEffect(() => {
    function refreshMenu() {
      setReload((current) => current + 1)
    }

    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        refreshMenu()
      }
    }

    function handleStorage(event) {
      if (event.key === 'menu-updated-at') {
        refreshMenu()
      }
    }

    window.addEventListener('focus', refreshMenu)
    window.addEventListener('menu-updated', refreshMenu)
    window.addEventListener('storage', handleStorage)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      window.removeEventListener('focus', refreshMenu)
      window.removeEventListener('menu-updated', refreshMenu)
      window.removeEventListener('storage', handleStorage)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    async function loadMenu() {
      setLoading(true)
      setError('')
      try {
        const response = await fetch('http://localhost:3000/api/menu', {
          signal: controller.signal,
        })

        if (!response.ok) {
          throw new Error('Unable to load the menu. Please try again.')
        }

        const data = await response.json()

        if (!Array.isArray(data)) {
          throw new Error('The menu service returned an invalid menu list.')
        }

        if (!controller.signal.aborted) {
          setItems(data)
        }
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setError(
            requestError instanceof TypeError
              ? 'Unable to connect to the backend. Make sure it is running.'
              : requestError.message || 'Unable to load the menu.',
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }
    loadMenu()
    return () => controller.abort()
  }, [reload])

  // Best sellers load separately from the menu. If this request fails,
  // the menu still works and simply shows no badges.
  useEffect(() => {
    const controller = new AbortController()

    getBestSellerIds(controller.signal)
      .then((ids) => {
        if (!controller.signal.aborted) {
          setBestSellerIds(ids)
        }
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) {
          console.error('Best sellers failed to load:', requestError.message)
          setBestSellerIds([])
        }
      })

    return () => controller.abort()
  }, [reload])

  // Ratings load separately too. If they fail, the menu still works without them.
  useEffect(() => {
    const controller = new AbortController()

    getRatingSummary(controller.signal)
      .then((summary) => {
        if (!controller.signal.aborted) {
          setRatingSummary(summary)
        }
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) {
          console.error('Ratings failed to load:', requestError.message)
          setRatingSummary(null)
        }
      })

    return () => controller.abort()
  }, [reload])

  // Top Picks reload together with the menu (Refresh menu, focus, menu updates).
  // On failure the old list is cleared, so outdated picks are never shown as current.
  useEffect(() => {
    const controller = new AbortController()

    async function loadTopPicks() {
      setPicksLoading(true)
      setPicksError('')

      try {
        const picks = await getTopPicks(controller.signal)

        if (!controller.signal.aborted) {
          setTopPicks(picks)
        }
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setTopPicks([])
          setPicksError(requestError.message || 'Unable to load top picks.')
        }
      } finally {
        if (!controller.signal.aborted) {
          setPicksLoading(false)
        }
      }
    }

    loadTopPicks()
    return () => controller.abort()
  }, [reload])

  return (
    <main className="student-page">
      <div className="page-intro">
        <div>
          <h1>Menu</h1>
          <p>Choose your meals and add them to your cart.</p>
        </div>
        <Button variant="secondary" disabled={loading} onClick={handleRetry}>
          Refresh menu
        </Button>
      </div>

      <PenaltyNotice />

      {message && <Alert>{message}</Alert>}

      {!error && !search && (
        <TopPicksCarousel
          picks={firstLoad ? [] : topPicks}
          loading={picksLoading || firstLoad}
          error={picksError}
          onRetry={handleRetry}
          onAdd={handleAddPick}
          isAvailable={isPickAvailable}
        />
      )}

      {!error && items.length > 0 && (
        <div className="menu-search">
          <label htmlFor="menu-search-input">Search meals</label>
          <input
            id="menu-search-input"
            type="search"
            placeholder="Type a meal name"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </div>
      )}

      {!error && items.length > 0 && (
        <div className="menu-filter" role="group" aria-label="Filter by availability">
          <button
            type="button"
            aria-pressed={availabilityFilter === 'all'}
            onClick={() => setAvailabilityFilter('all')}
          >
            All meals
          </button>
          <button
            type="button"
            aria-pressed={availabilityFilter === 'available'}
            onClick={() => setAvailabilityFilter('available')}
          >
            Available only
          </button>
        </div>
      )}

      {!error && items.length > 0 && (
        <div className="menu-filter menu-filter--categories" role="group" aria-label="Filter by category">
          <button
            type="button"
            aria-pressed={categoryFilter === 'all'}
            onClick={() => setCategoryFilter('all')}
          >
            All categories
          </button>
          {categories.map((category) => (
            <button
              key={category.value}
              type="button"
              aria-pressed={categoryFilter === category.value}
              onClick={() => setCategoryFilter(category.value)}
            >
              {category.label}
            </button>
          ))}
        </div>
      )}

      {firstLoad && (
        <>
          <Loading>Loading the menu...</Loading>
          <div className="menu-grid" aria-busy="true">
            {[1, 2, 3, 4, 5, 6].map((number) => (
              <MenuCardSkeleton key={number} />
            ))}
          </div>
        </>
      )}

      {loading && !firstLoad && <Loading>Refreshing the menu...</Loading>}

      {!loading && error && (
        <Alert error>
          <p>{error}</p>
          <Button variant="secondary" onClick={handleRetry}>
            Try again
          </Button>
        </Alert>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="student-empty">
          <h2>No meals yet</h2>
          <p>Check back when the cafeteria updates the menu.</p>
        </div>
      )}

      {!firstLoad && !error && items.length > 0 && filteredItems.length === 0 && (
        <div className="student-empty">
          <h2>No meals found</h2>
          <p>
            {search
              ? 'No meals match your search. Try a different term or clear the search.'
              : 'No meals match these filters. Try "All meals" or "All categories".'}
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '16px' }}>
            {search && (
              <Button variant="secondary" onClick={() => setSearchTerm('')}>
                Clear search
              </Button>
            )}
            {(availabilityFilter === 'available' || categoryFilter !== 'all') && (
              <Button
                variant="secondary"
                onClick={() => {
                  setAvailabilityFilter('all')
                  setCategoryFilter('all')
                }}
              >
                Show all meals
              </Button>
            )}
          </div>
        </div>
      )}

      {!firstLoad && !error && filteredItems.length > 0 && (
        <>
          {ratingSummary && (
            <p className="menu-ratings-note">
              Star ratings come from customers who picked up their orders. They are customer
              feedback, not a guarantee of quality.
            </p>
          )}
          <div className="menu-grid">
            {filteredItems.map((item) => (
              <MenuCard
                key={item.menu_item_id}
                item={item}
                onAdd={handleAddItem}
                isBestSeller={bestSellerIds.includes(item.menu_item_id)}
                rating={ratingSummary ? (ratingSummary[item.menu_item_id] ?? null) : undefined}
              />
            ))}
          </div>
        </>
      )}
    </main>
  )
}