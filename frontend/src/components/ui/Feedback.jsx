import Skeleton from './Skeleton'

export function Alert({ children, error = false }) {
  return (
    <div
      className={`app-alert ${error ? 'app-alert--error' : ''}`}
      role={error ? 'alert' : 'status'}
    >
      {children}
    </div>
  )
}

export function Loading({ children = 'Loading...', variant = 'lines', count, inline = false }) {
  if (inline) {
    return (
      <p className="app-loading" role="status">
        {children}
      </p>
    )
  }

  return (
    <Skeleton
      variant={variant}
      count={count}
      label={typeof children === 'string' ? children : 'Loading...'}
    />
  )
}
