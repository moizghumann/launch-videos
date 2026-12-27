import { blur, grid, large, sheet } from './film.js'
import { pictureAt } from './picture.js'
import { clamp } from './motion.js'

// Draws every card and caption of a frame in a single call.
// Three layers of picture: a sheet with every film, which is always there, a sharp card for the films
// in front of you, and one large picture for the film up close.
const FLOATS = 20 // For each thing drawn.
const MOST = 400 // Things in one frame.
const FADE = 200 // A sharper picture's fade in, in ms.
const STRIP = 20 // The caption's height.
const BOLT = new Path2D('M5.7.9 1.3 7.9h3.2l-.6 5.2 4.4-7H5.1z') // As in app/app.css, nine wide.
const STEP = 8 // From one bolt to the next.
const WIDE = 16 / 9
const LARGE = 3 // Large pictures kept.
const TOUCH = matchMedia('(pointer: coarse)').matches
export const STEPS = [2, 1.5, 1.25, 1] // Device pixels per pixel, for slower and slower machines.
const REMEMBER = 3 * 864e5

const vertex = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=1) in vec4 card;
layout(location=2) in vec4 window;
layout(location=3) in vec4 shape;
layout(location=4) in vec4 look;
layout(location=5) in vec4 from;
uniform vec2 view;
out vec2 spot;
flat out vec4 vCard, vWindow, vLook, vFrom;
flat out float vSheet;
void main() {
  vec2 side = corner * 2.0 - 1.0;
  // Room around a card for its shadow.
  spot = side * (card.zw * 0.5 + (from.x < 0.0 ? 0.0 : 1.0 + look.z * 100.0));
  vec2 at = card.xy - view * 0.5 + spot - shape.xy * side.yx * side.yx;
  at /= sqrt(1.0 + shape.z * dot(at, at));
  gl_Position = vec4(at / view * vec2(2.0, -2.0), 0.0, 1.0);
  vCard = card; vWindow = window; vLook = look; vFrom = from; vSheet = shape.w;
}`

const fragment = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2D blurs, tiles, words, large0, large1, large2;
uniform sampler2DArray cards;
uniform vec4 grid;      // Columns, rows, and a tile's size.
uniform float fine;     // 1 when cards are drawn much smaller than they are.
uniform vec2 largeCover[3];
uniform vec3 page, ink;
uniform float strips;   // Rows of captions.
in vec2 spot;
flat in vec4 vCard, vWindow, vLook, vFrom;
flat in float vSheet;   // 0 while only the blurred sheet is here, 1 once the real one is.
out vec4 color;

float outline(vec2 at, vec2 size, float radius) {
  vec2 d = abs(at) - size * 0.5 + radius;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius;
}

vec2 place(vec2 at, vec2 edge) {
  vec2 cell = vec2(mod(vFrom.x, grid.x), floor(vFrom.x / grid.x));
  return (cell + clamp(at + 0.5, edge, 1.0 - edge)) / grid.xy;
}

void main() {
  float alpha = vLook.x, lift = vLook.z;
  if (vFrom.x < 0.0) {
    vec2 at = spot / vCard.zw + 0.5;
    vec4 seen = texture(words, vec2(at.x, (at.y + vFrom.y) / strips));
    if (vFrom.w > 0.0) seen = mix(seen, texture(words, vec2(at.x, (at.y + vFrom.z) / strips)), vFrom.w);
    color = seen * alpha;
    return;
  }
  float edge = outline(spot, vCard.zw, min(4.0, min(vCard.z, vCard.w) * 0.5));
  float pixel = max(fwidth(edge), 0.0001);
  float inside = clamp(0.5 - edge / pixel, 0.0, 1.0);

  // The card is a window onto the film's own frame, which may be a different shape.
  vec2 at = spot / vCard.zw * vWindow.xy;
  vec2 own = at / vWindow.zw + 0.5;
  vec2 dx = dFdx(own) * 0.25, dy = dFdy(own) * 0.25;
  vec2 soft = max(fwidth(at), vec2(0.0001));

  vec3 seen = textureLod(blurs, place(at, vec2(0.03, 0.055)), 0.0).rgb;
  if (vSheet > 0.0) seen = mix(seen, textureLod(tiles, place(at, 0.5 / grid.zw), 0.0).rgb, vSheet);
  if (vLook.w > 0.0 && max(abs(own.x - 0.5), abs(own.y - 0.5)) <= 0.5) {
    vec3 sharp;
    if (fine > 0.5) sharp = 0.25 * (textureLod(cards, vec3(own + dx + dy, vFrom.y), 0.0).rgb + textureLod(cards, vec3(own + dx - dy, vFrom.y), 0.0).rgb
      + textureLod(cards, vec3(own - dx + dy, vFrom.y), 0.0).rgb + textureLod(cards, vec3(own - dx - dy, vFrom.y), 0.0).rgb);
    else sharp = textureLod(cards, vec3(own, vFrom.y), 0.0).rgb;
    seen = mix(seen, sharp, vLook.w);
  }
  if (vFrom.w > 0.0) {
    vec3 best = vFrom.z < 0.5 ? textureLod(large0, at * largeCover[0] + 0.5, 0.0).rgb
      : vFrom.z < 1.5 ? textureLod(large1, at * largeCover[1] + 0.5, 0.0).rgb : textureLod(large2, at * largeCover[2] + 0.5, 0.0).rgb;
    seen = mix(seen, best, vFrom.w);
  }
  if (vWindow.x > 1.0 || vWindow.y > 1.0) {
    vec2 within = clamp((0.5 - abs(at)) / soft + 0.5, 0.0, 1.0);
    seen = mix(vec3(0.047, 0.043, 0.039), seen, within.x * within.y);
  }
  seen = mix(seen, ink, 0.09 * inside * smoothstep(-1.0 - pixel, -1.0 + pixel, edge));
  seen = mix(page, seen, vLook.y);

  float shade = 0.0;
  if (lift > 0.0) {
    float fall = max(outline(spot - vec2(0.0, 22.0 * lift), vCard.zw - 24.0, 4.0), 0.0) / (54.0 * lift + 1.0);
    shade = 0.6 * lift * exp(-3.0 * fall * fall);
  }
  color = vec4(seen * inside, inside + shade * (1.0 - inside)) * alpha;
}`

