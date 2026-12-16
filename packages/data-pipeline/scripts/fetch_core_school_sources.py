#!/usr/bin/env python3
"""Fetch official school rosters that use district-specific formats."""
from __future__ import annotations

import argparse
import html
import json
import os
import re
import urllib.parse
import urllib.request
import zipfile
import io
import xml.etree.ElementTree as ET
from html.parser import HTMLParser


SOURCES = {
    "鼓楼区": [
        {
            "url": "http://www.njgl.gov.cn/glqrmzf/202605/t20260508_5836429.html",
            "level": "primary",
            "publishedAt": "2026-05-08",
            "title": "南京市鼓楼区2026年小学招生入学工作实施办法",
            "kind": "consultation-table",
        },
        {
            "url": "http://www.njgl.gov.cn/glqrmzf/202605/t20260508_5836433.html",
            "level": "junior",
            "publishedAt": "2026-05-08",
            "title": "南京市鼓楼区2026年初中招生入学工作实施办法",
            "kind": "consultation-table",
        },
    ],
    "雨花台区": [
        {
            "url": "http://www.njyh.gov.cn/yhtqrmzf/202404/t20240403_4201922.html",
            "publishedAt": "2024-04-03",
            "title": "雨花台区教育系统机构名录",
            "kind": "institution-table",
        },
    ],
    "栖霞区": [
        {
            "url": "https://www.njqxq.gov.cn/qxqrmzf/202605/t20260518_5842091.html",
            "publishedAt": "2026-05-18",
            "title": "栖霞区2026年义务教育学校招生咨询电话汇总",
            "kind": "consultation-xlsx",
        },
    ],
}


class TableParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables = []
        self.table = None
        self.row = None
        self.cell = None

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if tag == "table":
            self.table = []
        elif tag == "tr" and self.table is not None:
            self.row = []
        elif tag in ("td", "th") and self.row is not None:
            self.cell = []
        elif tag in ("br",) and self.cell is not None:
            self.cell.append(" ")

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag in ("td", "th") and self.cell is not None:
            value = re.sub(r"\s+", " ", html.unescape("".join(self.cell))).strip()
            self.row.append(value)
            self.cell = None
        elif tag == "tr" and self.row is not None:
            if any(self.row):
                self.table.append(self.row)
            self.row = None
        elif tag == "table" and self.table is not None:
            self.tables.append(self.table)
            self.table = None


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 xuequ-scope-data-pipeline"})
    with urllib.request.urlopen(request, timeout=40) as response:
        return response.read().decode("utf-8", errors="replace")


def parse_gulou(tables, level):
    schools = []
    for rows in tables:
        flattened = " ".join(" ".join(row) for row in rows)
        if "咨询地点" not in flattened or "咨询电话" not in flattened:
            continue
        for row in rows:
            for name in row:
                value = re.sub(r"\s+", "", name)
                if not re.search(r"(小学|小学部|初中|初中部|中学|中学部|学校|分校)$", value):
                    continue
                if value in ("报名咨询地点", "咨询地点", "同上"):
                    continue
                private = "民办" in value
                schools.append({
                    "name": value,
                    "address": None,
                    "schoolType": f"{'民办' if private else '公办'}{'小学' if level == 'primary' else '初中'}",
                    "ownership": "private" if private else "public",
                    "levelWord": "小学" if level == "primary" else "初中",
                    "level": level,
                    "hasAttendanceZone": False,
                })
        break
    return schools


def parse_yuhua(tables):
    schools = []
    for rows in tables:
        header = "".join(rows[0]) if rows else ""
        if not all(value in header for value in ("办学类型", "单位名称", "类别", "地址")):
            continue
        for row in rows[1:]:
            if len(row) < 5:
                continue
            ownership, name, category, address = row[1:5]
            category = re.sub(r"\s+", "", category)
            if not re.search(r"小学|初中|九年一贯|完全中学", category):
                continue
            level = "junior" if re.search(r"初中|完全中学", category) else "primary"
            private = "民办" in ownership
            schools.append({
                "name": re.sub(r"\s+", "", name),
                "address": address,
                "schoolType": f"{'民办' if private else '公办'}{category}",
                "ownership": "private" if private else "public",
                "levelWord": category,
                "level": level,
                "hasAttendanceZone": False,
            })
        break
    return schools


