export default {
  async fetch(request, env) {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Range, Content-Length, ETag' }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { ...cors, Allow: 'GET, HEAD' } })
    const key = new URL(request.url).pathname.slice(1)
    if (!/^[-\w]+-[a-f0-9]{24}\.mp4$/.test(key)) return new Response(null, { status: 404, headers: cors })
    const range = request.headers.get('Range')
    if (range && !/^bytes=(\d+-\d*|-\d+)$/.test(range)) return new Response(null, { status: 416, headers: cors })
    let object
    try {
      object = request.method === 'HEAD' ? await env.MEDIA.head(key) : await env.MEDIA.get(key, { range: request.headers })
    } catch (error) {
      if (range && String(error.message).endsWith('(10039)')) return new Response(null, { status: 416, headers: cors })
      throw error
    }
    if (!object) return new Response(null, { status: 404, headers: cors })
    const headers = new Headers(cors)
    object.writeHttpMetadata(headers)
    headers.set('Content-Type', 'video/mp4')
    headers.set('Accept-Ranges', 'bytes')
    headers.set('ETag', object.httpEtag)
    headers.set('Cache-Control', 'public, max-age=86400')
    const partial = request.method === 'GET' && range && object.range && object.range.length < object.size
    headers.set('Content-Length', String(partial ? object.range.length : object.size))
    if (partial) headers.set('Content-Range', `bytes ${object.range.offset}-${object.range.offset + object.range.length - 1}/${object.size}`)
    return new Response(request.method === 'HEAD' ? null : object.body, { status: partial ? 206 : 200, headers })
  },
}
