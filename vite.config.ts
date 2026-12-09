import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'

// Versionnage : chaque commit crée une version 0.N (N = nombre de commits).
// La liste des dernières mises à jour vient des messages de commit.
function gitInfo() {
  try {
    const git = (cmd: string) => execSync(`git ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    const count = Number(git('rev-list --count HEAD'))
    const log = git('log -n 40 --no-merges --format=%cs%x09%s').split('\n').filter(Boolean)
    const changelog = log.map((line: string, i: number) => {
      const [date, ...rest] = line.split('\t')
      return { version: `0.${count - i}`, date, subject: rest.join('\t') }
    })
    return { version: `0.${count}`, changelog }
  } catch {
    return { version: '0.0', changelog: [] }
  }
}
const info = gitInfo()

// Content-Security-Policy : seuls les scripts, styles, polices et images du site lui-même sont autorisés,
// plus la lecture du taux de change € ↔ ₪.
// Ajoutée uniquement au build : le serveur de dev de Vite a besoin de scripts en ligne.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self' data:",
  "img-src 'self' data:",
  "manifest-src 'self'",
  // Seule connexion externe : l'API publique des taux BCE (aucune donnée personnelle envoyée).
  "connect-src 'self' https://api.frankfurter.dev https://api.frankfurter.app",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ')

function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />
    <meta name="referrer" content="no-referrer" />`,
      ),
  }
}

// base relative : le site fonctionne à la racine d'un domaine comme dans un sous-dossier (GitHub Pages).
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(info.version),
    __CHANGELOG__: JSON.stringify(info.changelog),
  },
  base: './',
  plugins: [
    react(),
    contentSecurityPolicy(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png', 'splash-check.js'],
      manifest: {
        name: 'ManageWallets',
        short_name: 'Wallets',
        description: 'Suivi simple de mes revenus et dépenses',
        lang: 'fr',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f3f4f9',
        theme_color: '#4f46e5',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
