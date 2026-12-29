import { expireSession, getSession } from './session'
import type { Paged } from './types'

/** Status 0 means no answer arrived, so the server may or may not have done the work. */
export class ApiError extends Error {
  readonly status: number
  /** Set by the API when a screen has to tell this error apart; the title is only for people. */
  readonly code: string | undefined

  constructor(status: number, title: string, code?: string) {
    super(title)
    this.status = status
    this.code = code
  }
}

const TIMEOUT = 30_000

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const token = getSession()?.accessToken
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body) headers.set('Content-Type', 'application/json')

  let response: Response
  try {
    response = await fetch(path, { ...init, headers, signal: AbortSignal.timeout(TIMEOUT) })
  } catch {
    throw new ApiError(0, 'No response')
  }
  if (response.ok) return response

  // A late 401 for an older token must not end a session that has started since.
  if (response.status === 401 && token && getSession()?.accessToken === token) expireSession()
  const problem = await response.json().catch(() => null)
  throw new ApiError(response.status, problem?.title ?? '', problem?.code)
}

async function json<T>(response: Response): Promise<T> {
  // Some changes have nothing to answer.
  if (response.status === 204) return undefined as T
  try {
    return (await response.json()) as T
  } catch {
    throw new ApiError(0, 'Response was cut off')
  }
}

export const get = async <T>(path: string) => json<T>(await send(path))

export const post = async <T>(path: string, body?: unknown, headers?: HeadersInit) =>
  json<T>(await send(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body), headers }))

export const put = async <T>(path: string, body: unknown) =>
  json<T>(await send(path, { method: 'PUT', body: JSON.stringify(body) }))

/** Reads every page of a list endpoint. */
export async function getAll<T>(path: string): Promise<T[]> {
  const items: T[] = []
  const separator = path.includes('?') ? '&' : '?'
  for (let page = 1; ; page++) {
    const result = await get<Paged<T>>(`${path}${separator}page=${page}&pageSize=100`)
    items.push(...result.items)
    if (result.items.length === 0 || items.length >= result.totalCount) return items
  }
}

/** Files need the token too, so a plain link would not work. */
export async function download(path: string, fileName: string) {
  const blob = await (await send(path)).blob()
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
