import { useEffect, useState } from 'react'
import { RefreshCw, Sparkles } from 'lucide-react'
import Button from './ui/Button'
import { Alert, Loading } from './ui/Feedback'
import MealImage from './menu/MealImage'
import { getTopPicks } from '../menuApi'
import { formatMoney } from '../utils/orders'
import { getPickLabel } from '../utils/topPicks'
export default function StaffTopPicks({ refreshKey, onNavigate }) {
  const [picks, setPicks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')

      try {
        const data = await getTopPicks(controller.signal)

        if (!controller.signal.aborted) {
          setPicks(data)
        }
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setPicks([])
          setError(requestError.message || 'Unable to load top picks.')
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    load()
    return () => controller.abort()
  }, [refreshKey, retryKey])
  return (
    <section className="staff-top-picks-section" aria-labelledby="staff-top-picks-heading">
      <div className="staff-section-head">
        <h2 id="staff-top-picks-heading">
          Top <span className="staff-heading-accent">Picks</span> on the customer menu
        </h2>
        <span className="staff-count-icon" aria-hidden="true">
          <Sparkles size={16} />
        </span>
      </div>
      <p className="staff-top-picks-intro">
        Featured meals first, then this month's best sellers. Only available meals are shown. Change
        featured meals on{' '}
        <a
          href="/staff/menu"
          onClick={(event) => {
            event.preventDefault()
            onNavigate?.('staff-menu')
          }}
        >
          Menu management
        </a>
        .
      </p>

      {loading && picks.length === 0 && <Loading>Loading top picks...</Loading>}

      {!loading && error && (
        <Alert error>
          <p>{error}</p>
          <Button variant="secondary" onClick={() => setRetryKey((key) => key + 1)}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>Try again</span>
          </Button>
        </Alert>
      )}

      {!loading && !error && picks.length === 0 && (
        <p className="analytics-note">
          No top picks right now. Feature a meal, or wait for picked-up orders to create best
          sellers.
        </p>
      )}

      {!error && picks.length > 0 && (
        <ol className="staff-top-picks">
          {picks.map((pick) => (
            <li key={pick.menu_item_id} className="staff-top-pick">
              <MealImage src={pick.image_url || ''} alt={`Photo of ${pick.name}`} small />
              <div className="staff-top-pick-info">
                <span className="staff-top-pick-name">
                  #{pick.rank} {pick.name}
                </span>
                <span className="analytics-note">
                  {getPickLabel(pick)}
                  {pick.best_seller_rank ? ` · best seller #${pick.best_seller_rank}` : ''}
                  {' · '}
                  {formatMoney(pick.price)}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
