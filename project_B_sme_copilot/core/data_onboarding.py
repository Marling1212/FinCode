"""Messy Excel (.xlsx) / CSV / TSV parser and AI-assisted data onboarding engine.

Allows SME customers to upload or paste scattered, messy spreadsheets:
1. Vendor Address Book (廠商通訊錄)
2. Payment & Invoice History / Pending Requests (歷史已付款與待付請款)
3. Export Orders & 30-Day Cashflow Plan (外銷應收與本月支出)

Architecture boundary:
- Amazon Bedrock (when configured, <1 RPS) or local heuristic matcher maps messy
  column headers to canonical schema fields.
- All numeric values, ROC-to-AD dates (e.g. 115/11/26 -> 2026-11-26), Chinese
  units (e.g. 19.8萬 -> 198000), and risk classifications are normalized
  deterministically in code.
"""

from __future__ import annotations

import csv
import io
import json
import re
import urllib.error
import xml.etree.ElementTree as ET
import zipfile
from typing import Any
from xml.sax.saxutils import escape as xml_escape

from .bedrock_client import _call_bedrock_converse, _extract_json_block
from .config import load_bedrock_config


def _col_letters_to_index(letters: str) -> int:
    idx = 0
    for ch in letters.upper():
        if "A" <= ch <= "Z":
            idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def parse_xlsx_bytes(data: bytes) -> list[list[str]]:
    """Parse first worksheet of an .xlsx file using Python stdlib only."""
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.iter():
                if si.tag.endswith("}si") or si.tag == "si":
                    parts = [
                        t.text or ""
                        for t in si.iter()
                        if t.tag.endswith("}t") or t.tag == "t"
                    ]
                    shared_strings.append("".join(parts))

        sheet_names = sorted(
            n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
        )
        if not sheet_names:
            raise ValueError("Excel 檔案內找不到工作表 (sheet1.xml)")

        ws_root = ET.fromstring(zf.read(sheet_names[0]))
        rows: list[list[str]] = []
        for row_el in ws_root.iter():
            if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                continue
            row_cells: dict[int, str] = {}
            max_col = -1
            for c_el in row_el:
                if not (c_el.tag.endswith("}c") or c_el.tag == "c"):
                    continue
                ref = c_el.attrib.get("r", "")
                col_match = re.match(r"([A-Za-z]+)", ref)
                col_idx = _col_letters_to_index(col_match.group(1)) if col_match else (max_col + 1)
                max_col = max(max_col, col_idx)

                cell_type = c_el.attrib.get("t", "")
                val_str = ""
                if cell_type == "inlineStr":
                    val_str = "".join(
                        t.text or ""
                        for t in c_el.iter()
                        if t.tag.endswith("}t") or t.tag == "t"
                    )
                else:
                    v_el = next(
                        (child for child in c_el if child.tag.endswith("}v") or child.tag == "v"),
                        None,
                    )
                    if v_el is not None and v_el.text is not None:
                        raw_v = v_el.text.strip()
                        if cell_type == "s":
                            s_idx = int(raw_v)
                            val_str = shared_strings[s_idx] if 0 <= s_idx < len(shared_strings) else raw_v
                        else:
                            val_str = raw_v
                row_cells[col_idx] = val_str.strip()

            if max_col >= 0:
                row_list = [row_cells.get(i, "") for i in range(max_col + 1)]
                if any(cell != "" for cell in row_list):
                    rows.append(row_list)
        return rows


def parse_csv_or_tsv_text(text: str) -> list[list[str]]:
    """Parse CSV or tab-separated Excel paste text cleanly."""
    cleaned = (text or "").lstrip("\ufeff").strip()
    if not cleaned:
        return []
    first_line = cleaned.splitlines()[0]
    delimiter = "\t" if "\t" in first_line and first_line.count("\t") >= first_line.count(",") else ","
    reader = csv.reader(io.StringIO(cleaned), delimiter=delimiter)
    return [[cell.strip() for cell in row] for row in reader if any(c.strip() for c in row)]


