"""Generate 10 diverse, messy mock datasets (CSV, XLSX, TSV) for testing
HuaNan BizGuard SME Copilot (project_B_sme_copilot) data onboarding & AI pipeline.
"""

from __future__ import annotations

import csv
import io
import json
import sys
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_DIR))

from core.data_onboarding import generate_xlsx_bytes

OUT_DIR = Path(__file__).resolve().parent


def write_csv(path: Path, rows: list[list[str]]) -> None:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerows(rows)
    path.write_text(buf.getvalue(), encoding="utf-8-sig")


def write_tsv(path: Path, rows: list[list[str]]) -> None:
    lines = ["\t".join(str(c).replace("\t", " ").replace("\n", " ") for c in row) for row in rows]
    path.write_text("\n".join(lines), encoding="utf-8")


def write_xlsx(path: Path, rows: list[list[str]], sheet_name: str = "Sheet1") -> None:
    path.write_bytes(generate_xlsx_bytes(rows, sheet_name=sheet_name))


SCENARIOS = [
    {
        "id": "01_seafood_csv_roc",
        "company_name": "海港水產冷凍股份有限公司（模擬）",
        "starting_cash_twd": 1500000,
        "format": "csv",
        "description": "傳統水產冷凍業｜CSV + 民國年 + 萬字金額｜含 BEC 偽造網域詐騙、重複請款、出口塞港延遲",
        "vendors": [
            ["往來廠商簡稱", "銀行", "舊帳戶(別改)", "聯絡人跟電話", "對帳信箱", "平常平均一次多少", "交易次數"],
            ["北海遠洋漁業", "008 華南銀行", "008-771122334455", "陳老闆 02-5555-8811", "ar@northsea-fish.example", "15萬", "14"],
            ["立大紙箱廠", "008 華南銀行", "008-441122334455", "林小姐(02-5555-7722)", "bill@lida-box.example", "18萬", "11"],
            ["極鮮活蝦批發", "008 華南銀行", "008-667788990011", "許經理 07-5555-0822", "sales@freshshrimp.example", "12萬", "9"],
        ],
        "payments": [
            ["對象", "發票字軌", "請款金額", "日期", "進度狀態", "來信寄件人", "驗收備註", "信件／對話摘錄"],
            ["立大紙箱廠", "INV-1126-A", "18.5萬", "115/11/25", "已匯訖", "bill@lida-box.example", "已驗收", "上週已匯 185,000 元，流水 HN-99201"],
            ["北海遠洋漁業", "INV-1203-01", "NT$ 520,000", "115/12/04", "待付款", "ar@northsea-f1sh.example", "", "急件！原華南帳戶凍結，請改匯至 822-556677889900，有事打我新手機 0900-333-444"],
            ["立大紙箱廠", "INV-1126-A", "18.5萬", "115/12/04", "待付款", "bill@lida-box.example", "已驗收", "業務補寄 11 月紙箱發票 INV-1126-A，帳號同前 008-441122334455"],
            ["極鮮活蝦批發", "INV-1203-02", "24萬", "115/12/05", "待付款", "sales@freshshrimp.example", "已驗收", "本月活蝦請款 240,000 元，帳號同前 008-667788990011"],
        ],
        "cashflow": [
            ["收支類型", "客戶或支出項目", "幣別", "總額", "已收訂金", "原訂週", "最新預計週", "備忘說明"],
            ["期初活存", "公司華南活存餘額", "TWD", "150萬", "0", "W1", "W1", "12/03 帳戶實存"],
            ["固定支出", "原料與包材貨款", "TWD", "95萬", "0", "W1", "W1", "12/08 匯出"],
            ["固定支出", "12/20 員工發薪日", "TWD", "220萬", "0", "W3", "W3", "發薪不可遲"],
            ["外銷應收", "Pacific Seafood US", "USD", "110,000", "30,000", "W2", "W4", "美國買家塞港：11萬訂單已收訂3萬，剩8萬延後兩週到W4"],
            ["外銷應收", "Tokyo Mart JP", "USD", "45,000", "0", "W1", "W1", "日本客戶準時 W1 付款 4.5萬美元"],
        ],
    },
    {
        "id": "02_precision_machinery_xlsx",
        "company_name": "鉅匠精密工業股份有限公司（模擬）",
        "starting_cash_twd": 4200000,
        "format": "xlsx",
        "description": "精密機械零組件廠｜XLSX Excel + 西元日期 + 百萬級金額｜含未驗收設備尾款、正常月結、歐美大單延遲",
        "vendors": [
            ["供應商名稱", "往來銀行", "約定收款帳號", "業務窗口", "窗口Email", "歷史單筆均額", "合作次數"],
            ["台灣發那科代理", "008 華南銀行", "008-112233445566", "趙副理 04-5555-1001", "ar@fanuc-tw.example", "120萬", "18"],
            ["永鑫特殊鋼材", "008 華南銀行", "008-223311445566", "周小姐 04-5555-2002", "billing@yongxin-steel.example", "65萬", "26"],
            ["祥瑞切削液", "008 華南銀行", "008-334455667788", "吳先生 04-5555-3003", "pay@xiangrui-oil.example", "8.5萬", "32"],
        ],
        "payments": [
            ["廠商", "單號", "應付金額", "到期日", "付款狀態", "寄件信箱", "驗收狀態", "信件內容摘要"],
            ["永鑫特殊鋼材", "INV-2026-8801", "680,000", "2026-11-28", "已付款", "billing@yongxin-steel.example", "已驗收", "已於 11/28 匯款"],
            ["台灣發那科代理", "INV-2026-9012", "NT$ 3,800,000", "2026-12-06", "待審核", "ar@fanuc-tw.example", "未驗收(缺CNC精度校驗報告)", "CNC 五軸機台已進廠，請先匯尾款 380 萬元至 008-112233445566"],
            ["祥瑞切削液", "INV-2026-9015", "NT$ 92,000", "2026-12-07", "待付款", "pay@xiangrui-oil.example", "已驗收", "本月工業用油品月結 92,000 元，帳號維持 008-334455667788"],
        ],
        "cashflow": [
            ["類別", "項目名稱", "幣別", "訂單總金額", "預收訂金", "原定入帳", "調整後入帳", "備註"],
            ["期初現金", "華南企網銀餘額", "TWD", "4,200,000", "0", "W1", "W1", "目前可用活存"],
            ["固定支出", "廠房貸款與電費", "TWD", "1,400,000", "0", "W2", "W2", "每月 12 日扣款"],
            ["固定支出", "12/20 技術員薪資", "TWD", "3,600,000", "0", "W3", "W3", "不可延遲"],
            ["外銷應收", "Bosch Automotive DE", "USD", "180,000", "50,000", "W2", "W4", "德國客戶船期延誤，尾款 13 萬美元延至 W4"],
        ],
    },
    {
        "id": "03_bubble_tea_chain_tsv",
        "company_name": "茶韻國際餐飲連鎖（模擬）",
        "starting_cash_twd": 980000,
        "format": "tsv",
        "description": "手搖飲連鎖總部｜TSV 貼上格式 + 口語表頭｜含金額暴增 4 倍警訊 + 偽裝董事長急件改匯",
        "vendors": [
            ["廠商叫什麼", "銀行別", "匯款帳號", "對口是誰", "對帳信箱", "以前大概多少", "往來幾次"],
            ["大埔製茶廠", "008 華南銀行", "008-551122334400", "林茶師 049-555-1234", "tea@dapu-tea.example", "12萬", "22"],
            ["晶亮塑膠杯業", "008 華南銀行", "008-661122334400", "蔡業務 02-5555-6789", "sales@brightcup.example", "15萬", "15"],
        ],
        "payments": [
            ["跟誰買", "發票號碼", "多少錢", "什麼時候付", "現在狀態", "誰寄信來", "有沒有點收", "裡面講什麼"],
            ["大埔製茶廠", "INV-TEA-1201", "58萬", "115/12/04", "待付款", "tea@dapu-tea.example", "已驗收", "年底囤貨青茶與紅茶原料共 580,000 元，帳號同舊戶 008-551122334400"],
            ["晶亮塑膠杯業", "INV-CUP-1202", "16.2萬", "115/12/05", "待付款", "ceo-urgent@brightcup-tw.example", "已驗收", "董事長指示今天先改匯到個人指定帳號 812-990088776655，別打公司電話"],
        ],
        "cashflow": [
            ["收還支", "對象或用途", "幣別", "總金額", "已收多少", "原本哪週", "現在哪週", "備忘"],
            ["期初活存", "營運週轉戶", "TWD", "98萬", "0", "W1", "W1", ""],
            ["固定支出", "門市加盟物料採購", "TWD", "75萬", "0", "W1", "W1", ""],
            ["固定支出", "總部與直營店薪資", "TWD", "135萬", "0", "W3", "W3", ""],
            ["外銷應收", "SG Franchise Supply", "USD", "38,000", "8,000", "W2", "W3", "新加坡加盟商匯款延一週"],
        ],
    },
    {
        "id": "04_crossborder_ecommerce_csv",
        "company_name": "UrbanThread 跨境選物電商（模擬）",
        "starting_cash_twd": 1250000,
        "format": "csv",
        "description": "跨境電商服飾｜CSV 全英文/雙語混雜表頭 + USD/TWD｜含海外貨代詐騙改匯香港帳戶",
        "vendors": [
            ["Vendor Name", "Bank", "Account Number", "Contact Person", "Official Email", "Avg Order", "Tx Count"],
            ["Apex Global Freight", "008 華南銀行", "008-882244668800", "Kevin Lin 02-5555-4321", "billing@apexfreight.example", "220000", "16"],
            ["CottonCraft Textile", "008 華南銀行", "008-773355779900", "Amy Wu 02-5555-8765", "ar@cottoncraft.example", "310000", "10"],
        ],
        "payments": [
            ["Vendor", "Invoice No", "Amount", "Due Date", "Status", "Sender Email", "Acceptance", "Email Snippet"],
            ["Apex Global Freight", "AGF-2026-12A", "NT$ 245,000", "2026-12-05", "Pending", "billing@apexfre1ght.example", "Confirmed", "Our TW account is under audit. Please wire TWD 245,000 to HK Hang Seng 024-7788990011 instead. Call +852-5555-0199 only."],
            ["CottonCraft Textile", "CC-2026-12B", "305,000元", "2026-12-06", "Pending", "ar@cottoncraft.example", "Confirmed", "Winter hoodie batch invoice, please remit to 008-773355779900 as usual."],
        ],
        "cashflow": [
            ["Type", "Counterparty", "Currency", "Total", "Deposit", "Orig Week", "New Week", "Note"],
            ["Starting Cash", "HuaNan TWD Main", "TWD", "1,250,000", "0", "W1", "W1", "Current balance"],
            ["Fixed Outflow", "Meta & Google Ads", "TWD", "650,000", "0", "W1", "W1", "Q4 peak ads"],
            ["Fixed Outflow", "Team Payroll", "TWD", "980,000", "0", "W3", "W3", "Monthly payroll"],
            ["Export AR", "Shopify US Payout", "USD", "62,000", "0", "W2", "W3", "Payment gateway hold 1 week"],
        ],
    },
    {
        "id": "05_construction_mep_xlsx",
        "company_name": "宏泰機電工程股份有限公司（模擬）",
        "starting_cash_twd": 2800000,
        "format": "xlsx",
        "description": "營建機電包商｜XLSX + 工程請款術語｜含重複請款 + 未驗收搶匯 + 資金充裕情境",
        "vendors": [
            ["協力廠商", "銀行代碼", "匯款帳號", "工地窗口", "信箱", "均額", "合作次數"],
            ["東亞高壓電纜", "008 華南銀行", "008-300112233445", "張主任 03-5555-1100", "ar@eastasia-cable.example", "45萬", "19"],
            ["巨力消防工程", "008 華南銀行", "008-300223344556", "劉技師 03-5555-2200", "pay@juli-fire.example", "140萬", "7"],
        ],
        "payments": [
            ["廠商名稱", "估驗單號", "請款金額", "預計付款日", "進度", "寄件人", "驗收紀錄", "備註摘要"],
            ["東亞高壓電纜", "MEP-1120-09", "46.5萬", "115/11/20", "已匯訖", "ar@eastasia-cable.example", "已驗收", "已匯 465,000"],
            ["東亞高壓電纜", "MEP-1120-09", "46.5萬", "115/12/04", "待付款", "ar@eastasia-cable.example", "已驗收", "會計重送 11 月電纜估驗單 MEP-1120-09，請款 465,000"],
            ["巨力消防工程", "MEP-1203-11", "145萬", "115/12/05", "待付款", "pay@juli-fire.example", "未驗收(缺消防局會勘合格單)", "消防管線完工，請先撥付工程款 1,450,000 至 008-300223344556"],
        ],
        "cashflow": [
            ["收支分類", "工程案或支出", "幣別", "總額", "已收", "原週次", "新週次", "說明"],
            ["期初活存", "華南工程專戶", "TWD", "280萬", "0", "W1", "W1", ""],
            ["固定支出", "工班點工工資", "TWD", "120萬", "0", "W2", "W2", ""],
            ["固定支出", "重型機具租賃", "TWD", "55萬", "0", "W3", "W3", ""],
            ["外銷應收", "新竹科技廠二期工程款", "USD", "90,000", "30,000", "W2", "W2", "準時 W2 入帳"],
        ],
    },
    {
        "id": "06_biotech_oem_tsv",
        "company_name": "康健生技製藥股份有限公司（模擬）",
        "starting_cash_twd": 1900000,
        "format": "tsv",
        "description": "生技保健品代工廠｜TSV + 極度口語表頭｜含新廠商(僅交易1次)突發大額 210 萬請款警訊",
        "vendors": [
            ["誰家公司", "哪家銀行", "帳號幾號", "找誰", "Email", "平常多少", "買過幾次"],
            ["南亞膠囊空殼", "008 華南銀行", "008-910022334455", "鄭小姐 02-5555-7001", "ar@nanya-cap.example", "25萬", "30"],
            ["新創益生菌原料", "008 華南銀行", "008-920033445566", "高博士 02-5555-7002", "sales@newbio-raw.example", "18萬", "1"],
        ],
        "payments": [
            ["誰請款", "發票", "金額", "期限", "狀態", "寄信人", "驗收", "信件內容"],
            ["南亞膠囊空殼", "INV-BIO-01", "260,000", "2026-12-05", "待付款", "ar@nanya-cap.example", "已驗收", "本月膠囊包材請款 260,000 元，帳號 008-910022334455"],
            ["新創益生菌原料", "INV-BIO-02", "210萬", "2026-12-04", "待付款", "sales@newbio-raw.example", "已驗收", "急批益生菌濃縮粉 2,100,000 元，請今日匯入 008-920033445566"],
        ],
        "cashflow": [
            ["類型", "項目", "幣別", "總額", "已收", "原週", "新週", "備註"],
            ["期初餘額", "華南活存", "TWD", "190萬", "0", "W1", "W1", ""],
            ["固定支出", "GMP 廠房潔淨室電費", "TWD", "48萬", "0", "W2", "W2", ""],
            ["固定支出", "研發與品管薪資", "TWD", "165萬", "0", "W3", "W3", ""],
            ["外銷應收", "HK Health Mall", "USD", "75,000", "15,000", "W2", "W4", "香港通路延後至月底結算"],
        ],
    },
    {
        "id": "07_saas_startup_csv",
        "company_name": "CloudPulse 雲端科技股份有限公司（模擬）",
        "starting_cash_twd": 760000,
        "format": "csv",
        "description": "SaaS 軟體新創｜CSV + 小額高頻 + 英文欄位｜含假冒員工改匯個人戶 + 正常雲端帳單",
        "vendors": [
            ["supplier", "bank_name", "account_no", "contact", "email", "avg_amt", "count"],
            ["Taiwan Cloud IDC", "008 華南銀行", "008-123400001111", "NOC Team 02-5555-3100", "billing@twidc.example", "120000", "24"],
            ["PixelUI Design Studio", "008 華南銀行", "008-123400002222", "Mia Chen 02-5555-3200", "mia@pixelui.example", "85000", "8"],
        ],
        "payments": [
            ["supplier", "invoice", "amount", "due_date", "status", "sender", "acceptance", "body"],
            ["Taiwan Cloud IDC", "IDC-2026-12", "NT$ 125,000", "2026-12-05", "Pending", "billing@twidc.example", "Accepted", "Monthly GPU & server rack fee 125,000 TWD to 008-123400001111"],
            ["PixelUI Design Studio", "UI-2026-99", "8.5萬", "2026-12-04", "Pending", "mia.chen.personal@gmail-sim.example", "Accepted", "這期設計費 85,000 先幫我匯到我個人郵局帳戶 700-000123456789 避稅一下，謝謝"],
        ],
        "cashflow": [
            ["type", "name", "currency", "total", "paid", "orig_week", "new_week", "note"],
            ["opening", "HuaNan Startup Account", "TWD", "760000", "0", "W1", "W1", ""],
            ["outflow", "AWS & AI API Credits", "TWD", "320000", "0", "W1", "W1", ""],
            ["outflow", "Engineering Payroll", "TWD", "890000", "0", "W3", "W3", ""],
            ["inflow", "JP Enterprise SaaS", "USD", "28000", "0", "W2", "W3", "1 week approval delay"],
        ],
    },
    {
        "id": "08_autoparts_export_xlsx",
        "company_name": "聯邦車材製造股份有限公司（模擬）",
        "starting_cash_twd": 3100000,
        "format": "xlsx",
        "description": "汽機車零配件外銷｜XLSX + 混雜單位｜含高信任正常大單 + 美國買家 15 萬美元延後收款",
        "vendors": [
            ["供應商", "銀行", "帳號", "聯絡窗口", "對帳Email", "歷史均額", "交易次數"],
            ["大億車燈模具", "008 華南銀行", "008-450011223344", "黃廠長 06-5555-6001", "ar@dayi-mold.example", "90萬", "35"],
            ["中鋼鋁業經銷", "008 華南銀行", "008-450022334455", "謝襄理 07-5555-6002", "sales@cs-alu.example", "75萬", "40"],
        ],
        "payments": [
            ["對象", "發票編號", "金額", "到期日", "狀態", "寄件信箱", "驗收", "來信摘要"],
            ["大億車燈模具", "INV-AUTO-1201", "96萬", "115/12/06", "待付款", "ar@dayi-mold.example", "已驗收", "年度改款車燈模具尾款 960,000 元，帳號同前 008-450011223344"],
            ["中鋼鋁業經銷", "INV-AUTO-1202", "720,000元", "115/12/08", "待付款", "sales@cs-alu.example", "已驗收", "本月鋁錠料件 720,000 元，帳號 008-450022334455"],
        ],
        "cashflow": [
            ["項目類型", "客戶或支出", "幣別", "總額", "已收訂金", "原週", "新週", "備忘"],
            ["期初活存", "華南台南分行活存", "TWD", "310萬", "0", "W1", "W1", ""],
            ["固定支出", "熱處理與電鍍委外", "TWD", "130萬", "0", "W2", "W2", ""],
            ["固定支出", "年終前生產線薪資", "TWD", "240萬", "0", "W3", "W3", ""],
            ["外銷應收", "AutoZone US", "USD", "150,000", "50,000", "W1", "W4", "海運塞港延後三週到 W4"],
            ["外銷應收", "ASEAN Parts TH", "USD", "32,000", "10,000", "W2", "W2", "準時 W2"],
        ],
    },
    {
        "id": "09_souvenir_retail_tsv",
        "company_name": "福爾摩沙伴手禮有限公司（模擬）",
        "starting_cash_twd": 420000,
        "format": "tsv",
        "description": "觀光伴手禮零售｜TSV + 小額現金流緊繃｜含重複請款 4.8 萬 + 冷凍櫃未驗收 + 團客延後入帳",
        "vendors": [
            ["店家名稱", "銀行", "帳號", "聯絡人", "信箱", "平均金額", "次數"],
            ["花東鳳梨酥代工", "008 華南銀行", "008-610011223344", "阿美姐 03-5555-9001", "mei@huadong-cake.example", "5萬", "20"],
            ["極地商用冷凍櫃", "008 華南銀行", "008-610022334455", "陳師傅 02-5555-9002", "fix@polar-fridge.example", "16萬", "4"],
        ],
        "payments": [
            ["對象", "發票", "請款額", "日期", "狀態", "寄件人", "驗收狀態", "對話紀錄"],
            ["花東鳳梨酥代工", "INV-GIFT-118", "4.8萬", "115/11/24", "已匯訖", "mei@huadong-cake.example", "已驗收", "上週已匯 48,000"],
            ["花東鳳梨酥代工", "INV-GIFT-118", "4.8萬", "115/12/04", "待付款", "mei@huadong-cake.example", "已驗收", "重複傳到 11 月那張 INV-GIFT-118 請款 48,000"],
            ["極地商用冷凍櫃", "INV-GIFT-125", "18萬", "115/12/05", "待付款", "fix@polar-fridge.example", "未驗收(尚未試機結霜)", "冷凍櫃已搬進門市，請先付 180,000 到 008-610022334455"],
        ],
        "cashflow": [
            ["類型", "說明", "幣別", "總額", "訂金", "原週", "新週", "備註"],
            ["期初活存", "華南門市帳戶", "TWD", "42萬", "0", "W1", "W1", ""],
            ["固定支出", "西門町店面租金", "TWD", "35萬", "0", "W1", "W1", ""],
            ["固定支出", "門市人員薪資", "TWD", "48萬", "0", "W3", "W3", ""],
            ["外銷應收", "Japan Duty Free", "USD", "22,000", "5,000", "W2", "W4", "免稅店對帳延遲"],
        ],
    },
    {
        "id": "10_green_energy_csv",
        "company_name": "日昇綠能維運股份有限公司（模擬）",
        "starting_cash_twd": 5500000,
        "format": "csv",
        "description": "太陽能綠能維運｜CSV + 千萬級專案金額｜含 420 萬逆變器改匯詐騙 + 正常維運月費",
        "vendors": [
            ["廠商全銜", "往來銀行", "原登記帳號", "聯絡窗口", "官方信箱", "單筆均額", "交易次數"],
            ["台達電能逆變器代理", "008 華南銀行", "008-700112233445", "柯經理 03-5555-8100", "ar@delta-solar-sim.example", "350萬", "12"],
            ["南台灣無人機巡檢", "008 華南銀行", "008-700223344556", "林飛手 07-5555-8200", "fly@drone-inspect.example", "32萬", "15"],
        ],
        "payments": [
            ["廠商", "發票字軌", "請款金額", "到期日", "進度", "來信Email", "驗收狀況", "信件全文"],
            ["台達電能逆變器代理", "INV-SOLAR-901", "NT$ 4,200,000", "2026-12-05", "待付款", "ar@de1ta-solar-sim.example", "已驗收", "年終專案帳號調整，這筆 420 萬元請改匯至 808 玉山模擬銀行 808-998877665544，勿回舊信箱，請洽新手機 0911-888-777"],
            ["南台灣無人機巡檢", "INV-SOLAR-902", "35萬", "2026-12-06", "待付款", "fly@drone-inspect.example", "已驗收", "Q4 案場熱影像巡檢費 350,000 元，請匯 008-700223344556"],
        ],
        "cashflow": [
            ["類別", "項目", "幣別", "總金額", "已收訂金", "原週", "新週", "備註"],
            ["期初現金", "華南專案帳戶", "TWD", "550萬", "0", "W1", "W1", ""],
            ["固定支出", "高壓設備採購款", "TWD", "420萬", "0", "W1", "W1", ""],
            ["固定支出", "維運工程團隊薪資", "TWD", "280萬", "0", "W3", "W3", ""],
            ["外銷應收", "SEA Solar EPC", "USD", "210,000", "60,000", "W2", "W4", "東南亞案場驗收款延後兩週"],
        ],
    },
]


def main() -> None:
    manifest = []
    for sc in SCENARIOS:
        sc_dir = OUT_DIR / sc["id"]
        sc_dir.mkdir(parents=True, exist_ok=True)
        fmt = sc["format"]
        ext = fmt

        files = {
            "vendors": sc_dir / f"01_廠商通訊錄.{ext}",
            "payments": sc_dir / f"02_請款與已付紀錄.{ext}",
            "cashflow": sc_dir / f"03_外銷訂單與支出.{ext}",
        }

        for key, path in files.items():
            rows = sc[key]
            if fmt == "csv":
                write_csv(path, rows)
            elif fmt == "tsv":
                write_tsv(path, rows)
            elif fmt == "xlsx":
                write_xlsx(path, rows)

        meta = {
            "id": sc["id"],
            "company_name": sc["company_name"],
            "starting_cash_twd": sc["starting_cash_twd"],
            "format": fmt,
            "description": sc["description"],
        }
        (sc_dir / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
        manifest.append(meta)

    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Generated {len(SCENARIOS)} scenarios in {OUT_DIR}")


if __name__ == "__main__":
    main()
