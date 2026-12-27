import { one, root, toast } from './dom.js'

const FRAME = 16 / 9
const STAY = 350 // How long you've been with a film, in ms, before its player loads.
const NARROWEST = 250 // X's player gets no narrower than this, in px.

// Not for people who've asked for less movement or to use less data.
const startsAlone = () => !matchMedia('(prefers-reduced-motion: reduce)').matches && !navigator.connection?.saveData

// Plays the film in the middle of the stage. The drawn picture stays underneath the whole time,
// so swapping it for the film, and back, never flashes.
//
// Films start on their own once you've come to them. Browsers only allow that without sound, so one tap turns it on,
// and it stays on for the films you go to next. X's player can't be started from out here at all: it only starts from
// a tap inside it. So it gets ready on its own, and its play button is the only one there is.
export class Player {
  shot = one('[data-shot]')
  pan = one('[data-pan]')
  screen = one('[data-screen]')
  button = one('[data-play]')
  label = one('[data-play-label]')
  sound = one('[data-sound]')
  film = null
  media = null
  home = { x: 0, y: 0 } // How far the box around the player is scrolled when nothing is swiping.
  held = false // A swipe that began on the player needs it to stay until the swipe is over.
  loud = false // Whether you've asked for sound.

  constructor() {
    this.button.addEventListener('click', event => {
      event.stopPropagation()
      this.press()
    })
    this.sound.addEventListener('click', event => {
      event.stopPropagation()
      this.hear()
    })
    for (const sign of ['pointerenter', 'pointerdown']) this.shot.addEventListener(sign, () => this.start())
    // X says when its player has been drawn, by its height.
    addEventListener('message', event => {
      if (event.origin !== 'https://platform.twitter.com' || event.source !== this.media?.contentWindow) return
      const call = event.data?.['twttr.embed']
      if (call?.method === 'twttr.private.resize' && call.params?.[0]?.height > 100) this.ready()
    })
  }

  load(film, alone = startsAlone()) {
    if (this.film === film) return
    this.unload()
    this.film = film
    const embed = film.play.type === 'embed'
    // X's player shows tall films inside a square.
    const ratio = film.source === 'x' && embed ? Math.max(1, film.ratio) : film.ratio
    this.screen.style.aspectRatio = String(ratio)
    this.screen.style.width = Math.min(1, ratio / FRAME) * 100 + '%'
    this.shot.classList.add('has-film')
    this.shot.classList.toggle('is-embed', embed)
    this.label.textContent = 'Play ' + film.name
    if (!embed) {
      if (alone) this.play(this.loud)
      return
    }
    this.button.setAttribute('aria-busy', 'true')
    this.label.textContent = 'Loading ' + film.name
    // Its scripts are heavy enough to be felt, so they wait until you've stayed a moment.
    this.starting = setTimeout(() => this.start(), STAY)
    this.giveUp = setTimeout(() => {
      this.button.removeAttribute('aria-busy')
      this.label.textContent = film.source === 'x' ? 'Watch on X' : 'Watch on YouTube'
    }, 15000)
  }

  // Brings in the player. Also called when someone points at the film, who'll want it soon.
  start() {
    const { film } = this
    if (!film || this.media || film.play.type !== 'embed') return
    clearTimeout(this.starting)
    const frame = document.createElement('iframe')
    frame.title = film.name
    frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'
    frame.referrerPolicy = 'strict-origin-when-cross-origin'
    frame.src = film.play.url + (film.source === 'x' ? '&theme=dark' : startsAlone() ? '&autoplay=1&mute=1' : '')
    if (film.source !== 'x') frame.onload = () => this.ready()
    this.media = frame
    this.centre()
    this.screen.append(frame)
  }

  ready() {
    clearTimeout(this.giveUp)
    this.button.removeAttribute('aria-busy')
    this.shot.classList.add('is-ready')
  }

  // A click on the picture, which is only ours to answer while no player covers it.
  press() {
    const { film } = this
    if (this.shot.classList.contains('is-silent')) return this.hear()
    if (!film || this.button.hasAttribute('aria-busy') || this.shot.classList.contains('is-ready')) return
    if (film.play.type === 'embed') {
      window.open(film.url, '_blank', 'noopener')
      return
    }
    this.play(true)
  }

