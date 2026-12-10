import { useEffect, useState } from 'react'
import Login from './pages/login.jsx'
import Register from './pages/register.jsx'
import ForgotPassword from './pages/ForgotPassword.jsx'
import ResetPassword from './pages/ResetPassword.jsx'
import NotFound from './pages/NotFound.jsx'
import OrderHistory from './pages/OrderHistory.jsx'
import Menu from './pages/Menu.jsx'
import Cart from './pages/Cart.jsx'
import Checkout from './pages/Checkout.jsx'
import LandingPage from './pages/LandingPage.jsx'
import OrderConfirmation from './pages/OrderConfirmation.jsx'
import PaymentSuccess from './pages/PaymentSuccess.jsx'
import PaymentCancelled from './pages/PaymentCancelled.jsx'
import CafeteriaLayout from './components/CafeteriaLayout.jsx'
import StaffNavigation from './components/StaffNavigation.jsx'
import StaffDashboard from './pages/StaffDashboard.jsx'
import StaffOrderQueue from './pages/StaffOrderQueue.jsx'
import StaffMenu from './pages/StaffMenu.jsx'
import StaffDailySummary from './pages/StaffDailySummary.jsx'
import Feedback from './pages/Feedback.jsx'
import FeedbackInbox from './pages/FeedbackInbox.jsx'

import AdminNavigation from './components/AdminNavigation.jsx'
import AdminOverview from './pages/AdminOverview.jsx'
import AdminUsers from './pages/AdminUsers.jsx'
import AdminStaff from './pages/AdminStaff.jsx'
import AdminReports from './pages/AdminReports.jsx'
import AdminSettings from './pages/AdminSettings.jsx'
import AdminAuditLogs from './pages/AdminAuditLogs.jsx'
import AccountSettings from './pages/AccountSettings.jsx'

import { useCart } from './hooks/useCart'
import { getSessionUser } from './authApi.js'
import { getOrders } from './ordersApi.js'
import { needsDecision } from './utils/resolution.js'
import { startOrderEvents, stopOrderEvents } from './realtime/orderEventStream.js'
import './App.css'
import './student.css'
import './pages/StaffDashboard.css'
import './pages/AdminDashboard.css'
import './styles/motion.css'
import './styles/dark-mode.css'

// /payment/success is not protected: HitPay may send the customer back on a
// device that is not logged in (e.g. the phone that scanned the QR code).
// The page checks the payment with the signed link instead.
const protectedPaths = ['/home', '/cart', '/checkout', '/orders', '/feedback', '/account', '/payment/cancelled', '/admin', '/staff']

function isConfirmationPath(path) {
  return /^\/order-confirmation\/[1-9]\d*$/.test(path)
}

function needsAuthentication(path) {
  return protectedPaths.includes(path) || isConfirmationPath(path) || isStaffPath(path) || isAdminPath(path)
}

function isStaffPath(path) {
  return path === '/staff' || path.startsWith('/staff/')
}

function isAdminPath(path) {
  return path === '/admin' || path.startsWith('/admin/')
}

function isAdminRole(role) {
  return role === 'admin' || role === 'super_admin'
}

const studentPages = [
  'menu', 'cart', 'checkout', 'orders', 'feedback', 'account', 'confirmation', 'payment-success', 'payment-cancelled',
]

function getSavedUser() {
  if (!localStorage.getItem('token')) return null

  try {
    return JSON.parse(localStorage.getItem('user'))
  } catch {
    return null
  }
}

// The session check only returns the user's id and role, so keep the name and
// email saved at login (or after editing the account) for the header.
function withSavedProfile(user) {
  const saved = getSavedUser()

  if (!user || !saved || saved.user_id !== user.user_id) return user

  return { ...saved, ...user }
}

