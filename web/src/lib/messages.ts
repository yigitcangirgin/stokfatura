import { ApiError } from '../api/client'
import type { Text } from '../language'

/** No answer, or one that does not tell whether the work was done. */
export const isUnanswered = (error: unknown) => !(error instanceof ApiError) || error.status === 0 || error.status >= 500

/** The API answers in English for its other clients, so the screens word their own messages. */
export function describe(error: unknown): Text {
  if (error instanceof ApiError) {
    if (error.status === 0) return ['Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.', 'The server could not be reached. Check your connection and try again.']
    if (error.status === 403) return ['Bu işlem için yetkin yok.', 'You are not allowed to do this.']
    if (error.status === 429) return ['Çok fazla deneme yapıldı. Bir dakika bekleyip yeniden dene.', 'Too many attempts. Wait a minute and try again.']
    if (error.status === 404) return ['Aradığın kayıt bulunamadı.', 'This record was not found.']
  }
  return ['İşlem tamamlanamadı, yeniden dene.', 'That did not work. Try again.']
}
