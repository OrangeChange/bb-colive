import json
import sys
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
probe = '--probe' in sys.argv
destination = root / ('.superpowers/preview-avatar-probe' if probe else 'public/media/preview-avatars')
destination.mkdir(parents=True, exist_ok=True)
avatars = set()
def collect(value):
    if isinstance(value, dict):
        for key, child in value.items():
            if key == 'avatar' and isinstance(child, str) and child.startswith('/media/'):
                avatars.add(child)
            collect(child)
    elif isinstance(value, list):
        for child in value:
            collect(child)
for path in (root / 'src/preview').glob('*.json'):
    collect(json.loads(path.read_text(encoding='utf-8')))
manifest = {}
for url in sorted(avatars):
    source = root / 'public' / url.lstrip('/')
    if not source.is_file():
        continue
    with Image.open(source) as image:
        if getattr(image, 'is_animated', False) or max(image.size) <= 128:
            continue
        original_width, original_height = image.size
        image.thumbnail((128, 128), Image.Resampling.LANCZOS)
        target = (destination / url.removeprefix('/media/')).with_name(source.stem + '-128.png')
        target.parent.mkdir(parents=True, exist_ok=True)
        image.convert('RGBA').save(target)
        manifest[url] = str(target) if probe else {'src': '/media/preview-avatars/' + target.relative_to(destination).as_posix(), 'width': image.width, 'height': image.height, 'originalWidth': original_width, 'originalHeight': original_height}
manifest_path = destination / 'manifest.json' if probe else root / 'src/preview/previewAvatarVariants.json'
manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'Prepared {len(manifest)} preview avatars')
