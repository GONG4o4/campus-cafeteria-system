import { useEffect, useState } from 'react'
import { Eye, EyeOff, KeyRound, UserRound } from 'lucide-react'
import Button from '../components/ui/Button'
import { Alert, Loading } from '../components/ui/Feedback'
import { changeMyPassword, getMyAccount, updateMyAccount } from '../requestApi'
import './AccountSettings.css'

const ROLE_LABELS = {
  student: 'Student',
  staff: 'Cafeteria staff',
  cafeteria_staff: 'Cafeteria staff',
  admin: 'Admin',
  super_admin: 'Super admin',
}

const NAME_MAX_LENGTH = 100

function formatMemberSince(value) {
  if (!value) return ''

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  return date.toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' })
}

function PasswordField({ id, label, value, onChange, autoComplete, describedBy }) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="account-field">
      <label htmlFor={id}>{label}</label>
      <div className="account-password-input">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          maxLength={72}
          aria-describedby={describedBy}
          required
        />
        <button
          type="button"
          className="account-password-toggle"
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
        </button>
      </div>
    </div>
  )
}

function ProfileForm({ account, onSaved }) {
  const [fname, setFname] = useState(account.fname)
  const [lname, setLname] = useState(account.lname)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const unchanged = fname.trim() === account.fname && lname.trim() === account.lname

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return

    setError('')
    setMessage('')

    if (!fname.trim() || !lname.trim()) {
      setError('First name and last name are required.')
      return
    }

    setSaving(true)

    try {
      const data = await updateMyAccount({ fname: fname.trim(), lname: lname.trim() })
      setFname(data.user.fname)
      setLname(data.user.lname)
      setMessage(data.message || 'Your details were saved.')
      onSaved(data.user)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="account-card" aria-labelledby="account-details-heading">
      <div className="account-card-heading">
        <span className="account-card-icon" aria-hidden="true">
          <UserRound size={20} />
        </span>
        <div>
          <h2 id="account-details-heading">Your details</h2>
          <p>This name is shown on your orders and at the counter.</p>
        </div>
      </div>

      {message && <Alert>{message}</Alert>}
      {error && <Alert error>{error}</Alert>}

      <form className="account-form" onSubmit={handleSubmit} noValidate>
        <div className="account-name-row">
          <div className="account-field">
            <label htmlFor="account-fname">First name</label>
            <input
              id="account-fname"
              value={fname}
              onChange={(event) => setFname(event.target.value)}
              autoComplete="given-name"
              maxLength={NAME_MAX_LENGTH}
              required
            />
          </div>
          <div className="account-field">
            <label htmlFor="account-lname">Last name</label>
            <input
              id="account-lname"
              value={lname}
              onChange={(event) => setLname(event.target.value)}
              autoComplete="family-name"
              maxLength={NAME_MAX_LENGTH}
              required
            />
          </div>
        </div>

        <dl className="account-facts">
          <div>
            <dt>Email</dt>
            <dd>{account.email}</dd>
          </div>
          <div>
            <dt>Account type</dt>
            <dd>{ROLE_LABELS[account.role] || account.role}</dd>
          </div>
          {formatMemberSince(account.created_at) && (
            <div>
              <dt>Member since</dt>
              <dd>{formatMemberSince(account.created_at)}</dd>
            </div>
          )}
        </dl>
        <p className="account-note">Your email is your login and can't be changed here.</p>

        <div className="account-actions">
          <Button type="submit" disabled={saving || unchanged}>
            {saving ? 'Saving...' : 'Save changes'}
          </Button>
        </div>
      </form>
    </section>
  )
}

function PasswordForm() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return

    setError('')
    setMessage('')

    if (!currentPassword) {
      setError('Enter your current password.')
      return
    }

    if (newPassword.length < 8 || newPassword.length > 72) {
      setError('New password must be 8 to 72 characters.')
      return
    }

    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.')
      return
    }

    if (newPassword === currentPassword) {
      setError('Your new password must be different from your current password.')
      return
    }

    setSaving(true)

    try {
      const data = await changeMyPassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setMessage(data.message || 'Your password was changed.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="account-card" aria-labelledby="account-password-heading">
      <div className="account-card-heading">
        <span className="account-card-icon" aria-hidden="true">
          <KeyRound size={20} />
        </span>
        <div>
          <h2 id="account-password-heading">Change password</h2>
          <p>Use 8 to 72 characters. You'll stay signed in on this device.</p>
        </div>
      </div>

      {message && <Alert>{message}</Alert>}
      {error && <Alert error>{error}</Alert>}

      <form className="account-form" onSubmit={handleSubmit} noValidate>
        <PasswordField
          id="account-current-password"
          label="Current password"
          value={currentPassword}
          onChange={setCurrentPassword}
          autoComplete="current-password"
        />
        <PasswordField
          id="account-new-password"
          label="New password"
          value={newPassword}
          onChange={setNewPassword}
          autoComplete="new-password"
          describedBy="account-password-hint"
        />
        <p id="account-password-hint" className="account-note">
          At least 8 characters.
        </p>
        <PasswordField
          id="account-confirm-password"
          label="Confirm new password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
        />

        <div className="account-actions">
          <Button type="submit" disabled={saving}>
            {saving ? 'Changing...' : 'Change password'}
          </Button>
        </div>
      </form>
    </section>
  )
}

export default function AccountSettings({ staffView = false, onProfileUpdated = () => {} }) {
  const [account, setAccount] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false

    getMyAccount()
      .then((data) => {
        if (cancelled) return
        setAccount(data.user)
        setError('')
        onProfileUpdated(data.user)
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError.message)
      })

    return () => {
      cancelled = true
    }
    // onProfileUpdated is only used to keep the header name in sync after loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload])

  return (
    <main className={staffView ? 'student-page staff-page account-page' : 'student-page account-page'}>
      <div className="page-intro">
        <div>
          <h1>Account settings</h1>
          <p>Update your name and keep your account secure.</p>
        </div>
      </div>

      {error && (
        <div className="account-load-error">
          <Alert error>{error}</Alert>
          <Button variant="secondary" onClick={() => setReload((value) => value + 1)}>
            Try again
          </Button>
        </div>
      )}

      {!account && !error && <Loading>Loading your account...</Loading>}

      {account && (
        <div className="account-layout">
          <ProfileForm
            key={account.user_id}
            account={account}
            onSaved={(user) => {
              setAccount(user)
              onProfileUpdated(user)
            }}
          />
          <PasswordForm />
        </div>
      )}
    </main>
  )
}
