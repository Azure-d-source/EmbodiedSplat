"""Prepare static assets for the Home / Platform / Lab pages.

Reads the round-1 H200 report and the self-built capture set, emits compact
JSON + web-sized WebP into public/lab-data and public/self-capture.

Usage: python scripts/prepare-lab-data.py <report_dir> <self_capture_dir>
"""
import csv
import json
import shutil
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent.parent
PUB = HERE / "public"


def num(v):
    try:
        f = float(v)
        return round(f, 5)
    except (TypeError, ValueError):
        return v


def main(report: Path, capture: Path):
    out = PUB / "lab-data"
    out.mkdir(parents=True, exist_ok=True)

    with open(report / "summary.csv", encoding="utf-8-sig") as fh:
        rows = [{k: num(v) for k, v in r.items() if k != "holdout_sha256"} for r in csv.DictReader(fh)]
    with open(report / "paired-deltas.csv", encoding="utf-8-sig") as fh:
        deltas = [{k: num(v) for k, v in r.items()} for r in csv.DictReader(fh)]
    (out / "summary.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    (out / "deltas.json").write_text(json.dumps(deltas, ensure_ascii=False), encoding="utf-8")

    comps = []
    for p in sorted(report.glob("comparison-*.png")):
        im = Image.open(p).convert("RGB")
        im.thumbnail((1400, 1400))
        name = p.stem + ".webp"
        im.save(out / name, "WEBP", quality=80)
        comps.append(name)
    for p in (report / "论文风格图件").glob("*.png"):
        im = Image.open(p).convert("RGB")
        im.thumbnail((1800, 1800))
        im.save(out / (p.stem + ".webp"), "WEBP", quality=82)
    (out / "comparisons.json").write_text(json.dumps(comps), encoding="utf-8")

    cap = PUB / "self-capture"
    cap.mkdir(parents=True, exist_ok=True)
    frames = []
    for i, p in enumerate(sorted((capture / "训练原图").glob("*.jpg"))):
        im = Image.open(p).convert("RGB")
        im.thumbnail((960, 960))
        name = f"view-{i + 1:02d}.webp"
        im.save(cap / name, "WEBP", quality=78)
        frames.append(name)
    vids = list((capture / "视频").glob("*.mp4"))
    if vids:
        shutil.copyfile(vids[0], cap / "capture.mp4")
    (cap / "manifest.json").write_text(json.dumps({"frames": frames, "video": bool(vids)}), encoding="utf-8")
    print(len(rows), "rows", len(deltas), "deltas", len(comps), "comparisons", len(frames), "frames")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
