import { ApiError } from '../api/client'

/** The API answers in English for its other clients, so the screens word their own messages. */
export function describe(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return 'Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.'
    if (error.status === 403) return 'Bu işlem için yetkin yok.'
    if (error.status === 429) return 'Çok fazla deneme yapıldı. Bir dakika bekleyip yeniden dene.'
    if (error.status === 404) return 'Aradığın kayıt bulunamadı.'
  }
  return 'İşlem tamamlanamadı, yeniden dene.'
}
