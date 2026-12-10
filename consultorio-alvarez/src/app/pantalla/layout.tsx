import type { Metadata } from 'next'

// Pantalla espejo de Muela (TV del consultorio): sin sidebar ni chrome del panel, y fuera de los buscadores.
export const metadata: Metadata = {
    title: 'Muela · Pantalla',
    robots: { index: false, follow: false },
}

export default function PantallaLayout({ children }: { children: React.ReactNode }) {
    return <div className="fixed inset-0 overflow-hidden bg-[#070d1a] text-white">{children}</div>
}