def generate_xlsx_bytes(rows: list[list[Any]], sheet_name: str = "Sheet1") -> bytes:
    """Create a valid minimal .xlsx file using Python stdlib only."""
    buf = io.BytesIO()

    def col_name(idx: int) -> str:
        res = ""
        n = idx + 1
        while n > 0:
            n, rem = divmod(n - 1, 26)
            res = chr(65 + rem) + res
        return res

    row_xml_parts: list[str] = []
    for r_idx, row in enumerate(rows, start=1):
        cells_xml: list[str] = []
        for c_idx, val in enumerate(row):
            ref = f"{col_name(c_idx)}{r_idx}"
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                cells_xml.append(f'<c r="{ref}"><v>{val}</v></c>')
            else:
                txt = xml_escape(str(val if val is not None else ""))
                cells_xml.append(f'<c r="{ref}" t="inlineStr"><is><t>{txt}</t></is></c>')
        row_xml_parts.append(f'<row r="{r_idx}">{"".join(cells_xml)}</row>')

    sheet_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<sheetData>{"".join(row_xml_parts)}</sheetData>'
        "</worksheet>"
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<sheets><sheet name="{xml_escape(sheet_name)}" sheetId="1" r:id="rId1"/></sheets>'
        "</workbook>"
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        "</Types>"
    )
    rels_root = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        "</Relationships>"
    )

    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels_root)
        zf.writestr("xl/workbook.xml", workbook_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        zf.writestr("xl/worksheets/sheet1.xml", sheet_xml)
    return buf.getvalue()


def normalize_twd_amount(raw: Any) -> int:
    """Parse messy money strings like '19.8萬', 'NT$ 1,280,000', '68萬元' deterministically."""
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        return int(round(raw))
    s = str(raw or "").strip()
    if not s:
        return 0
    is_wan = "萬" in s
    m = re.search(r"[-+]?[\d,]+(?:\.\d+)?", s)
    if not m:
        return 0
    val = float(m.group(0).replace(",", ""))
    if is_wan:
        val *= 10000
    return int(round(val))


def normalize_roc_or_ad_date(raw: Any) -> str:
    """Convert ROC dates (e.g. '115/11/26' or '115.11.26') or AD dates to YYYY-MM-DD."""
    s = str(raw or "").strip()
    m = re.search(r"(\d{2,4})[./-](\d{1,2})[./-](\d{1,2})", s)
    if not m:
        return s or "2026-12-04"
    yr, mo, dy = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if yr < 1900:
        yr += 1911
    return f"{yr:04d}-{mo:02d}-{dy:02d}"


def split_contact_and_phone(raw_contact: str, raw_phone: str = "") -> tuple[str, str]:
    """Extract clean contact name & phone even if stuffed into one messy cell."""
    combined = f"{raw_contact} {raw_phone}".strip()
    phone_m = re.search(r"09\d{2}[-\s]?\d{3}[-\s]?\d{3}|0\d[-\s]?\d{3,4}[-\s]?\d{4}", combined)
    phone = phone_m.group(0).strip() if phone_m else (raw_phone.strip() or "02-5555-0100")
    name_clean = re.sub(r"09\d{2}[-\s]?\d{3}[-\s]?\d{3}|0\d[-\s]?\d{3,4}[-\s]?\d{4}", "", raw_contact or "")
    name_clean = re.sub(r"[()（）/:：]", " ", name_clean).strip()
    return (name_clean or "聯絡窗口", phone)


def _heuristic_map_headers(headers: list[str], schema_hints: dict[str, list[str]]) -> dict[str, int]:
    """Map messy spreadsheet column headers to canonical keys by keyword priority."""
    mapping: dict[str, int] = {}
    for canonical, keywords in schema_hints.items():
        for kw in keywords:
            kw_low = kw.lower()
            matched_idx = next(
                (idx for idx, h in enumerate(headers) if kw_low in h.lower()),
                None,
            )
            if matched_idx is not None:
                mapping[canonical] = matched_idx
                break
    return mapping


def _ai_map_headers_with_bedrock(
    vendor_headers: list[str],
    payment_headers: list[str],
    cashflow_headers: list[str],
    use_cloud_ai: bool = True,
) -> dict[str, Any]:
    """Ask Bedrock to semantically map messy headers; seamlessly falls back offline."""
    cfg = load_bedrock_config()
    if not use_cloud_ai or not cfg.is_cloud_configured:
        return {"provider": "local_heuristic_mapper", "used_bedrock": False}

    sys_prompt = (
        "你是企業資料表欄位對應助手。請把使用者提供的三份雜亂 Excel 表頭名稱，"
        "對應到標準欄位名稱，只輸出 JSON 物件（不可編造資料）。\n"
        "格式：{\"vendors\": {\"supplier_name\": 原欄名或null, \"bank\": ..., \"account\": ..., "
        "\"trusted_contact\": ..., \"trusted_phone\": ..., \"trusted_email\": ..., \"avg_amount\": ...}, "
        "\"payments\": {\"supplier_name\": ..., \"invoice_no\": ..., \"amount\": ..., \"due_date\": ..., "
        "\"status\": ..., \"sender_email\": ..., \"email_body\": ..., \"acceptance\": ...}, "
        "\"cashflow\": {\"item_type\": ..., \"name\": ..., \"currency\": ..., \"total_amt\": ..., "
        "\"paid_amt\": ..., \"orig_week\": ..., \"new_week\": ..., \"note\": ...}}"
    )
    user_prompt = (
        f"廠商通訊錄表頭: {json.dumps(vendor_headers, ensure_ascii=False)}\n"
        f"請款與已付紀錄表頭: {json.dumps(payment_headers, ensure_ascii=False)}\n"
        f"現金流與訂單表頭: {json.dumps(cashflow_headers, ensure_ascii=False)}"
    )
    try:
        res = _call_bedrock_converse(sys_prompt, user_prompt, cfg, max_tokens=500)
        parsed = _extract_json_block(res["text"])
        if parsed:
            return {
                "provider": "amazon_bedrock",
                "model_id": cfg.model_id,
                "used_bedrock": True,
                "latency_ms": res["latency_ms"],
                "header_map_names": parsed,
            }
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, RuntimeError, KeyError):
        pass
    return {"provider": "local_heuristic_mapper", "used_bedrock": False}


