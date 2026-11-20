// Lets Node resolve the web app's "@/..." alias (src/) when the server or worker imports the
// generated onchain modules (src/onchain-money.ts and src/onchain-facts.ts). The generated files
// are never edited, so the alias is taught to Node instead.
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { ResolveHook } from 'node:module'

const srcRoot = join(dirname(fileURLToPath(import.meta.url)), '..', 'src')

export const resolve: ResolveHook = (specifier, context, nextResolve) => {
  if (specifier.startsWith('@/')) {
    const base = join(srcRoot, specifier.slice(2))
    for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts')]) {
      if (existsSync(candidate)) return nextResolve(pathToFileURL(candidate).href, context)
    }
  }
  return nextResolve(specifier, context)
}
