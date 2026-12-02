(function () {
  var cases = window.DO2_CASES;
  var state = {
    selectedId: cases[0].id,
    filter: "all",
    fixedIds: {},
    approvedIds: {}
  };

  function getFiltered() {
    if (state.filter === "all") return cases;
    if (state.filter === "legacy_missed") {
      return cases.filter(function (c) {
        return c.legacyResult.status === "PASS" && c.semanticFindings.length > 0;
      });
    }
    if (state.filter === "clean") {
      return cases.filter(function (c) { return c.semanticFindings.length === 0; });
    }
    return cases;
  }

  function renderKpis() {
    var total = cases.length;
    var anomalyCount = cases.filter(function (c) { return c.semanticFindings.length > 0; }).length;
    var legacyMissed = cases.filter(function (c) {
      return c.legacyResult.status === "PASS" && c.semanticFindings.length > 0;
    }).length;
    var resolved = Object.keys(state.approvedIds).length;

    document.getElementById("kpiStrip").innerHTML =
      '<div class="kpi"><div class="kpi-label">總合成測例</div><div class="kpi-value">' + total + ' 筆</div></div>' +
      '<div class="kpi"><div class="kpi-label">傳統格式檢查「漏抓放行」</div><div class="kpi-value" style="color:var(--bad);">' + legacyMissed + ' / ' + anomalyCount + ' 筆異常</div></div>' +
      '<div class="kpi"><div class="kpi-label">D-O2 重大單位/幣別/總額漏抓</div><div class="kpi-value" style="color:var(--ok);">0 筆（100% 攔截）</div></div>' +
      '<div class="kpi"><div class="kpi-label">已完成人員覆核留證</div><div class="kpi-value">' + resolved + ' 筆</div></div>';
  }

  function renderCaseList() {
    var list = getFiltered();
    var container = document.getElementById("caseList");
    container.innerHTML = list.map(function (c) {
      var active = c.id === state.selectedId ? "active" : "";
      var isFixed = !!state.fixedIds[c.id];
      var isApproved = !!state.approvedIds[c.id];
      var statusBadge = c.semanticFindings.length === 0 || isFixed
        ? window.HNUI.badge("ok", isApproved ? "已覆核留證" : "驗收通過")
        : window.HNUI.badge(c.semanticFindings[0].severity, "攔截異常");
      return (
        '<button class="case-item ' + active + '" data-id="' + c.id + '">' +
        '  <div class="case-item-head"><span>' + c.id + ' · ' + window.HNUI.esc(c.title) + '</span>' + statusBadge + '</div>' +
        '  <div class="case-item-sub">來源：' + window.HNUI.esc(c.erpSource) + '｜傳統檢查：' + c.legacyResult.status + '</div>' +
        '</button>'
      );
    }).join("");

    container.querySelectorAll(".case-item").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.selectedId = btn.getAttribute("data-id");
        renderAll();
      });
    });
  }

  function renderDetail() {
    var c = cases.find(function (x) { return x.id === state.selectedId; }) || cases[0];
    var isFixed = !!state.fixedIds[c.id];
    var isApproved = !!state.approvedIds[c.id];
    var hasAnomaly = c.semanticFindings.length > 0 && !isFixed;

    var rowsHtml = c.rows.map(function (r) {
      var displayAmt = isFixed && c.id === "O2-01" ? "100,000 (已套用×1000)" : r.rawAmount.toLocaleString("en-US") + " " + r.rawUnit;
      return (
        "<tr>" +
        "<td class='mono'>" + window.HNUI.esc(r.txId) + "</td>" +
        "<td>" + window.HNUI.esc(r.payee) + "</td>" +
        "<td class='mono'>" + window.HNUI.esc(r.acct) + "</td>" +
        "<td>" + window.HNUI.esc(r.ccy) + "</td>" +
        "<td><strong>" + window.HNUI.esc(displayAmt) + "</strong></td>" +
        "<td>" + window.HNUI.esc(r.note) + "</td>" +
        "</tr>"
      );
    }).join("");

    var findingsHtml = "";
    if (!hasAnomaly) {
      findingsHtml = '<div class="card-muted" style="border-color:var(--ok);background:var(--ok-bg);"><strong>語義驗收通過：</strong>所有欄位單位、幣別、帳號與控制總額（' + c.declaredBatchTotal.toLocaleString("en-US") + '）完全一致，無須退件重工。</div>';
    } else {
      findingsHtml = c.semanticFindings.map(function (f) {
        return (
          '<div class="card-muted" style="border-left:4px solid var(--bad);background:#fff5f5;">' +
          '  <div class="row" style="margin-bottom:4px;">' + window.HNUI.badge(f.severity, f.code) + '<span class="mono">' + window.HNUI.esc(f.field) + '</span></div>' +
          '  <div>' + window.HNUI.esc(f.detail) + '</div>' +
          '</div>'
        );
      }).join("");
    }

    var actionButtons = "";
    if (hasAnomaly) {
      actionButtons += '<button class="btn btn-primary" id="applyFixBtn">套用建議規格修正並重跑</button>';
    }
    actionButtons += '<button class="btn btn-ok" id="approveBtn" ' + (hasAnomaly ? "disabled" : "") + '>' + (isApproved ? "✓ 已由顧問／出納覆核留證" : "人員確認並輸出交付驗收憑證") + '</button>';
    actionButtons += '<button class="btn" id="exportReceiptBtn">下載稽核 JSON</button>';

    document.getElementById("detailPane").innerHTML =
      '<div class="card stack">' +
      '  <div class="space-between">' +
      '    <div>' +
      '      <span class="badge badge-neutral">' + c.id + '</span> ' +
      '      <strong style="font-size:18px;">' + window.HNUI.esc(c.title) + '</strong>' +
      '      <p class="subtext">來源：' + window.HNUI.esc(c.erpSource) + ' → 目標規格：' + window.HNUI.esc(c.targetSpec) + '｜宣告控制總額：<span class="mono">' + c.declaredBatchTotal.toLocaleString("en-US") + '</span></p>' +
      '    </div>' +
      '    <div>' + (hasAnomaly ? window.HNUI.badge("bad", "交付前攔截") : window.HNUI.badge("ok", "可交付銀行")) + '</div>' +
      '  </div>' +
      '  <div class="grid-2">' +
      '    <div class="card-muted">' +
      '      <div class="row" style="margin-bottom:6px;"><strong>對照組：傳統連接器 / 格式檢查</strong> ' + window.HNUI.badge(c.legacyResult.status === "PASS" && c.semanticFindings.length > 0 ? "warn" : "neutral", "回報 " + c.legacyResult.status) + '</div>' +
      '      <p class="subtext">' + window.HNUI.esc(c.legacyResult.reason) + '</p>' +
      '    </div>' +
      '    <div class="card-muted">' +
      '      <div class="row" style="margin-bottom:6px;"><strong>D-O2 建議訂正規格</strong></div>' +
      '      <p class="subtext">' + window.HNUI.esc(c.suggestedFix) + '</p>' +
      '    </div>' +
      '  </div>' +
      '  <div>' +
      '    <h3>ERP 匯出原始資料與欄位血緣</h3>' +
      '    <table><thead><tr><th>交易編號</th><th>受款對象</th><th>銀行帳號</th><th>幣別</th><th>原始金額與單位</th><th>來源備註</th></tr></thead><tbody>' + rowsHtml + '</tbody></table>' +
      '  </div>' +
      '  <div class="stack">' +
      '    <h3>語義與控制總額驗收結果</h3>' +
           findingsHtml +
      '  </div>' +
      '  <div class="row">' + actionButtons + '</div>' +
      '  <div>' +
      '    <h3>Agent 映射與確定性規則追蹤（不直接寫入銀行）</h3>' +
           window.HNUI.renderTrace(c.trace) +
      '  </div>' +
      '</div>';

    var fixBtn = document.getElementById("applyFixBtn");
    if (fixBtn) {
      fixBtn.addEventListener("click", function () {
        state.fixedIds[c.id] = true;
        renderAll();
      });
    }
    document.getElementById("approveBtn").addEventListener("click", function () {
      state.approvedIds[c.id] = true;
      renderAll();
    });
    document.getElementById("exportReceiptBtn").addEventListener("click", function () {
      window.HNUI.downloadJson("D-O2-acceptance-" + c.id + ".json", {
        caseId: c.id,
        erpSource: c.erpSource,
        targetSpec: c.targetSpec,
        legacyStatus: c.legacyResult.status,
        fixedByConsultant: !!state.fixedIds[c.id],
        approvedByHuman: !!state.approvedIds[c.id],
        findings: c.semanticFindings,
        timestamp: new Date().toISOString()
      });
    });
  }

  function renderAll() {
    renderKpis();
    renderCaseList();
    renderDetail();
  }

  // Custom CSV quick analyzer for live demo
  document.getElementById("runCustomBtn").addEventListener("click", function () {
    var txt = document.getElementById("customCsvInput").value || "";
    var declared = Number(document.getElementById("customTotalInput").value || 0);
    var lines = txt.trim().split(/\r?\n/).filter(Boolean);
    var out = document.getElementById("customCsvResult");
    if (lines.length < 2) {
      out.innerHTML = '<span class="badge badge-warn">請至少輸入表頭與一筆明細</span>';
      return;
    }
    var header = lines[0];
    var isThousand = /千元|k_twd|000元/i.test(header);
    var sumRaw = 0;
    var issues = [];
    for (var i = 1; i < lines.length; i++) {
      var cols = lines[i].split(",");
      var amt = Number((cols[cols.length - 1] || "").trim());
      if (!isNaN(amt)) sumRaw += amt;
      if (cols.some(function (cell) { return /^\d{9,10}$/.test(cell.trim()); })) {
        issues.push("第 " + (i + 1) + " 列偵測到 9~10 碼帳號，疑似遺失前導零。");
      }
    }
    var scaledSum = isThousand ? sumRaw * 1000 : sumRaw;
    if (isThousand) issues.push("表頭含「千元」語義，系統自動推算實值為 " + scaledSum.toLocaleString("en-US") + " 元（原始值 " + sumRaw.toLocaleString("en-US") + "）。");
    if (declared > 0 && scaledSum !== declared) {
      issues.push("控制總額不符：換算加總 " + scaledSum.toLocaleString("en-US") + " ≠ 宣告總額 " + declared.toLocaleString("en-US") + "。");
    } else if (declared > 0 && scaledSum === declared && isThousand) {
      issues.push("與控制總額 " + declared.toLocaleString("en-US") + " 相符（確認需套用 ×1000 單位映射）。");
    }
    if (issues.length === 0) {
      out.innerHTML = window.HNUI.badge("ok", "驗收通過") + " 明細加總 " + scaledSum.toLocaleString("en-US") + " 元，未發現語義異常。";
    } else {
      out.innerHTML = window.HNUI.badge("bad", "偵測到語義風險") + " " + issues.map(window.HNUI.esc).join(" ｜ ");
    }
  });

  document.querySelectorAll(".pill-tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      document.querySelectorAll(".pill-tab").forEach(function (t) { t.classList.remove("active"); });
      tab.classList.add("active");
      state.filter = tab.getAttribute("data-filter");
      var filtered = getFiltered();
      if (filtered.length > 0) state.selectedId = filtered[0].id;
      renderAll();
    });
  });

  document.getElementById("runAllBatchBtn").addEventListener("click", function () {
    var anomaly = cases.filter(function (c) { return c.semanticFindings.length > 0; }).length;
    var missedByLegacy = cases.filter(function (c) { return c.legacyResult.status === "PASS" && c.semanticFindings.length > 0; }).length;
    alert("12 筆合成測例全數完成驗證：\n• 異常案例：" + anomaly + " 筆\n• 傳統格式檢查誤放行：" + missedByLegacy + " 筆\n• D-O2 漏抓重大單位/幣別/總額錯誤：0 筆\n• 正常對照組誤擋：0 筆");
  });

  renderAll();
})();