def _apply_ai_name_map(
    headers: list[str],
    ai_names: dict[str, Any] | None,
    fallback_hints: dict[str, list[str]],
) -> dict[str, int]:
    idx_map = _heuristic_map_headers(headers, fallback_hints)
    if isinstance(ai_names, dict):
        for canonical, col_name in ai_names.items():
            if isinstance(col_name, str) and col_name in headers:
                idx_map[canonical] = headers.index(col_name)
    return idx_map


def _cell(row: list[str], idx: int | None) -> str:
    if idx is None or idx < 0 or idx >= len(row):
        return ""
    return str(row[idx]).strip()


def normalize_messy_datasets(
    vendor_rows: list[list[str]],
    payment_rows: list[list[str]],
    cashflow_rows: list[list[str]],
    company_name: str = "海味鮮食品加工股份有限公司（匯入整理）",
    starting_cash_twd: int = 1650000,
    use_cloud_ai: bool = True,
) -> dict[str, Any]:
    """Turn 3 messy spreadsheet tables into clean, deterministic Copilot state."""
    v_headers = vendor_rows[0] if vendor_rows else []
    p_headers = payment_rows[0] if payment_rows else []
    c_headers = cashflow_rows[0] if cashflow_rows else []

    ai_meta = _ai_map_headers_with_bedrock(v_headers, p_headers, c_headers, use_cloud_ai=use_cloud_ai)
    ai_names = ai_meta.get("header_map_names", {}) if isinstance(ai_meta, dict) else {}

    v_map = _apply_ai_name_map(
        v_headers,
        ai_names.get("vendors"),
        {
            "supplier_name": ["廠商", "供應商", "公司", "對象", "supplier", "vendor"],
            "bank": ["銀行", "行庫", "bank"],
            "account": ["帳號", "帳戶", "戶頭", "account"],
            "trusted_contact": ["窗口", "聯絡人", "連絡人", "contact", "老闆"],
            "trusted_phone": ["電話", "手機", "市話", "phone", "tel"],
            "trusted_email": ["信箱", "email", "mail"],
            "avg_amount": ["平均", "均價", "往常", "avg"],
            "past_count": ["次數", "筆數", "count"],
        },
    )
    p_map = _apply_ai_name_map(
        p_headers,
        ai_names.get("payments"),
        {
            "supplier_name": ["廠商", "供應商", "對象", "supplier", "vendor"],
            "invoice_no": ["發票", "單號", "invoice"],
            "amount": ["金額", "貨款", "款項", "amount"],
            "due_date": ["日期", "到期", "匯款日", "date"],
            "status": ["狀態", "進度", "類別", "status"],
            "sender_email": ["寄件", "來信信箱", "sender"],
            "email_body": ["信件", "對話", "摘錄", "內文", "內容", "body", "來信", "說明", "備註"],
            "acceptance": ["驗收", "簽收", "acceptance"],
            "tx_ref": ["流水", "序號", "tx"],
        },
    )
    c_map = _apply_ai_name_map(
        c_headers,
        ai_names.get("cashflow"),
        {
            "item_type": ["類型", "收支", "類別", "type"],
            "name": ["名稱", "客戶", "項目", "說明", "buyer", "name"],
            "currency": ["幣別", "currency"],
            "total_amt": ["總額", "金額", "total", "amount"],
            "paid_amt": ["已付", "已收", "訂金", "paid"],
            "orig_week": ["原週", "原定", "orig"],
            "new_week": ["新週", "預計", "週別", "week"],
            "note": ["備註", "來信", "原因", "note"],
        },
    )

    # 1. Build clean Vendor Master Lookup
    vendors_by_name: dict[str, dict[str, Any]] = {}
    for row in vendor_rows[1:]:
        name = _cell(row, v_map.get("supplier_name"))
        if not name:
            continue
        contact_name, phone = split_contact_and_phone(
            _cell(row, v_map.get("trusted_contact")),
            _cell(row, v_map.get("trusted_phone")),
        )
        acct = _cell(row, v_map.get("account")) or "008-100020003000"
        bank = _cell(row, v_map.get("bank")) or "008 華南銀行"
        email = _cell(row, v_map.get("trusted_email")) or "ar@vendor-sim.example"
        avg_amt = normalize_twd_amount(_cell(row, v_map.get("avg_amount")))
        past_cnt = normalize_twd_amount(_cell(row, v_map.get("past_count"))) or 8
        vendors_by_name[name] = {
            "supplier_name": name,
            "bank": bank,
            "account": acct,
            "trusted_contact": contact_name,
            "trusted_phone": phone,
            "trusted_email": email,
            "avg_historical_amount_twd": avg_amt,
            "past_payment_count": past_cnt,
        }

    # 2. Split Payment History into Paid Ledger vs Pending Requests
    paid_ledger: dict[str, dict[str, Any]] = {}
    pending_cases: list[dict[str, Any]] = []
    roc_converted_count = 0
    wan_converted_count = 0

    for idx, row in enumerate(payment_rows[1:], start=1):
        supplier = _cell(row, p_map.get("supplier_name"))
        if not supplier:
            continue
        raw_amt = _cell(row, p_map.get("amount"))
        if "萬" in raw_amt:
            wan_converted_count += 1
        amt = normalize_twd_amount(raw_amt)

        raw_date = _cell(row, p_map.get("due_date"))
        if re.match(r"^\d{2,3}[./-]", raw_date):
            roc_converted_count += 1
        iso_date = normalize_roc_or_ad_date(raw_date)

        inv = _cell(row, p_map.get("invoice_no")) or f"INV-IMP-{idx:03d}"
        status_txt = _cell(row, p_map.get("status"))
        tx_ref = _cell(row, p_map.get("tx_ref")) or f"HN-IMP-{idx:04d}"

        if any(k in status_txt for k in ["已付", "已匯", "結清", "PAID"]):
            paid_ledger[inv] = {
                "invoice_no": inv,
                "supplier_name": supplier,
                "paid_date": iso_date,
                "paid_amount_twd": amt,
                "tx_ref": tx_ref,
            }
            continue

        # Pending payment item -> match vendor master
        master = vendors_by_name.get(supplier) or next(
            (v for k, v in vendors_by_name.items() if k in supplier or supplier in k),
            None,
        ) or {
            "supplier_name": supplier,
            "bank": "008 華南銀行",
            "account": "008-999900001111",
            "trusted_contact": "原通訊錄窗口",
            "trusted_phone": "02-5555-0199",
            "trusted_email": "ar@unknown-sim.example",
            "avg_historical_amount_twd": 0,
            "past_payment_count": 6,
        }

        acc_txt = _cell(row, p_map.get("acceptance"))
        acc_required = any(k in acc_txt for k in ["未驗收", "待驗收", "缺驗收", "需驗收"])
        acc_signed = not any(k in acc_txt for k in ["未", "缺", "待"])
        sender_email = _cell(row, p_map.get("sender_email")) or master["trusted_email"]
        body = _cell(row, p_map.get("email_body")) or f"請款單 {inv}，金額 {amt:,} 元，請匯至 {master['account']}。"

        pending_cases.append(
            {
                "id": f"IMP-{idx:02d}",
                "preset_tag": "匯入待把關",
                "title": status_txt or "Excel 匯入請款單",
                "risk_category": "imported",
                "supplier_name": supplier,
                "past_payment_count": master["past_payment_count"],
                "avg_historical_amount_twd": master["avg_historical_amount_twd"],
                "payment_amount_twd": amt,
                "invoice_no": inv,
                "due_date": iso_date,
                "acceptance_required": acc_required,
                "acceptance_signed": acc_signed,
                "acceptance_milestone": acc_txt if acc_required else "",
                "old_master": {
                    "bank": master["bank"],
                    "account": master["account"],
                    "trusted_contact": master["trusted_contact"],
                    "trusted_phone": master["trusted_phone"],
                    "trusted_email": master["trusted_email"],
                },
                "incoming_email": {
                    "sender_email": sender_email,
                    "subject": f"{supplier} 請款通知 ({inv})",
                    "raw_body": body,
                },
            }
        )

    # 3. Build Export Orders & Weekly Outflows from Cashflow Sheet
    outflow_by_week: dict[int, dict[str, Any]] = {
        1: {"week": 1, "label": "W1 (12/04–12/10)", "date_range": "12/04–12/10", "milestone_tag": "貨款支出", "plain_desc": "材料與貨款支出", "outflow_twd": 0, "is_critical_payroll": False},
        2: {"week": 2, "label": "W2 (12/11–12/17)", "date_range": "12/11–12/17", "milestone_tag": "營運雜支", "plain_desc": "物流與關稅支出", "outflow_twd": 0, "is_critical_payroll": False},
        3: {"week": 3, "label": "W3 (12/18–12/24)", "date_range": "12/18–12/24", "milestone_tag": "發薪週", "plain_desc": "發員工薪水", "outflow_twd": 0, "is_critical_payroll": True},
        4: {"week": 4, "label": "W4 (12/25–01/01)", "date_range": "12/25–01/01", "milestone_tag": "月底租金", "plain_desc": "廠房租金與水電", "outflow_twd": 0, "is_critical_payroll": False},
    }
    export_orders: list[dict[str, Any]] = []

    def parse_week(txt: str, default_w: int = 2) -> int:
        m = re.search(r"([1-4])", txt or "")
        return int(m.group(1)) if m else default_w

    for idx, row in enumerate(cashflow_rows[1:], start=1):
        itype = _cell(row, c_map.get("item_type"))
        name = _cell(row, c_map.get("name"))
        if not name and not itype:
            continue
        raw_tot = _cell(row, c_map.get("total_amt"))
        if "萬" in raw_tot:
            wan_converted_count += 1
        tot_amt = normalize_twd_amount(raw_tot)
        paid_amt = normalize_twd_amount(_cell(row, c_map.get("paid_amt")))
        note = _cell(row, c_map.get("note"))
        wk_new = parse_week(_cell(row, c_map.get("new_week")), 2)
        wk_orig = parse_week(_cell(row, c_map.get("orig_week")), wk_new)

        if any(k in itype for k in ["活存", "期初", "現金"]):
            starting_cash_twd = tot_amt
        elif any(k in itype for k in ["支出", "薪", "付款", "出帳"]):
            outflow_by_week[wk_new]["outflow_twd"] += tot_amt
            if name:
                outflow_by_week[wk_new]["plain_desc"] = name
                outflow_by_week[wk_new]["milestone_tag"] = name
                if "薪" in name:
                    outflow_by_week[wk_new]["is_critical_payroll"] = True
        else:
            # Export Receivable Order
            cur = _cell(row, c_map.get("currency")) or "USD"
            export_orders.append(
                {
                    "id": f"EXP-IMP-{idx:02d}",
                    "buyer_name": name or f"外銷買家 {idx}",
                    "currency": cur,
                    "total_order_amt": tot_amt,
                    "already_paid_amt": paid_amt,
                    "orig_week": wk_orig,
                    "new_week": wk_new,
                    "is_focus_order": len(export_orders) == 0,
                    "email_snippet": note or f"{name} 訂單總額 {cur} {tot_amt:,}，已收 {paid_amt:,}，預計 W{wk_new} 入帳。",
                    "stale_docs": ["已依匯入表格更新預計入帳週別" if wk_new != wk_orig else "文件齊備"],
                }
            )

    weekly_outflows = [outflow_by_week[w] for w in (1, 2, 3, 4)]

    cleaning_report = {
        "ai_mapper_provider": ai_meta.get("provider", "local_heuristic_mapper"),
        "vendors_parsed": len(vendors_by_name),
        "paid_invoices_indexed": len(paid_ledger),
        "pending_payments_parsed": len(pending_cases),
        "export_orders_parsed": len(export_orders),
        "roc_dates_normalized": roc_converted_count,
        "chinese_wan_units_normalized": wan_converted_count,
        "mapped_columns": {
            "vendors": {k: v_headers[v] for k, v in v_map.items() if v < len(v_headers)},
            "payments": {k: p_headers[v] for k, v in p_map.items() if v < len(p_headers)},
            "cashflow": {k: c_headers[v] for k, v in c_map.items() if v < len(c_headers)},
        },
        "plain_summary": (
            f"已從 3 份雜亂表格中整理出 {len(vendors_by_name)} 家廠商通訊錄、"
            f"{len(paid_ledger)} 筆已付款歷史發票、{len(pending_cases)} 筆待把關付款，以及 {len(export_orders)} 筆外銷應收訂單"
            f"（並自動換算 {roc_converted_count} 筆民國年日期、{wan_converted_count} 筆中文「萬」單位）。"
        ),
    }

    return {
        "company_profile": {
            "company_name": company_name,
            "short_name": company_name.split("（")[0][:8],
            "tax_id": "99008811 (模擬匯入)",
            "industry": "中小企業自訂匯入帳套",
            "primary_bank": "008 華南商業銀行",
            "primary_account": "008-1020-3040-5060",
            "starting_cash_twd": starting_cash_twd,
            "baseline_fx_usd_twd": 32.0,
            "as_of_date": "2026-12-03",
        },
        "vendors_master": list(vendors_by_name.values()),
        "paid_invoices_ledger": paid_ledger,
        "pending_cases": pending_cases,
        "weekly_outflows": weekly_outflows,
        "export_orders": export_orders,
        "cleaning_report": cleaning_report,
    }


