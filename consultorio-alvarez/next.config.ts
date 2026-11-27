import type { NextConfig } from "next";

// DT-007: headers de seguridad para todas las rutas (incluye / y /login).
// La Content-Security-Policy ya NO vive acá: se emite por request desde
// src/proxy.ts (CSP con nonce + strict-dynamic en prod, finding #8). Setearla
// también acá mandaría DOS headers CSP y el navegador aplicaría la intersección,
// rompiendo el nonce. Permissions-Policy deja camera/microphone en self.
const securityHeaders = [
  // Sin X-Frame-Options: no admite allowlist de orígenes (ALLOW-FROM está
  // obsoleto) y en DENY bloquearía el framing aunque la CSP lo permita. El
  // control de encuadre queda 100% en frame-ancestors (arriba).
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(self), microphone=(self), geolocation=(), payment=(self), usb=(), bluetooth=(), serial=(), magnetometer=(), gyroscope=(), accelerometer=()',
  },
]

const nextConfig: NextConfig = {
  /* config options here */
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ]
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
      allowedOrigins: [
        "dentalia.com.ar",
        "www.dentalia.com.ar",
        "*.dentalia.com.ar",
        "dentalva.ar",
        "www.dentalva.ar",
        "*.dentalva.ar",
        "*.vercel.app",
        "localhost:3000",
        "127.0.0.1:3000",
        "192.168.1.14:3000",
        "192.168.1.14",
        "192.168.1.4:3000",
        "192.168.1.4",
        "*.local:3000",
        "*.local"
      ]
    }
  }
};

export default nextConfig;
