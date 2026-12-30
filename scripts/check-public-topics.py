"""Validate the generated standalone lessons and sitemap after a build."""

import argparse
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
from xml.etree import ElementTree


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title = ''
        self.description = ''
        self.canonical = ''
        self.links = []
        self.headings = []
        self.scripts = 0
        self.details = 0
        self.in_title = False
        self.ids = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            self.ids.add(attrs['id'])
        if tag == 'title':
            self.in_title = True
        if tag == 'meta' and attrs.get('name') == 'description':
            self.description = attrs.get('content', '')
        if tag == 'link' and attrs.get('rel') == 'canonical':
            self.canonical = attrs.get('href', '')
        if tag == 'a':
            self.links.append(attrs.get('href', ''))
        if tag == 'h1':
            self.headings.append(tag)
        if tag == 'script':
            self.scripts += 1
        if tag == 'details':
            self.details += 1

    def handle_endtag(self, tag):
        if tag == 'title':
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', default='dist')
    dist = Path(parser.parse_args().dist)
    root = ElementTree.parse(dist / 'sitemap.xml').getroot()
    ns = {'s': 'http://www.sitemaps.org/schemas/sitemap/0.9'}
    urls = [node.text for node in root.findall('s:url/s:loc', ns)]
    assert urls and all(urls) and len(urls) == len(set(urls)), 'Invalid or duplicate sitemap URLs'
    origin = urlparse(urls[0]).scheme + '://' + urlparse(urls[0]).netloc
    assert origin.startswith('https://') and urls[0] == origin + '/'
    assert all(url.startswith(origin + '/') for url in urls)
    paths = [urlparse(url).path for url in urls]
    assert all(path == '/' or path.startswith('/topics/') for path in paths)
    topic_paths = [path for path in paths if path.startswith('/topics/') and path != '/topics/']
    assert topic_paths, 'No topic pages'
    titles, descriptions = set(), set()
    worked = {'implementation': 'brute-force', 'brute-force': 'sorting', 'sorting': 'binary-search',
              'prefix-sums': 'two-pointers', 'binary-search': 'sorting', 'graphs': 'data-structures'}
    for path in ['/topics/', *topic_paths]:
        page = Page()
        html = (dist / path.strip('/') / 'index.html').read_text(encoding='utf8')
        page.feed(html)
        assert page.canonical == origin + path, (path, page.canonical)
        assert page.title and page.description and len(page.headings) == 1 and page.scripts == 0, path
        assert page.title not in titles and page.description not in descriptions, path
        titles.add(page.title)
        descriptions.add(page.description)
        if path != '/topics/':
            assert 'Try this first.' in html, path
            topic_id = path.strip('/').split('/')[1]
            for level in ('foundation', 'developing'):
                assert f'/practice?topic={topic_id}&level={level}#practice-topic-problems' in page.links, (path, level)
            assert page.details >= 1, path
            if topic_id in worked:
                assert 'worked-question' in page.ids and page.details >= 3, path
                assert f'/topics/{worked[topic_id]}/' in page.links, path
            else:
                assert 'worked-question' not in page.ids, path
        else:
            assert all(topic in page.links for topic in topic_paths), 'Index is missing a topic link'
            assert all(f'/topics/{topic}/#worked-question' in page.links for topic in worked)
    robots = (dist / 'robots.txt').read_text(encoding='utf8')
    assert f'Sitemap: {origin}/sitemap.xml' in robots
    headers = (dist / '_headers').read_text(encoding='utf8')
    blocks = [block.splitlines() for block in headers.strip().split('\n\n')]
    header_rules = {lines[0]: lines[1:] for lines in blocks if lines}
    assert header_rules['/'] == [f'  Link: <{origin}/>; rel="canonical"']
    for path in ('/overview', '/solving', '/consistency', '/practice', '/problems', '/solve',
                 '/contests', '/heatmap', '/friends', '/settings', '/reset-password'):
        for route in (path, path + '/'):
            assert header_rules[route] == ['  X-Robots-Tag: noindex'], route
    assert header_rules['/solve/*'] == ['  X-Robots-Tag: noindex']
    assert all(path not in header_rules for path in ('/topics/', '/pricing', '/privacy', '/support'))
    rules = [line.split() for line in (dist / '_redirects').read_text(encoding='utf8').splitlines() if line]
    assert all(len(rule) == 3 and rule[1:] == ['/', '200'] for rule in rules), 'Invalid SPA rewrite'
    sources = {rule[0] for rule in rules}
    assert {'/practice', '/practice/', '/settings', '/reset-password',
            '/solve/:contest/:index', '/solve/:contest/:index/'} <= sources
    assert '/' not in sources and not any('*' in source or source.startswith('/topics') for source in sources)
    assert 'noindex' in (dist / '404.html').read_text(encoding='utf8')
    print(f'PASS {len(topic_paths)} standalone lessons, index, unique metadata, canonical URLs, sitemap and robots')


if __name__ == '__main__':
    main()
