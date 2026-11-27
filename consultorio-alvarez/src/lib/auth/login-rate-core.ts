// ============================================================
// Rate-limit / lockout del login — lógica pura (sin IO, testeable).
// Arregla el finding #5 de la auditoría 2026-11-25: loginAction era un wrapper
// fino de Supabase Auth sin ningún freno a nivel app (0 throttle, 0 lockout),
// habilitando password spraying online. El conteo real vive en la tabla
// login_intentos (migración 054) y se consulta desde la server action.
// ============================================================

/** Fallos por email (normalizado) dentro de la ventana antes de bloquear. */
export const LOGIN_MAX_FALLOS_EMAIL = 5
/** Fallos por IP dentro de la ventana antes de bloquear (más laxo que por email). */
export const LOGIN_MAX_FALLOS_IP = 20
/** Ventana deslizante del contador. */
export const LOGIN_VENTANA_MS = 15 * 60 * 1000 // 15 minutos

/** Normaliza el email para que el contador sea estable (no distingue mayúsculas/espacios). */
export function normalizarEmail(email: string): string {
    return (email || '').trim().toLowerCase()
}

/** true cuando los fallos acumulados en la ventana alcanzan o superan el máximo. */
export function superaUmbralLogin(fallosEnVentana: number, max: number): boolean {
    return fallosEnVentana >= max
}
