import assert from 'node:assert/strict'
import test from 'node:test'
import { loadPlaceInfo } from '../src/services/wikidata.ts'

test('enrichment is scoped to the supplied ID and uses safe official links', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url) => {
    const query = new URL(url)
    assert.equal(query.hostname, 'www.wikidata.org')
    assert.equal(query.searchParams.get('ids'), 'Q123')
    return Response.json({ entities: {
      Q999: { descriptions: { en: { value: 'Wrong place' } } },
      Q123: {
        descriptions: { en: { value: 'Museum in Utah' } },
        sitelinks: { enwiki: { title: 'Museum & Gardens' } },
        claims: { P856: [
          { mainsnak: { datavalue: { value: 'javascript:alert(1)' } } },
          { mainsnak: { datavalue: { value: 'https://museum.example/' } } },
        ] },
      },
    } })
  })
  await assert.rejects(loadPlaceInfo('search by name'), /Invalid Wikidata identifier/)
  assert.equal(fetch.mock.callCount(), 0)
  assert.deepEqual(await loadPlaceInfo('Q123'), {
    description: 'Museum in Utah',
    wikipedia: 'https://en.wikipedia.org/wiki/Museum_%26_Gardens',
    website: 'https://museum.example/',
  })
})
