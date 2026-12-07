import { safeWebsite } from '../domain/place-fields.ts'
import { requestJson } from './request-json.ts'

interface Entity {
  descriptions?: { en?: { value?: string } }
  sitelinks?: { enwiki?: { title?: string } }
  claims?: { P856?: Array<{ rank?: string; mainsnak?: { datavalue?: { value?: unknown } } }> }
}

export async function loadPlaceInfo(id: string, signal?: AbortSignal) {
  if (!/^Q[1-9]\d*$/.test(id)) throw new Error('Invalid Wikidata identifier.')
  const params = new URLSearchParams({
    action: 'wbgetentities', ids: id, props: 'descriptions|claims|sitelinks',
    languages: 'en', sitefilter: 'enwiki', origin: '*', format: 'json',
  })
  const payload = await requestJson('https://www.wikidata.org/w/api.php?' + params,
    { signal }, 'Place information', 6_000, (response) => {
      if (!response.ok) throw new Error('More information is temporarily unavailable.')
    }) as { entities?: Record<string, Entity> } | null
  const entity = payload?.entities?.[id]
  const description = entity?.descriptions?.en?.value
  const title = entity?.sitelinks?.enwiki?.title
  const claims = entity?.claims?.P856
  const website = Array.isArray(claims) ? claims.find((claim) => claim?.rank !== 'deprecated' &&
    safeWebsite(claim?.mainsnak?.datavalue?.value)) : undefined
  return {
    description: typeof description === 'string' ? description.trim() : undefined,
    wikipedia: typeof title === 'string' && title.trim() ? 'https://en.wikipedia.org/wiki/' + encodeURIComponent(title.replaceAll(' ', '_')) : undefined,
    website: safeWebsite(website?.mainsnak?.datavalue?.value),
  }
}
