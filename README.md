# Launch Videos

Responsive launch catalog and detail pages built with Vite, vanilla JavaScript and CSS. Use Node 22.12+.

```sh
npm ci
npm run dev
npm test
npm run build
```

## Live catalog

`live-videos.json` is the normalized catalog, sorted newest first. It currently contains 100 human-reviewed X launch posts and additional results from a completed incremental sync. The earlier prototype records in `videos.json` remain available by their original routes.

Each live record contains a canonical X post URL, source author, date, description, categories, thumbnail, video URL and duration. The detail page attempts playback from the source and uses X's official embed if native playback fails. The original post link remains available. Media files are streamed from their source.

## Free ingestion

Save an Apify API token in the ignored `.env.local` file as `APIFY_TOKEN=...`. The sync refuses to start on paid plans, accounts without a verified $5-or-lower monthly usage limit, or when less than $0.75 of free credit remains. Each Actor run is capped at $0.25 of included credit and 180 seconds. The program never upgrades the account or adds payment details.

```sh
npm run sync       # Discover, enrich, classify and merge new videos
npm run sync:watch # Sync immediately, then every 12 hours while running
```

LanceAPI discovers public video posts from a curated list of X handles using launch queries. K-Data Lab retrieves actual video metadata from the returned post IDs. The flow checks the budget before starting either Actor and rejects missing or invalid video metadata. Duplicate post IDs and posters are skipped. Xquik and FeedMiner were evaluated but did not return usable results during validation.

Rules provide conservative classification without additional API costs. To optionally use AI classification, configure `OPENROUTER_API_KEY` locally for the free router. Requests are restricted to zero-priced providers and fall back to local rules on failure. No paid model is configured.

The initial validation inspected 178 returned video records, manually selected 100 distinct product/feature announcements, and got HTTP 200 with video/mp4 for all 100 source URLs via HEAD requests. A separate incremental run discovered 27 posts, enriched 7 unique new posts, and added 2 genuine launches after review. Headless Chrome verified the X embedded post and source-link fallback. Native MP4 playback returned HTTP 403 in that browser, despite valid HEAD responses, so embedded playback remains subject to X's media availability.

At the end of the live sync the Apify API reported approximately $0.08 in used free credits and $4.92 remaining, with a $0 monthly base price.

The integration documentation is available at [Apify](https://docs.apify.com/api/v2), [LanceAPI](https://apify.com/lance_api/x-tweet-scraper-api), [K-Data Lab](https://apify.com/k-data-lab/x-tweet-scraper), and [OpenRouter](https://openrouter.ai/openrouter/free).

The initial visual reference and static fixtures are from [Recent](https://recent.design/launch-videos). Inter Variable is bundled with its [license](public/Inter-LICENSE.txt).

### Local schedule

A macOS LaunchAgent named `com.moiz.launch-videos.sync` is registered in the current login session to run every 12 hours. Its ignored configuration is `.sync-agent.plist`. The local API token stays outside GitHub. The schedule runs only while this login session is available and may need to be reloaded after logout or reboot. To stop it, use `launchctl bootout gui/$(id -u)/com.moiz.launch-videos.sync`. Manual sync and watch mode remain available.

## Independent native video sources

X's CDN returned HTTP 403 for actual browser MP4 and HLS requests even though HEAD requests succeeded. A free playback library cannot resolve that upstream restriction.

The catalog supports separate direct video sources in `playback-sources.json`. For a creator-provided or otherwise authorized MP4/WebM, save the file under `public/media/` or use its HTTPS URL, then associate it with the existing catalog record:

```sh
npm run video:source -- x-2135390209458184644 /media/creator-video.mp4 "Creator-provided video"
```

This source takes precedence over the X media URL. The source plays in the existing native player and the catalog's original attribution is retained. Local media files are excluded from Git; serve them from the local machine for free. For a public deployment, an authorized, publicly reachable video URL is required.
