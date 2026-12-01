/* eslint-disable @next/next/no-img-element */
import type { ReactNode } from 'react'

interface RecesoScreenProps {
    titulo?: string | null
    mensaje?: string | null
    desde?: string | null
    hasta?: string | null
    logoUrl?: string | null
}

const TITULO_DEFAULT = 'Estamos de receso'
const MENSAJE_DEFAULT =
    'Por el momento no estamos atendiendo ni tomando turnos. Gracias por tu paciencia, ¡te esperamos a la vuelta!'

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/** YYYY-MM-DD -> Date (UTC mediodía, evita corrimientos de zona). */
function parseISO(s?: string | null): Date | null {
    const m = s ? ISO.exec(s) : null
    if (!m) return null
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))
}

function fmt(d: Date, opts: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat('es-AR', { ...opts, timeZone: 'UTC' }).format(d)
}

/** "Volvemos el lunes 4 de enero" (día siguiente al último día de receso). */
function textoVuelta(hasta?: string | null): string | null {
    const h = parseISO(hasta)
    if (!h) return null
    const vuelta = new Date(h.getTime() + 24 * 60 * 60 * 1000)
    return `Volvemos el ${fmt(vuelta, { weekday: 'long', day: 'numeric', month: 'long' })}`
}

function textoRango(desde?: string | null, hasta?: string | null): string | null {
    const d = parseISO(desde)
    const h = parseISO(hasta)
    if (!d || !h) return null
    const corto: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }
    return `Receso del ${fmt(d, corto)} al ${fmt(h, corto)}`
}

/** El logo del tenant es un tile navy opaco: usar isotipo blanco transparente sobre el fondo. */
function logoSinTile(url: string): string {
    return /\/icon\.png(\?|$)/.test(url) ? '/dentalva-isotipo-blanco.png' : url
}

export function RecesoScreen({ titulo, mensaje, desde, hasta, logoUrl }: RecesoScreenProps): ReactNode {
    const vuelta = textoVuelta(hasta)
    const rango = textoRango(desde, hasta)

    return (
        <main className="receso-root" role="main">
            <style>{`
                .receso-root {
                    position: relative;
                    min-height: 100vh;
                    min-height: 100dvh;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 24px 16px;
                    overflow: hidden;
                    color: #fff;
                    background: linear-gradient(160deg, #0b2447 0%, #113569 55%, #1b4a8c 100%);
                    font-family: 'Outfit', 'Inter', system-ui, sans-serif;
                }
                .receso-blob {
                    position: absolute;
                    border-radius: 9999px;
                    filter: blur(70px);
                    opacity: .35;
                    pointer-events: none;
                    animation: receso-float 14s ease-in-out infinite;
                }
                .receso-blob.a { width: 420px; height: 420px; background: #3b82f6; top: -120px; left: -100px; }
                .receso-blob.b { width: 360px; height: 360px; background: #60a5fa; bottom: -120px; right: -80px; animation-delay: -7s; }
                .receso-card {
                    position: relative;
                    z-index: 1;
                    width: 100%;
                    max-width: 560px;
                    text-align: center;
                    padding: 40px 28px;
                    border-radius: 28px;
                    background: rgba(255,255,255,.07);
                    border: 1px solid rgba(255,255,255,.18);
                    backdrop-filter: blur(14px);
                    -webkit-backdrop-filter: blur(14px);
                    box-shadow: 0 30px 80px -20px rgba(0,0,0,.45);
                    animation: receso-in .9s cubic-bezier(.2,.7,.2,1) both;
                }
                .receso-logo {
                    display: block;
                    margin: 0 auto 28px;
                    max-height: 84px;
                    max-width: 220px;
                    width: auto;
                    object-fit: contain;
                }
                .receso-pill {
                    display: inline-block;
                    padding: 6px 14px;
                    margin-bottom: 18px;
                    border-radius: 9999px;
                    font-size: 13px;
                    letter-spacing: .04em;
                    background: rgba(255,255,255,.12);
                    border: 1px solid rgba(255,255,255,.2);
                }
                .receso-title { font-size: clamp(30px, 6vw, 44px); line-height: 1.1; font-weight: 700; margin: 0 0 16px; }
                .receso-msg { font-size: clamp(16px, 2.4vw, 18px); line-height: 1.6; color: rgba(255,255,255,.82); margin: 0; white-space: pre-line; }
                .receso-vuelta {
                    margin-top: 28px;
                    padding-top: 22px;
                    border-top: 1px solid rgba(255,255,255,.18);
                    font-size: clamp(18px, 3vw, 22px);
                    font-weight: 600;
                    text-transform: none;
                }
                .receso-vuelta::first-letter { text-transform: uppercase; }
                @keyframes receso-in { from { opacity: 0; transform: translateY(18px) scale(.98); } to { opacity: 1; transform: none; } }
                @keyframes receso-float { 0%,100% { transform: translate(0,0); } 50% { transform: translate(40px,30px); } }
                @media (prefers-reduced-motion: reduce) {
                    .receso-blob, .receso-card { animation: none !important; }
                }
            `}</style>

            <div className="receso-blob a" aria-hidden="true" />
            <div className="receso-blob b" aria-hidden="true" />

            <section className="receso-card">
                {logoUrl ? <img src={logoSinTile(logoUrl)} alt="" className="receso-logo" /> : null}
                {rango ? <span className="receso-pill">{rango}</span> : null}
                <h1 className="receso-title">{titulo?.trim() || TITULO_DEFAULT}</h1>
                <p className="receso-msg">{mensaje?.trim() || MENSAJE_DEFAULT}</p>
                {vuelta ? <p className="receso-vuelta">{vuelta}</p> : null}
            </section>
        </main>
    )
}
