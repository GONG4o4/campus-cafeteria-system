import { ChevronLeft, ChevronRight } from 'lucide-react'
import './Pagination.css'

function buildPageNumbers(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1)
  }

  const pages = [1]
  const start = Math.max(2, currentPage - 1)
  const end = Math.min(totalPages - 1, currentPage + 1)

  if (start > 2) {
    pages.push('ellipsis-start')
  }

  for (let page = start; page <= end; page += 1) {
    pages.push(page)
  }

  if (end < totalPages - 1) {
    pages.push('ellipsis-end')
  }

  pages.push(totalPages)
  return pages
}

export default function Pagination({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  itemLabel = 'items',
  scrollTargetRef = null,
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))

  if (totalItems <= pageSize) {
    return null
  }

  const safePage = Math.min(Math.max(1, currentPage), totalPages)
  const startIndex = (safePage - 1) * pageSize + 1
  const endIndex = Math.min(totalItems, safePage * pageSize)
  const pages = buildPageNumbers(safePage, totalPages)

  function goTo(nextPage) {
    const clamped = Math.min(Math.max(1, nextPage), totalPages)
    if (clamped === safePage) return
    onPageChange(clamped)

    if (scrollTargetRef?.current) {
      scrollTargetRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  return (
    <nav className="app-pagination" aria-label={`${itemLabel} pagination`}>
      <p className="app-pagination-summary">
        Showing <strong>{startIndex}</strong>–<strong>{endIndex}</strong> of{' '}
        <strong>{totalItems}</strong> {itemLabel}
      </p>

      <div className="app-pagination-controls">
        <button
          type="button"
          className="app-pagination-btn app-pagination-nav"
          onClick={() => goTo(safePage - 1)}
          disabled={safePage <= 1}
          aria-label="Previous page"
        >
          <ChevronLeft size={15} aria-hidden="true" />
          <span>Prev</span>
        </button>

        <div className="app-pagination-pages">
          {pages.map((entry) => {
            if (typeof entry === 'string') {
              return (
                <span key={entry} className="app-pagination-ellipsis" aria-hidden="true">
                  …
                </span>
              )
            }

            const isActive = entry === safePage
            return (
              <button
                key={entry}
                type="button"
                className={`app-pagination-btn app-pagination-page${isActive ? ' is-active' : ''}`}
                onClick={() => goTo(entry)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={`Page ${entry}`}
              >
                {entry}
              </button>
            )
          })}
        </div>

        <button
          type="button"
          className="app-pagination-btn app-pagination-nav"
          onClick={() => goTo(safePage + 1)}
          disabled={safePage >= totalPages}
          aria-label="Next page"
        >
          <span>Next</span>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
    </nav>
  )
}
