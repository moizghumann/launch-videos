const isPicture = response => response.headers.get('content-type')?.startsWith('image/')

// While a new version goes out, a picture that isn't everywhere yet can be answered with the page instead, and the
// browser keeps that answer for as long as it would the picture. So an answer that isn't one is asked for again, past the saved copy.
export async function pictureAt(address, options = {}, ask = fetch) {
  let response = await ask(address, options)
  if (response.ok && !isPicture(response)) response = await ask(address, { ...options, cache: 'reload' })
  if (!response.ok || !isPicture(response)) throw new Error(response.status)
  return response
}
