/** Give the request and its response body the same deadline. */
export async function requestJson(
  url: string,
  options: RequestInit,
  operation: string,
  timeoutMs: number,
  checkResponse: (response: Response) => void,
): Promise<unknown> {
  const parent = options.signal
  const controller = new AbortController()
  const cancel = () => controller.abort(parent?.reason)
  if (parent?.aborted) cancel()
  else parent?.addEventListener('abort', cancel, { once: true })
  const started = Date.now()
  const timeout = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), timeoutMs)
  let status: number | undefined
  let phase = 'connection'
  let outcome = 'failed'
  try {
    controller.signal.throwIfAborted()
    const response = await fetch(url, { ...options, signal: controller.signal })
    status = response.status
    phase = 'response'
    checkResponse(response)
    phase = 'body'
    const data: unknown = await response.json()
    controller.signal.throwIfAborted()
    outcome = 'success'
    return data
  } catch (error) {
    if (parent?.aborted) {
      outcome = 'cancelled'
      throw parent.reason
    }
    if (controller.signal.aborted) {
      outcome = 'timeout'
      throw new Error(operation + ' took too long. Please retry.', { cause: error })
    }
    if (phase === 'response') throw error
    throw new Error(operation + (phase === 'body'
      ? ' returned unreadable data. Please retry.'
      : ' could not connect. Check your connection and retry.'), { cause: error })
  } finally {
    parent?.removeEventListener('abort', cancel)
    clearTimeout(timeout)
    console.debug('[near-me search]', operation, { outcome, status, elapsedMs: Date.now() - started })
  }
}
