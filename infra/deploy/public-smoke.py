"""Verify actual app responses; an empty HTTP 200 is a failure."""
from html.parser import HTMLParser
import json
from pathlib import Path, PurePosixPath
import sys
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen


class AppDocument(HTMLParser):
    def __init__(self):
        super().__init__()
        self.root = False
        self.assets = {}

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        self.root |= tag == 'div' and attributes.get('id') == 'root'
        if tag == 'script' and attributes.get('type') == 'module':
            self.assets[attributes.get('src', '')] = 'js'
        if tag == 'link' and attributes.get('rel') == 'stylesheet':
            self.assets[attributes.get('href', '')] = 'css'


def check_site(origin, fetch=urlopen, *, release_assets):
    if not release_assets:
        raise ValueError('empty release asset manifest')
    origin = origin.rstrip('/')
    parsed = urlsplit(origin)
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password \
            or parsed.path or parsed.query or parsed.fragment:
        raise ValueError('HTTPS origin')
    with fetch(origin + '/api/health', timeout=10) as response:
        if response.status != 200 or json.loads(response.read(65536)).get('status') != 'ok':
            raise ValueError('database health')
    with fetch(origin + '/', timeout=10) as response:
        document = response.read(1048576).decode('utf-8')
        if response.status != 200 or not document.lstrip().lower().startswith('<!doctype html>'):
            raise ValueError('application HTML')
    app = AppDocument()
    app.feed(document)
    if not app.root or set(app.assets.values()) != {'js', 'css'}:
        raise ValueError('application root/assets')
    # The candidate manifest includes lazy routes and their shared dependencies,
    # not just the entry bundles linked by index.html. Never publish this file.
    for name in release_assets:
        part = PurePosixPath(name)
        if not name or part.is_absolute() or '..' in part.parts or '\\' in name \
                or '?' in name or '#' in name:
            raise ValueError('release asset path')
        if part.suffix in ('.js', '.css'):
            app.assets['/assets/' + name] = part.suffix[1:]
    for path, kind in app.assets.items():
        target = urljoin(origin + '/', path)
        if urlsplit(target).netloc != parsed.netloc or not urlsplit(target).path.startswith('/assets/'):
            raise ValueError('asset origin')
        with fetch(Request(target, headers={'Range': 'bytes=0-1023'}), timeout=10) as response:
            allowed = ('text/javascript', 'application/javascript') if kind == 'js' else ('text/css',)
            if response.status not in (200, 206) or response.headers.get_content_type() not in allowed \
                    or not response.read(1024):
                raise ValueError('asset response')


if __name__ == '__main__':
    try:
        if len(sys.argv) != 3:
            raise ValueError('release asset manifest is required')
        assets = Path(sys.argv[2]).read_text().splitlines()
        check_site(sys.argv[1], release_assets=assets)
        print('Public smoke lulus: database, HTML, dan seluruh JavaScript/CSS rilis.')
    except Exception:
        print('Public smoke gagal: respons aplikasi/aset tidak sesuai; HTTP 200 saja tidak cukup.', file=sys.stderr)
        sys.exit(1)
