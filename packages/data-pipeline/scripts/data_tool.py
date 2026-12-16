#!/usr/bin/env python3
"""
数据处理工具集（Python）——把这次抓取/解析中沉淀的能力做成可复用 CLI。

用法：
    python3 tools/data_tool.py <命令> [参数]

命令：
    http <url> [--out 文件]      抓页面/文件（UA、超时、重试），可保存
    search <关键词> [--top N]     南京市政府站内搜索（发现公告）
    notice <url>                 抓公告正文 + 附件链接
    attachments <url>            列出公告页的文档附件（doc/docx/pdf/xls）
    docx <文件> [--json]         解析 .docx（python-docx，含表格单元格）
    doc <文件> [--json]          解析 .doc（macOS textutil）
    table <文件> [--json]        把 Word 附件解析成「学校 → 施教区」对
    csv <文件>                   预览 CSV（pandas）
    xlsx <文件>                  预览 xlsx 的 sheet 与表头
    pdf <文件> [--pages N]       抽取 PDF 前 N 页文本

依赖：Python 3.9+；docx/xlsx/pdf 解析需要 python-docx、openpyxl、pypdf（工作区运行时已带）。
网络只用标准库 urllib，不引入 requests。
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from html import unescape
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
SEARCH_ENDPOINT = "https://www.nanjing.gov.cn/igs/front/search.jhtml"
SEARCH_CONFIG = "https://www.nanjing.gov.cn/site/zgnj/_searchConfig.js"

# ---------------------------------------------------------------- 输出


def emit(value):
    if isinstance(value, str):
        print(value)
    else:
        print(json.dumps(value, ensure_ascii=False, indent=2))


def die(message):
    print(f"错误：{message}", file=sys.stderr)
    sys.exit(1)


# ---------------------------------------------------------------- HTTP


def fetch_raw(url, timeout=25, retries=1):
    """抓取 URL，返回 (bytes, content_type, final_url)。带 UA、超时、重试。"""
    last = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": UA,
                    "Accept-Language": "zh-CN,zh;q=0.9",
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                },
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read(), resp.headers.get("content-type", ""), resp.geturl()
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError) as exc:
            last = exc
            if attempt < retries:
                time.sleep(1.0 * (attempt + 1))
    raise last


def fetch_text(url, timeout=25, retries=1):
    raw, _, _ = fetch_raw(url, timeout=timeout, retries=retries)
    return raw.decode("utf-8", errors="ignore")


# ---------------------------------------------------------------- HTML 解析


class TextExtractor(HTMLParser):
    """把 HTML 转成可读文本：块级标签换行，跳过 script/style。"""

    BLOCK = {"p", "div", "tr", "li", "h1", "h2", "h3", "h4", "h5", "h6", "br", "table"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1
        elif tag in self.BLOCK:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.skip > 0:
            self.skip -= 1
        elif tag in self.BLOCK:
            self.parts.append("\n")

    def handle_data(self, data):
        if self.skip == 0:
            self.parts.append(data)

    def text(self):
        raw = "".join(self.parts)
        lines = [re.sub(r"[ \t\u3000]+", " ", line).strip() for line in raw.splitlines()]
        return "\n".join(line for line in lines if line)


def html_to_text(html):
    extractor = TextExtractor()
    extractor.feed(html)
    return extractor.text()


DOC_EXT = re.compile(r"\.(docx?|pdf|xlsx?)$", re.I)


def find_attachments(html, base_url):
    """列出页面上的文档附件（doc/docx/pdf/xls）。"""
    attachments = []
    seen = set()
    for match in re.finditer(r'<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)</a>', html, re.I):
        href, label = match.group(1), re.sub(r"<[^>]+>", "", match.group(2)).strip()
        if not DOC_EXT.search(href):
            continue
        url = urllib.parse.urljoin(base_url, href)
        if url in seen:
            continue
        seen.add(url)
        attachments.append({"url": url, "label": unescape(label)})
    return attachments


# ---------------------------------------------------------------- 站内搜索


def resolve_site_code():
    try:
        text = fetch_text(SEARCH_CONFIG, timeout=15)
        match = re.search(r'"code"\s*:\s*"([0-9a-f]{16,})"', text, re.I)
        if match:
            return match.group(1)
    except Exception:
        pass
    return None


def search_notices(keyword, top=10, page_size=None):
    code = resolve_site_code()
    if not code:
        die("站内搜索 code 读取失败")
    params = urllib.parse.urlencode(
        {
            "code": code,
            "searchWord": keyword,
            "siteId": 10,
            "pageNum": 1,
            "pageSize": page_size or top,
        }
    )
    data = json.loads(fetch_text(f"{SEARCH_ENDPOINT}?{params}"))
    items = (data.get("page") or {}).get("content") or []
    result = []
    for item in items[:top]:
        title = re.sub(r"<[^>]+>", "", item.get("title") or "")
        result.append(
            {
                "publishedAt": (item.get("trs_time") or "")[:10] or None,
                "publisher": item.get("fbjg"),
                "title": unescape(title).strip(),
                "url": item.get("url"),
            }
        )
    return result


# ---------------------------------------------------------------- Word / Excel


def read_docx_lines(path):
    """用 python-docx 读段落与表格单元格，按文档顺序返回文本行。"""
    from docx import Document

    document = Document(path)
    lines = []
    body = document.element.body
    # 按文档顺序遍历段落与表格
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    for child in body.iterchildren():
        tag = child.tag.split("}")[-1]
        if tag == "p":
            text = Paragraph(child, document).text.strip()
            if text:
                lines.append(text)
        elif tag == "tbl":
            table = Table(child, document)
            for row in table.rows:
                cells = [cell.text.strip() for cell in row.cells]
                if any(cells):
                    lines.append(" ".join(c for c in cells if c))
    return lines


def read_doc_lines(path):
    """用 macOS textutil 把 .doc 转文本；非 macOS 返回 None。"""
    if sys.platform != "darwin":
        return None
    with tempfile.TemporaryDirectory() as tmp:
        out = os.path.join(tmp, "out.txt")
        try:
            subprocess.run(
                ["/usr/bin/textutil", "-convert", "txt", path, "-output", out],
                check=True,
                capture_output=True,
            )
            with open(out, encoding="utf-8", errors="ignore") as handle:
                return [line.strip() for line in handle if line.strip()]
        except Exception:
            return None


def read_xlsx_sheets(path):
    from openpyxl import load_workbook

    workbook = load_workbook(path, read_only=True, data_only=True)
    sheets = {}
    for name in workbook.sheetnames:
        sheet = workbook[name]
        rows = []
        for row in sheet.iter_rows(values_only=True):
            values = [str(v).strip() if v is not None else "" for v in row]
            if any(values):
                rows.append(values)
        sheets[name] = rows
    return sheets


# ---------------------------------------------------------------- 施教区配对

SCHOOL_SUFFIX = re.compile(r"(小学|中学|学校|校区|分校|小学部|初中部|幼儿园|一贯制)$")
RANGE_HINT = re.compile(
    r"(以东|以西|以南|以北|路|街|巷|道|号|村|社区|小区|花园|苑|园|广场|公寓|大厦|新村|家园|片区|所辖)"
)


def strip_alias_brackets(text):
    """去掉学校名末尾的别名/校区括号，如"（原南京市XX小学）""（小学部）"。"""
    value = re.sub(r"\s+", "", text or "")
    while True:
        stripped = re.sub(r"[（(][^（）()]*[）)]$", "", value)
        if stripped == value:
            return value
        value = stripped


def is_school_name(text):
    """判断是否是学校名；容忍末尾带括号别名或校区后缀。"""
    value = re.sub(r"\s+", "", text or "")
    if not (4 <= len(value) <= 60):
        return False
    if value in ("学校", "学校名称", "施教区", "序号", "合计"):
        return False
    if SCHOOL_SUFFIX.search(value):
        return True
    # 末尾是括号：看括号前是否以学校后缀结尾
    base = strip_alias_brackets(value)
    return bool(base != value and SCHOOL_SUFFIX.search(base))


def is_range_text(text):
    """判断是否是施教区范围文本。

    注意：初中施教区的范围常写成"对口小学列表"（如"南京市游府西街小学、南京市慧园街小学"），
    这种文本以"小学"结尾，不能只靠 is_school_name 判断；只要含多个学校的顿号列表或地理特征，就算范围。
    """
    value = re.sub(r"\s+", "", text or "")
    if len(value) < 4:
        return False
    # 多个学校用顿号/逗号列举 → 是对口小学列表，属于范围
    if re.search(r"[、，,;；]", value) and RANGE_HINT.search(value):
        return True
    if is_school_name(value):
        return False
    return bool(RANGE_HINT.search(value))


def pair_schools_with_ranges(lines):
    """把 Word/表格行配对成 [{schoolName, scopeText}]。只做结构化抽取，不猜测。"""
    cleaned = []
    for raw in lines or []:
        line = re.sub(r"\s+", " ", raw or "").strip()
        if not line:
            continue
        if re.match(r"^(附件\d*[:：]?|序号|学\s*校|学 校|施\s*教\s*区|施教区范围|施教区)$", line):
            continue
        if re.fullmatch(r"\d{1,3}", line):
            continue
        cleaned.append(line)

    pairs, skipped = [], []
    pending_school = None
    pending_range = None

    def flush():
        nonlocal pending_school, pending_range
        if pending_school and pending_range:
            pairs.append({"schoolName": pending_school, "scopeText": pending_range})
        elif pending_school:
            skipped.append(f"{pending_school}（无可识别的施教区范围）")
        elif pending_range:
            skipped.append(f"（范围无对应学校）{pending_range[:30]}")
        pending_school = None
        pending_range = None

    def is_fragment(line):
        return (
            2 <= len(line) <= 12
            and re.fullmatch(r"[\u4e00-\u9fa5（）()]+", line) is not None
            and not RANGE_HINT.search(line)
        )

    for line in cleaned:
        if is_school_name(line):
            if pending_school and pending_range:
                flush()
            elif pending_school:
                skipped.append(f"{pending_school}（无可识别的施教区范围）")
            pending_school = line
            continue
        if pending_school and not pending_range and is_fragment(line) and re.search(r"（|）|校区|部", line):
            pending_school += line
            continue
        if pending_school and not pending_range and is_range_text(line):
            pending_range = line
            flush()
            continue
        if not pending_school and is_fragment(line):
            pending_school = line
            continue
        if pending_school and not pending_range and is_fragment(line):
            pending_school += line
            continue
        if pending_school or pending_range:
            flush()
    flush()
    return pairs, skipped


# ---------------------------------------------------------------- 命令


def cmd_http(args):
    raw, content_type, final_url = fetch_raw(args.url)
    saved = None
    if args.out:
        target = os.path.abspath(os.path.join(ROOT, args.out))
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "wb") as handle:
            handle.write(raw)
        saved = target
    result = {"url": args.url, "finalUrl": final_url, "contentType": content_type, "bytes": len(raw), "saved": saved}
    if not saved and not args.json:
        result["text"] = raw.decode("utf-8", errors="ignore")[:4000]
    return result


def cmd_search(args):
    return search_notices(args.keyword, top=args.top)


def cmd_notice(args):
    html = fetch_text(args.url)
    return {
        "url": args.url,
        "textLength": len(html_to_text(html)),
        "text": html_to_text(html)[: args.limit],
        "attachments": find_attachments(html, args.url),
    }


def cmd_attachments(args):
    html = fetch_text(args.url)
    return find_attachments(html, args.url)


def cmd_docx(args):
    lines = read_docx_lines(args.file)
    return {"file": args.file, "lines": len(lines), "preview": lines[: args.limit]}


def cmd_doc(args):
    lines = read_doc_lines(args.file)
    if lines is None:
        die("textutil 转换失败（非 macOS 或文件损坏）")
    return {"file": args.file, "lines": len(lines), "preview": lines[: args.limit]}


def cmd_table(args):
    if args.file.lower().endswith(".docx"):
        lines = read_docx_lines(args.file)
        fmt = "docx"
    else:
        lines = read_doc_lines(args.file)
        fmt = "doc"
    if lines is None:
        die("无法解析该文件")
    pairs, skipped = pair_schools_with_ranges(lines)
    return {
        "file": args.file,
        "format": fmt,
        "pairs": len(pairs),
        "skipped": len(skipped),
        "schools": pairs,
        "skippedDetail": skipped,
    }


def cmd_csv(args):
    import pandas as pd

    df = pd.read_csv(args.file)
    return {"file": args.file, "rows": len(df), "headers": list(df.columns), "preview": df.head(5).to_dict("records")}


def cmd_xlsx(args):
    sheets = read_xlsx_sheets(args.file)
    return {
        "file": args.file,
        "sheets": {
            name: {"rows": len(rows), "preview": rows[:5]} for name, rows in sheets.items()
        },
    }


def cmd_pdf(args):
    from pypdf import PdfReader

    reader = PdfReader(args.file)
    pages = []
    for index, page in enumerate(reader.pages[: args.pages]):
        pages.append({"page": index + 1, "text": (page.extract_text() or "")[: args.limit]})
    return {"file": args.file, "pages": len(reader.pages), "extracted": pages}


COMMANDS = {
    "http": cmd_http,
    "search": cmd_search,
    "notice": cmd_notice,
    "attachments": cmd_attachments,
    "docx": cmd_docx,
    "doc": cmd_doc,
    "table": cmd_table,
    "csv": cmd_csv,
    "xlsx": cmd_xlsx,
    "pdf": cmd_pdf,
}


def build_parser():
    parser = argparse.ArgumentParser(
        prog="data_tool.py",
        description="数据处理工具集：抓取、解析公告/Word/Excel/PDF、配对施教区",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例：
  python3 tools/data_tool.py search "鼓楼区 2026 施教区" --top 5
  python3 tools/data_tool.py notice "https://www.njyh.gov.cn/..."
  python3 tools/data_tool.py table /tmp/qx.doc --json
  python3 tools/data_tool.py docx /tmp/jianye.docx --json
""",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    def add(name, *fields):
        item = sub.add_parser(name)
        for field in fields:
            item.add_argument(field)
        item.add_argument("--json", action="store_true", help="输出 JSON")
        item.add_argument("--limit", type=int, default=60)
        return item

    item = add("http", "url")
    item.add_argument("--out")
    item = add("search", "keyword")
    item.add_argument("--top", type=int, default=10)
    add("notice", "url")
    add("attachments", "url")
    add("docx", "file")
    add("doc", "file")
    add("table", "file")
    add("csv", "file")
    add("xlsx", "file")
    item = add("pdf", "file")
    item.add_argument("--pages", type=int, default=3)
    return parser


def main():
    args = build_parser().parse_args()
    handler = COMMANDS.get(args.command)
    if handler is None:
        die(f"未知命令：{args.command}")
    try:
        result = handler(args)
    except SystemExit:
        raise
    except Exception as exc:  # noqa: BLE001
        die(str(exc))
    emit(result)


if __name__ == "__main__":
    main()
