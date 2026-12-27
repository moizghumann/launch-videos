# How each launch spread

## Why

Motion designers come to look. Growth people and founders come with a question: *how do I get my own launch seen?*
They should be able to see how far each launch went, how it was run, and what launches like theirs have in common.

## What the research says

- Raw views mostly show who was already famous. Views next to followers show who travelled. Studies of 100, 1,075, 1,172 and 3,154 launches all come back to this.
- The film is a small part of it. In the largest study, followers explained about 17% of the difference in views and everything measured in the film added about 3 points. How the launch was run matters more, so we show that.
- Every tracker we found is run by an agency that sells launches. None of them says when the numbers it shows belong to a studio's portfolio post instead of the launch.
- Likes per view tell a different story from views. Launches past a million views are liked far less per view. That can mean ads, or just a wide audience. Public numbers can't settle it, so we never say a launch was bought.

From our own 241 launches (311 X films, less 70 studio posts):

- People's own accounts reached a median of 112 views per follower, company accounts 7. People's accounts are also smaller, so this isn't a fair race by itself.
- 60% went out between 8 and 11:59 am Pacific. 68% went out Tuesday to Thursday, 2% on a weekend.
- For accounts under 50,000 followers, films of 60 seconds or more had a median of about a million views. Under 30 seconds, about 290,000.
- Most threads were ready beforehand: the second post followed within seconds.

These films were picked for how they look, and many because they went big. The numbers describe this collection, not all launches, and the site says so.

## Goals

- A founder can tell at a glance which launches went viral.
- They can narrow to launches like theirs: account size, kind of news, product.
- For any launch they can see how it was run: who posted, when, how it opened, what followed, who passed it on.
- They can see what the ones that did best in any selection had in common.

## Not goals

- A score nobody can explain. Everything shown is a public number or a simple comparison.
- Saying why a launch worked. We say what went together.
- Slowing the wall down.

## Approaches

1. **A separate dashboard page.** Room for charts, but it splits the site in two and founders would leave the films behind.
2. **Numbers printed on every card.** Quick, but it turns the wall into a spreadsheet and spoils it for designers.
3. **One small mark on every card, and the rest a tap away.** Chosen. The wall stays a wall. The filter panel, the list and the film page each answer one question.

## The parts

**The bolts.** One to four stroked lightning bolts beside the views, where the film's number used to be.
How many is views: one, then one more at 100K, 1M and 10M. Colour is how it got there: orange if it was seen at least ten times for each follower, plain if its own audience could account for it. Orange always means *more than you'd expect*, everywhere on the site.
A film that nobody posted in public would keep its number and get no bolts.

**Filters**, in five tabs so the panel stays small:

- *Result*: Went viral (1M views and ten for each follower), Beat its size, Saved a lot, Got people talking.
- *Account*: under 10K followers, 10K to 100K, 100K to 1M, over 1M.
- *Play*: posted by a person, named an enemy, claimed a first, opened on a number, told a story, said very little, asked for comments, gave something away, big reposts (three or more accounts with over 100K followers), wrote a thread, founder-led.
- *News*: new company, new product, update, funding.
- *Product*: the types that were there before.

And an order: newest, most viewed, beat its size, most saved.

**What's usual** is the middle launch here from accounts the same size, in the same four sizes as the filter. **Beat its size** means at least twice that. An earlier version drew a line through followers and views and asked for three times what it predicted; nobody could check that by eye, and it picked nearly the same launches (95 then, 92 now). Views per follower alone would hand every prize to accounts with twelve followers.

**The breakdown**, on each film, answers in this order: how big it got, how people took it, how it compares, how it was run, who passed it on, and where to find others like it.

- *For every 10,000 views*: likes, saves, replies and quotes, and reposts, each next to the usual. One line marks the usual for all four; whatever goes past it is orange.
- *Among accounts its size*: every launch from an account its size as a mark along its views, on the same scale for every film, with this one standing out.
- *How it was run*: one row for each thing the founder decided (news, post, who posted, length, time, thread, big reposts), and how often launches that decided the same beat their size. The small bars show the other options, so a glance says whether it took the better one.

**What spread, and how**, above the list, is the same thing for all launches in view:

- The usual views for each size of account and where the middle half lies. Pressing one narrows everything to that size.
- For each of those decisions, a bar for every option: the share of launches that took it and got at least twice the usual views. The best one is orange, but only if it's at least ten points ahead of the others and chance would rarely explain it. Otherwise it says there's no clear difference. An option fewer than eight launches took is dashed and never the best. Under 24 launches there are no bars at all.
- A product can be picked right there, because the question is always *for launches like mine*.

It says what went together, not what caused it.

## Data

- `launch-numbers.json`: public numbers from X, with the day they were checked. `npm run numbers` refreshes it. It never adds a film.
- `launch-tags.json`: who posted, the news and the plays, judged from the words of each post. A new film from X needs an entry here before it gets its bolts.
- Followers are today's. X doesn't publish what they were on the day.
- A film from a maker's portfolio, YouTube or a startup's site points at its launch post with `launchPostUrl`, matched by comparing the pictures of both films. Where only the maker's or an investor's post is known, its numbers are shown and labelled, and nothing is compared with them.
- Never estimated: a film nobody posted in public shows no numbers.