def parse_xlsx_rows(raw, sheet_path):
    archive = zipfile.ZipFile(io.BytesIO(raw))
    namespace = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    shared = ["".join(item.itertext()) for item in ET.fromstring(archive.read("xl/sharedStrings.xml")).findall("m:si", namespace)]
    root = ET.fromstring(archive.read(sheet_path))
    result = []
    for row in root.findall(".//m:row", namespace):
        values = {}
        for cell in row.findall("m:c", namespace):
            column = re.match(r"([A-Z]+)", cell.attrib.get("r", ""))
            if not column:
                continue
            value = cell.find("m:v", namespace)
            if value is None:
                continue
            text = shared[int(value.text)] if cell.attrib.get("t") == "s" else value.text
            values[column.group(1)] = text.strip()
        result.append(values)
    return result


def parse_qixia_workbook(raw):
    schools = []
    for sheet_path, level in (("xl/worksheets/sheet1.xml", "primary"), ("xl/worksheets/sheet2.xml", "junior")):
        rows = parse_xlsx_rows(raw, sheet_path)
        for row in rows:
            name_cell = row.get("B", "")
            if not name_cell or "学校" not in name_cell and not re.search(r"小学|中学", name_cell):
                continue
            for raw_name in re.split(r"[\n、；;]+", name_cell):
                name = re.sub(r"\s+", "", raw_name).strip()
                if len(name) < 4 or not re.search(r"(小学|小学部|中学|初中|学校|分校|校区)$", name):
                    continue
                private = "民办" in name
                schools.append({
                    "name": name,
                    "address": None,
                    "schoolType": f"{'民办' if private else '待核性质'}{'小学' if level == 'primary' else '初中'}",
                    "ownership": "private" if private else "unknown",
                    "levelWord": "小学" if level == "primary" else "初中",
                    "level": level,
                    "hasAttendanceZone": False,
                })
    unique = {}
    for school in schools:
        unique[(school["level"], school["name"])] = school
    return list(unique.values())


def main():
    parser = argparse.ArgumentParser(description="采集鼓楼、雨花台官方学校名录")
    parser.add_argument("--out", default="data/nanjing-2026/sources/school-directory.json")
    args = parser.parse_args()
    directories = []
    for district, sources in SOURCES.items():
        for source in sources:
            page = fetch(source["url"])
            if source["kind"] == "consultation-xlsx":
                workbook_match = re.search(r"href=[\"']([^\"']+\.xlsx)[\"']", page, re.I)
                if not workbook_match:
                    raise RuntimeError(f"官方招生问答中没有找到 Excel 附件：{source['url']}")
                workbook_path = workbook_match.group(1)
                workbook_url = urllib.parse.urljoin(source["url"], workbook_path)
                raw = urllib.request.urlopen(urllib.request.Request(workbook_url, headers={"User-Agent": "Mozilla/5.0 xuequ-scope-data-pipeline"}), timeout=40).read()
                schools = parse_qixia_workbook(raw)
                source = {**source, "url": workbook_url}
            else:
                tables = TableParser()
                tables.feed(page)
                schools = parse_gulou(tables.tables, source["level"]) if source["kind"] == "consultation-table" else parse_yuhua(tables.tables)
            if not schools:
                raise RuntimeError(f"未能从官方页面解析学校名录：{source['url']}")
            directories.append({
                "district": district,
                "title": source["title"],
                "url": source["url"],
                "publishedAt": source["publishedAt"],
                "schools": schools,
                "needsManual": False,
            })
            print(f"{district} {source['level'] if source.get('level') else 'K12'}：{len(schools)} 所")

    output_path = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, encoding="utf-8") as source_file:
        payload = json.load(source_file)
    by_url = {directory["url"]: directory for directory in payload.get("directories", [])}
    for directory in directories:
        by_url[directory["url"]] = directory
    payload["generatedAt"] = __import__("datetime").datetime.now().isoformat(timespec="seconds")
    payload["directories"] = list(by_url.values())
    with open(output_path, "w", encoding="utf-8") as output:
        json.dump(payload, output, ensure_ascii=False, indent=2)
        output.write("\n")


if __name__ == "__main__":
    main()
