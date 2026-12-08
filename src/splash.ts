/** Durée minimale d'affichage de l'écran de lancement, pour que l'animation ait le temps de se jouer. */
const MIN_MS = 1200

/** Retire l'écran de lancement en fondu (une seule fois), au plus tôt MIN_MS après l'ouverture. */
export function hideSplash() {
  const el = document.getElementById('splash')
  if (!el || el.dataset.hiding) return
  el.dataset.hiding = '1'
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const wait = Math.max(0, (reduced ? 300 : MIN_MS) - performance.now())
  setTimeout(() => {
    el.classList.add('splash-out')
    setTimeout(() => el.remove(), 500)
  }, wait)
}