function getAllowedPage(page, user) {
  // Staff and admins have their own Account page inside their own layout.
  if (page === 'account' && user?.role === 'cafeteria_staff') return 'staff-account'
  if (page === 'account' && isAdminRole(user?.role)) return 'admin-account'

  if (page.startsWith('staff-') && user?.role !== 'cafeteria_staff') {
    return 'menu'
  }

  if (page.startsWith('admin-') && !isAdminRole(user?.role)) {
    return 'menu'
  }

  if (
    user?.role === 'cafeteria_staff' &&
    studentPages.includes(page)
  ) {
    return 'staff-dashboard'
  }

  if (
    isAdminRole(user?.role) &&
    studentPages.includes(page)
  ) {
    return 'admin-overview'
  }

  return page
}

function getPage(path) {
  if (isConfirmationPath(path)) {
    return 'confirmation'
  }
  if (isStaffPath(path)) {
    return pages[path] || 'staff-dashboard'
  }
  if (isAdminPath(path)) {
    return pages[path] || 'admin-overview'
  }
  return pages[path] || 'not-found'
}

const pages = {
  '/': 'landing',
  '/login': 'login',
  '/home': 'menu',
  '/menu': 'menu',
  '/cart': 'cart',
  '/checkout': 'checkout',
  '/orders': 'orders',
  '/feedback': 'feedback',
  '/account': 'account',
  '/register': 'register',
  '/forgot-password': 'forgot-password',
  '/reset-password': 'reset-password',
  '/payment/success': 'payment-success',
  '/payment/cancelled': 'payment-cancelled',
  '/staff': 'staff-dashboard',
  '/staff/dashboard': 'staff-dashboard',
  '/staff/orders': 'staff-orders',
  '/staff/menu': 'staff-menu',
  '/staff/summary': 'staff-summary',
  '/staff/feedback': 'staff-feedback',
  '/staff/account': 'staff-account',
  '/admin': 'admin-overview',
  '/admin/users': 'admin-users',
  '/admin/staff': 'admin-staff',
  '/admin/reports': 'admin-reports',
  '/admin/settings': 'admin-settings',
  '/admin/logs': 'admin-logs',
  '/admin/feedback': 'admin-feedback',
  '/admin/account': 'admin-account',
}

const paths = {
  landing: '/',
  login: '/login',
  register: '/register',
  'forgot-password': '/forgot-password',
  'reset-password': '/reset-password',
  orders: '/orders',
  feedback: '/feedback',
  account: '/account',
  menu: '/menu',
  cart: '/cart',
  checkout: '/checkout',
  'payment-success': '/payment/success',
  'payment-cancelled': '/payment/cancelled',
  'staff-dashboard': '/staff',
  'staff-orders': '/staff/orders',
  'staff-menu': '/staff/menu',
  'staff-summary': '/staff/summary',
  'staff-feedback': '/staff/feedback',
  'staff-account': '/staff/account',
  'admin-overview': '/admin',
  'admin-users': '/admin/users',
  'admin-staff': '/admin/staff',
  'admin-reports': '/admin/reports',
  'admin-settings': '/admin/settings',
  'admin-logs': '/admin/logs',
  'admin-feedback': '/admin/feedback',
  'admin-account': '/admin/account',
}

