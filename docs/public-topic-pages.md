# Public topic lessons

The home page links to `/topics/`, an index of the existing curated curriculum. Each topic has a stable `/topics/<id>/` page with a recognition guide, foundation lesson, worked example, common mistakes, a reasoning check and a developing-level introduction. Prerequisites and the next topic link to their public pages.

The production build generates standalone HTML from the same curriculum used in Practice. These pages work without JavaScript and do not load account or profile APIs. Foundation and Developing practice links open `/practice?topic=<id>&level=<level>#practice-topic-problems`. Practice selects the requested level even when the learner has already mastered it, focuses its problems and retains the learner’s difficulty preference. Selecting another topic clears the level, and changing the level updates the link. Returning to the recommended path removes both parameters. Topic-linked solver pages retain the selected level when returning to Practice.

## Build and hosting

`npm run build` generates the pages, `sitemap.xml` and `robots.txt` in `dist`. The default canonical origin is the public Workers URL already documented in the repository. For a different production domain, set `PUBLIC_SITE_ORIGIN` in the build environment to its HTTPS origin, such as `https://example.com`. The build rejects credentials, paths, queries and fragments in this value. Rebuild after changing it.

The existing [Workers static assets configuration](https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/) uses the default HTML handling, which serves directory index files at trailing-slash URLs. Unknown paths still use the application’s SPA fallback and may return HTTP 200. The client displays a not-found message and adds `noindex` for unknown topic paths. The sitemap includes the home page and generated public topics only. Crawling and indexing depend on the search engine and are not guaranteed. `robots.txt` is a crawler hint, not access control.

## Verification

Run `npm run build`, then `npm run test:public-topics` to check the generated HTML, metadata, sitemap and robots file. Run the public topic and Practice workflow tests with `npm run test:run -- src/features/public/topics/__tests__/public-topics.test.tsx src/features/practice/__tests__/topic-request.test.ts src/features/practice/__tests__/training-workflow.test.tsx`.

With Python Playwright and Chrome installed, run `python scripts/review-public-topics-browser.py` after building. Set `CHROME_PATH` or pass `--chrome` to select an executable. The fixture checks keyboard and mobile navigation without JavaScript, then tests the Practice handoff with local API fixtures and blocks external requests and API writes.
