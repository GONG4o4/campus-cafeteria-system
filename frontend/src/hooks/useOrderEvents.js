import { useEffect, useRef, useSyncExternalStore } from 'react'
import {
  getStreamState,
  subscribeToOrderEvents,
  subscribeToStreamState,
} from '../realtime/orderEventStream'

// Calls handler for every live order event and for { type: 'resync' } after
// each (re)connect. The latest handler is always used, so callers do not need
// to memoize it, and the subscription is removed on unmount.
export function useOrderEvents(handler) {
  const handlerRef = useRef(handler)

  useEffect(() => {
    handlerRef.current = handler
  })

  useEffect(() => {
    return subscribeToOrderEvents((event) => handlerRef.current?.(event))
  }, [])
}

// Calls refresh (debounced) whenever an order event or a resync arrives.
// Use it on pages that show orders and already know how to reload them.
export function useLiveRefresh(refresh, { filter, delay = 250 } = {}) {
  const refreshRef = useRef(refresh)
  const filterRef = useRef(filter)

  useEffect(() => {
    refreshRef.current = refresh
    filterRef.current = filter
  })

  useEffect(() => {
    let timer = null

    const unsubscribe = subscribeToOrderEvents((event) => {
      // The first resync happens right after the page's own initial load;
      // only reconnects need a catch-up refetch.
      if (event.type === 'resync' && !event.reconnected) return
      if (event.type !== 'resync' && filterRef.current && !filterRef.current(event)) return

      clearTimeout(timer)
      timer = setTimeout(() => refreshRef.current?.(), delay)
    })

    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
  }, [delay])
}

export function useStreamState() {
  return useSyncExternalStore(subscribeToStreamState, getStreamState, () => 'idle')
}
