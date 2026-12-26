import { one, root, toast } from './dom.js'

const FRAME = 16 / 9

// Plays the film in the middle of the stage. The drawn picture stays underneath the whole time,
// so swapping it for the film, and back, never flashes.
export class Player {
  shot = one('[data-shot]')
  screen = one('[data-screen]')
  button = one('[data-play]')
  label = one('[data-play-label]')
  film = null
  media = null

  constructor() {
    this.button.addEventListener('click', event => {
      event.stopPropagation()
      this.press()
    })
    for (const sign of ['pointerenter', 'pointerdown']) this.shot.addEventListener(sign, () => this.start())
    // X says when its player has been drawn, by its height.
    addEventListener('message', event => {
      if (event.origin !== 'https://platform.twitter.com' || event.source !== this.media?.contentWindow) return
      const call = event.data?.['twttr.embed']
      if (call?.method === 'twttr.private.resize' && call.params?.[0]?.height > 100) this.ready()
    })
    // A click inside X's player takes the focus with it: the film is playing, so hand over the controls.
    addEventListener('blur', () => {
      if (this.media && document.activeElement === this.media) this.shot.classList.add('is-open')
    })
  }

  load(film) {
    if (this.film === film) return
    this.unload()
    this.film = film
    // X's player shows tall films inside a square.
    const ratio = film.source === 'x' && film.play.type === 'embed' ? Math.max(1, film.ratio) : film.ratio
    this.screen.style.aspectRatio = String(ratio)
    this.screen.style.width = Math.min(1, ratio / FRAME) * 100 + '%'
    this.shot.classList.add('has-film')
    this.label.textContent = 'Play ' + film.name
    if (film.play.type !== 'embed' || film.source !== 'x') return
    // X only plays after a click inside its own player, so that has to be there first.
    this.button.setAttribute('aria-busy', 'true')
    this.label.textContent = 'Loading ' + film.name
    // Its scripts are heavy enough to be felt, so they wait until you've stayed a moment.
    this.starting = setTimeout(() => this.start(), 700)
    this.giveUp = setTimeout(() => {
      this.button.removeAttribute('aria-busy')
      this.label.textContent = 'Watch on X'
    }, 15000)
  }

  // Brings in X's player. Also called when someone points at the film, who'll want it soon.
  start() {
    const { film } = this
    if (!film || this.media || film.play.type !== 'embed' || film.source !== 'x') return
    clearTimeout(this.starting)
    this.media = this.frame(film, film.play.url + '&theme=dark')
    this.screen.append(this.media)
  }

  frame(film, url) {
    const frame = document.createElement('iframe')
    frame.title = film.name
    frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'
    frame.referrerPolicy = 'strict-origin-when-cross-origin'
    frame.src = url
    return frame
  }

  ready() {
    clearTimeout(this.giveUp)
    this.button.removeAttribute('aria-busy')
    this.shot.classList.add('is-ready')
  }

  // A click anywhere on the picture.
  press() {
    const { film } = this
    if (!film) return
    if (film.play.type === 'embed' && film.source === 'x') {
      if (this.shot.classList.contains('is-ready')) this.shot.classList.add('is-open')
      else if (!this.button.hasAttribute('aria-busy')) window.open(film.url, '_blank', 'noopener')
      return
    }
    if (this.media) return
    if (film.play.type === 'embed') {
      this.media = this.frame(film, film.play.url + '&autoplay=1')
      this.media.onload = () => this.ready()
    } else {
      const video = document.createElement('video')
      Object.assign(video, { controls: true, playsInline: true, autoplay: true, src: film.play.url })
      video.setAttribute('aria-label', film.name)
      video.onplaying = () => this.ready()
      video.onerror = () => {
        if (this.media !== video) return
        this.unload()
        this.load(film)
        toast('This film didn’t load. Try again, or watch it at its source.', 4000)
      }
      this.media = video
    }
    this.button.setAttribute('aria-busy', 'true')
    this.shot.classList.add('is-open')
    this.screen.append(this.media)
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
    if (document.activeElement === this.media) one('#stage').focus({ preventScroll: true })
    if (this.media?.pause) {
      this.media.pause()
      this.media.removeAttribute('src')
      this.media.load()
    }
    this.film = this.media = null
    this.screen.replaceChildren()
    this.button.removeAttribute('aria-busy')
    this.shot.classList.remove('has-film', 'is-ready', 'is-open')
    if (root.dataset.scene) this.shot.style.transform = this.shot.style.opacity = ''
  }
}
