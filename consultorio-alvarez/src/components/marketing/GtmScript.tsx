'use client'

import Script from 'next/script'
import { useNonce } from '@/components/providers/NonceProvider'

/**
 * Consent Mode v2 + GTM en UN solo script inline: primero el
 * `consent default` (todo denied), después, en la misma ejecución,
 * se inyecta el loader de GTM. Así el orden está garantizado.
 * Si ya hay consent guardado (cookie da_consent), se aplica un
 * `consent update` inmediato, antes de cargar GTM.
 */
export function GtmScript({ gtmContainerId }: { gtmContainerId?: string | null }) {
    const nonce = useNonce()
    if (!gtmContainerId || !/^GTM-[A-Z0-9]+$/.test(gtmContainerId)) return null

    const code = `
window.dataLayer=window.dataLayer||[];
function gtag(){dataLayer.push(arguments);}
window.gtag=gtag;
gtag('consent','default',{ad_storage:'denied',analytics_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',wait_for_update:500});
try{
var m=document.cookie.match(/(?:^|; )da_consent=([^;]*)/);
if(m){var c=JSON.parse(decodeURIComponent(m[1]));
gtag('consent','update',{analytics_storage:c.analytics===true?'granted':'denied',ad_storage:c.ads===true?'granted':'denied',ad_user_data:c.ads===true?'granted':'denied',ad_personalization:c.ads===true?'granted':'denied'});}
}catch(e){}
(function(w,d,s,l,i){w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});
var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;
j.src='https://www.googletagmanager.com/gtm.js?id='+i;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer',${JSON.stringify(gtmContainerId)});
`
    return (
        <Script id="gtm-consent-loader" strategy="afterInteractive" nonce={nonce ?? undefined}>
            {code}
        </Script>
    )
}
