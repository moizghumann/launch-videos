import { wrap } from './motion.js'

const NUMBER = /\d+(?:[,:]\d+)*(?:\.\d+)?/g
const UNIT = /^[KMB%×]/
const TIMED = /^[smhd]\b/ // As in 1m 20s.
const WORTH = { K: 1e3, M: 1e6, B: 1e9 }
const WIDTH = { ',': 0.5, ':': 0.5, '.': 0.5, M: 1.5, '%': 1.5 } // In digits, near enough. The rest are about as wide as one.
const wide = text => (text ? WIDTH[text] ?? 1 : 0)

// Each number in a text: what's in front of it, what's in each of its places, where it ends, how much it is, and of what.
// Ones are in place 0, tens in 1, tenths in -1. A comma or a point is halfway between two, and a unit comes last.
function read(text) {
  let end = 0
  return Array.from(text.matchAll(NUMBER), ({ 0: number, index }) => {
    const before = text.slice(end, index)
    const rest = text.slice(index + number.length)
    const unit = UNIT.exec(rest)?.[0] ?? ''
    const places = new Map()
    let place = number.split('.')[0].replace(/\D/g, '').length
    for (const char of number) places.set(/\d/.test(char) ? --place : place - 0.5, char)
    if (unit) places.set(-99, unit)
    end = index + number.length + unit.length
    return { before, places, end, worth: Number(number.replace(/[,:]/g, '')) * (WORTH[unit] ?? 1), timed: TIMED.exec(rest)?.[0] }
  })
}

// How one text becomes another: the parts that stay as they are, and each place that turns, with what was in it.
// `x` is how many digits further along a part was before, and `grown` how many the whole has gained. `up` is whether
// the number went up, and is left out if it's as much as it was. `live` are places that are still turning. Nothing if no number changed, or if it's about something else now.
export function plan(from, to, live = new Set()) {
  const was = read(from)
  const pieces = []
  let [old, now, done] = [0, 0, 0]
  const stay = text => {
    const last = pieces.at(-1)
    if (last && !last.key && last.x === old - now) last.text += text
    else if (text) pieces.push({ text, x: old - now })
  }
  for (const [i, { before, places, end, worth, timed }] of read(to).entries()) {
    if (was[i]?.before !== before || was[i].timed !== timed) break
    stay(before)
    const gone = was[i].places
    const up = worth === was[i].worth ? undefined : worth > was[i].worth
    const front = places => [...places].reduce((sum, [place, char]) => (place > 0 ? sum + wide(char) : sum), 0)
    const ones = old - now + front(gone) - front(places)
    for (const place of [...new Set([...gone.keys(), ...places.keys()])].sort((a, b) => b - a)) {
      const [text, last] = [places.get(place) ?? '', gone.get(place) ?? '']
      const key = i + ':' + place
      // A new place comes along with the ones, which are always there.
      if (text === last && !live.has(key)) stay(text)
      else pieces.push({ key, text, was: last, up, x: last ? old - now : ones })
      old += wide(last)
      now += wide(text)
    }
    done = end
  }
  if (!pieces.some(({ key }) => key)) return null
  stay(to.slice(done))
  return { pieces, grown: now - old }
}

// How far to turn to a digit the way the number went: up is more than 0. Just past it, it goes back instead.
export function turn(at, digit, up) {
  const way = up ? 1 : -1
  const far = wrap((digit - at) * way, 10)
  return (far > 9 ? far - 10 : far) * way
}

// The digits it goes past on the way, as they're stacked: over the new one going up, under it going down.
export function strip(digit, far) {
  const passed = Array.from({ length: Math.ceil(Math.abs(far)) }, (_, i) => wrap(digit - Math.sign(far) * (i + 1), 10))
  return (far > 0 ? passed.reverse() : passed).join('\n')
}

// ---- On the page

const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce), (forced-colors: active)')
const SHUT = '[hidden], [inert], [data-scene][data-view="gallery"] .films' // Nobody sees what's in these.
const TIME = 640
const LATER = 40 // Each place further right takes a bit longer, so a number settles from its largest digit down.
const EASE = 'cubic-bezier(.25, .75, .2, 1)'
const turning = new WeakMap() // For an element whose number turns, or is about to: the text it turns to, and its reels.

