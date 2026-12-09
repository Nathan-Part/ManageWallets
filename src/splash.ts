/** Durée minimale d'affichage de l'écran de lancement, pour que l'animation ait le temps de se jouer. */
const MIN_MS = 1200

const SEEN_KEY = 'managewallets.splash'

/**
 * L'écran de lancement ne se joue qu'une fois par ouverture de l'app : quand la page se recharge
 * (ex. mise à jour automatique installée juste après le lancement), il est retiré tout de suite.
 */
export function skipSplashIfSeen() {
  try {
    if (sessionStorage.getItem(SEEN_KEY)) document.getElementById('splash')?.remove()
  } catch { /* stockage indisponible */ }
}

/** Retire l'écran de lancement en fondu (une seule fois), au plus tôt MIN_MS après l'ouverture. */
export function hideSplash() {
  const el = document.getElementById('splash')
  try { sessionStorage.setItem(SEEN_KEY, '1') } catch { /* stockage indisponible */ }
  if (!el || el.dataset.hiding) return
  el.dataset.hiding = '1'
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const wait = Math.max(0, (reduced ? 300 : MIN_MS) - performance.now())
  setTimeout(() => {
    el.classList.add('splash-out')
    setTimeout(() => el.remove(), 500)
  }, wait)
}