const rgb = value => (value.trim().match(/[\da-f]{2}/gi) ?? ['11', '10', '0f']).map(part => parseInt(part, 16) / 255)

// How much of a picture shows when it has to cover a frame of another shape.
const cover = (own, frame) => (own > frame ? [frame / own, 1] : [1, own / frame])
const contain = (own, frame) => (own > frame ? [1, own / frame] : [frame / own, 1])

const bitmapAt = async (address, options) => createImageBitmap(await (await pictureAt(address, options)).blob(), { premultiplyAlpha: 'none' })

// Start on the setting that suited this machine last time.
function remembered() {
  try {
    const [step, when, done] = JSON.parse(localStorage.getItem('films:pace'))
    if (Date.now() - when < REMEMBER) return { pace: clamp(step, 0, STEPS.length - 1), paced: Boolean(done) }
  } catch {}
  return { pace: 0, paced: false }
}

export class Scene {
  width = 0
  height = 0
  scale = 1
  lens = 0
  hurried = false // Things move, so there's little time for new pictures.
  skims = false // Too fast to look at any card.
  lost = false
  frame = 0
  now = 0
  count = 0
  bent = false
  data = new Float32Array(MOST * FLOATS)
  films = []
  blurred = false
  bands = [] // When each band of the sheet arrived.

  cards = new Map() // Film to its sharp card.
  layers = [] // Which film is on each layer.
  loading = 0
  arrived = []
  close = [] // The large pictures.

  strips = new Map() // Film and part to a row of the captions.
  rows = [] // What is on each row.
  captionSize = 320
  cardWidth = 320 // A card's width on the open wall, which decides how large the sharp cards are.

