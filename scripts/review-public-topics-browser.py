"""Review standalone topic pages and their Practice handoff using local fixtures."""

import argparse
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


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
            elif path == '/api/general/problems':
                route.fulfill(json={'success': True, 'data': {'problems': [], 'problemStatistics': []}})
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
                assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
                if args.screenshots:
                    directory = Path(args.screenshots)
                    directory.mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=str(directory / f'prefix-sums-{width}.png'), full_page=True)
                hint = page.get_by_text('Show a hint')
                hint.focus()
                page.keyboard.press('Enter')
                expect(hint.locator('..')).to_have_attribute('open', '')
                expect(page.get_by_role('link', name='Practice Prefix sums')).to_have_attribute('href', '/practice?topic=prefix-sums#practice-topic-problems')
                assert not api_calls, api_calls
                page.get_by_role('link', name='All topics').first.click()
                expect(page.get_by_role('heading', name='Competitive programming topics')).to_be_visible()
                print(f'PASS {width}x{height}: standalone HTML, keyboard, lesson links and disclosure without JavaScript')
                context.close()
            context = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce', service_workers='block')
            context.route('**/*', route_request)
            context.add_init_script("localStorage.setItem('cf-tracker-practice-targets-v1', JSON.stringify([['scope:guest:', 1700]]))")
            page = context.new_page()
            page.goto(origin + '/topics/prefix-sums/', wait_until='networkidle')
            page.get_by_role('link', name='Practice Prefix sums').click()
            expect(page.get_by_label('Choose a topic')).to_have_value('prefix-sums')
            expect(page.get_by_role('heading', name='Practice this topic')).to_be_focused()
            assert page.evaluate("JSON.parse(localStorage.getItem('cf-tracker-practice-targets-v1'))[0][1]") == 1700
            page.get_by_label('Choose a topic').select_option('binary-search')
            assert 'topic=binary-search' in page.url
            api_calls.clear()
            page.goto(origin + '/topics/not-a-topic/', wait_until='networkidle')
            expect(page.get_by_role('heading', name='Topic not found')).to_be_visible()
            expect(page.locator('meta[name="robots"]')).to_have_attribute('content', 'noindex')
            assert not api_calls, api_calls
            assert not writes, writes
            print('PASS Practice handoff, saved target, topic change, unknown route and no API writes')
            context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == '__main__':
    main()
