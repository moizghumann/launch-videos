# How Launch Videos works

Everything for running, updating and deploying the site. For what it is and what it's for, see the [README](../README.md).

Built with Vite, vanilla JavaScript and CSS. Use Node 22.12+.

```sh
npm ci
npm run dev
npm test
npm run build
```

## Live catalog

`live-videos.json` is the normalized catalog, sorted newest first. It shows 336 launch films. **Every one plays from a post on X**, and `scripts/approval.test.mjs` fails if a film from anywhere else is shown. A second copy of a film, from YouTube, a startup's own site or another post, has `replacedBy` with the id of the one that's shown, and its old address opens that one. Another 175 records, such as feature updates, talking heads, demos, those copies, films with no public numbers and films with no launch post on X that other sites may show, stay stored with `excludedFromCatalog: true` and are hidden. Remove that field to show one again. A film is first called by the opening line of its post, so give a new one its product's name in `title`; `scripts/catalog.test.mjs` fails until you do. Its description comes from the post too, which often talks about the video, so write one short line in `note` that says what the product does; the same test fails on a description that's about the video or the money raised. The earlier prototype records in `videos.json` remain available by their original routes.

Each live record contains its original source URL, author, date, description, categories and thumbnail. Every film in the catalog plays on its detail page: from the creator's own file in the browser's video player when there is one, otherwise in X's video-only player or YouTube's player. `scripts/playback-source.mjs` makes that choice, and a record with no way to play is left out. Players fill a responsive frame that follows the film's shape; X shows tall films inside a square. The X player address (`platform.twitter.com/embed/Tweet.html`) is where X's own video link redirects, not a documented API, so it could change.

One tap plays any film. Phones only start a film with sound from a tap inside the page that plays it, so X's and YouTube's players load once you've stayed a moment and their own play button is the only one shown; ours is for files played directly. X's player can't be started from outside: its address takes no autoplay option and it listens to no messages, so a film from X never starts on its own. Swipes over those players still move between films: the player sits still inside a box that scrolls, and the browser gives taps to the player and scrolling to the box (`swipes` in `app/stage.js`).

## How it stays fast

- **One request.** `npm run build` puts the styles, the code and a short film list into `index.html`. The list leaves out whatever the browser can work out from a film's id (`packed()` in `scripts/film-list.mjs`, read by `app/film.js`).
- **Pictures are prepared at build time.** `scripts/pictures.mjs` packs every film onto one small sheet, so the whole wall has its pictures within a second, and makes a card of about 11 KB for each film. A blurred copy of the sheet is part of the page, so there is always something to show. The site serves these itself. Only a film up close on a large screen loads the full picture from X. The first build fetches the originals and takes under a minute; the results stay in the ignored `.pictures` folder. When X's own picture of a film is dark or empty, put a frame of the film in `public/posters` and its address in the record's `posterUrl`. If you swap that file later, its cards get a new address by themselves, so nobody goes on seeing the old one.
- **One draw call.** `app/scene.js` draws all cards and captions of a frame at once. Its memory is set aside at the start, so moving around makes and drops nothing.
- **Nothing is measured while things move.** Rows in the list all have the height set by `--row` in `app/app.css`, and `app/list.js` calculates where each one is. If you change what a row holds, keep it within that height. Only rows near the window hold more than a name.
- **Numbers turn last.** Any number that changes on screen turns to its new value like an odometer. Give the element and the new text to `roll()` in `app/roll.js` instead of setting its text. Digits set off once the frame with all the other changes is out, and only `transform` and `opacity` move. At rest it's plain text again, and nothing turns with reduced motion.
- **It adapts.** `app/pacer.js` notices late frames and drops the glass blur and some sharpness, or goes back if that didn't help. Without WebGL 2, or with reduced motion, `app/flat.js` shows a plain grid.

## How each launch spread

The site shows how far each film's launch post went on X and how it was run. One to four lightning bolts stand for its views (100K, 1M and 10M each add one), and they're orange when it got at least ten views for each follower. What's usual is the middle launch here from accounts the same size: under 10K followers, 10K to 100K, 100K to 1M, or over 1M. A launch beat its size when it got at least twice that. `app/launch.js` holds every rule, and the filters, the list, the dashboard above it (`app/playbook.js`), the breakdown on a film's page (`app/breakdown.js`) and the tests all use it. The reasoning is in `docs/superpowers/specs/2026-12-26-launch-breakdown-design.md`.

```sh
npm run numbers              # Refresh every launch's public numbers
npm run numbers -- x-123     # Or only some
```

