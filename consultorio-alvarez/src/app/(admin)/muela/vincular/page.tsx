import { ERROR_SIN_TENANT, requireAdmin } from '@/lib/auth/actor'
import { formatearCodigo, normalizarCodigo } from '@/lib/muela/tv-core'
import { VincularPantallaForm } from '@/components/muela/VincularPantallaForm'

export const dynamic = 'force-dynamic'

// /muela/vincular?c=<código> — la abre el celular de un administrador al escanear el QR de la tele (modo TV).
// Exige sesión (el layout de (admin) la pide). Solo un administrador del consultorio puede vincular, y siempre al
// consultorio de su sesión. Diseño: docs/superpowers/specs/2026-12-10-muela-modo-tv-design.md
export default async function VincularPantallaPage(props: { searchParams?: Promise<{ c?: string | string[] }> }) {
    const sp = await props.searchParams
    const crudo = Array.isArray(sp?.c) ? sp?.c[0] : sp?.c
    const codigo = normalizarCodigo(crudo ?? '')
    const guard = await requireAdmin()

    return (
        <div className="mx-auto max-w-md space-y-5 py-6">
            <h1 className="text-2xl font-bold text-foreground">Vincular pantalla</h1>
            {!guard.ok ? (
                <Aviso>{guard.error === ERROR_SIN_TENANT ? 'Entrá al consultorio para vincular una pantalla.' : 'Solo un administrador del consultorio puede vincular una pantalla.'}</Aviso>
            ) : !codigo ? (
                <Aviso>Ese código no es válido. Escaneá de nuevo el QR que muestra la tele, o escribí el código en Configuración → Muela.</Aviso>
            ) : (
                <div className="glass space-y-5 rounded-2xl p-5">
                    <div className="text-center">
                        <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">Código de la tele</p>
                        <p className="mt-1 text-4xl font-bold tracking-[0.2em] text-foreground">{formatearCodigo(codigo)}</p>
                    </div>
                    <p className="rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-foreground">
                        Solo vinculá pantallas que tengas frente a vos. Confirmá que el código coincide con el de la tele.
                    </p>
                    <VincularPantallaForm codigo={codigo} />
                </div>
            )}
        </div>
    )
}

function Aviso({ children }: { children: React.ReactNode }) {
    return <p className="glass rounded-2xl p-5 text-sm text-foreground" role="alert">{children}</p>
}
