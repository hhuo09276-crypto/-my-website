#!/usr/bin/env python3
"""Generate responsive WebP display copies. The original images/ directory is read-only."""
from __future__ import annotations
import argparse
import json
import sys
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError:
    sys.exit("缺少 Pillow，请先运行：py -m pip install pillow")

Image.MAX_IMAGE_PIXELS = 500_000_000
EXTS = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"}
try:
    import pillow_heif
    pillow_heif.register_heif_opener()
    EXTS.update({".heic", ".heif"})
except ImportError:
    pass
WEBP_MAX_SIDE = 16383
GPS_IFD = 0x8825


def list_sources(src: Path):
    return sorted(p for p in src.iterdir()
                  if p.is_file() and not p.name.startswith(".")
                  and p.suffix.lower() in EXTS)


def check_paths(src: Path, out: Path):
    if not src.is_dir():
        sys.exit(f"找不到原图文件夹：{src}")
    source, output = src.resolve(), out.resolve()
    if output == source or source in output.parents or output in source.parents:
        sys.exit("安全保护：输出目录不能是 images/ 本身、其内部或上级目录。")


def sizes_for(width: int, height: int, widths: list[int]):
    longest = max(width, height)
    result = []
    for target in sorted(set(widths)):
        edge = min(target, longest, WEBP_MAX_SIDE)
        scale = edge / longest
        size = (max(1, round(width * scale)), max(1, round(height * scale)))
        if size not in result:
            result.append(size)
    return result


def audit(files):
    found = []
    for path in files:
        try:
            with Image.open(path) as image:
                exif = image.getexif()
                if exif and exif.get_ifd(GPS_IFD):
                    found.append(path.name)
        except Exception as error:
            print(f"无法读取 {path.name}: {error}")
    print(f"已检查 {len(files)} 张图片。")
    if found:
        print("以下原图含 GPS 信息（本脚本不会修改原图）：")
        for name in found:
            print(f" - {name}")
    else:
        print("没有发现带 GPS 位置信息的原图。")


def process(path: Path, out: Path, widths: list[int], quality: int,
            lossless: bool, force: bool, dry_run: bool):
    for pattern in (f"{path.stem}-lossless-*.webp", f"{path.stem}-q95-*.webp"):
        for stale in out.glob(pattern):
            stale.unlink(missing_ok=True)
    with Image.open(path) as original:
        original_size = original.size
        image = ImageOps.exif_transpose(original)
        icc = image.info.get("icc_profile")
        if image.mode in ("P", "LA", "PA"):
            image = image.convert("RGBA")
        elif image.mode not in ("RGB", "RGBA"):
            image = image.convert("RGB")

        variants = []
        for width, height in sizes_for(*image.size, widths):
            filename = f"{path.stem}-q95v2-{max(width, height)}.webp"
            destination = out / filename
            item = {"file": filename, "width": width, "height": height}
            if destination.exists() and not force:
                item["bytes"] = destination.stat().st_size
                item["status"] = "skipped"
            elif dry_run:
                item["status"] = "preview"
            else:
                frame = image if image.size == (width, height) else image.resize(
                    (width, height), Image.Resampling.LANCZOS)
                kwargs = {"method": 6}
                if lossless:
                    kwargs["lossless"] = True
                else:
                    kwargs["quality"] = quality
                if icc:
                    kwargs["icc_profile"] = icc
                frame.save(destination, "WEBP", **kwargs)
                item["bytes"] = destination.stat().st_size
                item["status"] = "generated"
            variants.append(item)

    return {
        "original": {
            "file": path.name, "width": original_size[0],
            "height": original_size[1], "bytes": path.stat().st_size
        },
        "variants": variants
    }


def main():
    parser = argparse.ArgumentParser(description="生成网页展示用 WebP 图片，原图保持不变")
    parser.add_argument("--src", default="images")
    parser.add_argument("--out", default="images-web")
    parser.add_argument("--widths", type=int, nargs="+", default=[480, 800, 1200, 1600, 2048, 2560])
    parser.add_argument("--quality", type=int, default=95)
    parser.add_argument("--lossless", action="store_true")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--audit", action="store_true")
    args = parser.parse_args()

    if not 1 <= args.quality <= 100:
        parser.error("--quality 必须在 1 到 100 之间")
    if any(width < 1 for width in args.widths):
        parser.error("--widths 必须全部大于 0")

    src, out = Path(args.src), Path(args.out)
    check_paths(src, out)
    files = list_sources(src)
    if not files:
        sys.exit(f"{src} 中没有找到支持的图片。")
    if args.audit:
        audit(files)
        return
    if not args.dry_run:
        out.mkdir(parents=True, exist_ok=True)

    manifest = {}
    failed = []
    for path in files:
        try:
            record = process(path, out, args.widths, args.quality,
                             args.lossless, args.force, args.dry_run)
            manifest[path.name] = record
            print(f"✓ {path.name}: " + ", ".join(
                f"{v['width']}x{v['height']}" for v in record["variants"]))
        except Exception as error:
            failed.append((path.name, str(error)))
            print(f"✗ {path.name}: {error}")

    if not args.dry_run and manifest:
        target = out / "manifest.json"
        previous = {}
        if target.exists():
            try:
                previous = json.loads(target.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                pass
        for record in manifest.values():
            for variant in record["variants"]:
                variant.pop("status", None)
        previous.update(manifest)
        target.write_text(json.dumps(previous, ensure_ascii=False, indent=2),
                          encoding="utf-8")
        print(f"已写入清单：{target}")

    if failed:
        print(f"有 {len(failed)} 张图片处理失败；原图未被修改。")
        for name, error in failed:
            print(f" - {name}: {error}")
    print("完成。原始 images/ 文件夹未做任何修改。")


if __name__ == "__main__":
    main()
