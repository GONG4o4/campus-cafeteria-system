import { useEffect, useRef, useState } from 'react'
import { Alert, Loading } from '../components/ui/Feedback'
import Pagination from '../components/ui/Pagination'
import { getAuditLogs } from '../adminApi'
import './StaffMenu.css'
import './AdminDashboard.css'

const actionLabels = {
  create_initial_super_admin: 'Initial super admin created',
  create_staff_account: 'Staff account created',
  change_role: 'Role changed',
  activate_account: 'Account activated',
  deactivate_account: 'Account deactivated',
  update_settings: 'Settings updated',
  order_marked_no_show: 'Order marked as no-show',
  password_reset_completed: 'Password reset completed',
}

function describe(log) {
  const details = log.details || {}

  if (log.action === 'change_role') {
    return `${details.email}: ${details.from} → ${details.to}`
  }

  if (log.action === 'update_settings') {
    return Object.keys(details)
      .map((key) => `${key} = ${details[key]}`)
      .join(', ')
  }

  return details.email || ''
}

const AUDIT_PAGE_SIZE = 12

export default function AdminAuditLogs() {
  const [logs, setLogs] = useState(null)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const tableTopRef = useRef(null)

  useEffect(() => {
    let cancelled = false

    getAuditLogs()
      .then((data) => {
        if (!cancelled) setLogs(data)
      })
      .catch((err) => {
        if (!cancelled) setError(err.message)
      })

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <main className="student-page staff-page">
      <div className="page-intro">
        <div>
          <h1>Audit logs</h1>
          <p>The latest 100 administrative actions, newest first.</p>
        </div>
      </div>

      {error && <Alert error>{error}</Alert>}
      {!logs && !error && <Loading variant="rows" count={5}>Loading audit logs...</Loading>}

      {logs && (() => {
        const totalPages = Math.max(1, Math.ceil(logs.length / AUDIT_PAGE_SIZE))
        const safePage = Math.min(page, totalPages)
        const pagedLogs = logs.slice(
          (safePage - 1) * AUDIT_PAGE_SIZE,
          safePage * AUDIT_PAGE_SIZE,
        )

        return (
          <>
            <div className="staff-menu-table-wrap admin-responsive-table-wrap" ref={tableTopRef}>
              <table className="staff-menu-table admin-audit-table">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Who</th>
                    <th scope="col">Action</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedLogs.map((log) => (
                    <tr key={log.audit_log_id}>
                      <td data-label="When">{log.created_at.replace('T', ' ')}</td>
                      <td data-label="Who">{log.actor_email || 'Setup script'}</td>
                      <td data-label="Action">{actionLabels[log.action] || log.action}</td>
                      <td data-label="Details">{describe(log) || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {logs.length === 0 && <p className="staff-menu-note admin-empty">No actions recorded yet.</p>}
            </div>
            <Pagination
              currentPage={safePage}
              totalItems={logs.length}
              pageSize={AUDIT_PAGE_SIZE}
              onPageChange={setPage}
              itemLabel="logs"
              scrollTargetRef={tableTopRef}
            />
          </>
        )
      })()}
    </main>
  )
}
