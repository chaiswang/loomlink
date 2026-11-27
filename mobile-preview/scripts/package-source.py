#!/usr/bin/env python3
"""Package the source-only Android review kit; this never builds an APK."""
import argparse
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output', required=True, type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
out = args.output.expanduser().resolve()
excluded = {'node_modules', '.expo', 'dist', '.web-build', '.cache', '__pycache__', '.git'}
files = [p for p in root.rglob('*') if p.is_file()
         and not excluded.intersection(p.relative_to(root).parts)
         and p.suffix not in {'.pyc', '.jks', '.keystore'}
         and not p.name.startswith('.env')
         and p.name != 'credentials.json'
         and p.resolve() != out]
out.parent.mkdir(parents=True, exist_ok=True)
with ZipFile(out, 'w', compression=ZIP_DEFLATED, compresslevel=9) as archive:
    for path in sorted(files):
        archive.write(path, arcname=str(Path('loomlink-android-preview') / path.relative_to(root)))
with ZipFile(out) as archive:
    assert archive.testzip() is None
    names = set(archive.namelist())
    for name in ['package.json', 'pnpm-lock.yaml', 'app.config.ts', 'eas.json',
                 'app/index.tsx', 'components/SnapshotView.tsx', 'assets/site.html',
                 'assets/images/icon.png', 'README.md']:
        assert 'loomlink-android-preview/' + name in names, name
print(f'Verified source ZIP: {out}')
print(f'Bytes: {out.stat().st_size}; Files: {len(files)}')
