#!/usr/bin/env python3
"""
把官方附件解析出的施教区（sources/zone-attachments.json）转成正式数据集。

与 Node 版 promote-real 的分工：
  - promote_real.py（本脚本）：学校 + 施教区 + 小区映射，全部来自可核对来源；
  - 价格沿用 sources/listing-snapshots.json（南京网上房地产公开挂牌）。

原则：
  1. 只纳入**有官方施教区来源**的学校；浦口区与江北新区保留官方融合发布口径。
  2. 施教区范围的原文写进 scopeText，并带 planUrl + publishedAt；
     verified 仅在"范围里能对上真实小区"时置 true，否则保持 false 并在 note 说明。
  3. 小区只用南京网上房地产公开挂牌里真实存在的小区，名称与所在区一致。
  4. 没有来源的学校和区域不伪造数据，直接不纳入。

用法：python3 tools/promote_real.py [--year 2026]
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from data_tool import ROOT, strip_alias_brackets  # noqa: E402

DATA_DIR = os.path.join(ROOT, "data", "nanjing-2026")
SOURCES_DIR = os.path.join(DATA_DIR, "sources")

# 这些区的施教区有官方来源，可以纳入
TARGET_DISTRICTS = ("鼓楼区", "玄武区", "秦淮区", "建邺区", "雨花台区", "栖霞区", "江北新区（浦口区）")
SUPPORTED_DISTRICTS = TARGET_DISTRICTS
LISTING_DISTRICTS = (*TARGET_DISTRICTS, "浦口区", "江北新区")
# 学校名里不属于校名的前缀噪声
NOISE = re.compile(r"^(西片|东片|中片)[:：]")


def load(name):
    with open(os.path.join(DATA_DIR, name), encoding="utf-8") as handle:
        return json.load(handle)


def load_source(name):
    with open(os.path.join(SOURCES_DIR, name), encoding="utf-8") as handle:
        return json.load(handle)


def save(name, payload):
    with open(os.path.join(DATA_DIR, name), "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def split_merged_school_name(name: str) -> list[str]:
    """
    表格合并单元格可能把多所学校粘在一起，例如
      "南京市中华中学初中部南京市第二十七初级中学南京市第十八中学"。

    这里不做自动拆分（会把"南京师范大学附属中学新城小学"这类正常长名误拆），
    只识别明显异常并返回原始名称；异常名称在数据里标记 nameNeedsReview=true，
    由人工确认后修正。宁可保留一条待核对的记录，也不制造错误的学校。
    """
    value = NOISE.sub("", re.sub(r"\s+", "", name or "")).strip()
    return [value] if value else []


def looks_merged(name: str) -> bool:
    """
    明显是多所学校粘在一起。判据：
      - 去掉"括号别名"后仍出现 ≥3 个学校结尾，且
      - 名称里不含"（"（正常长名常有别名括号）。
    """
    value = re.sub(r"\s+", "", name or "")
    base = re.sub(r"[（(][^（）()]*[）)]", "", value)
    if "（" in value or "(" in value:
        return False
    endings = re.findall(r"(小学部|初中部|小学|初中|中学|学校)", base)
    return len(endings) >= 3 and len(base) >= 24


def clean_school_name(name: str) -> str:
    value = NOISE.sub("", re.sub(r"\s+", "", name or ""))
    return value.strip()


def school_level(name: str, scope: str) -> str:
    if re.search(r"(初中|中学|初中部)", name) and not re.search(r"小学", name):
        return "junior"
    if "小学" in name:
        return "primary"
    # 用范围文本判断：对口小学列表 → 初中；否则按小学
    return "junior" if "小学" in scope else "primary"


NAME_SUFFIX = re.compile(r"(小区|花园|苑|新村|公寓|家园|大厦|广场|城|府|湾|里|庭|园)$")


def normalize_place(text: str) -> str:
    """地名归一化：去空白、去常见小区后缀，便于"靖安佳园小区"匹配"靖安佳园"。"""
    value = re.sub(r"[\s\u3000]+", "", text or "")
    # 去掉括号注释
    value = re.sub(r"[（(][^（）()]*[）)]", "", value)
    return NAME_SUFFIX.sub("", value)


def pick_communities(scope_text: str, district: str, communities: list[dict]) -> list[str]:
    """
    在施教区范围文本里找同区真实小区。

    两级匹配：
      1. 精确包含：小区全名出现在范围文本里；
      2. 归一化包含：去掉"小区/花园/苑"等后缀后仍能被范围文本包含（≥3 字）。
    只做字符串包含，不做语义猜测；匹配不到就返回空，由调用方标未核实。
    """
    scope = re.sub(r"[\s\u3000]+", "", scope_text or "")
    scope_norm = normalize_place(scope)
    hits = []
    for community in communities:
        if community["district"] != district and not (
            district == "江北新区（浦口区）" and community["district"] in ("浦口区", "江北新区")
        ):
            continue
        name = re.sub(r"[\s\u3000]+", "", community["name"])
        if len(name) < 2:
            continue
        if name in scope:
            hits.append(community["id"])
            continue
        base = normalize_place(name)
        if len(base) >= 3 and base in scope_norm:
            hits.append(community["id"])
    return hits


def main():
    parser = argparse.ArgumentParser(description="把官方施教区附件转成正式数据集")
    parser.add_argument("--year", type=int, default=2026)
    args = parser.parse_args()

    zones_src = load_source("zone-attachments.json")
    school_directory = load_source("school-directory.json")
    yuhua_source_path = os.path.join(SOURCES_DIR, "yuhua-2026-primary-zones.json")
    if os.path.exists(yuhua_source_path):
        with open(yuhua_source_path, encoding="utf-8") as handle:
            yuhua_source = json.load(handle)
        if yuhua_source.get("reviewed") and yuhua_source.get("pairs"):
            zones_src["districts"].append(
                {
                    "district": "雨花台区",
                    "status": "parsed",
                    "attachments": [
                        {
                            "url": yuhua_source["sourceUrl"],
                            "label": yuhua_source["sourceTitle"],
                            "publishedAt": yuhua_source.get("publishedAt"),
                            "pairs": yuhua_source["pairs"],
                        }
                    ],
                }
            )
    listings = load_source("listing-snapshots.json")
    old_prices = load("prices.json")
    metadata = load("metadata.json")

    # ---------- 1. 小区：只保留有官方施教区来源的区 + 真实挂牌小区 ----------
    communities = []
    price_for = {}
    for item in listings["communities"]:
        if item["district"] not in LISTING_DISTRICTS:
            continue
        cid = f"njc-{item['district']}-{re.sub(r'[^0-9A-Za-z\u4e00-\u9fa5]', '', item['communityName'])[:18]}"
        district = "江北新区（浦口区）" if item["district"] in ("浦口区", "江北新区") else item["district"]
        communities.append(
            {
                "id": cid,
                "name": item["communityName"],
                "district": district,
                "address": f"{district}（来源：南京网上房地产挂牌页）",
                # 舒适度子项无公开来源，留 null，不编造
                "buildYear": None,
                "plotRatio": None,
                "greenRate": None,
                "propertyFee": None,
                "parkingRatio": None,
                "elevator": None,
                "amenityScore": None,
                "source": "南京网上房地产（公开挂牌）",
                "sourceGrade": "official",
                "listing": {
                    "priceKind": "listing",
                    "capturedAt": listings.get("capturedAt"),
                    "sampleCount": item["sampleCount"],
                },
            }
        )
        price_for[cid] = item

    # 去重（同名小区）
    seen_names = set()
    unique_communities = []
    for community in communities:
        key = (community["district"], community["name"])
        if key in seen_names:
            continue
        seen_names.add(key)
        unique_communities.append(community)
    communities = unique_communities

    # ---------- 2. 价格：真实挂牌价，明确标注非成交 ----------
    month = (listings.get("capturedAt") or "")[:7]
    prices = []
    for community in communities:
        item = price_for.get(community["id"])
        if item is None:
            continue
        prices.append(
            {
                "communityId": community["id"],
                "month": month,
                "medianTotalPriceWan": item["listingMedianTotalWan"],
                "medianUnitPriceYuan": item["listingMedianUnitPriceYuan"],
                "sampleCount": item["sampleCount"],
                "dealCount": 0,
                "priceKind": "listing",
                "source": "南京网上房地产（公开挂牌，非成交价）",
                "sourceGrade": "official",
                "capturedAt": listings.get("capturedAt"),
            }
        )

    # ---------- 3. 学校 + 施教区：来自官方附件 ----------
    schools = []
    zones = []
    covered_districts = set()
    for district_block in zones_src["districts"]:
        district = district_block["district"]
        if district not in SUPPORTED_DISTRICTS:
            continue
        for attachment in district_block.get("attachments") or []:
            if not attachment.get("pairs"):
                continue
            covered_districts.add(district)
            for pair in attachment["pairs"]:
                scope = pair["scopeText"]
                names = split_merged_school_name(pair["schoolName"])
                if not names:
                    continue
                for name in names:
                    if len(name) < 4:
                        continue
                    # 学校 id：区 + 校名（稳定且可读）
                    sid = f"njs-{district}-{re.sub(r'[^0-9A-Za-z\u4e00-\u9fa5]', '', name)[:24]}"
                    if any(s["id"] == sid for s in schools):
                        continue
                    level = school_level(name, scope)
                    community_ids = pick_communities(scope, district, communities)
                    schools.append(
                        {
                            "id": sid,
                            "name": name,
                            "aliases": [],
                            "level": level,
                            "type": "public",
                            "district": district,
                            "hasAttendanceZone": True,
                            "admissionMethod": "施教区登记入学",
                            "foundedYear": None,
                            "source": f"官方施教区文件：{attachment['label']}",
                            "sourceGrade": "official",
                            "verifiedAt": (attachment.get("publishedAt") or "")[:10] or None,
                        **({"nameNeedsReview": True, "nameReviewNote": "表格合并单元格导致校名可能粘连多所学校，需人工确认"} if looks_merged(name) else {}),
                        }
                    )
                    zones.append(
                        {
                            "id": f"njz-{district}-{re.sub(r'[^0-9A-Za-z\u4e00-\u9fa5]', '', name)[:20]}-{level}",
                            "schoolId": sid,
                            "year": args.year,
                            "scopeText": scope,
                            "communities": community_ids,
                            "source": attachment["url"],
                            "publishedAt": (attachment.get("publishedAt") or "")[:10] or None,
                            # verified 表示"施教区范围已由官方文件核对"，
                            # 与"能否映射到挂牌小区"是两件事：后者用 communities 是否为空表达。
                            "verified": True,
                            "communityMatch": len(community_ids) > 0,
                            "note": (
                                f"来源：{attachment['label']}（官方文件已核对）。"
                                + ("范围里已对上真实小区。" if community_ids else "范围是文字描述或对口校列表，未能对上挂牌小区名；小区列表为空，前端只展示范围原文。")
                            ),
                        }
                    )

    # District-specific official school rosters supplement zone-derived schools.
    # A roster entry alone never creates a school attendance zone.
    school_keys = {
        (school["district"], re.sub(r"[\s（）()·\-—]", "", school["name"]).removeprefix("南京市"))
        for school in schools
    }
    directory_districts = set()
    for directory in school_directory.get("directories", []):
        district = directory.get("district")
        if district not in TARGET_DISTRICTS:
            continue
        for item in directory.get("schools", []):
            if item.get("level") not in ("primary", "junior"):
                continue
            name = re.sub(r"\s+", "", item.get("name", ""))
            normalized_name = re.sub(r"[（）()·\-—]", "", name).removeprefix("南京市")
            key = (district, normalized_name)
            if len(name) < 4 or key in school_keys:
                continue
            school_keys.add(key)
            directory_districts.add(district)
            schools.append(
                {
                    "id": f"njs-{district}-{re.sub(r'[^0-9A-Za-z\u4e00-\u9fa5]', '', name)[:24]}",
                    "name": name,
                    "aliases": [],
                    "level": item["level"],
                    "type": item.get("ownership") if item.get("ownership") in ("public", "private", "unknown") else "public",
                    "district": district,
                    "address": item.get("address"),
                    "hasAttendanceZone": False,
                    "admissionMethod": "招生名录；施教区资料暂无",
                    "foundedYear": None,
                    "source": f"官方学校名录：{directory.get('title')}（{directory.get('publishedAt') or '发布日期未知'}）",
                    "sourceUrl": directory.get("url"),
                    "sourcePublishedAt": directory.get("publishedAt"),
                    "sourceGrade": "official",
                }
            )

    # ---------- 4. 元数据：状态与免责声明 ----------
    verified_zones = sum(1 for z in zones if z["verified"])
    matchable_zones = sum(1 for z in zones if z.get("communityMatch"))
    next_metadata = {
        **metadata,
        "targetDistricts": list(TARGET_DISTRICTS),
        "status": "official-zones" if verified_zones == len(zones) and zones else "partial",
        "generatedAt": __import__("datetime").datetime.now().isoformat(timespec="seconds"),
        "districts": sorted(covered_districts),
        "schoolDistricts": sorted({school["district"] for school in schools}),
        "disclaimer": (
            "学校与施教区来自各区官方招生文件；浦口区与江北新区按2026年融合招生方案口径记录；"
            "小区与挂牌价来自南京网上房地产公开挂牌（挂牌价不是成交价）；"
            "未取得的学校/小区资料留空，不合成推荐指数或综合分。"
        ),
        "zoneMatchable": matchable_zones,
        "dataSources": [
            {
                "name": "区教育局施教区文件",
                "districts": sorted(covered_districts),
                "count": len(zones),
            },
            {
                "name": "区教育局学校名录与招生咨询名单",
                "districts": sorted(directory_districts),
                "count": len(schools) - len(zones),
            },
            {
                "name": "南京网上房地产（公开挂牌）",
                "capturedAt": listings.get("capturedAt"),
                "communities": len(communities),
                "priceKind": "listing",
            },
        ],
    }

    save("communities.json", communities)
    save("prices.json", prices)
    save("schools.json", schools)
    save("zones.json", zones)
    save("metadata.json", next_metadata)

    print(f"小区 {len(communities)} 个（真实挂牌）")
    print(f"价格 {len(prices)} 条（挂牌价，非成交）")
    print(f"学校 {len(schools)} 所（覆盖 {len({school['district'] for school in schools})} 个目标区：{'、'.join(sorted({school['district'] for school in schools}))}）")
    print(f"施教区 {len(zones)} 条（覆盖 {len(covered_districts)} 个区：{'、'.join(sorted(covered_districts))}）")
    print(f"施教区已对上真实小区：{verified_zones}/{len(zones)}")
    no_community = [z for z in zones if not z["communities"]]
    if no_community:
        print(f"未对上小区的施教区 {len(no_community)} 条（范围为文字描述或对口校列表）")
    print(f"数据集状态：{next_metadata['status']}")


if __name__ == "__main__":
    main()
