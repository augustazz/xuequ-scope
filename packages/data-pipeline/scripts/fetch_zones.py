#!/usr/bin/env python3
"""
施教区数据抓取（Python）：区教育局公告 → 附件（doc/docx/xlsx）→ 学校/施教区对。

为什么不用 OCR：区教育局的施教区表绝大多数以 Word/Excel 附件发布，
结构化解析比 OCR 准确且稳定。只要附件是图片或扫描件，就记为 needsManual，
不做识别猜测。

用法：
    python3 tools/fetch_zones.py [--year 2026] [--out data/nanjing-2026/sources]

输出：<out>/zone-attachments.json
    {
      "year": 2026, "generatedAt": "...", "totalPairs": N,
      "districts": [
        {"district": "建邺区", "status": "parsed",
         "attachments": [{"url","label","planUrl","publishedAt","format","pairs":[{schoolName,scopeText}]}]}
      ]
    }
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from data_tool import (  # noqa: E402
    ROOT,
    fetch_raw,
    fetch_text,
    find_attachments,
    is_school_name,
    read_doc_lines,
    read_docx_lines,
    read_xlsx_sheets,
    search_notices,
    strip_alias_brackets,
)

CORE_DISTRICTS = ["鼓楼区", "玄武区", "秦淮区", "建邺区", "雨花台区", "栖霞区", "江北新区（浦口区）"]
PLAN_HINT = re.compile(r"(招生入学工作实施办法|招生工作实施方案|义务教育阶段学校招生)")
SCHOOL_SUFFIX = re.compile(r"(小学|中学|学校|校区|分校|小学部|初中部|一贯制)$")
RANGE_HINT = re.compile(r"(以东|以西|以南|以北|路|街|巷|道|号|村|社区|小区|花园|苑|园|广场|公寓|大厦|新村|家园|片区|所辖)")


def is_school(text: str) -> bool:
    return is_school_name(text)


def normalize_school(text: str) -> str:
    """保留学校全名（含别名括号），只压缩空白。"""
    return re.sub(r"\s+", "", text or "")


def is_range(text: str) -> bool:
    value = re.sub(r"\s+", "", text or "")
    if len(value) < 4:
        return False
    # 初中施教区范围是对口小学列表（"A小学、B小学"），以"小学"结尾但仍是范围
    if re.search(r"[、，,;；]", value) and RANGE_HINT.search(value):
        return True
    return not is_school(value) and bool(RANGE_HINT.search(value))


def pairs_from_rows(rows):
    """
    从表格行抽「学校 → 施教区」。
    rows 是 [[cell, cell, ...], ...] 或已合并的文本行。
    表格通常三列：序号 / 学校 / 施教区；也有两列：学校 / 施教区。
    """
    pairs, skipped = [], []
    for row in rows:
        cells = [re.sub(r"\s+", " ", c or "").strip() for c in row]
        cells = [c for c in cells if c]
        if not cells:
            continue
        joined = " ".join(cells)
        if re.match(r"^(附件|序号|学\s*校|施\s*教\s*区|施教区范围|一览表)", joined):
            continue

        # 去掉纯数字序号
        cand = [c for c in cells if not re.fullmatch(r"\d{1,3}", c)]
        if len(cand) >= 2:
            school_cell, range_cell = cand[0], " ".join(cand[1:])
            # 学校名可能带换行（如"南京市金陵河西学校\n湖西街小学"）
            school_cell = school_cell.replace("\n", "")
            if is_school(school_cell) and is_range(range_cell):
                pairs.append({"schoolName": school_cell, "scopeText": range_cell})
                continue
            # 学校名占两行时，可能是"XX学校（小学部）"
            if is_school(school_cell) and not is_range(range_cell):
                skipped.append(f"{school_cell}（范围文本未通过校验）")
                continue
        if len(cand) == 1 and is_school(cand[0]):
            skipped.append(f"{cand[0]}（缺少施教区列）")
    return pairs, skipped


def pairs_from_lines(lines):
    """把纯文本行（.doc 转换结果）配对成学校/范围。"""
    pairs, skipped = [], []
    pending_school, pending_range = None, None

    def flush():
        nonlocal pending_school, pending_range
        if pending_school and pending_range:
            pairs.append({"schoolName": pending_school, "scopeText": pending_range})
        elif pending_school:
            skipped.append(f"{pending_school}（无可识别的施教区范围）")
        pending_school, pending_range = None, None

    for raw in lines or []:
        line = re.sub(r"\s+", " ", raw or "").strip()
        if not line or re.fullmatch(r"\d{1,3}", line):
            continue
        if re.match(r"^(附件\d*[:：]?|序号|学\s*校|施\s*教\s*区|施教区范围)$", line):
            continue
        if is_school(line):
            if pending_school and pending_range:
                flush()
            elif pending_school:
                skipped.append(f"{pending_school}（无可识别的施教区范围）")
            pending_school = line
            continue
        if pending_school and not pending_range and is_range(line):
            pending_range = line
            flush()
            continue
        if pending_school and not pending_range and len(line) <= 12 and re.fullmatch(r"[\u4e00-\u9fa5（）()]+", line):
            pending_school += line
            continue
        if pending_school or pending_range:
            flush()
    flush()
    return pairs, skipped


def pairs_from_numbered_rows(lines):
    """
    处理 python-docx 合并后的表格行：``1 学校名 施教区范围``。
    序号在行首，学校名与范围之间用空格分隔；学校名可能含换行。
    策略：剥掉序号后，从左往右找第一个"像学校名"的前缀。
    """
    pairs, skipped = [], []
    for raw in lines or []:
        line = (raw or "").strip()
        match = re.match(r"^(\d{1,3})\s+(.+)$", line, re.S)
        if not match:
            continue
        body = re.sub(r"\s+", " ", match.group(2)).strip()
        # 逐段加长，找到最短的"学校名"前缀
        tokens = body.split(" ")
        school = None
        rest = ""
        # 学校名可能含括号别名（"南京市金陵中学南湖小学（南京晓庄学院第一实验小学）"），
        # 因此按 token 逐段加长，直到"像学校名且后面还有范围文本"为止。
        for index in range(1, min(len(tokens), 10) + 1):
            candidate = "".join(tokens[:index])
            remainder = " ".join(tokens[index:])
            # 括号未闭合时继续拼接
            if candidate.count("（") > candidate.count("）") or candidate.count("(") > candidate.count(")"):
                continue
            if is_school(candidate):
                if remainder and not is_school(remainder):
                    school, rest = candidate, remainder
                    break
                # 没剩范围时，先记下来，等更长候选（含括号别名）
                school, rest = candidate, remainder
        if school and not rest and len(tokens) > 1:
            # 允许学校名后直接跟"（小学部）"这类后缀
            school = body
            rest = ""
        if school is None:
            # 学校名可能包含括号，且括号内有"别名"：取到第一个完整括号结束为止
            bracket = re.match(r"^(.+?（[^）]*）)\s*(.+)$", body)
            if bracket and is_school(bracket.group(1)):
                school, rest = bracket.group(1), bracket.group(2)
            else:
                skipped.append(f"（无法识别学校名）{body[:30]}")
                continue
        if not rest:
            skipped.append(f"{school}（缺少施教区范围）")
            continue
        if not is_range(rest):
            skipped.append(f"{school}（范围文本未通过校验）")
            continue
        pairs.append({"schoolName": school, "scopeText": rest})
    return pairs, skipped


def pairs_from_html_tables(html, base_url):
    """
    从公告正文的 HTML 表格抽「学校 → 施教区」。
    秦淮区的初中施教区就以两张列表格发布：左列学校、右列对口小学。
    """
    from lxml import html as LH

    pairs, skipped = [], []
    try:
        doc = LH.fromstring(html)
    except Exception:
        return pairs, skipped
    for table in doc.xpath("//table"):
        rows = []
        for row in table.xpath(".//tr"):
            cells = ["".join(c.itertext()).strip() for c in row.xpath("./td|./th")]
            cells = [re.sub(r"\s+", " ", c) for c in cells]
            if any(cells):
                rows.append(cells)
        if len(rows) < 3:
            continue
        # 表头可能写成"学  校 / 施 教 区 范 围"（含全角空格），先去空白再判断
        header = re.sub(r"\s+", "", " ".join(rows[0]))
        if not ("学校" in header and "施教区" in header):
            continue
        for cells in rows[1:]:
            cells = [c for c in cells if c]
            if len(cells) < 2:
                continue
            school, scope = cells[0], " ".join(cells[1:])
            school = re.sub(r"\s+", "", school)
            if is_school(school) and is_range(scope):
                pairs.append({"schoolName": school, "scopeText": scope})
            elif is_school(school):
                skipped.append(f"{school}（范围文本未通过校验）")
    return pairs, skipped


def pairs_from_html_paragraphs(html):
    """从融合招生方案正文中按相邻学校名和施教区段落提取原文。"""
    from html.parser import HTMLParser

    class ParagraphParser(HTMLParser):
        def __init__(self):
            super().__init__()
            self.depth = 0
            self.buffer = []
            self.lines = []

        def handle_starttag(self, tag, attrs):
            if tag == "p":
                self.depth += 1
                if self.depth == 1:
                    self.buffer = []

        def handle_data(self, data):
            if self.depth:
                self.buffer.append(data)

        def handle_endtag(self, tag):
            if tag == "p" and self.depth:
                self.depth -= 1
                if self.depth == 0:
                    self.lines.append("".join(self.buffer).strip())

    parser = ParagraphParser()
    parser.feed(html)
    return pairs_from_lines(parser.lines)


def parse_attachment(path, url):
    """按扩展名解析附件，返回 (pairs, skipped, format)。"""
    lower = path.lower()
    if lower.endswith(".docx"):
        lines = read_docx_lines(path)
        # python-docx 把表格行合并成"序号 学校 施教区"；先按序号行解析，
        # 再回退到普通行配对（有些 docx 是纯段落而非表格）。
        pairs, skipped = pairs_from_numbered_rows(lines)
        if len(pairs) < 3:
            pairs, skipped = pairs_from_lines(lines)
        return pairs, skipped, "docx"
    if lower.endswith(".doc"):
        lines = read_doc_lines(path)
        if lines is None:
            return [], ["doc 需要 macOS textutil"], "doc"
        pairs, skipped = pairs_from_lines(lines)
        return pairs, skipped, "doc"
    if lower.endswith((".xlsx", ".xls")):
        if lower.endswith(".xls"):
            return [], ["xls 暂不支持，请另存为 xlsx"], "xls"
        sheets = read_xlsx_sheets(path)
        pairs, skipped = [], []
        for name, rows in sheets.items():
            p, s = pairs_from_rows(rows)
            pairs.extend(p)
            skipped.extend(s)
        return pairs, skipped, "xlsx"
    return [], [f"不支持的格式：{os.path.splitext(path)[1]}"], "unknown"


def download(url, suffix):
    raw, _, _ = fetch_raw(url, timeout=40)
    tmp_dir = os.path.join(ROOT, '.cache', 'zone-docs')
    os.makedirs(tmp_dir, exist_ok=True)
    safe = re.sub(r"[^0-9A-Za-z]+", "-", url.rsplit("/", 1)[-1])[:40] or "doc"
    path = os.path.join(tmp_dir, f"{safe}{suffix}")
    with open(path, "wb") as handle:
        handle.write(raw)
    return path


def main():
    parser = argparse.ArgumentParser(description="抓取施教区附件并解析")
    parser.add_argument("--year", type=int, default=2026)
    parser.add_argument("--out", default=os.path.join("data", "nanjing-2026", "sources"))
    parser.add_argument("--districts", nargs="*", default=CORE_DISTRICTS)
    args = parser.parse_args()

    out_dir = os.path.join(ROOT, args.out)
    os.makedirs(out_dir, exist_ok=True)
    results = []

    for district in args.districts:
        print(f"[{district}] 查找招生实施办法…")
        plans = []
        for query in (f"{district} {args.year} 招生入学工作实施办法", f"{district} {args.year} 义务教育 招生"):
            try:
                for item in search_notices(query, top=8):
                    # 搜索结果的标题里常夹空格（"秦淮区 初中 招生入学工作实施办法"），统一去空格再匹配
                    title = re.sub(r"\s+", "", item["title"] or "")
                    district_key = re.sub(r"\s+", "", district)
                    if district_key not in title or not PLAN_HINT.search(title):
                        continue
                    if item.get("publishedAt") and not item["publishedAt"].startswith(str(args.year)):
                        continue
                    if any(p["url"] == item["url"] for p in plans):
                        continue
                    plans.append(item)
            except Exception as exc:  # noqa: BLE001
                print(f"  搜索失败：{exc}")

        result = {"district": district, "status": "no-plan", "plans": plans, "attachments": []}
        for plan in plans:
            try:
                html = fetch_text(plan["url"])
            except Exception as exc:  # noqa: BLE001
                print(f"  抓取失败：{plan['url']} {exc}")
                continue
            attachments = [a for a in find_attachments(html, plan["url"]) if not re.search(r"\.pdf$", a["url"], re.I)]
            for attachment in attachments:
                suffix = os.path.splitext(attachment["url"])[1].lower()
                try:
                    path = download(attachment["url"], suffix)
                    pairs, skipped, fmt = parse_attachment(path, attachment["url"])
                except Exception as exc:  # noqa: BLE001
                    result["attachments"].append({**attachment, "planUrl": plan["url"], "error": str(exc), "pairs": []})
                    continue
                # 只保留看起来是施教区表的附件（≥3 对且范围带地理特征）
                looks_like_zone = len(pairs) >= 3 and sum(1 for p in pairs if RANGE_HINT.search(p["scopeText"])) >= 2
                if not looks_like_zone:
                    continue
                result["attachments"].append(
                    {
                        **attachment,
                        "planUrl": plan["url"],
                        "publishedAt": plan.get("publishedAt"),
                        "format": fmt,
                        "pairs": pairs,
                        "skipped": skipped[:30],
                    }
                )
                print(f"  {attachment['label']} → {len(pairs)} 对（{fmt}）")
            # 正文表格也算：秦淮区等把施教区直接做成 HTML 表格
            try:
                html_pairs, html_skipped = pairs_from_html_tables(html, plan["url"])
            except Exception:
                html_pairs, html_skipped = [], []
            if "江北新区" in plan["title"] and "浦口区" in plan["title"]:
                html_pairs, html_skipped = pairs_from_html_paragraphs(html)
            if len(html_pairs) >= 3:
                result["attachments"].append(
                    {
                        "url": plan["url"],
                        "label": "公告正文表格",
                        "planUrl": plan["url"],
                        "publishedAt": plan.get("publishedAt"),
                        "format": "html-table",
                        "pairs": html_pairs,
                        "skipped": html_skipped[:30],
                    }
                )
                print(f"  正文表格 → {len(html_pairs)} 对")
            if result["attachments"]:
                result["status"] = "parsed"
                break
        if result["status"] != "parsed":
            print(f"  未找到施教区附件（可能只有正文或图片）")
        results.append(result)

    total = sum(len(a.get("pairs") or []) for r in results for a in r["attachments"])
    payload = {
        "year": args.year,
        "generatedAt": __import__("datetime").datetime.now().isoformat(timespec="seconds"),
        "note": "施教区范围来自区教育局官方 Word/Excel 附件；结构化解析，未做 OCR 猜测。",
        "totalPairs": total,
        "districts": results,
    }
    out_path = os.path.join(out_dir, "zone-attachments.json")
    with open(out_path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print(f"\n共解析 {total} 对，写入 {out_path}")


if __name__ == "__main__":
    main()