function App() {
  const {
    cart,
    addItem,
    changeQuantity,
    removeItem,
    clearCart,
    syncCartWithMenu,
    rememberCheckoutOrder,
    getPendingCheckoutOrderId,
    clearPendingCheckoutOrder,
    itemCount,
    total,
    checkoutItems,
  } = useCart()

  const [sessionUser, setSessionUser] = useState(null)
  const [sessionError, setSessionError] = useState('')
  const [loginNotice, setLoginNotice] = useState('')
  const [loginEmail, setLoginEmail] = useState('')

  const [, setSessionVersion] = useState(0)
  // Re-renders when another receipt opens while one is already showing.
  const [, setReceiptVersion] = useState(0)

  const [page, setPage] = useState(() => {
    const path = window.location.pathname
    if (needsAuthentication(path)) {
      return localStorage.getItem('token') ? 'checking' : 'login'
    }
    return pages[path] || 'not-found'
  })

  // Live order events follow the session: connect on sign-in, switch when the
  // account or role changes, disconnect on sign-out.
  const liveUserId = sessionUser?.user_id ?? null
  const liveRole = sessionUser?.role ?? null

  useEffect(() => {
    if (liveUserId && (liveRole === 'student' || liveRole === 'cafeteria_staff')) {
      startOrderEvents({ user_id: liveUserId, role: liveRole })
    } else {
      stopOrderEvents()
    }
  }, [liveUserId, liveRole])

  useEffect(() => () => stopOrderEvents(), [])

  const [checkingToken, setCheckingToken] = useState(
    needsAuthentication(window.location.pathname) && Boolean(localStorage.getItem('token')),
  )

  useEffect(() => {
    const token = localStorage.getItem('token')

    if (!needsAuthentication(window.location.pathname)) {
      if (!token) return

      let cancelled = false

      getSessionUser(token)
        .then((user) => {
          if (cancelled) return

          if (user) {
            setSessionUser(withSavedProfile(user))
          } else {
            localStorage.removeItem('token')
            localStorage.removeItem('user')
            clearCart()
            setSessionUser(null)
            setSessionVersion((version) => version + 1)
          }
        })
        .catch(() => {})

      return () => { cancelled = true }
    }

    if (!token) {
      localStorage.removeItem('user')
      window.history.replaceState({}, '', '/login')
      return
    }

    let cancelled = false

    async function checkToken() {
      try {
        const user = await getSessionUser(token)
        if (cancelled) return

        if (user) {
          setSessionUser(withSavedProfile(user))
          const requestedPage = getPage(window.location.pathname)
          const allowedPage = getAllowedPage(requestedPage, user)
          setPage(allowedPage)
          if (allowedPage !== requestedPage) {
            window.history.replaceState({}, '', paths[allowedPage])
          }
        } else {
          localStorage.removeItem('token')
          localStorage.removeItem('user')
          clearCart()
          setSessionError('Your session has expired. Please sign in again.')
          setPage('login')
          window.history.replaceState({}, '', '/login')
        }
      } catch (error) {
        if (cancelled) return
        setSessionError(error.message || 'Unable to check your session.')
        setPage('login')
        window.history.replaceState({}, '', '/login')
      } finally {
        if (!cancelled) setCheckingToken(false)
      }
    }

    checkToken()
    return () => { cancelled = true }
  }, [clearCart])

  useEffect(() => {
    function handleBack() {
      const path = window.location.pathname
      if (needsAuthentication(path) && !localStorage.getItem('token')) {
        setSessionUser(null)
        setPage('login')
        window.history.replaceState({}, '', '/login')
      } else {
        const requestedPage = getPage(path)
        const allowedPage = getAllowedPage(requestedPage, sessionUser)
        setPage(allowedPage)
        if (allowedPage !== requestedPage) {
          window.history.replaceState({}, '', paths[allowedPage])
        }
      }
    }
    window.addEventListener('popstate', handleBack)
    return () => window.removeEventListener('popstate', handleBack)
  }, [sessionUser])

  useEffect(() => {
    if (cart.length === 0 || page === 'payment-success') return

    let active = true

    async function syncPendingOrderCart() {
      if (!localStorage.getItem('token')) return
      const pendingOrderId = getPendingCheckoutOrderId()
      if (!pendingOrderId) return

      try {
        const order = await getOrders(pendingOrderId)
        if (!active) return

        if (order.paymentStatus === 'paid' || order.paymentStatus === 'manual_review') {
          clearCart()
        } else if (order.status === 'cancelled' && !needsDecision(order)) {
          clearPendingCheckoutOrder()
        }
      } catch {
        return
      }
    }

    syncPendingOrderCart()

    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        syncPendingOrderCart()
      }
    }

    window.addEventListener('focus', syncPendingOrderCart)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      active = false
      window.removeEventListener('focus', syncPendingOrderCart)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [cart.length, page, getPendingCheckoutOrderId, clearCart, clearPendingCheckoutOrder])

  const handleNavigate = (nextPage, signedInUser) => {
    const user = signedInUser || sessionUser

    if (signedInUser) {
      setSessionUser(signedInUser)
      setSessionError('')
    }

    if (nextPage === 'home') {
      if (user?.role === 'cafeteria_staff') nextPage = 'staff-dashboard'
      else if (isAdminRole(user?.role)) nextPage = 'admin-overview'
      else nextPage = 'menu'
    }

    const needsLogin = ['cart', 'checkout', 'orders', 'feedback', 'account', 'payment-success', 'payment-cancelled'].includes(nextPage) || nextPage.startsWith('staff-') || nextPage.startsWith('admin-')

    if (needsLogin && !localStorage.getItem('token')) {
      nextPage = 'login'
    }

    nextPage = getAllowedPage(nextPage, user)

    if (nextPage !== 'login') {
      setLoginNotice('')
      setLoginEmail('')
    }

    if (nextPage === 'login') {
      clearCart()
      setSessionUser(null)
      setSessionError('')
      localStorage.removeItem('token')
      localStorage.removeItem('user')
    }

    setPage(nextPage)
    window.history.pushState({}, '', paths[nextPage] || '/login')
    window.scrollTo(0, 0)
  }

  // Opens the receipt page of one order (/order-confirmation/<id>).
  function handleOpenReceipt(orderId) {
    const id = Number(orderId)
    if (!Number.isSafeInteger(id) || id < 1) return

    if (!localStorage.getItem('token')) {
      handleNavigate('login')
      return
    }

    window.history.pushState({}, '', `/order-confirmation/${id}`)
    setPage('confirmation')
    setReceiptVersion((version) => version + 1)
    window.scrollTo(0, 0)
  }

  // Keep the header (and the saved login) showing the latest name after editing the account.
  function handleProfileUpdated(account) {
    if (!account?.user_id) return

    try {
      const saved = JSON.parse(localStorage.getItem('user')) || {}
      localStorage.setItem('user', JSON.stringify({
        ...saved,
        user_id: account.user_id,
        fname: account.fname,
        lname: account.lname,
        email: account.email,
        role: account.role,
      }))
    } catch {
      // Storage can be unavailable (private mode); the header still updates below.
    }

    setSessionUser((current) =>
      current && current.user_id === account.user_id
        ? { ...current, fname: account.fname, lname: account.lname, email: account.email }
        : current,
    )
  }

  function handleAddToCart(item, quantity = 1) {
    if (!localStorage.getItem('token')) {
      handleNavigate('login')
      return
    }
    addItem(item, quantity)
  }

  if (checkingToken) {
    return <main style={{ padding: '2rem' }}>Checking your session...</main>
  }

  function handleRegistered(email) {
    try {
      sessionStorage.setItem('queu:just-registered', String(email || '').trim().toLowerCase())
    } catch {
      // ignore storage errors
    }
    handleNavigate('login')
    setLoginEmail(email)
    setLoginNotice('Account created! Sign in with your new account.')
  }

  function handlePasswordReset(email) {
    handleNavigate('login')
    setLoginEmail(email)
    setLoginNotice('Password updated! Sign in with your new password.')
  }

  if (page === 'register') {
    return <Register onNavigate={handleNavigate} onRegistered={handleRegistered} />
  }

  if (page === 'forgot-password') {
    return <ForgotPassword onNavigate={handleNavigate} />
  }

  if (page === 'reset-password') {
    return <ResetPassword onNavigate={handleNavigate} onPasswordReset={handlePasswordReset} />
  }

  if (page === 'landing') {
    return (
      <LandingPage
        onNavigate={handleNavigate}
        user={sessionUser || getSavedUser()}
        itemCount={itemCount}
      />
    )
  }

  if (page.startsWith('admin-') && isAdminRole(sessionUser?.role)) {
    return (
      <AdminNavigation page={page} onNavigate={handleNavigate}>
        {page === 'admin-overview' && <AdminOverview onNavigate={handleNavigate} />}
        {page === 'admin-users' && <AdminUsers currentUserId={sessionUser?.user_id} />}
        {page === 'admin-staff' && <AdminStaff />}
        {page === 'admin-reports' && <AdminReports />}
        {page === 'admin-settings' && <AdminSettings />}
        {page === 'admin-logs' && <AdminAuditLogs />}
        {page === 'admin-feedback' && <FeedbackInbox />}
        {page === 'admin-account' && (
          <AccountSettings staffView onProfileUpdated={handleProfileUpdated} />
        )}
      </AdminNavigation>
    )
  }

  if (page.startsWith('staff-') && sessionUser?.role === 'cafeteria_staff') {
    return (
      <StaffNavigation page={page} onNavigate={handleNavigate}>
        {page === 'staff-dashboard' && <StaffDashboard onNavigate={handleNavigate} />}
        {page === 'staff-orders' && <StaffOrderQueue />}
        {page === 'staff-menu' && <StaffMenu />}
        {page === 'staff-summary' && <StaffDailySummary />}
        {page === 'staff-feedback' && <FeedbackInbox />}
        {page === 'staff-account' && (
          <AccountSettings staffView onProfileUpdated={handleProfileUpdated} />
        )}
      </StaffNavigation>
    )
  }

  if (page === 'not-found') {
    return <NotFound onNavigate={handleNavigate} />
  }

  if (!studentPages.includes(page)) {
    return (
      <Login
        key={loginEmail}
        onNavigate={handleNavigate}
        sessionError={sessionError}
        notice={loginNotice}
        initialEmail={loginEmail}
      />
    )
  }

  const confirmationId = Number(window.location.pathname.split('/').pop())

  return (
    <CafeteriaLayout
      page={page}
      itemCount={itemCount}
      onNavigate={handleNavigate}
      authenticated={Boolean(localStorage.getItem('token'))}
      user={sessionUser || getSavedUser()}
    >
      {page === 'menu' && (
        <Menu
          onAdd={handleAddToCart}
          onNavigate={handleNavigate}
          isLoggedIn={Boolean(localStorage.getItem('token'))}
          cart={cart}
        />
      )}
      {page === 'cart' && (
        <Cart
          cart={cart}
          total={total}
          onQuantityChange={changeQuantity}
          onRemove={removeItem}
          onClear={clearCart}
          onNavigate={handleNavigate}
        />
      )}
      {page === 'checkout' && (
        <Checkout
          cart={cart}
          checkoutItems={checkoutItems}
          total={total}
          onNavigate={handleNavigate}
          onSyncMenu={syncCartWithMenu}
          onOrderCreated={rememberCheckoutOrder}
        />
      )}
      {page === 'orders' && <OrderHistory onViewReceipt={handleOpenReceipt} />}
      {page === 'feedback' && <Feedback />}
      {page === 'account' && <AccountSettings onProfileUpdated={handleProfileUpdated} />}
      {page === 'confirmation' && (
        <OrderConfirmation
          key={confirmationId}
          orderId={confirmationId}
          onNavigate={handleNavigate}
        />
      )}
      {page === 'payment-success' && (
        <PaymentSuccess
          onNavigate={handleNavigate}
          onPaymentReceived={clearCart}
          onViewReceipt={handleOpenReceipt}
        />
      )}
      {page === 'payment-cancelled' && <PaymentCancelled onNavigate={handleNavigate} />}
    </CafeteriaLayout>
  )
}

export default App
