'use client'

import { useEffect } from 'react'
import {
    fuenteDeLead,
    mergeAtribucion,
    parseAtribucion,
    type Atribucion,
} from '@/lib/marketing/atribucion'

const COOKIE = 'da_attrib'
const DIAS = 90

function leerCookie(): Atribucion | null {
    try {
        const par = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIE}=`))
        if (!par) return null
        return JSON.parse(decodeURIComponent(par.slice(COOKIE.length + 1))) as Atribucion
    } catch {
        return null
    }
}

function escribirCookie(a: Atribucion): void {
    try {
        const valor = encodeURIComponent(JSON.stringify(a))
        document.cookie = `${COOKIE}=${valor}; max-age=${DIAS * 24 * 60 * 60}; path=/; SameSite=Lax`
    } catch {
        // cookies bloqueadas: se ignora
    }
}

export function CapturaAtribucion() {
    useEffect(() => {
        try {
            const nueva = parseAtribucion(window.location.search)
            if (fuenteDeLead(nueva) === 'directo') return
            escribirCookie(mergeAtribucion(leerCookie(), nueva))
        } catch {
            // nunca romper el render público
        }
    }, [])
    return null
}
