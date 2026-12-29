import { useSyncExternalStore } from 'react'
import type { Role, Session } from './types'

const KEY = 'restockline.session'

let session = read()
let expired = false
const listeners = new Set<() => void>()

function read(): Session | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Session | null
  } catch {
    return null
  }
}

function set(next: Session | null, hasExpired: boolean) {
  session = next
  expired = hasExpired
  if (next) sessionStorage.setItem(KEY, JSON.stringify(next))
  else sessionStorage.removeItem(KEY)
  listeners.forEach((notify) => notify())
}

export const getSession = () => session
export const signIn = (next: Session) => set(next, false)
export const signOut = () => set(null, false)
export const expireSession = () => set(null, true)
export const sessionHasExpired = () => expired

export function useSession(): Session | null {
  return useSyncExternalStore((notify) => {
    listeners.add(notify)
    return () => listeners.delete(notify)
  }, getSession)
}

/** Admin may do everything the API lets any role do. */
export const hasRole = (user: Session, role: Role) =>
  user.roles.includes(role) || user.roles.includes('Admin')
