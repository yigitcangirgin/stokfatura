import { expect, test, vi } from 'vitest'
import { get } from './client'

test('a request that never gets an answer is given up', async () => {
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort())
  vi.stubGlobal('fetch', async (_: string, { signal }: RequestInit) => {
    signal!.throwIfAborted()
  })
  await expect(get('/api/stock')).rejects.toMatchObject({ status: 0 })
})