- `launch-numbers.json` holds the public numbers and the day they were checked. They come from X through api.fxtwitter.com, which is free and needs no key. The command only reads the catalog, so it can't add a film.
- `launch-tags.json` says who posted each film, what the news was and which plays the post used. **A new film from X needs an entry here**, or it shows no numbers.
- Many films come from the maker's portfolio instead of the launch itself. When the launch post on X is known, put its address in the film's `launchPostUrl` in `live-videos.json`. The film keeps its player and its address, and gets that post's numbers. Compare the two films first: posts of the same length are often something else. If the post has a different cut, add `"cut": "cut"` to the tag, or `"cut": "other"` if it's another film altogether. The page then says so.
- When the launch post can't be found, use `"by": "studio"` for the maker's own post, or `"by": "backer"` for an investor's, such as Y Combinator's. Those numbers are shown with whose they are, and never count in the filters, the patterns or what's usual.
- `launches.json` is built from both and only loads when someone opens a film's breakdown.

Followers are counted on the day of the check, not launch day. X shows no view counts for posts from before the end of 2022, so those show likes. A film nobody posted in public has no numbers.

## Free ingestion

Save an Apify API token in the ignored `.env.local` file as `APIFY_TOKEN=...`. The sync refuses to start on paid plans, accounts without a verified $5-or-lower monthly usage limit, or when less than $0.75 of free credit remains. Each Actor run is capped at $0.25 of included credit and 180 seconds. The program never upgrades the account or adds payment details.

```sh
npm run sync       # Find and check new videos, then put them up for review
npm run sync -- --backfill # Search the past 90 days within the same free-credit caps
npm run sync:watch # Sync immediately, then every 12 hours while running
```

LanceAPI discovers public video posts from a curated list of X handles using launch queries. K-Data Lab retrieves actual video metadata from the returned post IDs. The flow checks the budget before starting either Actor and rejects missing or invalid video metadata. Duplicate post IDs and posters are skipped. Xquik and FeedMiner were evaluated but did not return usable results during validation.

Rules provide conservative classification without additional API costs. To optionally use AI classification, configure `OPENROUTER_API_KEY` locally for the free router. Requests are restricted to zero-priced providers and fall back to local rules on failure. No paid model is configured.

The initial validation inspected 178 returned video records, manually selected 100 distinct product/feature announcements, and got HTTP 200 with video/mp4 for all 100 source URLs via HEAD requests. A separate incremental run discovered 27 posts, enriched 7 unique new posts, and added 2 genuine launches after review. An earlier implementation used the official X video-only widget and was verified against the Framer Claude 5.6 launch. Native MP4 playback returned HTTP 403 in that browser, despite valid HEAD responses, so native playback remains subject to the media source's availability.

At the end of the live sync the Apify API reported approximately $0.08 in used free credits and $4.92 remaining, with a $0 monthly base price.