// Numbers rarely change alone. They set off once the frame with everything else in it is out, so that one isn't longer.
let waiting = []
function soon(start) {
  if (waiting.push(start) > 1) return
  requestAnimationFrame(() => setTimeout(() => {
    const starts = waiting
    waiting = []
    for (const start of starts) start()
  }))
}

// The digit a reel shows now, or how far it is between two, and how much of it has appeared.
function reached({ to, far, seen, move }) {
  const left = 1 - (move.effect.getComputedTiming().progress ?? 1)
  return [to - far * left, 1 - (1 - seen) * left]
}

function span(className, inside) {
  const element = document.createElement('span')
  if (className) element.className = className
  element.append(inside)
  return element
}

function rest(element, text) {
  if (element.childElementCount || element.textContent !== text) element.textContent = text
}

// Gives an element a text, and turns the numbers in it from what they were. One that changes again on the way goes on
// from where it is. `from` is the element that had the number before, if it was another, or null to move nothing.
// What's `beside` it makes way when it gets longer. Elements with more to the left than to the right of them say so
// with `--lean`: 0 grows to the right, 1 to the left.
export function roll(element, value, from = element, beside = []) {
  const now = String(value)
  const before = turning.get(from)
  const then = from?.textContent
  if (from === element && (before?.text ?? then) === now) return
  turning.delete(from)
  turning.delete(element)
  const next = !from || calm?.matches || element.closest(SHUT) ? null : plan(then, now, new Set(before?.reels?.keys()))
  if (!next) return rest(element, now)
  // Until it sets off it shows what the other did, turning or not.
  if (from !== element) element.replaceChildren(...from.childNodes)
  const state = { text: now, reels: before?.reels }
  turning.set(element, state)
  soon(() => { if (turning.get(element) === state) start(element, now, next, beside, state.reels) })
}

// The text is the new one from here on, for whatever reads the page. What turns is only there while it does.
function start(element, now, { pieces, grown }, beside, reels) {
  const state = { text: now, reels: new Map() }
  const moves = []
  let [last, longest] = [null, 0]
  const animate = (part, frames, duration) => {
    // A frame can come just before the start, so it holds there too.
    const move = part.animate(frames, { duration, easing: EASE, fill: 'both' })
    if (duration > longest) [last, longest] = [move, duration]
    return move
  }
  element.replaceChildren(...pieces.map(({ key, text, was, up, x }) => {
    const slides = x || grown
    if (!key && !slides) return text
    const face = key ? span('', text) : text
    const part = span('reel' + (key ? '' : ' reel--along') + (text ? '' : ' reel--gone'), face)
    if (slides) moves.push(() => animate(part, { transform: [`translateX(calc((${x} + ${grown} * var(--lean, 0)) * 1ch))`, 'none'] }, TIME))
    if (!key) return part
    if (!text) {
      face.dataset.was = was
      moves.push(() => animate(face, { transform: ['none', `translateY(${up ? -1 : 1}lh)`], opacity: [1, 0] }, TIME / 3))
      return part
    }
    const live = reels?.get(key)
    const way = up ?? !(live?.far < 0)
    const digit = /\d/.test(text)
    // A new place comes in from 0, as the ones in front of a number would be.
    const [at, seen] = live ? reached(live) : [Number(was), was ? 1 : 0]
    const far = digit ? turn(at, Number(text), way) : way ? 1 : -1
    face.dataset[far > 0 ? 'over' : 'under'] = digit ? strip(Number(text), far) : was
    const time = TIME + LATER * state.reels.size
    state.reels.set(key, null)
    moves.push(() => {
      const move = animate(face, { transform: [`translateY(${far}lh)`, 'none'], ...(seen < 1 && { opacity: [seen, 1] }) }, time)
      if (digit) state.reels.set(key, { to: Number(text), far, seen, move })
      else state.reels.delete(key)
    })
    return part
  }))
  for (const move of moves) move()
  if (grown) {
    for (const part of beside) part.animate({ transform: [`translateX(${grown}ch)`, 'none'] }, { duration: TIME, easing: EASE, composite: 'add', fill: 'backwards' })
  }
  turning.set(element, state)
  last.onfinish = () => {
    if (turning.get(element) !== state) return
    turning.delete(element)
    element.textContent = now
  }
}
