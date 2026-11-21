import { describe, test, expect } from 'vitest'
import { parseAtribucion, fuenteDeLead } from './atribucion'

describe('parseAtribucion', () => {
    test('parseAtribucion extrae gclid y utm', () => {
        const a = parseAtribucion('?gclid=abc123&utm_source=google&utm_campaign=implantes&keyword=precio+implante')
        expect(a.gclid).toBe('abc123')
        expect(a.utmSource).toBe('google')
        expect(a.utmCampaign).toBe('implantes')
        expect(a.keyword).toBe('precio implante')
    })
    test('parseAtribucion sin params devuelve todo null', () => {
        expect(parseAtribucion('')).toEqual({ gclid:null,gbraid:null,wbraid:null,utmSource:null,utmMedium:null,utmCampaign:null,utmTerm:null,utmContent:null,keyword:null })
    })
})

describe('fuenteDeLead', () => {
    test('fuenteDeLead web_ads con gclid', () => {
        expect(fuenteDeLead(parseAtribucion('?gclid=x'))).toBe('web_ads')
    })
    test('fuenteDeLead directo sin señales', () => {
        expect(fuenteDeLead(parseAtribucion(''))).toBe('directo')
    })
})
