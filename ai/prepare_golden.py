"""Prepare golden photos the way the app sends them: upright, longest side 1280 px, JPEG
quality 80, and no metadata at all (no location, camera or date).

    python3 ai/prepare_golden.py <photo> [<photo> ...] [--name-prefix fridge] [--max-side 2048]

Receipts use --max-side 2048, as the app sends them (2027-01-01).

Writes ai/golden/<prefix>-<n>.jpg (or the original name) and prints each result. Needs Pillow.
"""
import argparse
from pathlib import Path

from PIL import Image, ImageOps

MAX_SIDE = 1280
OUT = Path(__file__).parent / 'golden'


def prepare(src: Path, dest: Path, side: int = MAX_SIDE) -> tuple[int, int, int]:
    with Image.open(src) as im:
        im = ImageOps.exif_transpose(im).convert('RGB')
        im.thumbnail((side, side), Image.LANCZOS)
        clean = Image.new('RGB', im.size)
        clean.paste(im)  # a fresh image carries no metadata
        clean.save(dest, 'JPEG', quality=80, optimize=True)
        return clean.width, clean.height, dest.stat().st_size


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('photos', nargs='+', type=Path)
    ap.add_argument('--name-prefix')
    ap.add_argument('--max-side', type=int, default=MAX_SIDE)
    args = ap.parse_args()
    OUT.mkdir(exist_ok=True)
    for n, src in enumerate(args.photos, 1):
        name = f'{args.name_prefix}-{n}.jpg' if args.name_prefix else f'{src.stem.lower()}.jpg'
        w, h, size = prepare(src, OUT / name, args.max_side)
        with Image.open(OUT / name) as check:
            assert not check.getexif() and 'icc_profile' not in check.info, 'metadata left in ' + name
        print(f'{src.name} -> golden/{name}: {w}x{h}, {size // 1024} KB, no metadata')


if __name__ == '__main__':
    main()
