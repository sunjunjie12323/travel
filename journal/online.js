// Pages retains a single storage origin even if the API tunnel reconnects.
const hosted = location.origin === 'https://sunjunjie12323.github.io' &&
  location.pathname.startsWith('/travel/')
const unavailable = '在线书屋暂时未连接。你仍可使用相册、地图和本机手账，稍后再试。'
let origin = '', expires = 0, pending

export function servicePath(path) {
  return origin + path
}

async function resolveService() {
  const signal = AbortSignal.timeout(12000)
  const options = { cache: 'no-store', credentials: 'omit', redirect: 'error', signal }
  const file = new URL('service.json', document.baseURI)
  file.searchParams.set('v', Math.floor(Date.now() / 60000))
  const response = await fetch(file, options)
  if (!response.ok) throw Error(unavailable)
  const endpoint = (await response.json()).origin
  if (typeof endpoint !== 'string' || !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(endpoint))
    throw Error(unavailable)
  const ready = await fetch(endpoint + '/ready', options)
  if (!ready.ok || (await ready.json()).site !== 'sulvji-pages-v1') throw Error(unavailable)
  origin = endpoint
  expires = Date.now() + 180000
}

export async function send(url, options) {
  if (!hosted || !url.startsWith('/api/')) return fetch(url, options)
  try {
    if (Date.now() >= expires) {
      pending ||= resolveService().finally(() => { pending = null })
      await pending
    }
    return await fetch(servicePath(url), {
      ...options,
      redirect: 'error',
      credentials: url.startsWith('/api/sync/') ? 'include' : 'omit',
    })
  } catch (error) {
    expires = 0
    if (options.signal.aborted) throw error
    // Do not automatically repeat uploads, purchases or model calls.
    throw Error(unavailable)
  }
}
