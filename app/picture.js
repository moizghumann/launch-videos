// A film's card, 640 or 960 pixels wide. Browsers keep cards for a week, so a picture that can change
// carries a mark of what's in it, and a changed one is asked for anew.
export const cardAt = (id, size, mark) => `/pictures/${size}/${id}.webp${mark ? '?' + mark : ''}`

const isPicture = response => response.headers.get('content-type')?.startsWith('image/')

// While a new version goes out, a picture that isn't everywhere yet can be answered with the page instead, and the
// browser keeps that answer for as long as it would the picture. So an answer that isn't one is asked for again, past the saved copy.
export async function pictureAt(address, options = {}, ask = fetch) {
  let response = await ask(address, options)
  if (response.ok && !isPicture(response)) response = await ask(address, { ...options, cache: 'reload' })
  if (!response.ok || !isPicture(response)) throw new Error(response.status)
  return response
}
