// Déclaration minimale pour vite.config.ts (évite d'ajouter @types/node au projet).
declare module 'node:child_process' {
  export function execSync(command: string, options?: { encoding: 'utf8'; stdio?: unknown }): string
}