# Realistic messy Taiwanese SME sample tables (demonstrating ROC dates, 萬 units, mixed cells)
SAMPLE_MESSY_VENDORS_ROWS: list[list[Any]] = [
    ["往來廠商簡稱", "銀行", "舊帳戶(別改)", "聯絡人跟電話", "對帳信箱", "平常平均一次多少", "交易次數"],
    ["海港冷凍水產", "008 華南銀行", "008-771122334455", "陳老闆 02-5555-8811", "ar@seaport-fish.example", "15萬", 14],
    ["立大紙箱廠", "008 華南銀行", "008-441122334455", "林小姐(02-5555-7722)", "bill@lida-box.example", "18萬", 11],
    ["極鮮活蝦批發", "008 華南銀行", "008-667788990011", "許經理 07-5555-0822", "sales@freshshrimp.example", "12萬", 9],
    ["信義冷氣工程行", "008 華南銀行", "008-990011223344", "張師傅 03-5555-9933", "pay@xinyi-ac.example", "32萬", 3],
]

SAMPLE_MESSY_PAYMENTS_ROWS: list[list[Any]] = [
    ["對象", "發票字軌", "請款金額", "日期", "進度狀態", "來信寄件人", "驗收備註", "信件／對話摘錄"],
    ["立大紙箱廠", "INV-1126-A", "18.5萬", "115/11/25", "已匯訖", "bill@lida-box.example", "已驗收", "上週已匯 185,000 元，流水 HN-99201"],
    ["海港冷凍水產", "INV-1203-01", "NT$ 520,000", "115/12/04", "待付款", "ar@seaport-f1sh.example", "", "急件！原華南帳戶凍結，請改匯至 822-556677889900，有事打我新手機 0900-333-444"],
    ["立大紙箱廠", "INV-1126-A", "18.5萬", "115/12/04", "待付款", "bill@lida-box.example", "已驗收", "業務補寄 11 月紙箱發票 INV-1126-A，帳號同前 008-441122334455"],
    ["極鮮活蝦批發", "INV-1203-02", "128萬", "115/12/05", "待付款", "sales@freshshrimp.example", "已驗收", "本月活蝦請款 1,280,000 元，帳號同前 008-667788990011"],
    ["信義冷氣工程行", "INV-1203-03", "32萬", "115/12/04", "待付款", "pay@xinyi-ac.example", "未驗收(缺冷凍庫測試單)", "冷氣主機已到場，請先匯尾款 320,000 到 008-990011223344"],
]

