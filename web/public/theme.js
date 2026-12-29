// Runs before the first paint, so a dark page never flashes white. The theme is the one chosen here, or that of the device.
{
  let theme = null
  try {
    theme = localStorage.getItem('restockline.theme')
  } catch { /* Storage can be blocked. */ }
  if (theme !== 'dark' && theme !== 'light') theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme
}
