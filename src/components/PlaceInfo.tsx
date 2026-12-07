import { useEffect, useRef, useState } from 'react'
import { loadPlaceInfo } from '../services/wikidata'

export function PlaceInfo({ id, hasDescription, hasWebsite }: { id: string; hasDescription: boolean; hasWebsite: boolean }) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof loadPlaceInfo>>>()
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  async function load() {
    if (loading) return
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setFailed(false)
    try {
      setInfo(await loadPlaceInfo(id, controller.signal))
    } catch {
      if (!controller.signal.aborted) setFailed(true)
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  return (
    <div>
      {!info && <button className="text-button" type="button" disabled={loading} onClick={() => void load()}>
        {loading ? 'Loading place information…' : failed ? 'Retry place information' : 'Find more information'}
      </button>}
      {failed && <p role="status">More information is temporarily unavailable.</p>}
      {info?.description && !hasDescription && <p>{info.description}</p>}
      {info?.website && !hasWebsite && <p><a href={info.website} target="_blank" rel="noreferrer">Official website</a></p>}
      {info?.wikipedia && <p><a href={info.wikipedia} target="_blank" rel="noreferrer">Read on Wikipedia</a></p>}
      <p><a href={'https://www.wikidata.org/wiki/' + id} target="_blank" rel="noreferrer">Wikidata record</a></p>
    </div>
  )
}
