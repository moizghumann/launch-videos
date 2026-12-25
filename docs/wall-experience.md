# The wall: how the site looks and moves

Measured on browsing.witharc.co on 26 December 2026 (its code, 40 captures and 15 scripted interactions recorded frame by frame), then rebuilt here with our own code, films, words and drawings.

## Look
- Page `#11100f`, ink `#f2efe8`, muted `#c9c5bd`, faint `#b3aea6`, line `#34312e`, accent `#e43910`. Corners 4px, tags 2px, dock 8px.
- System font. Body 15/22. Title 21–44px in the list, 21–30px on the wall, weight 500, tracking −0.03em, line height 1.15.
- Glass: ink at 14%, blur 20px, saturate 1.7, brightness 0.26.
- Everything DOM eases with `cubic-bezier(.16, 1, .3, 1)`.

## The wall
- Endless in both directions. Card width 26% of the window (240–600px), 66% on phones. Gap 1.55% (14–26px). Odd columns drop half a step. The title fills one empty cell in the middle.
- Rows are shifted by a stride chosen so that a film's repeats are as far apart as possible.
- Drag: a spring (0.13s) follows the pointer after 4px (7px for touch). Let go and the speed fades over 330ms. On phones it lands on a card.
- Wheel: the target moves by the wheel's distance, followed by a 0.24s spring.
- Speed bends the wall: above 0.7px/ms the captions fade (90ms out, 200ms in). Towards 6px/ms the wall pulls back 14% and bulges through a lens (0.6), rising over 160ms and falling over 320ms.
- Pressing pulls the wall back 3%. Hovering lifts a card 2.8% and swaps its number for its types.
- Arrival: cards start 42% nearer the middle at 58% size, dark, and leave in rings from the centre over 420ms.

## Opening, moving along, closing
- Opening is a camera move: the wall zooms (exponentially, 0.82s spring) until the card fills the stage: 70% of the window, at most 1480px. Neighbours in its row become the next and previous films at 90% size and 62% light. Rows above and below fade by 62% of the way.
- Words arrive from 52% of the way, each group 5% after the last, rising 28px. They slide 90px and fade while moving between films.
- Next and previous: 0.62s spring. Cards bow by up to 30px with speed.
- Wheel on the stage: 460px is one film. It snaps 120ms after the wheel stops, at 7% of the way or more.
- Swipe: a flick above 0.3px/ms moves one film, a long one up to three. Pull down 15% of the height, or flick down, to close.
- Closing: 0.76s spring back into the card's place, wherever you ended up.
- The ruler shows where you are. Dragging it scrubs through the films (0.22s spring).

## Gallery and list, filters and search
- Films fly between the views: 0.82s springs, 0.92× across and 1.06× down so paths curve. Cards lift, bend with speed and cast a shadow. The three title lines follow 36ms apart over 860ms.
- Filtering flies the matches into the best-fitting grid (0.62s, 10ms apart). Clearing puts the wall back where it was.
- The dock's glass is one shape that springs (0.46s) between its sizes.
- Search matches names, makers, types and words, tolerates typos, and highlights matches in the list.

## Ours, not theirs
- Films play on the stage. YouTube and startup files start on one click anywhere. X's player only starts from a click inside it, so its play button is left open while the rest of the picture still swipes.
- Films that aren't 16:9 are cropped on the wall and open out to their full shape as they reach the stage.
- Without WebGL, or with reduced motion, the same films appear in a plain grid with fades.

## Where the code is
- `app/main.js` ties it together: addresses, views, filters, search and keys. `app/gallery.js` directs the wall, `app/wall.js` places it, `app/scene.js` draws it.
- `app/stage.js` is one film up close, `app/player.js` plays it, `app/list.js` holds the rows, `app/dock.js` the bar, `app/search.js` the matching.
- `app/flat.js` stands in for the gallery without WebGL or with reduced motion.
