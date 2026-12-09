// Chargé avant l'affichage : si l'écran de lancement a déjà été joué pendant cette ouverture
// de l'app (rechargement après une mise à jour automatique), on ne le remontre pas.
try { if (sessionStorage.getItem('managewallets.splash')) document.documentElement.classList.add('no-splash') } catch (e) { /* stockage indisponible */ }
