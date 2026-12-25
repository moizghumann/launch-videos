# Startup launch discovery

**Why:** the catalog is mostly large companies because discovery checks fixed account lists. The goal is standout launch films from startups, at $0.

**Decided by Moiz:** native player only. No X or YouTube embeds.

## Approaches
1. Official X and YouTube players: most videos, but adds embeds. Rejected by Moiz.
2. Native only, from startups that host their own film: fewer videos, clean player. **Chosen.**
3. Bigger fixed account lists: still misses unknown startups. Rejected.

## Design
- **Find startups:** the YC company directory, Launch HN posts, and X-wide searches with a minimum-likes filter (Apify free credit, behind the existing budget guard).
- **Find the film:** read the startup's own homepage and linked launch page for MP4/WebM files. X, YouTube and other platform media hosts are never used as a file source.
- **Keep launch films only:** 15 to 240 seconds, has sound, at least 720 px wide, at most 80 MB, and not named like a loop, testimonial or tutorial.
- **Rank:** X views relative to followers, launch wording in the file name, length and resolution. One film per startup. Large companies are blocked by handle and follower count.
- **Verify:** the film must play in Chrome before it can be proposed.
- **Review:** finds go to a local queue. Only approved ones enter `live-videos.json`. Nothing deploys automatically.
- **Playback:** streams from the startup's own site, with a link to it. Files are not copied.

## Not included
YouTube-only and X-only videos. They cannot play natively without a file from the startup.
