import { API_ORIGIN } from '../apiConfig'
import { useEffect, useRef, useState } from 'react'
import { RefreshCw, Search } from 'lucide-react'
import MenuCard, { MenuCardSkeleton } from '../components/menu/MenuCard'
import Button from '../components/ui/Button'
import ConfirmModal from '../components/ui/ConfirmModal'
import { Alert, Loading } from '../components/ui/Feedback'
import Pagination from '../components/ui/Pagination'
import { getBestSellerIds, getRatingSummary, getTopPicks } from '../menuApi'
import TopPicksCarousel from '../components/menu/TopPicksCarousel'
import AddToCartModal from '../components/menu/AddToCartModal'
import MenuItemDetailsModal from '../components/menu/MenuItemDetailsModal'
import { categories } from '../utils/menu'
import { planAddToCart } from '../utils/cart'

function EmptyMenuIllustration() {
  return (
    <svg
      className="customer-empty-svg"
      width="64"
      height="64"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="32"
        cy="34"
        r="20"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="3 3"
      />
      <circle cx="32" cy="34" r="13" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M22 16v8M26 16v8M24 24v18M41 16v26M38 16c0 4 3 6 3 6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

const MENU_PAGE_SIZE = 12

export default function Menu({ onAdd, onNavigate, isLoggedIn = true, cart = [] }) {
  const [items, setItems] = useState([])
  const [page, setPage] = useState(1)
  const menuListRef = useRef(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [cartNotice, setCartNotice] = useState(null)
  const [pendingItem, setPendingItem] = useState(null)
  const [detailsItem, setDetailsItem] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [availabilityFilter, setAvailabilityFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [bestSellerIds, setBestSellerIds] = useState([])
  const [topPicks, setTopPicks] = useState([])
  const [picksLoading, setPicksLoading] = useState(true)
  const [picksError, setPicksError] = useState('')
  const [ratingSummary, setRatingSummary] = useState(null)

  const search = searchTerm.trim().toLowerCase()
  const filteredItems = items
    .filter((item) => item.name.toLowerCase().includes(search))
    .filter((item) => availabilityFilter === 'all' || item.is_available === true)
    .filter((item) => categoryFilter === 'all' || (item.category || 'rice_meals') === categoryFilter)

  function findMenuItem(pick) {
    return items.find((item) => item.menu_item_id === pick.menu_item_id)
  }

  function isPickAvailable(pick) {
    const item = findMenuItem(pick)
    return item ? item.is_available === true : false
  }

  function handleAddPick(pick) {
    const item = findMenuItem(pick)
    if (item) handleAddItem(item)
  }

  function handleOpenPick(pick) {
    const item = findMenuItem(pick)
    if (item) setDetailsItem(item)
  }

  function getRating(item) {
    return ratingSummary ? (ratingSummary[item.menu_item_id] ?? null) : undefined
  }

  function handleAddFromDetails(item) {
    setDetailsItem(null)
    handleAddItem(item)
  }

  const firstLoad = loading && items.length === 0

  const availableDrinks = items.filter(
    (item) => item.is_available === true && (item.category || 'rice_meals') === 'drinks',
  )

  function handleAddItem(item) {
    if (item.is_available !== true) return

    if (!isLoggedIn) {
      onAdd(item)
      return
    }

    setPendingItem(item)
  }

  function handleConfirmAdd({ quantity, drink }) {
    const item = pendingItem
    setPendingItem(null)

    if (!item) return

    const plan = planAddToCart(cart, item, drink, quantity)

    if (plan.added > 0) {
      onAdd(item, plan.added)
      if (drink) onAdd(drink, plan.added)
    }

    setCartNotice({
      error: plan.error,
      message: plan.message,
      itemName: item.name,
    })
  }

  function handleRetry() {
    setCartNotice(null)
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
        const response = await fetch(`${API_ORIGIN}/api/menu`, {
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
          <RefreshCw size={15} strokeWidth={2} aria-hidden="true" />
          Refresh menu
        </Button>
      </div>

      <ConfirmModal
        open={Boolean(cartNotice)}
        eyebrow={cartNotice?.error ? 'Cart limit' : 'Added to cart'}
        title={cartNotice?.error ? 'Maximum quantity reached' : 'Item added to your cart!'}
        message={cartNotice?.message || ''}
        confirmLabel="View cart"
        cancelLabel={cartNotice?.error ? 'Close' : 'Keep browsing'}
        tone={cartNotice?.error ? 'warning' : 'success'}
        icon={cartNotice?.error ? 'warning' : 'success'}
        onConfirm={() => {
          setCartNotice(null)
          onNavigate?.('cart')
        }}
        onCancel={() => setCartNotice(null)}
      />

      {detailsItem && (
        <MenuItemDetailsModal
          item={items.find((item) => item.menu_item_id === detailsItem.menu_item_id) || detailsItem}
          rating={getRating(detailsItem)}
          isBestSeller={bestSellerIds.includes(detailsItem.menu_item_id)}
          onAdd={handleAddFromDetails}
          onClose={() => setDetailsItem(null)}
        />
      )}

      {pendingItem && (
        <AddToCartModal
          item={pendingItem}
          drinks={availableDrinks}
          onConfirm={handleConfirmAdd}
          onClose={() => setPendingItem(null)}
        />
      )}

      {!error && !search && (
        <TopPicksCarousel
          picks={firstLoad ? [] : topPicks}
          loading={picksLoading || firstLoad}
          error={picksError}
          onRetry={handleRetry}
          onAdd={handleAddPick}
          onOpen={handleOpenPick}
          isAvailable={isPickAvailable}
        />
      )}

      {!error && items.length > 0 && (
        <div className="menu-controls-bar">
          <div className="menu-search">
            <label htmlFor="menu-search-input">Search meals</label>
            <div className="menu-search-field">
              <Search size={17} strokeWidth={2} className="menu-search-icon" aria-hidden="true" />
              <input
                id="menu-search-input"
                type="search"
                placeholder="Type a meal name"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
              />
            </div>
          </div>

          <div className="menu-dropdown-filters">
            <div className="menu-select-field">
              <label htmlFor="menu-availability-select">Availability</label>
              <select
                id="menu-availability-select"
                value={availabilityFilter}
                onChange={(event) => setAvailabilityFilter(event.target.value)}
              >
                <option value="all">All meals</option>
                <option value="available">Available only</option>
              </select>
            </div>

            <div className="menu-select-field">
              <label htmlFor="menu-category-select">Category</label>
              <select
                id="menu-category-select"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
              >
                <option value="all">All categories</option>
                {categories.map((category) => (
                  <option key={category.value} value={category.value}>
                    {category.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {firstLoad && (
        <>
          <Loading inline>Loading the menu...</Loading>
          <div className="menu-grid" aria-busy="true">
            {[1, 2, 3, 4, 5, 6].map((number) => (
              <MenuCardSkeleton key={number} />
            ))}
          </div>
        </>
      )}

      {loading && !firstLoad && <Loading inline>Refreshing the menu...</Loading>}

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
          <EmptyMenuIllustration />
          <h2>No meals yet</h2>
          <p>Check back when the cafeteria updates the menu.</p>
        </div>
      )}

      {!firstLoad && !error && items.length > 0 && filteredItems.length === 0 && (
        <div className="student-empty">
          <EmptyMenuIllustration />
          <h2>No meals found</h2>
          <p>
            {search
              ? 'No meals match your search. Try a different term or clear the search.'
              : 'No meals match these filters. Try "All meals" or "All categories".'}
          </p>
          <div className="checkout-actions checkout-actions--center">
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

      {!firstLoad && !error && filteredItems.length > 0 && (() => {
        const totalPages = Math.max(1, Math.ceil(filteredItems.length / MENU_PAGE_SIZE))
        const safePage = Math.min(page, totalPages)
        const pagedItems = filteredItems.slice(
          (safePage - 1) * MENU_PAGE_SIZE,
          safePage * MENU_PAGE_SIZE,
        )

        return (
          <div ref={menuListRef}>
            {ratingSummary && (
              <p className="menu-ratings-note">
                Star ratings come from customers who picked up their orders. They are customer
                feedback, not a guarantee of quality.
              </p>
            )}
            <div className="menu-grid">
              {pagedItems.map((item) => (
                <MenuCard
                  key={item.menu_item_id}
                  item={item}
                  onAdd={handleAddItem}
                  onOpen={setDetailsItem}
                  isBestSeller={bestSellerIds.includes(item.menu_item_id)}
                  rating={getRating(item)}
                />
              ))}
            </div>
            <Pagination
              currentPage={safePage}
              totalItems={filteredItems.length}
              pageSize={MENU_PAGE_SIZE}
              onPageChange={setPage}
              itemLabel="meals"
              scrollTargetRef={menuListRef}
            />
          </div>
        )
      })()}
    </main>
  )
}