SAMPLE_MESSY_CASHFLOW_ROWS: list[list[Any]] = [
    ["收支類型", "客戶或支出項目", "幣別", "總額", "已收訂金", "原訂週", "最新預計週", "備忘說明"],
    ["期初活存", "公司華南活存餘額", "TWD", "150萬", "0", "W1", "W1", "12/03 帳戶實存"],
    ["固定支出", "原料與包材貨款", "TWD", "95萬", "0", "W1", "W1", "12/08 匯出"],
    ["固定支出", "冷鏈物流與報關", "TWD", "80萬", "0", "W2", "W2", "12/15 匯出"],
    ["固定支出", "12/20 員工發薪日", "TWD", "260萬", "0", "W3", "W3", "發薪不可遲"],
    ["固定支出", "廠房租金與電費", "TWD", "110萬", "0", "W4", "W4", "月底支出"],
    ["外銷應收", "Pacific Seafood US (模擬)", "USD", "110,000", "30,000", "W2", "W4", "美國買家塞港：11萬訂單已收訂3萬，剩8萬延後兩週到W4"],
    ["外銷應收", "Tokyo Mart JP (模擬)", "USD", "45,000", "0", "W1", "W1", "日本客戶準時 W1 付款 4.5萬美元"],
    ["外銷應收", "Singapore Fresh SG (模擬)", "USD", "50,000", "15,000", "W4", "W4", "已收1.5萬，尾款3.5萬 W4 入帳"],
]
