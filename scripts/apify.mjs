const BASE = 'https://api.apify.com/v2/'
export const ACTORS = {
  xquik: 'wAusCMrm284Voaw86',
  lance: 'dYOm3ceq9e9PBnyJA',
  videoLookup: 'apXTgVfdtGBggHSc3',
  feedminer: '3hbiY2nfMGfbNdh1w',
}
const MAX_MONTHLY_CREDITS = 5
const RESERVE = 0.5
const MAX_RUN_CREDIT = 0.25

export async function api(path, options = {}) {
  const token = process.env.APIFY_TOKEN
  if (!token) throw new Error('APIFY_TOKEN is missing. Set it in .env.local.')
  const response = await fetch(BASE + path, {
    method: options.method || 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error('Apify ' + path.split('?')[0] + ' returned HTTP ' + response.status)
  const result = await response.json()
  return result.data ?? result
}

export async function budget() {
  const [user, limits] = await Promise.all([api('users/me'), api('users/me/limits')])
  const monthlyLimit = limits.limits?.maxMonthlyUsageUsd
  const used = limits.current?.monthlyUsageUsd
  const free = user.plan?.id === 'FREE' && user.plan?.monthlyBasePriceUsd === 0 &&
    user.plan?.monthlyUsageCreditsUsd === MAX_MONTHLY_CREDITS &&
    Number.isFinite(monthlyLimit) && monthlyLimit <= MAX_MONTHLY_CREDITS
  if (!free || !Number.isFinite(used)) throw new Error('Unable to verify a $0 Apify plan and hard usage cap. No run started.')
  return { monthlyLimit, used, remaining: Math.max(0, monthlyLimit - used) }
}

export async function startRun(actor, input) {
  if (!Object.values(ACTORS).includes(actor)) throw new Error('Unsupported actor')
  const allowance = await budget()
  if (allowance.remaining < MAX_RUN_CREDIT + RESERVE) {
    throw new Error('Free credits are too low to start a run safely.')
  }
  const params = new URLSearchParams({
    maxTotalChargeUsd: String(MAX_RUN_CREDIT),
    timeout: '180',
    memory: '256',
    restartOnError: 'false',
    forcePermissionLevel: 'LIMITED_PERMISSIONS',
  })
  return api('acts/' + actor + '/runs?' + params, { method: 'POST', body: input })
}
export async function waitForRun(runId) {
  for (let count = 0; count < 24; count++) {
    const run = await api('actor-runs/' + runId)
    console.log('Run', runId, run.status, 'credit usage', Number(run.usageTotalUsd ?? 0).toFixed(4))
    if (['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT'].includes(run.status)) return run
    await new Promise(resolve => setTimeout(resolve, 10_000))
  }
  throw new Error('Run did not settle within 4 minutes. Inspect it before retrying.')
}

export async function dataset(run) {
  if (!run.defaultDatasetId) throw new Error('Run has no dataset')
  return api('datasets/' + run.defaultDatasetId + '/items?format=json&clean=true&limit=1000')
}
