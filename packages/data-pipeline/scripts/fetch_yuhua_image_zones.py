#!/usr/bin/env python3
"""Capture Yuhua District's 2026 primary-school zone table image for review."""
from __future__ import annotations

import argparse
import html
import json
import os
import urllib.parse
import urllib.request
from html.parser import HTMLParser


PAGE_URL = "https://www.njyh.gov.cn/yhtqrmzf/202605/t20260509_5836616.html"


class ImageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.images = []

    def handle_starttag(self, tag, attrs):
        if tag.lower() != "img":
            return
        attributes = dict(attrs)
        source = attributes.get("src", "")
        label = attributes.get("picname") or attributes.get("alt") or attributes.get("title") or ""
        if source and ("施教区" in label or "施教区" in source):
            self.images.append({"url": source, "label": label})


def fetch(url: str) -> tuple[bytes, str]:
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 xuequ-scope-data-pipeline"})
    with urllib.request.urlopen(request, timeout=40) as response:
        return response.read(), response.headers.get_content_type()


def main():
    parser = argparse.ArgumentParser(description="采集雨花台区官方施教区图片来源")
    parser.add_argument("--out", default="data/nanjing-2026/sources/yuhua-2026-primary-zones.json")
    parser.add_argument("--asset-dir", default=".cache/yuhua-2026-zones")
    args = parser.parse_args()

    page, _ = fetch(PAGE_URL)
    page_html = page.decode("utf-8", errors="replace")
    image_parser = ImageParser()
    image_parser.feed(page_html)
    if len(image_parser.images) != 1:
        raise RuntimeError(f"期望找到 1 张施教区表图片，实际找到 {len(image_parser.images)} 张")

    image = image_parser.images[0]
    image_url = urllib.parse.urljoin(PAGE_URL, html.unescape(image["url"]))
    image_bytes, content_type = fetch(image_url)
    if content_type not in ("image/jpeg", "image/png"):
        raise RuntimeError(f"施教区附件不是支持的图片格式：{content_type}")

    asset_path = os.path.join(args.asset_dir, os.path.basename(urllib.parse.urlparse(image_url).path))
    os.makedirs(os.path.dirname(asset_path), exist_ok=True)
    with open(asset_path, "wb") as asset:
        asset.write(image_bytes)

    payload = {
        "city": "南京",
        "district": "雨花台区",
        "year": 2026,
        "level": "primary",
        "status": "needs-manual-transcription",
        "sourceGrade": "official",
        "sourceUrl": PAGE_URL,
        "publishedAt": "2026-05-09",
        "sourceTitle": "雨花台区2026年小学施教区划分一览表",
        "imageUrl": image_url,
        "imagePath": asset_path,
        "imageLabel": image["label"],
        "imageBytes": len(image_bytes),
        "pairs": [],
        "reviewed": False,
        "note": "官方公告以图片发布。请人工核对并转录学校与施教区原文后再并入正式数据；本采集器不对图片内容猜测。",
    }
    output_path = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as output:
        json.dump(payload, output, ensure_ascii=False, indent=2)
        output.write("\n")
    print(f"已采集官方来源图片：{asset_path}")
    print(f"转录复核清单：{output_path}")


if __name__ == "__main__":
    main()
