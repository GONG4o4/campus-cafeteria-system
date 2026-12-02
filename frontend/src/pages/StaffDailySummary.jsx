import { BarChart3 } from 'lucide-react'
import SalesStats from '../components/SalesStats'
export default function StaffDailySummary() {
  return (
    <main className="student-page staff-page staff-summary-page">
      <div className="page-intro staff-page-intro">
        <div>
          <h1>
            Sales <span className="staff-heading-accent">statistics</span>
          </h1>
          <p>See daily, weekly, monthly and yearly sales, trends and top orders.</p>
        </div>
        <span className="staff-count-icon" aria-hidden="true">
          <BarChart3 size={18} />
        </span>
      </div>

      <div className="staff-summary-shell">
        <SalesStats />
      </div>
    </main>
  )
}