  constructor(canvas, films, changed) {
    this.canvas = canvas
    this.films = films
    Object.assign(this, remembered())
    this.changed = changed
    this.gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true })
    if (!this.gl) throw new Error('No WebGL 2')
    const style = getComputedStyle(document.documentElement)
    this.page = rgb(style.getPropertyValue('--page'))
    this.ink = rgb(style.getPropertyValue('--ink'))
    this.badge = style.getPropertyValue('--accent-deep').trim()
    this.accent = style.getPropertyValue('--accent').trim()
    this.font = getComputedStyle(document.body).fontFamily
    // Kept in ordinary memory: these are small, and copying them back from the graphics chip is slow.
    this.pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    document.documentElement.toggleAttribute('data-light', this.pace > 0)
    this.setUp()
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      this.lost = true
      // If the graphics chip never comes back, use the plain grid.
      setTimeout(() => this.lost && this.fail(), 4000)
    })
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false
      this.cards.clear()
      this.arrived = []
      this.close = []
      this.setUp()
      this.changed()
    })
  }

  fail() {
    try { sessionStorage.setItem('films:plain', '1') } catch {}
    location.reload()
  }

  setUp() {
    const { gl } = this
    // Compiled in the background where that's possible, and only checked before the first frame.
    this.parallel = gl.getExtension('KHR_parallel_shader_compile')
    this.program = gl.createProgram()
    this.shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(this.program, shader)
      return shader
    })
    gl.linkProgram(this.program)
    this.at = null

    // A plain square, and a finer one for when the lens or a flight bends the cards.
    const [across, down] = [12, 8]
    const points = [0, 0, 1, 0, 0, 1, 1, 1]
    for (let y = 0; y <= down; y++) for (let x = 0; x <= across; x++) points.push(x / across, y / down)
    const order = [0, 1, 2, 2, 1, 3]
    for (let y = 0; y < down; y++) {
      for (let x = 0; x < across; x++) {
        const i = 4 + y * (across + 1) + x
        order.push(i, i + 1, i + across + 1, i + across + 1, i + 1, i + across + 2)
      }
    }
    this.fineMesh = order.length - 6
    gl.bindVertexArray(gl.createVertexArray())
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(order), gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW)
    for (let i = 0; i < FLOATS / 4; i++) {
      gl.enableVertexAttribArray(i + 1)
      gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, FLOATS * 4, i * 16)
      gl.vertexAttribDivisor(i + 1, 1)
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(0, 0, 0, 0)

    const blank = new Uint8Array([33, 31, 29, 255])
    for (const unit of [0, 3, 4, 5, 6]) {
      this.bind(unit, gl.createTexture())
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, blank)
    }
    this.bind(1, gl.createTexture())
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, grid.columns * grid.w, grid.rows * grid.h)
    this.blurred = false
    this.bands = sheet.map(() => 0)
    this.pool = null
    this.words = null
    if (this.width) {
      this.makePool()
      this.makeWords()
    }
    this.bring(blur, bitmap => {
      gl.activeTexture(gl.TEXTURE0)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
      this.blurred = true
    })
    sheet.forEach((address, band) => this.bring(address, bitmap => this.arrived.push({ band, bitmap })))
  }

  // Asked once, before the first frame: asking earlier would wait for the compiler.
  ready() {
    const { gl, program } = this
    if (this.at) return true
    if (this.parallel && !gl.getProgramParameter(program, this.parallel.COMPLETION_STATUS_KHR)) return false
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) {
        console.warn('The wall can’t be drawn here.', gl.getProgramInfoLog(program), ...this.shaders.map(shader => gl.getShaderInfoLog(shader)))
        this.fail()
      }
      return false
    }
    gl.useProgram(program)
    this.at = Object.fromEntries(['view', 'grid', 'fine', 'page', 'ink', 'strips', 'largeCover'].map(name => [name, gl.getUniformLocation(program, name)]))
    for (const [unit, name] of ['blurs', 'tiles', 'cards', 'words', 'large0', 'large1', 'large2'].entries()) gl.uniform1i(gl.getUniformLocation(program, name), unit)
    gl.uniform4f(this.at.grid, grid.columns, grid.rows, grid.w, grid.h)
    gl.uniform3fv(this.at.page, this.page)
    gl.uniform3fv(this.at.ink, this.ink)
    return true
  }

  // Each kind of picture has a place of its own, so nothing is swapped while drawing.
  bind(unit, texture, kind = this.gl.TEXTURE_2D) {
    const { gl } = this
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(kind, texture)
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(kind, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return texture
  }

  // One of the small pictures. Without them there are still the cards.
  async bring(address, use, again = 2) {
    const { program } = this
    try {
      // Behind the cards in front of you, which are fetched at the usual priority.
      const bitmap = await bitmapAt(address, { priority: 'low' })
      if (this.lost || program !== this.program) return
      use(bitmap)
      this.changed()
    } catch {
      if (again) setTimeout(() => program === this.program && this.bring(address, use, again - 1), 3000)
    }
  }

  // Whether there's anything of the films to show.
  get lit() { return this.blurred || this.bands.some(Boolean) }

  resize(width, height) {
    const scale = Math.min(window.devicePixelRatio || 1, STEPS[this.pace])
    const [w, h] = [Math.round(width * scale), Math.round(height * scale)]
    if (width === this.width && height === this.height && w === this.canvas.width && h === this.canvas.height) return false
    const other = scale !== this.scale
    Object.assign(this, { width, height, scale })
    this.canvas.width = w
    this.canvas.height = h
    this.makePool()
    if (other || !this.words) this.makeWords()
    return true
  }

  // Draw more or fewer pixels. `done` if there's no point in trying again soon.
  setPace(step, done) {
    this.pace = step
    document.documentElement.toggleAttribute('data-light', this.pace > 0)
    try { localStorage.setItem('films:pace', JSON.stringify([step, Date.now(), done])) } catch {}
    return this.resize(this.width, this.height)
  }

  // The most pixels to draw for each of the page's.
  get most() { return STEPS[this.pace] }

  // ---- The sharp cards

  // One block of memory for all of them, so that showing another film never makes or drops anything.
  makePool() {
    const size = this.cardWidth * this.scale > 700 ? 'm' : 's'
    const [w, h] = size === 'm' ? [960, 540] : [640, 360]
    if (this.pool?.size === size) return
    const { gl } = this
    if (this.pool) gl.deleteTexture(this.pool.texture)
    const layers = size === 'm' ? 40 : TOUCH ? 26 : 72
    this.pool = { size, w, h, layers, texture: this.bind(2, gl.createTexture(), gl.TEXTURE_2D_ARRAY) }
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, w, h, layers)
    this.layers = Array(layers).fill(null)
    this.cards.clear()
    this.arrived = this.arrived.filter(({ card }) => !card)
  }

  want(film, near = 0) {
    let card = this.cards.get(film)
    if (!card) this.cards.set(film, (card = { film, state: 'waiting', layer: -1, since: 0, used: 0, near: 0 }))
    card.used = this.frame
    card.near = near
    return card
  }

  // Nearest first, and only what's still in sight.
  fetchMore() {
    if (this.loading >= 6) return
    const waiting = []
    for (const card of this.cards.values()) {
      if (card.state !== 'waiting') continue
      if (card.used < this.frame - 2) this.cards.delete(card.film)
      else waiting.push(card)
    }
    waiting.sort((a, b) => a.near - b.near)
    for (const card of waiting.slice(0, 6 - this.loading)) this.load(card)
  }

  async load(card) {
    const { pool } = this
    card.state = 'loading'
    this.loading++
    try {
      const bitmap = await bitmapAt(this.films[card.film].card(pool.size))
      if (this.cards.get(card.film) === card && pool === this.pool) this.arrived.push({ card, bitmap })
      else bitmap.close?.()
    } catch {
      card.state = 'failed'
      setTimeout(() => this.cards.get(card.film) === card && this.cards.delete(card.film), 8000)
    }
    this.loading--
    this.fetchMore()
    this.changed()
  }

  // The layer that has gone unused for longest.
  freeLayer() {
    let [found, oldest] = [-1, this.frame - 1]
    for (const [layer, film] of this.layers.entries()) {
      if (film === null) return layer
      const { used } = this.cards.get(film)
      if (used < oldest) [found, oldest] = [layer, used]
    }
    if (found >= 0) this.cards.delete(this.layers[found])
    return found
  }

  // Puts a picture that arrived where the drawing can use it.
  place({ card, band, bitmap }) {
    const { gl, pool } = this
    const layer = card ? this.freeLayer() : -1
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    if (!card) {
      gl.activeTexture(gl.TEXTURE1)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, band * grid.band * grid.h, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
      this.bands[band] = this.now
    } else if (layer < 0) this.cards.delete(card.film)
    else {
      gl.activeTexture(gl.TEXTURE2)
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, pool.w, pool.h, 1, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
      this.layers[layer] = card.film
      Object.assign(card, { state: 'ready', layer, since: this.now })
    }
    bitmap.close?.()
  }

  // ---- The large picture

  // Only worth it where the film is shown clearly larger than its card.
  async wantLarge(film, width) {
    const pixels = width * this.scale
    const known = this.close.find(picture => picture.film === film)
    if (known) known.used = this.frame
    if (known || !this.pool || pixels < this.pool.w * 1.2) return
    const picture = { film, unit: -1, since: 0, used: this.frame, bitmap: null }
    this.close.push(picture)
    try {
      const address = await large(this.films[film], pixels)
      if (!address) return
      picture.bitmap = await bitmapAt(address)
      this.changed()
    } catch {
      setTimeout(() => { this.close = this.close.filter(other => other !== picture) }, 8000)
    }
  }

  placeLarge(picture) {
    const { gl } = this
    const taken = this.close.filter(other => other.unit >= 0)
    let unit = [0, 1, 2].find(n => !taken.some(other => other.unit === n))
    if (unit === undefined) {
      const oldest = taken.sort((a, b) => a.used - b.used)[0]
      if (oldest.used >= this.frame - 1) return false
      unit = oldest.unit
      this.close = this.close.filter(other => other !== oldest)
    }
    const { bitmap } = picture
    gl.activeTexture(gl.TEXTURE4 + unit)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
    Object.assign(picture, { unit, since: this.now, cover: cover(bitmap.width / bitmap.height, this.films[picture.film].ratio), bitmap: null })
    bitmap.close?.()
    return true
  }

  // ---- A frame

  begin(now) {
    this.now = now
    this.frame++
    this.count = 0
    this.bent = false
    this.late = false // Whether something still has to fade in.
    this.typeset = 0
    // One picture a frame while things move, so nothing stutters.
    for (let left = this.hurried ? 1 : 3; left && this.arrived.length; left--) this.place(this.arrived.shift())
    if (!this.hurried) {
      const picture = this.close.find(({ bitmap }) => bitmap)
      if (picture) this.placeLarge(picture)
    }
  }

  sees(card, margin) {
    const [x, y] = [card.x - this.width / 2, card.y - this.height / 2]
    const shrink = 1 / Math.sqrt(1 + this.lens * card.lens * (x * x + y * y))
    return Math.abs(x * shrink) - (card.w * shrink) / 2 < this.width / 2 + margin && Math.abs(y * shrink) - (card.h * shrink) / 2 < this.height / 2 + margin
  }

  // How far something that arrived then has faded in.
  shown(since) {
    if (!since) return 0
    const amount = clamp((this.now - since) / FADE)
    if (amount < 1) this.late = true
    return amount
  }

  draw(card) {
    const { film, w, h, alpha, lift = 0 } = card
    if (alpha <= 0.002 || w < 1 || this.count >= MOST - 2 || !this.sees(card, 40 + lift * 90)) return
    const near = Math.hypot(card.x - this.width / 2, card.y - this.height / 2)
    // At speed the sheet will do. What's already here is still used.
    const sharp = this.skims && !card.close ? this.cards.get(film) : this.want(film, near)
    if (sharp) sharp.used = this.frame
    let best = null
    if (card.close) {
      this.wantLarge(film, w)
      best = this.close.find(picture => picture.film === film && picture.unit >= 0)
    }

    // The card shows part of the film at first, and all of it once it's up close.
    const { ratio, slot } = this.films[film]
    const frame = w / h
    const [whole, part] = [contain(ratio, frame), cover(ratio, frame)]
    const fit = card.fit ?? 0
    const own = cover(ratio, WIDE)
    const [bendX, bendY] = [card.bendX ?? 0, card.bendY ?? 0]
    const lens = this.lens * card.lens
    this.put(
      card.x, card.y, w, h,
      part[0] + (whole[0] - part[0]) * fit, part[1] + (whole[1] - part[1]) * fit, own[0], own[1],
      bendX, bendY, lens, this.shown(this.bands[Math.floor(slot / grid.columns / grid.band)]),
      alpha, card.light, lift, sharp?.state === 'ready' ? this.shown(sharp.since) : 0,
      slot, sharp?.layer ?? 0, best?.unit ?? 0, best ? this.shown(best.since) : 0,
    )
    if (card.caption > 0.01) this.write(card, bendX, bendY, lens)
  }

  put(...values) {
    this.data.set(values, this.count++ * FLOATS)
    if (values[8] || values[9] || values[10]) this.bent = true
  }

  // Draws everything at once, and says whether another frame is needed.
  end() {
    const { gl } = this
    if (!this.ready()) return true
    this.fetchMore()
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT)
    if (this.count) {
      gl.uniform2f(this.at.view, this.width, this.height)
      gl.uniform1f(this.at.fine, this.pool.w > this.captionSize * this.scale * 1.35 ? 1 : 0)
      gl.uniform1f(this.at.strips, this.rows.length)
      const covers = new Float32Array(6).fill(1)
      for (const { unit, cover: own } of this.close) if (unit >= 0) covers.set(own, unit * 2)
      gl.uniform2fv(this.at.largeCover, covers)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * FLOATS)
      gl.drawElementsInstanced(gl.TRIANGLES, this.bent ? this.fineMesh : 6, gl.UNSIGNED_SHORT, this.bent ? 12 : 0, this.count)
    }
    return this.late || this.arrived.length > 0 || (!this.hurried && this.close.some(({ bitmap }) => bitmap))
  }

  clear() { this.gl.clear(this.gl.COLOR_BUFFER_BIT) }

  // ---- Captions

  // One picture with a row for each caption.
  makeWords() {
    const { gl } = this
    const [w, h] = [Math.ceil(this.captionSize * this.scale), Math.ceil(STRIP * this.scale)]
    Object.assign(this.pen.canvas, { width: w, height: h })
    if (this.words) gl.deleteTexture(this.words)
    this.words = this.bind(3, gl.createTexture())
    this.rows = Array(TOUCH ? 40 : 90).fill(null)
    this.strips.clear()
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h * this.rows.length)
  }

  set captionWidth(width) {
    if (width === this.captionSize) return
    this.captionSize = width
    if (this.width) this.makeWords()
  }

  forgetCaptions() {
    this.strips.clear()
    this.rows.fill(null)
  }

  // A caption's row, typeset if it's new. A few a frame, so that landing on a new part of the wall stays smooth.
  strip(film, part) {
    const key = part + film
    let strip = this.strips.get(key)
    if (!strip) {
      if (this.typeset >= 4) {
        this.late = true
        return null
      }
      this.typeset++
      let row = this.rows.indexOf(null)
      if (row < 0) {
        const [oldest] = [...this.strips.values()].sort((a, b) => a.used - b.used)
        if (oldest.used >= this.frame - 1) return null
        row = oldest.row
        this.strips.delete(oldest.key)
      }
      strip = { key, row, since: this.now, used: 0 }
      this.rows[row] = key
      this.strips.set(key, strip)
      this.setType(film, part, row)
    }
    strip.used = this.frame
    return strip
  }

  write(card, bendX, bendY, lens) {
    const strip = this.strip(card.film, 'number')
    if (!strip) return
    const other = card.over > 0.01 ? this.strip(card.film, 'types') : null
    const size = card.w / this.captionSize
    const strength = card.alpha * card.caption * card.light * this.shown(strip.since)
    if (strength < 0.004) return
    this.put(
      card.x, card.y + card.h / 2 + 19 * size, card.w, STRIP * size,
      1, 1, 1, 1,
      bendX, bendY, lens, 0,
      strength, 1, 0, 0,
      -1, strip.row, other?.row ?? 0, other ? card.over : 0,
    )
  }

  // Gets a caption ready while there's time. Says whether that took any.
  prepare(film) {
    if (this.strips.has('number' + film)) return false
    this.typeset = 0
    return Boolean(this.strip(film, 'number'))
  }

  // The name on the left. On the right how far it went, or its number if nobody knows, or its types.
  setType(film, part, row) {
    const { name, number, types, founder, power, spread, count } = this.films[film]
    const views = power ? count[0] : null
    const { pen, gl } = this
    const width = this.captionSize
    pen.setTransform(this.scale, 0, 0, this.scale, 0, 0)
    pen.clearRect(0, 0, width, STRIP)
    pen.textAlign = 'left'
    const [nameFont, numberFont, badgeFont] = ['500 14px ', '400 13px ', '600 10.5px '].map(size => size + this.font)
    const ink = strength => 'rgb(' + this.ink.map(tone => Math.round(tone * 255)).join(' ') + ' / ' + strength + ')'

    pen.font = badgeFont
    const label = 'FOUNDER-LED'
    const badge = founder ? Math.ceil(pen.measureText(label).width) + 10 : 0
    pen.font = numberFont
    const bolts = power ? power * STEP + 5 : 0 // And the space after them.
    const numberWidth = pen.measureText(views ?? number).width + bolts
    pen.font = nameFont
    // Where there's no room for all three, the number goes.
    let nameWidth = pen.measureText(name).width
    const crowded = founder && nameWidth + badge + 24 + numberWidth > width
    const room = width - (badge && badge + 8) - (crowded ? 0 : numberWidth + 16)
    let short = name
    while (short.length > 1 && nameWidth > room) {
      short = short.slice(0, -2).trimEnd() + '…'
      nameWidth = pen.measureText(short).width
    }
    pen.fillStyle = ink(0.92)
    pen.fillText(short, 0, 14.5)
    if (badge) {
      pen.fillStyle = this.badge
      pen.beginPath()
      pen.roundRect(nameWidth + 8, 1.5, badge, 16, 2)
      pen.fill()
      pen.fillStyle = '#fff'
      pen.font = badgeFont
      pen.fillText(label, nameWidth + 13, 13.25)
    }
    pen.font = numberFont
    let text = crowded ? '' : views ?? number
    if (part === 'types') {
      const space = width - nameWidth - (badge && badge + 8) - 24
      text = types.map((_, i) => types.slice(0, i + 1).join(', ')).filter(list => pen.measureText(list).width <= space).at(-1) ?? text
    }
    pen.fillStyle = ink(part === 'types' || power ? 0.72 : 0.5)
    pen.textAlign = 'right'
    pen.fillText(text, width, 14.5)
    if (bolts && text === views) {
      const left = width - pen.measureText(views).width - bolts
      const size = (this.scale * STEP) / 9
      Object.assign(pen, { strokeStyle: spread ? this.accent : ink(0.86), lineWidth: 1.25, lineJoin: 'round' })
      for (let bolt = 0; bolt < power; bolt++) {
        pen.setTransform(size, 0, 0, size, this.scale * (left + bolt * STEP), this.scale * 3.6)
        pen.stroke(BOLT)
      }
    }

    gl.activeTexture(gl.TEXTURE3)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row * pen.canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pen.canvas)
  }
}
