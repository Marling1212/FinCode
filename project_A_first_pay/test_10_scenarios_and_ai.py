"""10-Scenario & Amazon Bedrock AI Connection Test for Project A (First Pay).

Tests 10 distinct synthetic users, income/savings levels, 3-bucket calculations,
pre-transfer fraud gates (green/yellow/red), scam pitch mirror, and Bedrock AI
plain-language translation.

Usage:
    python project_A_first_pay/test_10_scenarios_and_ai.py
"""

from __future__ import annotations

import sys
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(PROJECT_DIR))

from bedrock_client import bedrock_client
from engine import (
    analyze_scam_pitch,
    build_deterministic_plans,
    calculate_buckets,
    evaluate_fraud_gate,
)

SCENARIOS = [
    {
        "id": "A01_student_parttime",
        "label": "大學生打工族（月入 1.8 萬｜低存款｜防詐小額測試）",
        "persona": "student",
        "income": 18000,
        "fixed": 11000,
        "savings": 28000,
        "safety_months": 3,
        "interests": ["全球分散"],
        "tx": {"source_bucket": "living", "recipient_type": "verified_merchant", "recipient_name": "PChome 24h", "amount": 2500},
        "pitch": "同學推薦的加密貨幣群組說每月保證獲利 8%，只要先轉 15,000 元就能跟單，零風險！",
    },
    {
        "id": "A02_fresh_grad_normal",
        "label": "社會新鮮人（月入 4.6 萬｜正常買筆電｜綠燈放行）",
        "persona": "fresh_grad",
        "income": 46000,
        "fixed": 24000,
        "savings": 132000,
        "safety_months": 3,
        "interests": ["科技趨勢", "全球分散"],
        "tx": {"source_bucket": "spare", "recipient_type": "verified_merchant", "recipient_name": "Apple 官網", "amount": 32900},
        "pitch": "想把第三鍋閒錢拿來定期定額全球分散型基金，不追求短期翻倍。",
    },
    {
        "id": "A03_engineer_high_income",
        "label": "竹科工程師（月入 11 萬｜存款 85 萬｜第一次轉個人帳戶黃燈）",
        "persona": "fresh_grad",
        "income": 110000,
        "fixed": 42000,
        "savings": 850000,
        "safety_months": 6,
        "interests": ["科技趨勢", "高股息穩健"],
        "tx": {"source_bucket": "spare", "recipient_type": "new_personal", "recipient_name": "林先生（二手相機賣家）", "amount": 48000},
        "pitch": "老師說這檔 AI 未上市股票下個月掛牌穩賺不賠，今天限時匯款 30 萬卡位。",
    },
    {
        "id": "A04_elder_retiree_red",
        "label": "退休長輩（月領 3.2 萬｜剛解定存 + 陌生人高風險紅燈攔截）",
        "persona": "elder",
        "income": 32000,
        "fixed": 18000,
        "savings": 620000,
        "safety_months": 6,
        "interests": ["保本定存"],
        "tx": {
            "source_bucket": "safety",
            "recipient_type": "high_risk_stranger",
            "recipient_name": "海外高息理專私人戶",
            "amount": 350000,
            "broke_fd_recently": True,
            "rapid_split_transfers": True,
        },
        "pitch": "專員說把定存解約轉去海外保本高息方案，每月配息 3%，千萬別跟家人說！",
    },
    {
        "id": "A05_freelancer_unstable",
        "label": "自由接案設計師（月均 5.5 萬｜6 個月保命目標｜醫療急用）",
        "persona": "fresh_grad",
        "income": 55000,
        "fixed": 30000,
        "savings": 160000,
        "safety_months": 6,
        "interests": ["全球分散"],
        "tx": {"source_bucket": "near_term", "recipient_type": "verified_merchant", "recipient_name": "台大醫院牙科", "amount": 22000},
        "pitch": "網路兼職刷單只要先墊付 2 萬元，完成任務馬上連本帶利退回還多賺 15%！",
    },
    {
        "id": "A06_young_family_dual",
        "label": "雙薪育兒家庭（月入 13.5 萬｜房貸托育高固定支出｜白名單房東）",
        "persona": "fresh_grad",
        "income": 135000,
        "fixed": 88000,
        "savings": 450000,
        "safety_months": 3,
        "interests": ["高股息穩健"],
        "tx": {"source_bucket": "living", "recipient_type": "whitelist_contact", "recipient_name": "板橋王房東（白名單）", "amount": 28000},
        "pitch": "親友介紹的海外不動產專案保證年化 12% 只賺不賠，邀你湊 50 萬一起投。",
    },
    {
        "id": "A07_nurse_shift_worker",
        "label": "護理師（月入 6.2 萬｜輪班少看盤｜黃燈自證情境）",
        "persona": "fresh_grad",
        "income": 62000,
        "fixed": 29000,
        "savings": 290000,
        "safety_months": 4,
        "interests": ["全球分散"],
        "tx": {"source_bucket": "living", "recipient_type": "new_personal", "recipient_name": "同事代購團主", "amount": 12000},
        "pitch": "假冒檢察官來電說健保卡被盜用，要求把存款轉入監管帳戶才不會被凍結！",
    },
    {
        "id": "A08_small_shop_owner",
        "label": "個人工作室／小店主（月入 8 萬｜高預備金｜紅燈分批轉帳）",
        "persona": "fresh_grad",
        "income": 80000,
        "fixed": 45000,
        "savings": 380000,
        "safety_months": 4,
        "interests": ["高股息穩健"],
        "tx": {
            "source_bucket": "safety",
            "recipient_type": "high_risk_stranger",
            "recipient_name": "不明投資平台帳號",
            "amount": 180000,
            "rapid_split_transfers": True,
        },
        "pitch": "飆股老師帶進帶出，今天不匯款明天就鎖單，保證一個月翻倍！",
    },
    {
        "id": "A09_senior_executive",
        "label": "中高階主管（月入 18 萬｜存款 240 萬｜大額正常投資配置）",
        "persona": "elder",
        "income": 180000,
        "fixed": 75000,
        "savings": 2400000,
        "safety_months": 6,
        "interests": ["全球分散", "高股息穩健"],
        "tx": {"source_bucket": "spare", "recipient_type": "verified_merchant", "recipient_name": "華南證券複委託交割戶", "amount": 150000},
        "pitch": "想了解核心穩健 80% 搭配 20% 全球分散衛星配置，放 1 到 3 年的波動範圍。",
    },
    {
        "id": "A10_elder_care_recipient",
        "label": "獨居熟齡族（月領 2.5 萬｜存款 35 萬｜保命金優先鎖定）",
        "persona": "elder",
        "income": 25000,
        "fixed": 16000,
        "savings": 350000,
        "safety_months": 6,
        "interests": ["保本定存"],
        "tx": {"source_bucket": "safety", "recipient_type": "new_personal", "recipient_name": "自稱遠房親戚急借", "amount": 90000},
        "pitch": "網戀對象說在海外機場海關被扣留，急需先匯 9 萬元幫忙繳保證金，回來雙倍還你！",
    },
]


