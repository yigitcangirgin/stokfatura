/** Replaces the page when a screen fails to draw. A reload starts from saved data, so nothing is lost. */
export function Crash() {
  return (
    <main className="crash">
      <title>Beklenmeyen hata | Restockline</title>
      <h1>Bu ekran açılamadı</h1>
      <p>Beklenmeyen bir hata oldu. Kayıtların güvende; sayfayı yenileyince devam edebilirsin.</p>
      <button className="primary" onClick={() => window.location.reload()}>Sayfayı yenile</button>
    </main>
  )
}
