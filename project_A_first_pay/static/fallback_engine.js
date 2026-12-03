/**
 * Deterministic financial engine for HuaNan First Pay.
 * Computes plain-language conclusions, 2-option comparisons, and AI action plans.
 */
window.FirstPayFallback = (function () {
  "use strict";

  function fmtNtd(val) {
    return "NT$ " + Math.round(Number(val) || 0).toLocaleString("en-US");
  }

  function parsePrompt(rawText) {
    const clean = String(rawText || "").trim();

    // Detect lump-sum deposit maturity (e.g. "50萬定存")
    const lumpMatch = clean.match(/(\d+(?:\.\d+)?)\s*(萬)?\s*(?:定存|到期|存款)/);
    if (lumpMatch && !/薪水|月薪|房租/.test(clean)) {
      const total = Math.round(Number(lumpMatch[1]) * (lumpMatch[2] ? 10000 : 1));
      const emergencyKeep = Math.min(total, 120000);
      const usable = Math.max(0, total - emergencyKeep);
      const dailySafe = Math.round(emergencyKeep / 180);
      return {
        kind: "lump_sum",
        rawText: clean,
        total,
        fixed: emergencyKeep,
        usable,
        days: 30,
        dailySafe,
        monthlyDca: Math.max(3000, Math.round((usable * 0.025) / 500) * 500),
        auditSteps: [
          `1. 到期資金總額 = ${fmtNtd(total)}`,
          `2. 先留身邊半年急用現金（看病或緊急開銷隨時領） = ${fmtNtd(emergencyKeep)}`,
          `3. 扣除急用後，可安心運用餘裕 = ${fmtNtd(total)} − ${fmtNtd(emergencyKeep)} = ${fmtNtd(usable)}`,
        ],
      };
    }

    // Detect living allowance / cash on hand for N days (e.g. "12,000 要撐 16 天")
    const dayMatch = clean.match(/(\d+)\s*天/);
    const days = dayMatch ? Math.max(1, Math.min(31, Number(dayMatch[1]))) : 30;

    const cleanNoComma = clean.replace(/,/g, "");
    let income = 42000;
    let fixed = 14000;

    const incMatch = cleanNoComma.match(/(?:月薪|薪水|領|手頭有|生活費|有)\s*(\d+(?:\.\d+)?)\s*(萬)?/);
    if (incMatch) {
      income = Math.round(Number(incMatch[1]) * (incMatch[2] ? 10000 : 1));
    }

    const fixMatch = cleanNoComma.match(/(?:房租|固定|開銷|扣掉)\s*(\d+(?:\.\d+)?)\s*(萬)?/);
    if (fixMatch) {
      fixed = Math.round(Number(fixMatch[1]) * (fixMatch[2] ? 10000 : 1));
    } else if (/手頭有|撐/.test(cleanNoComma)) {
      fixed = 0;
    }

    const usable = Math.max(0, income - fixed);
    const dailySafe = Math.round(usable / days);
    const monthlyDca = usable >= 6000 ? Math.min(usable, Math.max(3000, Math.round((usable * 0.25) / 500) * 500)) : Math.max(1000, Math.round((usable * 0.2) / 500) * 500);

    return {
      kind: fixed === 0 ? "allowance" : "salary",
      rawText: clean,
      total: income,
      fixed,
      usable,
      days,
      dailySafe,
      monthlyDca,
      auditSteps: [
        `1. 本期入帳／手頭金額 = ${fmtNtd(income)}`,
        `2. 扣除房租與必要固定開銷 = ${fmtNtd(fixed)}`,
        `3. 剩餘可安心運用金額 = ${fmtNtd(income)} − ${fmtNtd(fixed)} = ${fmtNtd(usable)}`,
        `4. 除以 ${days} 天 = 每天可花 ${fmtNtd(dailySafe)}（建議每月先撥 ${fmtNtd(monthlyDca)} 幫未來加值）`,
      ],
    };
  }

  function getMockBankResult() {
    return parsePrompt("【模擬華南帳戶帶入】本月薪轉 42,000，自動扣繳房租與電信共 16,000");
  }

  function buildResultContent(parsed, isLargePlain) {
    const estInterest = Math.round(parsed.usable * 0.0185);
    const conclusionHtml = isLargePlain
      ? `先把必要開銷跟急用錢 ${fmtNtd(parsed.fixed)} 留好，您還剩下 <strong>${fmtNtd(parsed.usable)}</strong> 可以安心運用（平均每天可花 <strong>${fmtNtd(parsed.dailySafe)}</strong>），絕對不會影響生活。`
      : `扣掉房租與必要開銷後，你這筆錢裡有 <strong>${fmtNtd(parsed.usable)}</strong> 可以安心運用（每天可花 <strong>${fmtNtd(parsed.dailySafe)}</strong>）。`;

    const safeChoice = isLargePlain
      ? {
          title: "選擇一｜放隨時能領的安心口袋（高利活存・不扣本金）",
          amount: `建議先放 ${fmtNtd(parsed.usable)}・一年多領約 ${fmtNtd(estInterest)} 利息`,
          desc: "一天都不用綁！明天臨時要看病、買機票或急用隨時能領，不會扣本金也沒有違約金，數字只會慢慢增加。",
        }
      : {
          title: "選擇一｜隨時拿得回來的安心口袋（高利活存）",
          amount: `一年預估多領約 ${fmtNtd(estInterest)} 利息`,
          desc: "零風險、明天想買機票或急用隨時能領，放著還能多領一點利息。",
        };

    const growthChoice = isLargePlain
      ? {
          title: "選擇二｜放 3 年以上的增值計畫（買一籃子台灣大公司）",
          amount: `建議每月慢慢放 ${fmtNtd(parsed.monthlyDca)}・不要一次全放`,
          desc: "這是給 3 年以上用不到的錢放的。短期價格會上上下下，中途急用賣出可能會小虧；但放滿 3 年以上最能對抗物價上漲。",
        }
      : {
          title: "選擇二｜放 3 年以上的增值計畫（大盤配置）",
          amount: `建議每月自動撥 ${fmtNtd(parsed.monthlyDca)}`,
          desc: "每月自動撥一點錢買一籃子台灣大公司，短期會上下起伏，但放久能對抗通膨。",
        };

    return { conclusionHtml, safeChoice, growthChoice };
  }

  function buildActionPlan(parsed, choiceType, isLargePlain) {
    if (choiceType === "safe") {
      return {
        choiceName: "選擇一｜隨時拿得回來的安心口袋（高利活存）",
        params: [
          { label: "轉入帳戶", val: "華南 SnY 數位高利活存專戶" },
          { label: "本次／每月存入金額", val: fmtNtd(parsed.usable) },
          { label: "預計執行日期", val: "立即生效（或每月 6 日自動轉存）" },
          { label: "資金彈性", val: "隨時可領、零違約金、零本金風險" },
        ],
        riskNote: isLargePlain
          ? "白話確認：這筆錢放在活存裡隨時能領出來看病或急用，不會被扣錢。"
          : "白話確認：此帳戶無閉鎖期與本金虧損風險，臨時要用錢可隨時轉出。",
        doneDesc: `已為您排好將 ${fmtNtd(parsed.usable)} 放入華南高利活存安心口袋，明天急用隨時能領。`,
      };
    }

    return {
      choiceName: "選擇二｜放 3 年以上的增值計畫（大盤配置）",
      params: [
        { label: "轉入帳戶", val: "華南大盤型定期定額約定帳戶" },
        { label: "每月自動扣款金額", val: `${fmtNtd(parsed.monthlyDca)} / 月` },
        { label: "每月扣款日期", val: "每月 6 日（入帳隔日自動執行）" },
        { label: "建議持有期間", val: "3 年以上（用時間分散波動）" },
      ],
      riskNote: isLargePlain
        ? "白話確認：放滿 3 年以上勝率高，但短期價格會上下波動，AI 不代替正式投資建議。"
        : "白話確認：短期市場會有上下起伏、不保證獲利，建議只放 3 年內用不到的錢；AI 不代替正式投資建議。",
      doneDesc: `已為您排好每月 6 日自動撥出 ${fmtNtd(parsed.monthlyDca)} 進行長期增值計畫，必要開銷與急用錢皆已先留好。`,
    };
  }

  return {
    fmtNtd,
    parsePrompt,
    getMockBankResult,
    buildResultContent,
    buildActionPlan,
  };
})();
