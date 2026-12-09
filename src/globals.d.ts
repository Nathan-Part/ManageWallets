/** Version de l'app (0.N, N = nombre de commits), injectée au build. */
declare const __APP_VERSION__: string
/** Dernières mises à jour (messages de commit), injectées au build. */
declare const __CHANGELOG__: { version: string; date: string; subject: string }[]
