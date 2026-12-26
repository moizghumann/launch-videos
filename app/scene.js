import { clamp } from './motion.js'

// Draws the cards. One mesh, one shader, no library.
const MESH = 16
const VERTICES = MESH * MESH * 6
const FADE = 320 // A picture's fade in, in ms.
const WIDTHS = [380, 700, 1300] // Up to this many device pixels, the tiny, small and middle pictures are enough.
const LEVELS = [0, 1, 2, 3]
const NEXT_BEST = [[1, 2, 3], [2, 0, 3], [1, 3, 0], [2, 1, 0]]
const TOUCH = matchMedia('(pointer: coarse)').matches
// The tiny picture of every film stays, so that wherever you go on the wall it's already there.
const KEEP = TOUCH ? [Infinity, 40, 8, 3] : [Infinity, 96, 48, 6]
const TINY = 360
const STRIP = 20 // The caption's height.

const vertex = `#version 300 es
in vec2 corner;
uniform vec2 view;
uniform vec4 card;
uniform vec2 bend;
uniform float lens;
uniform float pad;
out vec2 spot;
void main() {
  vec2 side = corner * 2.0 - 1.0;
  spot = side * (card.zw * 0.5 + pad);
  vec2 at = card.xy - view * 0.5 + spot - bend * side.yx * side.yx;
  at /= sqrt(1.0 + lens * dot(at, at));
  gl_Position = vec4(at / view * vec2(2.0, -2.0), 0.0, 1.0);
}`

const picture = `#version 300 es
precision highp float;
uniform sampler2D base;
uniform sampler2D sharp;
uniform vec4 card;
uniform vec2 crop;
uniform vec2 baseCrop;
uniform vec2 sharpCrop;
uniform float radius;
uniform float alpha;
uniform float light;
uniform float shown;
uniform float sharpness;
uniform float lift;
uniform vec3 page;
uniform vec3 ink;
in vec2 spot;
out vec4 color;

float outline(vec2 at, vec2 size) {
  vec2 d = abs(at) - size * 0.5 + radius;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius;
}

void main() {
  float edge = outline(spot, card.zw);
  float pixel = max(fwidth(edge), 0.0001);
  float inside = clamp(0.5 - edge / pixel, 0.0, 1.0);

  // The card is a window onto the film's own frame, which may be a different shape.
  vec2 at = spot / card.zw * crop;
  vec3 seen = texture(base, at * baseCrop + 0.5, -0.5).rgb;
  if (sharpness > 0.0) seen = mix(seen, texture(sharp, at * sharpCrop + 0.5, -0.5).rgb, sharpness);
  vec2 soft = max(fwidth(at), vec2(0.0001));
  vec2 within = clamp((0.5 - abs(at)) / soft + 0.5, 0.0, 1.0);
  if (crop.x > 1.0 || crop.y > 1.0) seen = mix(vec3(0.047, 0.043, 0.039), seen, within.x * within.y);

  seen = mix(vec3(0.129, 0.122, 0.114), seen, shown);
  seen = mix(seen, ink, 0.09 * inside * smoothstep(-1.0 - pixel, -1.0 + pixel, edge));
  seen = mix(page, seen, light);

  float shade = 0.0;
  if (lift > 0.0) {
    float fall = max(outline(spot - vec2(0.0, 22.0 * lift), card.zw - 24.0), 0.0) / (54.0 * lift + 1.0);
    shade = 0.6 * lift * exp(-3.0 * fall * fall);
  }
  color = vec4(seen * inside, inside + shade * (1.0 - inside)) * alpha;
}`

const words = `#version 300 es
precision highp float;
uniform sampler2D base;
uniform vec4 card;
uniform float alpha;
in vec2 spot;
out vec4 color;
void main() { color = texture(base, spot / card.zw + 0.5) * alpha; }`

const rgb = value => (value.trim().match(/[\da-f]{2}/gi) ?? ['11', '10', '0f']).map(part => parseInt(part, 16) / 255)

// How much of a picture shows when it has to cover a frame of another shape.
const cover = (own, frame) => (own > frame ? [frame / own, 1] : [1, own / frame])
const contain = (own, frame) => (own > frame ? [1, own / frame] : [frame / own, 1])

export class Scene {
  width = 0
  height = 0
  scale = 1
  lens = 0
  hurried = false
  lost = false
  limit = 2 // The most device pixels per pixel. Falls on slow machines.
  frame = 0
  now = 0
  loading = 0
  queue = []
  ahead = [] // Films whose tiny pictures are still to come.
  early = 0 // How many of those are on their way.
  paused = false
  arrived = []
  textures = LEVELS.map(() => new Map())
  captions = new Map()
  captionSize = 320

