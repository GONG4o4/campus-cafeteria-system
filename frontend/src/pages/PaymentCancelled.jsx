import { XCircle } from 'lucide-react'
import Button from '../components/ui/Button'
import './OrderConfirmation.css'

export default function PaymentCancelled({ onNavigate }) {
  return (
    <main className="student-page payment-status-page">
      <div className="payment-status-card">
        <span className="payment-status-icon payment-status-icon--cancelled" aria-hidden="true">
          <XCircle size={24} strokeWidth={2} />
        </span>
        <h1 className="payment-status-title--cancelled">Payment Cancelled</h1>
        <p className="payment-status-lead">
          Your payment was not completed. Your order has not been sent to the cafeteria kitchen, and
          you have not been charged.
        </p>

        <div className="payment-status-actions">
          <Button onClick={() => onNavigate('orders')}>View Order History</Button>
          <Button variant="secondary" onClick={() => onNavigate('menu')}>Back to Menu</Button>
        </div>
      </div>
    </main>
  )
}
