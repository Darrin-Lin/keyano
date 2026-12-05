"""Validate the offline UI catalog and authored interface text without Node.js."""
from pathlib import Path
from html.parser import HTMLParser
import ast
import json
import re

ROOT = Path(__file__).resolve().parents[1]
raw = (ROOT / 'src/locales/en.js').read_text()
catalog = json.loads(raw.split('Object.freeze(', 1)[1].rsplit(');', 1)[0])
errors = []
normalize = lambda s: re.sub(r'\s+', ' ', s).strip()
han = lambda s: bool(re.search(r'[\u3400-\u9fff]', s))
for source, target in catalog.items():
    if not isinstance(target, str) or not target.strip():
        errors.append(f'Empty translation: {source}')
    if sorted(re.findall(r'\{\d+\}', source)) != sorted(re.findall(r'\{\d+\}', target)):
        errors.append(f'Placeholder mismatch: {source}')
    if han(target) and source != '繁體中文':
        errors.append(f'Chinese text in English translation: {source}')

def check(text, location):
    source = normalize(text)
    if han(source) and source not in catalog:
        errors.append(f'Missing translation in {location}: {source}')

class Text(HTMLParser):
    skip = 0
    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'): self.skip += 1
        for key, value in attrs:
            if key in ('aria-label', 'title', 'placeholder', 'data-caption') and value:
                check(value, self.location)
    def handle_endtag(self, tag):
        if tag in ('script', 'style'): self.skip = max(0, self.skip - 1)
    def handle_data(self, data):
        if not self.skip: check(data, self.location)

for name in ('index.html', 'credits.html'):
    parser = Text(); parser.location = name
    parser.feed((ROOT / name).read_text())
# Ignore comments, then inspect ordinary JS literals. Dynamic messages use the
# same source fragments; full sentence templates are also retained in the catalog.
tokens = re.compile(r'//[^\n]*|/\*[\s\S]*?\*/|"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'')
for file in sorted((ROOT / 'src').glob('*.js')):
    if file.name == 'i18n.js': continue
    for token in tokens.finditer(file.read_text()):
        value = token.group()
        if value.startswith(('/', '/*')): continue
        try: value = ast.literal_eval(value)
        except (ValueError, SyntaxError): continue
        if not isinstance(value, str) or not han(value): continue
        if re.search(r'</?[a-zA-Z]', value):
            parser = Text(); parser.location = str(file.relative_to(ROOT)); parser.feed(value)
        else: check(value, str(file.relative_to(ROOT)))
for file in sorted((ROOT / 'src-tauri/src').glob('*.rs')):
    for value in re.findall(r'"((?:[^"\\]|\\.)*)"', file.read_text()):
        if han(value) and 'document.' not in value and 'window.' not in value:
            check(value.replace('{e}', '{0}'), str(file.relative_to(ROOT)))
if errors:
    raise SystemExit('\n'.join(sorted(set(errors))))
print(f'PASS: {len(catalog)} translations; static UI coverage and placeholders verified.')