  // Plays a film ourselves. It's always the same element, because a phone remembers which one you've allowed sound.
  play(loud) {
    const { film } = this
    const video = (this.video ??= this.element())
    this.media = video
    this.shot.classList.add('is-open')
    this.shot.classList.toggle('is-silent', !loud)
    this.button.setAttribute('aria-busy', 'true')
    Object.assign(video, { muted: !loud, controls: loud, src: film.play.url })
    video.setAttribute('aria-label', film.name)
    this.screen.append(video)
    video.play().catch(({ name }) => {
      if (name !== 'NotAllowedError' || this.film !== film) return
      if (loud) return this.play(false)
      // Not even without sound, as when a phone is saving power. Then it's up to the button.
      this.unload()
      this.load(film, false)
    })
  }

  element() {
    const video = document.createElement('video')
    video.playsInline = true
    video.onplaying = () => this.media === video && this.ready()
    video.onvolumechange = () => { if (this.media === video && !this.shot.classList.contains('is-silent')) this.loud = !video.muted }
    video.onerror = () => {
      const { film } = this
      if (this.media !== video) return
      this.unload()
      this.load(film, false)
      toast('This film didn’t load. Try again, or watch it at its source.', 4000)
    }
    return video
  }

  // Turns the sound on, and brings the controls with it.
  hear() {
    const { video } = this
    this.loud = true
    this.shot.classList.remove('is-silent')
    Object.assign(video, { muted: false, controls: true })
    video.play().catch(() => {})
    video.focus({ preventScroll: true })
  }

  // Puts the box around the player back in its middle, ready for the next swipe.
  centre() {
    const { offsetLeft: x, offsetTop: y } = one('i', this.pan)
    this.home = { x, y }
    this.pan.scrollTo({ left: x, top: y, behavior: 'instant' })
    this.fit()
  }

  // In less room than it needs, X's page crops the film and scrolls, which takes the swipe from us. So there it's
  // laid out as wide as it needs and drawn smaller.
  fit() {
    if (this.film?.source !== 'x' || this.film.play.type !== 'embed' || !this.media) return
    const { clientWidth: width, clientHeight: height } = this.screen
    const size = Math.min(1, width / NARROWEST)
    Object.assign(this.media.style, size < 1 ? { width: NARROWEST + 'px', height: height / size + 'px', transform: `scale(${size})` } : { width: '', height: '', transform: '' })
  }

  hold() { this.held = true }

  letGo() {
    this.held = false
    if (this.shot.classList.contains('is-gone')) this.unload()
    this.centre()
  }

  // Keeps the film on its card while that moves, dissolving into the picture as it leaves.
  follow(card, frame, aside) {
    if (!this.film) return
    const size = card.w / frame.w
    const still = Math.abs(size - 1) < 5e-4 && Math.abs(card.x - frame.x) < 0.3 && Math.abs(card.y - frame.y) < 0.3
    this.shot.style.transform = still ? '' : `translate3d(${(card.x - frame.x).toFixed(2)}px, ${(card.y - frame.y).toFixed(2)}px, 0) scale(${size.toFixed(4)})`
    this.shot.style.opacity = still ? '' : Math.max(0, 1 - aside * 2.4).toFixed(3)
  }

  unload() {
    clearTimeout(this.starting)
    clearTimeout(this.giveUp)
    if (this.held) {
      this.film = null
      this.shot.classList.add('is-gone')
      return
    }
    if (document.activeElement === this.media) one('#stage').focus({ preventScroll: true })
    if (this.media?.pause) {
      this.media.pause()
      this.media.removeAttribute('src')
      this.media.load()
    }
    this.film = this.media = null
    this.screen.replaceChildren()
    this.button.removeAttribute('aria-busy')
    this.shot.classList.remove('has-film', 'is-embed', 'is-ready', 'is-open', 'is-silent', 'is-gone')
    if (root.dataset.scene) this.shot.style.transform = this.shot.style.opacity = ''
  }
}
