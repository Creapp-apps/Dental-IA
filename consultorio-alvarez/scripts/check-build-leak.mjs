#!/usr/bin/env node
// Gate de regresión (finding #9 de la auditoría 2026-11-25).
//
// Falla (exit 1) si un path absoluto sensible del entorno de build se filtró en
// los assets que SE SIRVEN AL CLIENTE (.next/static). No mira .next/server ni
// archivos *.map (no llegan al browser), ni el placeholder `/ROOT/node_modules`
// de Turbopack (interno del framework, inofensivo y no arreglable desde la app).
//
// Uso:  node scripts/check-build-leak.mjs   (después de `next build`)
// Ideal como paso de CI post-build.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

const STATIC_DIR = join(process.cwd(), '.next', 'static')

// Patrones sensibles: home del dev y prefijos de rutas absolutas de usuario.
const PATRONES = [homedir(), '/Users/', '/home/', 'C:\\Users\\'].filter(Boolean)

function walk(dir) {
    const out = []
    for (const name of readdirSync(dir)) {
        const full = join(dir, name)
        const st = statSync(full)
        if (st.isDirectory()) out.push(...walk(full))
        else if (name.endsWith('.js') || name.endsWith('.css')) out.push(full)
    }
    return out
}

let files
try {
    files = walk(STATIC_DIR)
} catch {
    console.error(`[check-build-leak] no existe ${STATIC_DIR}. Corré "next build" primero.`)
    process.exit(2)
}

const hits = []
for (const f of files) {
    const txt = readFileSync(f, 'utf8')
    for (const p of PATRONES) {
        if (txt.includes(p)) hits.push(`  ${f}  ⟵  "${p}"`)
    }
}

if (hits.length) {
    console.error('[check-build-leak] PATH ABSOLUTO FILTRADO en bundle cliente (.next/static):')
    for (const h of hits) console.error(h)
    process.exit(1)
}

console.log('[check-build-leak] OK: sin paths absolutos sensibles en .next/static')
