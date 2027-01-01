#!/usr/bin/env python3
"""Р“РµРЅРµСЂР°С†РёСЏ РёРєРѕРЅРѕРє Glass Start РёР· ../icon-source.png.

РўСЂРµР±СѓРµС‚СЃСЏ Pillow:
    python -m pip install Pillow

Р—Р°РїСѓСЃРє РёР· Р»СЋР±РѕР№ РїР°РїРєРё:
    python icon/make_icons.py

Р РµР·СѓР»СЊС‚Р°С‚:
    icon/out/app.ico                     (16, 24, 32, 48, 64, 128, 256)
    extension/icons/16.png, 32.png, 48.png, 128.png
"""

from __future__ import annotations

import struct
import sys
from io import BytesIO
from pathlib import Path

try:
    from PIL import Image
except ImportError:  # pragma: no cover - Р·Р°РІРёСЃРёС‚ РѕС‚ РѕРєСЂСѓР¶РµРЅРёСЏ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ
    print("РћС€РёР±РєР°: РЅРµ СѓСЃС‚Р°РЅРѕРІР»РµРЅ Pillow. Р’С‹РїРѕР»РЅРёС‚Рµ: python -m pip install Pillow")
    raise SystemExit(1)

BASE_DIR = Path(__file__).resolve().parent
SOURCE = BASE_DIR.parent / "icon-source.png"
ICO_PATH = BASE_DIR / "out" / "app.ico"
EXTENSION_ICONS = BASE_DIR.parent / "extension" / "icons"

ICO_SIZES = (16, 24, 32, 48, 64, 128, 256)
PNG_SIZES = (16, 32, 48, 128, 512)


def crop_to_square(image: Image.Image) -> Image.Image:
    """РћР±СЂРµР·Р°РµС‚ РєР°СЂС‚РёРЅРєСѓ РїРѕ С†РµРЅС‚СЂСѓ РґРѕ РєРІР°РґСЂР°С‚Р°."""
    width, height = image.size
    if width == height:
        return image
    side = min(width, height)
    left = (width - side) // 2
    top = (height - side) // 2
    print(f"РљР°СЂС‚РёРЅРєР° РЅРµ РєРІР°РґСЂР°С‚РЅР°СЏ ({width}Г—{height}) вЂ” РѕР±СЂРµР·Р°СЋ РїРѕ С†РµРЅС‚СЂСѓ РґРѕ {side}Г—{side}.")
    return image.crop((left, top, left + side, top + side))


def png_bytes(image: Image.Image) -> bytes:
    buffer = BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    return buffer.getvalue()


def write_ico(path: Path, frames: list[tuple[int, bytes]]) -> None:
    """РЎРѕР±РёСЂР°РµС‚ ICO РІСЂСѓС‡РЅСѓСЋ, С‡С‚РѕР±С‹ РІРЅСѓС‚СЂРё РіР°СЂР°РЅС‚РёСЂРѕРІР°РЅРЅРѕ Р±С‹Р»Рё PNG-РєР°РґСЂС‹."""
    count = len(frames)
    header = struct.pack("<HHH", 0, 1, count)
    entries = bytearray()
    blobs = bytearray()
    offset = 6 + 16 * count

    for size, data in frames:
        dimension = 0 if size >= 256 else size
        entries += struct.pack(
            "<BBBBHHII",
            dimension,  # С€РёСЂРёРЅР°
            dimension,  # РІС‹СЃРѕС‚Р°
            0,          # С‡РёСЃР»Рѕ С†РІРµС‚РѕРІ РїР°Р»РёС‚СЂС‹
            0,          # Р·Р°СЂРµР·РµСЂРІРёСЂРѕРІР°РЅРѕ
            1,          # planes
            32,         # bits per pixel
            len(data),
            offset + len(blobs),
        )
        blobs += data

    path.write_bytes(header + bytes(entries) + bytes(blobs))


def main() -> int:
    if not SOURCE.exists():
        print(f"РќРµ РЅР°Р№РґРµРЅ РёСЃС…РѕРґРЅРёРє: {SOURCE}")
        print("РџРѕР»РѕР¶РёС‚Рµ РєРІР°РґСЂР°С‚РЅСѓСЋ РєР°СЂС‚РёРЅРєСѓ СЂСЏРґРѕРј СЃ РїР°РїРєР°РјРё extension, theme Рё icon.")
        return 1

    try:
        with Image.open(SOURCE) as opened:
            image = opened.convert("RGBA")
    except Exception as error:  # noqa: BLE001 - СЃРѕРѕР±С‰РµРЅРёРµ РІР°Р¶РЅРѕ РїРѕР»СЊР·РѕРІР°С‚РµР»СЋ
        print(f"РќРµ СѓРґР°Р»РѕСЃСЊ РѕС‚РєСЂС‹С‚СЊ РєР°СЂС‚РёРЅРєСѓ: {error}")
        return 1

    original_width, original_height = image.size
    if min(original_width, original_height) < 256:
        print(
            f"РџСЂРµРґСѓРїСЂРµР¶РґРµРЅРёРµ: РёСЃС…РѕРґРЅРёРє {original_width}Г—{original_height} РјРµРЅСЊС€Рµ 256 px вЂ” "
            "РєСЂСѓРїРЅС‹Рµ РёРєРѕРЅРєРё РјРѕРіСѓС‚ Р±С‹С‚СЊ РјСЏРіРєРёРјРё."
        )

    image = crop_to_square(image)

    frames = []
    for size in ICO_SIZES:
        resized = image.resize((size, size), Image.Resampling.LANCZOS)
        frames.append((size, png_bytes(resized)))
        print(f"  РєР°РґСЂ {size}Г—{size}")

    ICO_PATH.parent.mkdir(parents=True, exist_ok=True)
    write_ico(ICO_PATH, frames)
    print(f"ICO СЃРѕС…СЂР°РЅС‘РЅ: {ICO_PATH}")

    EXTENSION_ICONS.mkdir(parents=True, exist_ok=True)
    for size in PNG_SIZES:
        resized = image.resize((size, size), Image.Resampling.LANCZOS)
        target = EXTENSION_ICONS / f"{size}.png"
        resized.save(target, format="PNG", optimize=True)
        print(f"PNG СЃРѕС…СЂР°РЅС‘РЅ: {target}")

    print("Р“РѕС‚РѕРІРѕ. РџРµСЂРµР·Р°РіСЂСѓР·РёС‚Рµ СЂР°СЃС€РёСЂРµРЅРёРµ РІ brave://extensions.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

