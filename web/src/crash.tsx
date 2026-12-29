import { t, useLanguage } from './language'

/** Replaces the page when a screen fails to draw. A reload starts from saved data, so nothing is lost. */
export function Crash() {
  useLanguage()
  return (
    <main className="crash">
      <title>{t('Beklenmeyen hata | Restockline', 'Unexpected error | Restockline')}</title>
      <h1>{t('Bu ekran açılamadı', 'This screen could not be opened')}</h1>
      <p>{t('Beklenmeyen bir hata oldu. Kayıtların güvende; sayfayı yenileyince devam edebilirsin.', 'Something unexpected went wrong. Your records are safe; reload the page to continue.')}</p>
      <button className="primary" onClick={() => window.location.reload()}>{t('Sayfayı yenile', 'Reload the page')}</button>
    </main>
  )
}