The integration documentation is available at [Apify](https://docs.apify.com/api/v2), [LanceAPI](https://apify.com/lance_api/x-tweet-scraper-api), [K-Data Lab](https://apify.com/k-data-lab/x-tweet-scraper), and [OpenRouter](https://openrouter.ai/openrouter/free).

The initial visual reference and static fixtures are from [Recent](https://recent.design/launch-videos). Inter Variable is bundled with its [license](../public/Inter-LICENSE.txt).

### Local schedule

A macOS LaunchAgent named `com.moiz.launch-videos.sync` is registered in the current login session to run every 12 hours. Its ignored configuration is `.sync-agent.plist`. The local API token stays outside GitHub. The schedule runs only while this login session is available and may need to be reloaded after logout or reboot. To stop it, use `launchctl bootout gui/$(id -u)/com.moiz.launch-videos.sync`. Manual sync and watch mode remain available.

## Find and review films

```sh
npm run films          # Search X for the last 3 weeks, then fill the review page
npm run films -- deep  # Search the last year, week by week
npm run films -- show  # Refill the review page without searching
npm run films -- show x-123 x-456  # Put specific finds on the review page
```

The search looks for launches that went big: at least a million views, or 300,000 from a small account. It also checks the startups and founders in `launch-accounts.json` and the founder profiles linked from YC's public company pages (cached in the ignored `.founders.json`), where 150,000 views is enough. It skips large established accounts, sports, entertainment, politics, tokens and tutorials. Views can be bought, so a very low like rate counts against a film and is shown during review. X sometimes drops a group of searches without an error; those are asked again up to three times.

**Nothing joins the catalog without approval.** Everything found automatically, by this search or the 12-hour sync, waits in the ignored `.review-queue.json`, and only posts on X are taken. `scripts/approval.test.mjs` fails if any other script starts writing to the catalog. The search uses the free Apify credit (`APIFY_TOKEN`) with the same spending cap as the sync.

With `npm run dev` running, open `/review` to watch up to 20 finds and keep (K), drop (D) or undo (U) each one. The Founder-led box (F) sets that category. It is pre-ticked when the Mac's own face detection sees someone close up in at least 3 of 10 sampled frames, which is only a hint: actors count too. Kept films join the catalog. The review page exists only on the local server.

## Independent native video sources

X's CDN returned HTTP 403 for actual browser MP4 and HLS requests even though HEAD requests succeeded. A free playback library cannot resolve that upstream restriction.

The catalog supports separate direct video sources in `playback-sources.json`. For a creator-provided or otherwise authorized MP4/WebM, save the file under `public/media/` or use its HTTPS URL, then associate it with the existing catalog record:

```sh
npm run video:source -- x-2135390209458184644 /media/creator-video.mp4 "Creator-provided video"
```

This source provides native in-page playback. The source plays in the existing native player and the catalog's original attribution is retained. Local media files are excluded from Git; serve them from the local machine for free. For a public deployment, an authorized, publicly reachable video URL is required.

## Startup launch films

`npm run startups` finds launch films that startups host on their own sites. They can't be shown from there any more, so use it to find a launch and then look for its post on X. It reads the YC directory, Launch HN and, when `APIFY_TOKEN` is set, X posts with high views for their follower count. Films are checked in Chrome and queued in the ignored `.startup-queue.json`; nothing is added automatically.

```sh
npm run startups                    # Find new films
npm run startups list               # Show the queue
npm run startups approve <id> <id>  # Add films to the catalog
```

Films stream from the startup's site and are not copied, so a film stops working if the startup removes it. Dates come from the YC or Launch HN listing unless the film is matched to an X post.

## YouTube discovery

While playback coverage is being resolved, the local schedule has `CATALOG_DISCOVERY_PAUSED=1` in `.env.local`. The sync continues processing existing media and creator source matches. Explicit `npm run sync -- --discover` resumes discovery for a single run. Discovery screens for genuine launches and rejects feature demos, roundups, routine updates and integration announcements. Sixteen previously collected non-launch or supplemental demonstration entries are excluded from catalog browsing while their original records remain stored.

The scheduled sync no longer asks YouTube, because every film shown plays from X. `scripts/youtube.mjs` can still read the public YouTube Atom feeds for 25 verified product and technology channels, including OpenAI, Figma, Anthropic, Framer, Linear, Notion, Raycast, ElevenLabs, and Google DeepMind. Set `YOUTUBE_CHANNEL_IDS` to a comma-separated list of official channel IDs in `.env.local` to customize the feed. `npm run youtube:sync` only says how many it found. Atom feeds omit video duration, so this field is left blank. Feed failures leave the catalog intact. The expanded feed scan returned 27 launch records, adding 22 to the catalog without paid API usage.

## Native media automation

The same 12-hour sync checks the ignored `media-inbox/` folder before X discovery. For each creator-supplied or licensed file, place `<catalog-id>.mp4` and `<catalog-id>.json` in that folder. The JSON must contain `{"authorized":true,"attribution":"Creator-provided file"}`. FFmpeg (installed locally through Homebrew, or configure `FFMPEG_PATH`) compresses to H.264/AAC MP4 with a 720p bounding box and fast-start metadata. On successful storage, the file is connected to the native player automatically. The original catalog source link is preserved. The process is idempotent, and the storage check uses an 8 GB total cap. Run `npm run media:sync -- --audit` to review all catalog records without any uploads or API calls.

Local storage is the default and incurs no cloud charges. R2 support is prepared, with S3-compatible upload and a streaming, byte-range Worker in `workers/media.mjs`. Live hosting requires an activated R2 subscription and a dedicated private Standard bucket named `launch-videos-media`, a bucket-scoped object read/write token, and the Worker deployed on the Workers Free plan using `wrangler.media.jsonc`. Keep bucket public access disabled so each playback request passes through the free Worker request ceiling. Only the sync machine should write to the bucket. Do not share quotas with another R2 workload without accounting for its usage.

R2 settings go in `.env.local`: `MEDIA_STORAGE=r2`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PLAYER_URL` (the deployed `https://...workers.dev` root). R2 is metered above its free allowance, so the application cap and the Worker free request limit are intended to keep usage within the allowance, but Cloudflare does not provide an account-wide hard $0 ceiling for R2. No cloud subscription or bucket has been activated. The initial audit showed 102 catalog videos and zero authorized files supplied, with approximately 0.82 GB estimated compressed size. The synthetic FFmpeg MP4 played inside the native browser player, and the local Wrangler R2 runtime uploaded the encoded file and returned verified full and partial byte responses. Mobile YouTube detail checks also passed. Live R2 upload remains unverified.

The current deployment uses local storage by request. The creator-authorized Blender 4.2 LTS showcase was fetched from its explicitly enabled download link on Blender’s PeerTube instance, compressed to H.264/AAC and verified in the native detail player. Its original source and CC BY 4.0 license are linked on the detail page. The original X entries retain their source links. X access restrictions are respected; the Apify integration handles discovery and metadata. The original X videos have not been copied into local storage.

The original 102 X videos were tested through the video-only player in real Chrome. All 102 exposed a playable control. Playback was confirmed for all 102, including 38 controls that required a retry with elapsed-time checks. The backfill introduced 17 accepted X videos after reviewing the results. Apify reported $0.1171 of its included $5 free usage after discovery.

## Clean native playback

The reference site uses browser HTML video controls with resolution-specific MP4s on its own CDN. The app now uses the same browser-native playback mechanism with independently available sources. The original Linear Loops X post was matched to its creator-hosted MP4 using the announcement, date, duration and matching visuals. The Framer image and shader generation and Agent Templates posts were matched to the official announcement pages linked from those posts, with corresponding video durations. The public creator-hosted Framer and Linear product clips are streamed from the creators’ own sites; the Blender launch reel remains local. Nine native sources were verified in Chrome. Films without an independent source play in X's or YouTube's own player.

### Automatic creator-source discovery

`npm run creator:sync` checks official announcement URLs retained from X metadata. It searches public video elements on the creator's approved domains, checks the announcement title and original runtime/aspect ratio, and tests native playback in installed Google Chrome. A unique verified creator file is queued for private acquisition; publication requires the separate approval. Existing explicit playback entries take priority.

The discovery pass also runs after scheduled catalog syncs, before private media acquisition, and retries unresolved linked announcements weekly and uses no paid APIs or video storage. Records without matching accessible creator files require another authorized native media source. Direct X URLs returning access errors remain unresolved.

### X media downloader test

A three-post Xquik Media Downloader metadata run (Apify run `YhNyHLytMV8rUo1ek`) returned three X CDN MP4 URLs. Each returned HTTP 403 in an ordinary Chrome video element. The run used less than $0.001 of included Apify credits. Media file storage was disabled during this test.

### Acquire a creator-provided or licensed original

Acquisition and publication use separate files. Save a request as `media-inbox/<catalog-id>.acquire.json`:

```json
{
  "url": "https://creator.example.com/download/launch-film.mp4",
  "sourceUrl": "https://creator.example.com/launch",
  "downloadBasis": "Creator-provided downloadable original"
}
```

The next `npm run media:sync` stages and checks the MP4 in the private inbox. It checks the actual container, video stream, duration, dimensions and SHA-256, accepts a complete HTTPS response, and limits file and staging sizes. A successful file is reused on subsequent runs. Network failures, 408, 429 and 5xx responses defer retry for an hour; a 401 or 403 is recorded as blocked. Update the request with a new legitimate source if one becomes available. The batch handles up to 20 new files per run. The local state is ignored by Git.

No approval for publication is created by acquisition. To publish a staged file, add the existing separate `<catalog-id>.json` approval with `authorized: true` and attribution. The media sync verifies the source and the encoded output with ffprobe before linking the resulting content-addressed file. Existing creator streams with approved originals can migrate to the configured storage target.

Requires `ffmpeg` and `ffprobe` (or set `FFMPEG_PATH` and `FFPROBE_PATH`). A production R2 bucket and player endpoint must be configured and authorized before cloud upload. No R2 activation or subscription was performed during the acquisition audit.

### Acquisition validation

The current yt-dlp (2026.12.12) and gallery-dl (1.32.23) extract the three existing X posts successfully in simulation mode. The historical browser audit found HTTP 403 on all 119 X CDN URLs, although an ordinary server-side one-byte probe returned HTTP 206 for each. This establishes different delivery behavior by request context; the precise server-side restriction is not exposed. Cobalt 11.7.1's current X service selects X's own MP4 variants, so it does not provide an independent original file.

Three existing records were successfully acquired from official, independently accessible creator video URLs for private technical validation:

| Launch | Original bytes | Duration | Resolution |
| --- | ---: | ---: | --- |
| Linear Loops | 4,239,632 | 40.467 s | 1920×1080 |
| Framer image and shader generation | 1,818,690 | 9.433 s | 1600×900 |
| Framer Agent Templates | 2,546,105 | 6.500 s | 1920×1080 |

All matched the corresponding X-post runtimes and aspect ratios, passed ffprobe and were reused on a repeated acquisition pass. Their publication approvals remain separate and pending. The encoded 720p copies (3,133,738, 1,053,985 and 649,343 bytes respectively) were uploaded to a local R2 emulator. All three returned HTTP 206 for byte ranges and played in the app’s native HTML video controls in Chrome using an isolated test registry. No production registry was changed. The current local environment uses local storage, lacks R2 connection settings, and the read-only Cloudflare R2 listing returned authentication error 10000. Production cloud upload remains unverified. Reference-style curation prioritizes dedicated product launch films with crafted motion graphics; text metadata is insufficient to establish visual quality alone.

### Expanded release-page discovery

The scheduled creator-source pass searches the verified English release sitemaps of the existing creator domains, ranks matching release slugs and dates, then verifies a unique MP4 against the original duration and aspect ratio in Chrome. Official page links already recorded from the X posts remain eligible. The public indexes are cached for a week; no discovery API is billed. Run `npm run creator:sync -- --all` to scan all outstanding records. Add `--rendered` to look for explicit videos and download links on publicly accessible creator pages after their scripts run. Successful matches are queued for private staging, without creating publication approvals.

The two expanded scans identified official announcement candidates for 71 outstanding X records and staged four additional exact runtime/aspect matches: Linear Diffs, Linear for Microsoft Teams, GitHub Copilot agent deployment and Linear Releases. Seven of the original 119 X records now have validated original files staged and SHA-256-verified in the restricted cloud archive (38,656,834 bytes). The other 112 lack validated originals. Other records still require a matching accessible source.

### Private cloud archive and offline site

`MEDIA_ARCHIVE=apify` enables persistent private archival in the named, restricted Apify key-value store. The archive checks the account's Free plan and usage cap before writing, verifies the actual MP4 SHA-256 when retrieving the uploaded bytes, and reuses verified content-addressed records. It caps archived files at 2 GB total so storage usage remains a small part of the included credits. Archive links and credentials are not published. The free-plan monthly credit ceiling also means delivery could pause if its allowance is exhausted. The Apify record API returned HTTP 200 and no Content-Range for a byte-range request. The private archive is retained separately from approved playback files.

The static frontend is deployed at `https://launch.moiz.fyi`, a custom domain on the `launch-videos-site` Worker. `moiz.fyi/launch` forwards there through a redirect rule on the `moiz.fyi` zone, and `https://launch-videos-site.ghuman819.workers.dev` still serves the same site. Both are set in Cloudflare, not in `wrangler.site.jsonc`, and a deploy leaves them as they are. Visits are counted in Cloudflare Web Analytics under `launch.moiz.fyi`, apart from the portfolio's: `scripts/build-site.mjs` adds that counter, and a configuration rule on the zone keeps the automatic `moiz.fyi` one off this address. Run `npm run site:deploy` after approved public playback URLs change; `scripts/build-site.mjs` leaves out all local-only media and prototype assets. The site requires no locally running server.

For persistent public MP4 delivery, the existing media sync also supports Backblaze B2's S3-compatible API (`MEDIA_STORAGE=b2`). The dedicated account must have its storage and transaction caps set to $0 without a billing method; confirm this before setting `B2_ZERO_CAPS_VERIFIED=1`. Configure `B2_ENDPOINT`, `B2_BUCKET`, `B2_KEY_ID`, and `B2_APPLICATION_KEY` locally. The adapter accounts for stored object versions, checks the 8 GB storage ceiling, verifies the uploaded size, and uses public object URLs for approved records. Live B2 upload remains unverified until the account is provisioned.

The existing capped Apify account can also serve approved videos via `MEDIA_STORAGE=apify`. The publication storage uses a separate restricted named store, a 1 GB application cap and permanent per-file signed read URLs. The native player fetches each complete compressed file into a temporary Blob URL for seekable playback without an HTTP Range origin. The original archive remains private. No approval is inferred from archival. This is a low-volume fallback; the provider's included credits govern storage and download usage, and service pauses at the account cap. The seven creator originals approved for publication on December 23, 2026 have been uploaded, deployed, and independently verified through the native player on the public site (all seven advanced playback with Blob URLs at 1280 pixels wide). Navigation releases each media object. The local configuration now uses this capped Apify publication backend for future approved assets. B2 remains the byte-range streaming option. `MEDIA_SITE_DEPLOY=1` automatically rebuilds the deployed static frontend after an approved cloud publication; failed deployments remain queued for retry.
