export const handles = [
  'OpenAI', 'AnthropicAI', 'linear', 'framer', 'figma', 'vercel', 'cursor_ai',
  'perplexity_ai', 'NotionHQ', 'replit', 'lovable_dev', 'elevenlabsio',
  'runwayml', 'GoogleDeepMind', 'Adobe', 'canva', 'Google', 'Microsoft',
  'v0', 'github', 'supabase', 'neondatabase', 'Raycast', 'ArcInternet',
  'dubber', 'descript', 'loom', 'Webflow', 'pitch', 'rive_app',
  'LumaLabsAI', 'Krea_ai', 'HuggingFace', 'MistralAI', 'nvidia', 'arcprize',
  'GranolaAI', 'browsercompany', 'obsdmd', 'Superhuman', 'tldraw', 'Rork',
]
const launchTerms = '(introducing OR launch OR launched OR announcement OR announcing OR "now available" OR "meet")'
export function launchQueries(since) {
  const suffix = ' filter:videos lang:en -filter:replies -filter:nativeretweets -filter:quote' +
    (since ? ' since:' + since : '')
  return handles.map(handle => 'from:' + handle + ' ' + launchTerms + suffix)
}
