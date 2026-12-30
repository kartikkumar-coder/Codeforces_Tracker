"""Review standalone topic pages and their Practice handoff using local fixtures."""

import argparse
import json
import os
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright
from browser_catalog_fixture import catalog_response


class StaticHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        path = Path(self.translate_path(self.path))
        if not path.is_file() and not path.is_dir():
            self.path = '/index.html'
        super().do_GET()

    def log_message(self, _format, *_args):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', default='dist')
    parser.add_argument('--chrome', default=os.environ.get('CHROME_PATH'))
    parser.add_argument('--screenshots', help='Optional directory for lesson screenshots')
    args = parser.parse_args()
    dist = Path(args.dist).resolve()
    if not (dist / 'topics' / 'index.html').is_file():
        parser.error('Build the frontend first.')
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(StaticHandler, directory=str(dist)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = f'http://127.0.0.1:{server.server_port}'
    api_calls, writes = [], []
    problems_unavailable = False

    def route_request(route):
        request = route.request
        path = urlparse(request.url).path
        if not request.url.startswith(origin + '/'):
            route.abort()
        elif path.startswith('/api/'):
            api_calls.append(path)
            if request.method != 'GET':
                writes.append(path)
                route.abort()
            elif path == '/api/auth/me':
                route.fulfill(status=401, json={'detail': 'Anonymous fixture'})
            elif path == '/api/general/practice/catalog':
                if problems_unavailable:
                    route.fulfill(status=503, json={'detail': 'Fixture unavailable'})
                else:
                    route.fulfill(json=catalog_response(request.url, [
                        {'contestId': 1801, 'index': 'A', 'name': 'Fixture prefix problem', 'type': 'PROGRAMMING',
                         'rating': 800, 'tags': ['prefix sums']}]))
            elif path == '/api/general/problems':
                if problems_unavailable:
                    route.fulfill(status=503, json={'detail': 'Fixture unavailable'})
                else:
                    route.fulfill(json={'success': True, 'data': {'problems': [
                        {'contestId': 1801, 'index': 'A', 'name': 'Fixture prefix problem', 'type': 'PROGRAMMING',
                         'rating': 800, 'tags': ['prefix sums']}], 'problemStatistics': []}})
            elif path == '/api/general/problems/1801/A/statement':
                route.fulfill(json={'success': True, 'data': {
                    'contest_id': 1801, 'index': 'A', 'name': 'Fixture prefix problem',
                    'statement_html': '<p>Answer the prefix sum queries.</p>',
                    'samples': [{'input': '1\n', 'output': '1\n'}],
                    'source_url': 'https://codeforces.com/problemset/problem/1801/A'}})
            elif path == '/api/general/health':
                route.fulfill(json={'success': True, 'data': {'status': 'healthy', 'version': 'fixture'}})
            else:
                route.fulfill(json={'success': True, 'data': []})
        else:
            route.continue_()

    try:
        with sync_playwright() as playwright:
            chrome = args.chrome
            if not chrome and os.name == 'nt':
                candidate = Path('C:/Program Files/Google/Chrome/Application/chrome.exe')
                chrome = str(candidate) if candidate.exists() else None
            browser = playwright.chromium.launch(headless=True, executable_path=chrome)
            for width, height in [(1280, 900), (390, 844)]:
                context = browser.new_context(viewport={'width': width, 'height': height},
                                              java_script_enabled=False, reduced_motion='reduce', service_workers='block')
                context.route('**/*', route_request)
                page = context.new_page()
                page.goto(origin + '/topics/', wait_until='networkidle')
                expect(page.get_by_role('heading', name='Competitive programming topics')).to_be_visible()
                page.keyboard.press('Tab')
                expect(page.get_by_role('link', name='Skip to lesson content')).to_be_focused()
                page.keyboard.press('Enter')
                expect(page.locator('#topic-main')).to_be_focused()
                page.get_by_role('link', name='Prefix sums', exact=False).click()
                expect(page.get_by_role('heading', name='Prefix sums', exact=True)).to_be_visible()
                expect(page.get_by_role('heading', name='Worked example')).to_be_visible()
                expect(page.get_by_text('Try this first.', exact=False)).to_be_visible()
                assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
                if args.screenshots:
                    directory = Path(args.screenshots)
                    directory.mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=str(directory / f'prefix-sums-{width}.png'), full_page=True)
                hint = page.get_by_text('Show a hint')
                hint.focus()
                page.keyboard.press('Enter')
                expect(hint.locator('..')).to_have_attribute('open', '')
                expect(page.get_by_role('link', name='Practice Prefix sums')).to_have_attribute('href', '/practice?topic=prefix-sums&level=foundation#practice-topic-problems')
                expect(page.get_by_role('link', name='Practice developing Prefix sums')).to_have_attribute('href', '/practice?topic=prefix-sums&level=developing#practice-topic-problems')
                assert not api_calls, api_calls
                page.get_by_role('link', name='All topics').first.click()
                expect(page.get_by_role('heading', name='Competitive programming topics')).to_be_visible()
                for topic in ('implementation', 'brute-force', 'sorting', 'prefix-sums', 'binary-search', 'graphs'):
                    page.locator(f'a[href="/topics/{topic}/#worked-question"]').click()
                    worked = page.locator('#worked-question')
                    expect(worked.get_by_role('heading')).to_be_visible()
                    check = worked.get_by_text('Try a related check')
                    check.focus()
                    page.keyboard.press('Enter')
                    answer = worked.get_by_text('Show the answer')
                    answer.focus()
                    page.keyboard.press('Enter')
                    expect(answer.locator('..')).to_have_attribute('open', '')
                    page.get_by_role('link', name='All topics').first.click()
                assert not api_calls, api_calls
                print(f'PASS {width}x{height}: standalone HTML, worked questions, keyboard, links and disclosure without JavaScript')
                context.close()
            context = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce', service_workers='block')
            context.route('**/*', route_request)
            learning = {'selectedTopic': 'prefix-sums', 'read': [], 'skipped': [], 'practiced': [
                {'topicId': 'prefix-sums', 'contestId': i, 'index': 'A', 'name': 'Done', 'rating': 800}
                for i in (1, 2, 3)]}
            context.add_init_script("localStorage.setItem('cf-tracker-practice-targets-v1', JSON.stringify([['scope:guest:', 1700]]));"
                                    "localStorage.setItem('cf-tracker-learning-v1:guest:', " + json.dumps(json.dumps(learning)) + ");")
            page = context.new_page()
            page.goto(origin + '/topics/prefix-sums/', wait_until='networkidle')
            page.get_by_role('link', name='Practice Prefix sums').click()
            expect(page.get_by_label('Choose a topic')).to_have_value('prefix-sums')
            expect(page.get_by_role('heading', name='Practice this topic')).to_be_focused()
            expect(page.get_by_text(re.compile(r'Prefix sums · Foundation practice'))).to_be_visible()
            assert page.evaluate("JSON.parse(localStorage.getItem('cf-tracker-practice-targets-v1'))[0][1]") == 1700
            problem = page.get_by_role('region', name='Practice this topic').get_by_role('link', name=re.compile('Fixture prefix problem')).first
            expect(problem).to_have_attribute('href', '/solve/1801/A?topic=prefix-sums&level=foundation')
            problem.focus()
            page.keyboard.press('Enter')
            expect(page.get_by_label('Technique to explore')).to_have_value('prefix-sums')
            page.get_by_role('button', name='Back to Practice').click()
            expect(page.get_by_role('heading', name='Practice this topic')).to_be_focused()
            expect(page.get_by_text(re.compile(r'Prefix sums · Foundation practice'))).to_be_visible()
            assert 'level=foundation' in page.url
            assert page.evaluate("JSON.parse(localStorage.getItem('cf-tracker-practice-targets-v1'))[0][1]") == 1700
            page.get_by_role('button', name=re.compile(r'^Developing.*Rating')).click()
            assert 'level=developing' in page.url
            page.get_by_label('Choose a topic').select_option('binary-search')
            assert 'topic=binary-search' in page.url
            assert 'level=' not in page.url
            # Finish requests from the previous SPA before checking the
            # independent, JavaScript-free topic page.
            page.wait_for_load_state('networkidle')
            api_calls.clear()
            page.goto(origin + '/topics/not-a-topic/', wait_until='networkidle')
            expect(page.get_by_role('heading', name='Topic not found')).to_be_visible()
            expect(page.locator('meta[name="robots"]')).to_have_attribute('content', 'noindex')
            assert not api_calls, api_calls
            assert not writes, writes
            print('PASS Practice handoff, saved target, topic change, unknown route and no API writes')
            context.close()
            for width, height in [(1280, 900), (390, 844)]:
                context = browser.new_context(viewport={'width': width, 'height': height},
                                              reduced_motion='reduce', service_workers='block')
                context.route('**/*', route_request)
                context.add_init_script("localStorage.setItem('cf-tracker-practice-targets-v1', JSON.stringify([['scope:guest:', 1700]]));")
                page = context.new_page()
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                problems_unavailable = True
                page.goto(origin + '/topics/prefix-sums/', wait_until='networkidle')
                page.get_by_role('link', name='Practice Prefix sums').click()
                section = page.get_by_role('region', name='Practice this topic')
                heading = section.get_by_role('heading', name='Practice this topic')
                retry = section.get_by_role('button', name='Retry problems')
                expect(heading).to_be_focused()
                expect(section.get_by_role('alert')).to_contain_text('Practice problems could not be loaded', timeout=30000)
                retry.focus()
                problems_unavailable = False
                page.keyboard.press('Enter')
                expect(section.get_by_role('heading', name='Prefix sums problem bank')).to_be_visible(timeout=30000)
                expect(heading).to_be_focused()
                expect(section.get_by_text(re.compile(r'Prefix sums · Foundation practice'))).to_be_visible()
                assert page.evaluate("JSON.parse(localStorage.getItem('cf-tracker-practice-targets-v1'))[0][1]") == 1700
                # Expire only the in-memory query's freshness, then remount Practice through Solve.
                page.evaluate('window.fixtureNow = Date.now(); Date.now = () => window.fixtureNow + 360000')
                problems_unavailable = True
                problem = section.get_by_role('link', name=re.compile('Fixture prefix problem')).first
                problem.focus()
                page.keyboard.press('Enter')
                back = page.get_by_role('button', name='Back to Practice')
                expect(back).to_be_visible()
                back.focus()
                page.keyboard.press('Enter')
                warning = section.get_by_text('Showing a previously cached problem list. Recent problems may be missing.')
                expect(warning).to_be_visible(timeout=30000)
                expect(section.get_by_role('heading', name='Prefix sums problem bank')).to_be_visible()
                expect(page.get_by_role('region', name='Today’s training plan').get_by_role('button', name='Start today’s plan')).to_be_enabled()
                problems_unavailable = False
                retry.focus()
                page.keyboard.press('Enter')
                expect(section.get_by_text('Practice problems refreshed.')).to_be_visible(timeout=30000)
                expect(warning).to_have_count(0)
                expect(heading).to_be_focused()
                assert 'topic=prefix-sums' in page.url and 'level=foundation' in page.url
                assert page.evaluate("JSON.parse(localStorage.getItem('cf-tracker-practice-targets-v1'))[0][1]") == 1700
                assert page.evaluate("getComputedStyle(document.documentElement).scrollBehavior") == 'auto'
                assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
                assert not errors, errors
                context.close()
                print(f'PASS {width}x{height}: linked problem failure, keyboard retry, cached refresh failure, recovery, target and reduced motion')
            assert not writes, writes
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == '__main__':
    main()
