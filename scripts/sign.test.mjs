import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const page = await readFile(new URL('../index.html', import.meta.url), 'utf8')
const signs = [...page.matchAll(/<svg class="sign"[^>]*>([\s\S]*?)<\/svg>/g)].map(([, drawing]) => drawing)

// Every dot a drawing lights, as "column row colour". A line of dots is written once: where it starts, and how far it goes.
function dots(drawing) {
  const lit = []
  for (const [, name, lines] of drawing.matchAll(/<path class="sign__(\w+)" d="([^"]+)"/g))
    for (const [, x, y, length] of lines.matchAll(/M([\d.]+) ?(-?[\d.]+)h([\d.]+)/g))
      for (let step = 0; step <= Math.floor(Number(length)); step++) lit.push(`${Math.floor(Number(x)) + step} ${Math.floor(Number(y))} ${name}`)
  return lit
}
const picture = drawing => {
  const rows = Array.from({ length: 13 }, () => Array(13).fill(' '))
  const marks = { off: '.', on: 'o', red: 'r', amber: 'a', gold: 'g' }
  for (const dot of dots(drawing)) {
    const [x, y, name] = dot.split(' ')
    if (rows[y]) rows[y][x] = marks[name]
  }
  return rows.map(row => row.join('').trimEnd())
}

test('the sign shows the rocket that was picked for it, above the title and in the dock', () => {
  assert.equal(signs.length, 2)
  for (const sign of signs) assert.deepEqual(picture(sign), [
    '    .....',
    '  ....o....',
    ' ....ooo....',
    ' ....ooo....',
    '....oo.oo....',
    '....ooooo....',
    '....ooooo....',
    '...ooooooo...',
    '...oo.o.oo...',
    ' ....rrr....',
    ' ....ara....',
    '  ....a....',
    '    ..g..',
  ])
})

test('it counts 3, 2, 1 before the rocket comes up, above the title only', () => {
  const above = sign => [...new Set(dots(sign).map(dot => Math.floor(Number(dot.split(' ')[1]) / 13)))].sort((a, b) => a - b)
  assert.deepEqual(signs.map(above), [[-3, -2, -1, 0], [0]])
})