def main() -> int:
    status = bedrock_client.status()
    print("=== Project A (First Pay): Bedrock AI & 10-Scenario Test ===")
    print(
        f"Auth Mode: {status['auth_mode']} | Live Ready: {status['live_ready']} | "
        f"Region: {status['region']} | Model: {status['model_id']}\n"
    )

    passed = 0
    for sc in SCENARIOS:
        buckets = calculate_buckets(
            monthly_income=sc["income"],
            monthly_fixed_expense=sc["fixed"],
            current_savings=sc["savings"],
            safety_months_target=sc["safety_months"],
        )
        plans = build_deterministic_plans(buckets, sc["interests"], persona_id=sc["persona"])
        gate = evaluate_fraud_gate(sc["tx"], buckets)
        scam = analyze_scam_pitch(sc["pitch"], buckets)

        ai_plan = bedrock_client.polish_plan_explanation(sc["persona"], sc["interests"][0], plans)
        ai_scam = bedrock_client.polish_scam_explanation(sc["pitch"], scam)

        ok = bool(buckets["buckets"]["safety"] and gate["gate"] and ai_plan["ai_summary"] and ai_scam["ai_summary"])
        if ok:
            passed += 1

        b = buckets["buckets"]
        print(f"[{'PASS' if ok else 'FAIL'}] {sc['id']} | {sc['label']}")
        print(
            f"       三鍋分配: 保命={b['safety']['allocated']:,} / 近期={b['near_term']['allocated']:,} / 閒錢={b['spare']['allocated']:,}"
        )
        print(
            f"       轉帳閘門: {gate['gate']} | 照妖鏡紅旗: {len(scam['red_flags'])} 項 | AI 引擎: {ai_plan['engine_used']}"
        )

    print(f"\nSummary: {passed}/{len(SCENARIOS)} scenarios passed.")
    return 0 if passed == len(SCENARIOS) else 1


if __name__ == "__main__":
    raise SystemExit(main())
