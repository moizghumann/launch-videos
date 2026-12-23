import test from 'node:test'
import assert from 'node:assert/strict'
import { matchReleasePages } from './creator-discovery.mjs'

test('release matching requires the original model version and official creator domain', () => {
  const launch = { title: 'GPT-5.5', author: { handle: 'openai' }, publishedAt: '2026-04-23T12:00:00Z' }
  assert.deepEqual(matchReleasePages(launch, [
    'https://openai.com/index/introducing-gpt-6-2-cyber/',
    'https://unrelated.example/index/introducing-gpt-5-5/',
    'https://openai.com/index/introducing-gpt-5-5/',
  ]), ['https://openai.com/index/introducing-gpt-5-5/'])
})

test('Notion date-based release pages match the date of the original launch', () => {
  const launch = { title: 'Notion Notetaker', author: { handle: 'NotionHQ' }, publishedAt: '2026-12-01T12:00:00Z' }
  assert.deepEqual(matchReleasePages(launch, [
    'https://www.notion.com/releases/2026-12-01',
    'https://www.notion.com/releases/2026-12-02',
  ], 1), ['https://www.notion.com/releases/2026-12-01'])
})