  constructor(canvas, films, changed) {
    this.canvas = canvas
    this.films = films
    this.changed = changed
    this.gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true })
    if (!this.gl) throw new Error('No WebGL 2')
    const style = getComputedStyle(document.documentElement)
    this.page = rgb(style.getPropertyValue('--page'))
    this.ink = rgb(style.getPropertyValue('--ink'))
    this.badge = style.getPropertyValue('--accent-deep').trim()
    this.font = getComputedStyle(document.body).fontFamily
    this.setUp()
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      this.lost = true
      // If the graphics card never comes back, reload into the plain grid.
      setTimeout(() => {
        if (!this.lost) return
        sessionStorage.setItem('films:plain', '1')
        location.reload()
      }, 4000)
    })
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false
      for (const level of this.textures) level.clear()
      this.stock()
      this.captions.clear()
      this.queue = []
      this.arrived = []
      this.setUp()
      this.changed()
    })
  }

  setUp() {
    const { gl } = this
    this.pictures = this.program(picture)
    this.strips = this.program(words)
    this.using = null
    this.anisotropy = gl.getExtension('EXT_texture_filter_anisotropic')
    const corners = []
    for (let y = 0; y < MESH; y++) {
      for (let x = 0; x < MESH; x++) {
        const [l, r, t, b] = [x / MESH, (x + 1) / MESH, y / MESH, (y + 1) / MESH]
        corners.push(l, t, r, t, l, b, l, b, r, t, r, b)
      }
    }
    gl.bindVertexArray(gl.createVertexArray())
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(0, 0, 0, 0)
    this.blank = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.blank)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([33, 31, 29, 255]))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  }

  program(fragment) {
    const { gl } = this
    const program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
    }
    gl.bindAttribLocation(program, 0, 'corner')
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program))
    const at = {}
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i)
      at[name] = gl.getUniformLocation(program, name)
    }
    return { program, at }
  }

  use(kind) {
    if (this.using !== kind) {
      const { gl } = this
      this.using = kind
      gl.useProgram(kind.program)
      gl.uniform1i(kind.at.base, 0)
      if (kind === this.pictures) {
        gl.uniform1i(kind.at.sharp, 1)
        gl.uniform3fv(kind.at.page, this.page)
        gl.uniform3fv(kind.at.ink, this.ink)
      }
    }
    return kind.at
  }

  resize(width, height) {
    const scale = Math.min(window.devicePixelRatio || 1, this.limit)
    const [w, h] = [Math.round(width * scale), Math.round(height * scale)]
    if (width === this.width && height === this.height && w === this.canvas.width && h === this.canvas.height) return false
    if (scale !== this.scale) this.forgetCaptions()
    Object.assign(this, { width, height, scale })
    this.canvas.width = w
    this.canvas.height = h
    return true
  }

  // The machine can't keep up, so draw fewer pixels.
  relax() {
    if (this.scale <= 1) return
    this.limit = Math.max(1, this.scale - 0.5)
    this.resize(this.width, this.height)
  }

  begin(now) {
    const { gl } = this
    this.now = now
    this.frame++
    // At most two uploads a frame, and only one of them large, so nothing stutters.
    for (let left = 2; left > 0; left--) {
      const next = this.arrived.findIndex(({ level }) => level < 3 || !this.hurried)
      if (next < 0) break
      const [{ level, bitmap, texture }] = this.arrived.splice(next, 1)
      texture.ratio = bitmap.width / bitmap.height
      texture.gl = this.upload(bitmap, { mips: level > 0 })
      texture.state = 'ready'
      texture.since = now
      bitmap.close?.()
      if (level === 3) break
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT)
  }

  // Says whether another frame is needed.
  end() {
    this.fetchMore()
    this.makeRoom()
    if (this.arrived.length) return true
    return this.textures.some(level => [...level.values()].some(t => t.state === 'ready' && t.used === this.frame && this.now - t.since < FADE))
  }

  clear() { this.gl.clear(this.gl.COLOR_BUFFER_BIT) }

  levelFor(width, film) {
    const pixels = width * this.scale
    const level = WIDTHS.filter(most => pixels > most).length
    return Math.min(level, (this.films[film]?.shots.length ?? LEVELS.length) - 1)
  }

  want(film, level) {
    let texture = this.textures[level].get(film)
    if (!texture) {
      texture = { gl: null, state: 'waiting', since: 0, used: this.frame, ratio: 16 / 9 }
      this.textures[level].set(film, texture)
      this.queue.push({ film, level, texture })
    }
    texture.used = this.frame
    return texture
  }

  settled(film, level) {
    const texture = this.textures[level].get(film)
    return !texture || texture.state === 'ready' || texture.state === 'failed' || this.arrived.some(item => item.texture === texture)
  }

  fetchMore() {
    // Films that have already flown past don't hold up the ones in sight.
    if (this.queue.length > 12) {
      this.queue = this.queue.filter(({ film, level, texture }) => {
        const near = texture.used >= this.frame - 20
        if (!near) {
          this.textures[level].delete(film)
          if (level === 0) this.ahead.push(film)
        }
        return near
      })
    }
    while (this.loading - this.early < 8 && this.queue.length) this.load(this.queue.shift())
    // Then the rest of the wall, as long as the pictures are used up as fast as they come.
    while (!this.paused && !this.queue.length && this.early < 8 && this.arrived.length < 12 && this.ahead.length) {
      const film = this.ahead.shift()
      if (this.textures[0].has(film)) continue
      this.want(film, 0)
      this.load(this.queue.pop(), true)
    }
  }

  // Gets every film's tiny picture ready, in this order.
  stock(films = this.films.map((_, i) => i)) {
    if (navigator.connection?.saveData) return
    this.ahead = films.filter(film => !this.textures[0].has(film))
    this.fetchMore()
  }

  async load({ film, level, texture }, early = false) {
    texture.state = 'loading'
    this.loading++
    if (early) this.early++
    try {
      const response = await fetch(this.films[film].shots[level], { priority: early ? 'low' : 'auto' })
      if (!response.ok) throw new Error(response.status)
      let bitmap = await createImageBitmap(await response.blob())
      if (level === 0 && bitmap.width > TINY * 1.4) {
        const large = bitmap
        bitmap = await createImageBitmap(large, { resizeWidth: TINY, resizeHeight: Math.round((TINY * large.height) / large.width), resizeQuality: 'medium' })
        large.close?.()
      }
      this.arrived.push({ level, texture, bitmap })
    } catch {
      texture.state = 'failed'
      // Tiny pictures are never dropped, so a missing one gets another chance.
      if (level === 0) setTimeout(() => this.textures[0].get(film) === texture && this.textures[0].delete(film), 5000)
    }
    this.loading--
    if (early) this.early--
    this.fetchMore()
    this.changed()
  }

  upload(source, { premultiply = false, mips = true } = {}) {
    const { gl } = this
    const texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    if (mips) gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    if (this.anisotropy) gl.texParameterf(gl.TEXTURE_2D, this.anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 4)
    return texture
  }

  room(level) { return KEEP[level] }

  makeRoom() {
    for (const level of LEVELS) {
      const map = this.textures[level]
      if (map.size <= KEEP[level]) continue
      const old = [...map].filter(([, t]) => t.used < this.frame && t.state !== 'loading' && t.state !== 'waiting').sort((a, b) => a[1].used - b[1].used)
      for (const [film, texture] of old.slice(0, map.size - KEEP[level])) {
        if (texture.gl) this.gl.deleteTexture(texture.gl)
        map.delete(film)
      }
    }
  }

  sees(card, margin) {
    const [x, y] = [card.x - this.width / 2, card.y - this.height / 2]
    const shrink = 1 / Math.sqrt(1 + this.lens * card.lens * (x * x + y * y))
    return Math.abs(x * shrink) - (card.w * shrink) / 2 < this.width / 2 + margin && Math.abs(y * shrink) - (card.h * shrink) / 2 < this.height / 2 + margin
  }

  draw(card) {
    const { film, w, h, alpha, lift = 0 } = card
    if (alpha <= 0.002 || w < 1 || !this.sees(card, 40 + lift * 90)) return
    const { gl } = this
    const shown = t => (t?.state === 'ready' ? clamp((this.now - t.since) / FADE) : 0)

    const wanted = Math.min(this.levelFor(w, film), card.most ?? 3)
    // In a hurry, a card on the wall makes do with the picture it has, or its smallest. The sharp one waits until it slows.
    const have = [wanted, ...NEXT_BEST[wanted]].find(level => this.textures[level].get(film)?.state === 'ready')
    let top = this.want(film, !this.hurried || (wanted > 1 && have !== undefined) ? wanted : have ?? 0)
    let base = null
    for (const level of NEXT_BEST[wanted]) {
      if (shown(top) === 1) break
      const other = this.textures[level].get(film)
      if (other?.state !== 'ready' || other === top) continue
      other.used = this.frame
      if (top.state !== 'ready') top = other
      else if (shown(other) > shown(base)) base = other
    }
    const [sharp, under] = [shown(top), shown(base)]

    // The card shows part of the film at first, and all of it once it's up close.
    const { ratio } = this.films[film]
    const frame = w / h
    const [near, far] = [contain(ratio, frame), cover(ratio, frame)]
    const fit = card.fit ?? 0
    const at = this.use(this.pictures)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, sharp ? top.gl : this.blank)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, under ? base.gl : this.blank)
    gl.uniform2f(at.crop, far[0] + (near[0] - far[0]) * fit, far[1] + (near[1] - far[1]) * fit)
    gl.uniform2fv(at.baseCrop, cover(base?.ratio ?? ratio, ratio))
    gl.uniform2fv(at.sharpCrop, cover(top.ratio, ratio))
    gl.uniform2f(at.view, this.width, this.height)
    gl.uniform4f(at.card, card.x, card.y, w, h)
    gl.uniform2f(at.bend, card.bendX ?? 0, card.bendY ?? 0)
    gl.uniform1f(at.lens, this.lens * card.lens)
    gl.uniform1f(at.pad, 1 + lift * 100)
    gl.uniform1f(at.radius, Math.min(4, w / 2, h / 2))
    gl.uniform1f(at.alpha, alpha)
    gl.uniform1f(at.light, card.light)
    gl.uniform1f(at.shown, Math.max(sharp, under))
    gl.uniform1f(at.sharpness, under ? sharp : 1)
    gl.uniform1f(at.lift, lift)
    gl.drawArrays(gl.TRIANGLES, 0, VERTICES)
    if (card.caption > 0.01) this.write(card)
  }

  write(card) {
    const strength = card.alpha * card.caption * card.light
    const caption = this.captionFor(card.film)
    if (card.over < 0.01) return this.strip(card, caption.whole ??= this.setType(card.film, 'whole'), strength)
    this.strip(card, caption.name ??= this.setType(card.film, 'name'), strength)
    this.strip(card, caption.number ??= this.setType(card.film, 'number'), strength * clamp(1 - 2 * card.over))
    this.strip(card, caption.types ??= this.setType(card.film, 'types'), strength * clamp(2 * card.over - 1))
  }

  strip(card, texture, alpha) {
    if (alpha < 0.004) return
    const { gl } = this
    const size = card.w / this.captionSize
    const at = this.use(this.strips)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform2f(at.view, this.width, this.height)
    gl.uniform4f(at.card, card.x, card.y + card.h / 2 + 19 * size, card.w, STRIP * size)
    gl.uniform2f(at.bend, card.bendX ?? 0, card.bendY ?? 0)
    gl.uniform1f(at.lens, this.lens * card.lens)
    gl.uniform1f(at.pad, 0)
    gl.uniform1f(at.alpha, alpha)
    gl.drawArrays(gl.TRIANGLES, 0, VERTICES)
  }

  set captionWidth(width) {
    if (width === this.captionSize) return
    this.captionSize = width
    this.forgetCaptions()
  }

  forgetCaptions() {
    for (const caption of this.captions.values()) for (const texture of Object.values(caption)) this.gl.deleteTexture(texture)
    this.captions.clear()
  }

  captionFor(film) {
    let caption = this.captions.get(film)
    if (caption) this.captions.delete(film)
    else caption = {}
    this.captions.set(film, caption) // Most recent last.
    if (this.captions.size > 160) {
      const [oldest, textures] = this.captions.entries().next().value
      for (const texture of Object.values(textures)) this.gl.deleteTexture(texture)
      this.captions.delete(oldest)
    }
    return caption
  }

  setType(film, part) {
    const { name, number, types, founder } = this.films[film]
    const width = this.captionSize
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(width * this.scale)
    canvas.height = Math.ceil(STRIP * this.scale)
    const pen = canvas.getContext('2d')
    pen.scale(this.scale, this.scale)
    const [nameFont, numberFont, badgeFont] = ['500 14px ', '400 13px ', '600 10.5px '].map(size => size + this.font)
    const ink = strength => 'rgb(' + this.ink.map(part => Math.round(part * 255)).join(' ') + ' / ' + strength + ')'

    pen.font = badgeFont
    const label = 'FOUNDER-LED'
    const badge = founder ? Math.ceil(pen.measureText(label).width) + 10 : 0
    pen.font = numberFont
    const numberWidth = pen.measureText(number).width
    pen.font = nameFont
    // Where there's no room for all three, the number goes.
    const crowded = founder && pen.measureText(name).width + badge + 24 + numberWidth > width
    const room = width - (badge && badge + 8) - (crowded ? 0 : numberWidth + 16)
    let short = name
    while (short.length > 1 && pen.measureText(short).width > room) short = short.slice(0, -2).trimEnd() + '…'
    const nameWidth = pen.measureText(short).width

    if (part === 'whole' || part === 'name') {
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
    }
    if (part !== 'name') {
      pen.font = numberFont
      let text = crowded ? '' : number
      if (part === 'types') {
        const space = width - nameWidth - (badge && badge + 8) - 24
        const lists = types.map((_, i) => types.slice(0, i + 1).join(', '))
        text = lists.filter(list => pen.measureText(list).width <= space).at(-1) ?? text
      }
      pen.fillStyle = ink(part === 'types' ? 0.72 : 0.5)
      pen.textAlign = 'right'
      pen.fillText(text, width, 14.5)
    }
    return this.upload(canvas, { premultiply: true })
  }
}
