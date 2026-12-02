(function () {
  var scenarios = window.DB2_SCENARIOS;
  var outflows = window.DB2_WEEKLY_OUTFLOW_TWD;
  var cases = window.DB2_CASES;

  var state = {
    scenarioId: "BASE_DELAY",
    selectedId: cases[0].id,
    cfoApproved: false
  };

  function clampWeek(w) {
    return Math.max(1, Math.min(6, w));
  }

  function computeLedger() {
    var sc = scenarios[state.scenarioId];
    var origInflowUsd = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    var newInflowUsd = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };

    cases.forEach(function (c) {
      var rem = c.totalOrderAmt - c.alreadyPaidAmt;
      origInflowUsd[clampWeek(c.origWeek)] += rem;
      var adjustedNewWeek = c.newWeek !== c.origWeek ? clampWeek(c.newWeek + sc.extraDelayWeeks) : clampWeek(c.newWeek);
      newInflowUsd[adjustedNewWeek] += rem;
    });

    var weeks = [1, 2, 3, 4, 5, 6].map(function (w) {
      var origTwd = origInflowUsd[w] * 32.0; // 原基準固定匯率 32.0
      var newTwd = newInflowUsd[w] * sc.fxRate;
      var outTwd = outflows[w];
      return {
        week: w,
        origGap: origTwd - outTwd,
        newGap: newTwd - outTwd,
        origTwd: origTwd,
        newTwd: newTwd,
        outTwd: outTwd
      };
    });

    return weeks;
  }

  function renderKpis(weeks) {
    var sc = scenarios[state.scenarioId];
    var delayedCases = cases.filter(function (c) { return c.newWeek !== c.origWeek; }).length;
    var gapWeeks = weeks.filter(function (w) { return w.newGap < 0; });
    var worst = weeks.reduce(function (minW, w) { return w.newGap < minW.newGap ? w : minW; }, weeks[0]);

    document.getElementById("kpiStrip").innerHTML =
      '<div class="kpi"><div class="kpi-label">總出口訂單（含防重複扣除已付）</div><div class="kpi-value">' + cases.length + ' 筆</div></div>' +
      '<div class="kpi"><div class="kpi-label">發生改期訂單</div><div class="kpi-value" style="color:var(--warn);">' + delayedCases + ' 筆</div></div>' +
      '<div class="kpi"><div class="kpi-label">出現負現金流缺口週數</div><div class="kpi-value" style="color:var(--bad);">' + gapWeeks.length + ' 週</div></div>' +
      '<div class="kpi"><div class="kpi-label">最大單週缺口（' + sc.fxRate + ' 情境）</div><div class="kpi-value" style="color:var(--bad);font-size:18px;">W' + worst.week + '：' + window.HNUI.fmtMoney(worst.newGap) + '</div></div>';
  }

  function renderChart(weeks) {
    var maxAbs = Math.max.apply(null, weeks.map(function (w) {
      return Math.max(Math.abs(w.origGap), Math.abs(w.newGap), 500000);
    }));
    var width = 760;
    var height = 210;
    var midY = 105;
    var scale = 78 / maxAbs;

    var bars = weeks.map(function (w, idx) {
      var xBase = 55 + idx * 116;
      var hOrig = Math.abs(w.origGap) * scale;
      var yOrig = w.origGap >= 0 ? midY - hOrig : midY;
      var hNew = Math.abs(w.newGap) * scale;
      var yNew = w.newGap >= 0 ? midY - hNew : midY;
      var colOrig = w.origGap >= 0 ? "#94a3b8" : "#fca5a5";
      var colNew = w.newGap >= 0 ? "#0f766e" : "#b91c1c";

      return (
        '<rect x="' + xBase + '" y="' + yOrig.toFixed(1) + '" width="26" height="' + Math.max(2, hOrig).toFixed(1) + '" fill="' + colOrig + '" rx="3"></rect>' +
        '<rect x="' + (xBase + 32) + '" y="' + yNew.toFixed(1) + '" width="26" height="' + Math.max(2, hNew).toFixed(1) + '" fill="' + colNew + '" rx="3"></rect>' +
        '<text x="' + (xBase + 29) + '" y="' + (height - 8) + '" text-anchor="middle" font-size="12" fill="#334155">W' + w.week + '</text>' +
        '<text x="' + (xBase + 45) + '" y="' + (w.newGap >= 0 ? yNew - 4 : yNew + hNew + 12).toFixed(1) + '" text-anchor="middle" font-size="10" fill="' + colNew + '">' + Math.round(w.newGap / 10000) + '萬</text>'
      );
    }).join("");

    document.getElementById("chartArea").innerHTML =
      '<div class="space-between" style="margin-bottom:8px;">' +
      '  <h3>未來 6 週現金流淨缺口重算（確定性公式 vs. 獨立算表一致）</h3>' +
      '  <div class="row subtext"><span style="color:#64748b;">■ 原預估缺口</span><span style="color:#0f766e;">■ 改期後盈餘</span><span style="color:#b91c1c;">■ 改期後資金缺口</span></div>' +
      '</div>' +
      '<svg viewBox="0 0 ' + width + ' ' + height + '" style="width:100%;max-height:220px;background:#fcfefe;border:1px solid var(--border);border-radius:10px;">' +
      '  <line x1="30" y1="' + midY + '" x2="' + (width - 20) + '" y2="' + midY + '" stroke="#94a3b8" stroke-dasharray="4 3" />' +
         bars +
      '</svg>' +
      '<table style="margin-top:10px;"><thead><tr><th>週別</th><th>原預估淨額(TWD)</th><th>改期重算淨額(TWD)</th><th>應付/薪資流出</th><th>警示</th></tr></thead><tbody>' +
      weeks.map(function (w) {
        var warn = w.newGap < 0 ? window.HNUI.badge("bad", "資金缺口預警") : window.HNUI.badge("ok", "資金充足");
        return "<tr><td><strong>W" + w.week + "</strong></td><td class='mono'>" + window.HNUI.fmtMoney(w.origGap) + "</td><td class='mono'><strong>" + window.HNUI.fmtMoney(w.newGap) + "</strong></td><td class='mono'>" + window.HNUI.fmtMoney(w.outTwd) + "</td><td>" + warn + "</td></tr>";
      }).join("") +
      '</tbody></table>';
  }

  function renderCaseList() {
    var el = document.getElementById("caseList");
    el.innerHTML = cases.map(function (c) {
      var delayed = c.newWeek !== c.origWeek;
      var rem = c.totalOrderAmt - c.alreadyPaidAmt;
      return (
        '<button class="case-item ' + (c.id === state.selectedId ? "active" : "") + '" data-id="' + c.id + '">' +
        '  <div class="case-item-head"><span>' + c.id + ' · ' + window.HNUI.esc(c.orderNo) + '</span>' + (delayed ? window.HNUI.badge("warn", "W" + c.origWeek + "→W" + c.newWeek) : window.HNUI.badge("ok", "準時 W" + c.origWeek)) + '</div>' +
        '  <div class="case-item-sub">' + window.HNUI.esc(c.buyer) + '｜未收餘額 USD ' + rem.toLocaleString("en-US") + '</div>' +
        '</button>'
      );
    }).join("");

    el.querySelectorAll(".case-item").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.selectedId = btn.getAttribute("data-id");
        renderAll();
      });
    });
  }

  function renderDetail() {
    var c = cases.find(function (x) { return x.id === state.selectedId; }) || cases[0];
    var rem = c.totalOrderAmt - c.alreadyPaidAmt;
    var sc = scenarios[state.scenarioId];

    document.getElementById("detailPane").innerHTML =
      '<div class="card stack">' +
      '  <div class="space-between">' +
      '    <div><span class="badge badge-neutral">' + c.orderNo + '</span> <strong style="font-size:18px;">' + window.HNUI.esc(c.buyer) + '</strong></div>' +
           (c.newWeek !== c.origWeek ? window.HNUI.badge("warn", "收款改期 W" + c.origWeek + " → W" + clampWeek(c.newWeek + sc.extraDelayWeeks)) : window.HNUI.badge("ok", "準時未延")) +
      '  </div>' +
      '  <div class="grid-3">' +
      '    <div class="card-muted"><div class="subtext">原訂單總額</div><strong>USD ' + c.totalOrderAmt.toLocaleString("en-US") + '</strong></div>' +
      '    <div class="card-muted"><div class="subtext">已入帳扣除（防重算）</div><strong style="color:var(--ok);">USD ' + c.alreadyPaidAmt.toLocaleString("en-US") + '</strong></div>' +
      '    <div class="card-muted"><div class="subtext">本次重算淨餘額</div><strong style="color:var(--brand);">USD ' + rem.toLocaleString("en-US") + ' (≈ ' + window.HNUI.fmtMoney(rem * sc.fxRate) + ')</strong></div>' +
      '  </div>' +
      '  <div class="card-muted"><strong>業務往來信件原文（非結構化輸入）：</strong><p style="margin:4px 0 0;">' + window.HNUI.esc(c.emailSnippet) + '</p></div>' +
      '  <div class="card-muted" style="border-left:4px solid var(--accent);"><strong>AI 異動擷取結果：</strong><p style="margin:4px 0 0;">' + window.HNUI.esc(c.aiExtracted) + '</p></div>' +
      '  <div class="card-muted" style="border-left:4px solid var(--warn);"><strong>外匯 RM 已知變更與待補佐證清單：</strong><ul style="margin:6px 0 0 18px;">' + c.staleDocs.map(function (d) { return "<li>" + window.HNUI.esc(d) + "</li>"; }).join("") + '</ul></div>' +
      '  <div class="row">' +
      '    <button class="btn btn-primary" id="approveScenarioBtn">' + (state.cfoApproved ? "✓ 財務主管已批准情境並預約外匯 RM 人工諮詢" : "04 企業財務主管：批准情境並排程外匯 RM 人工諮詢") + '</button>' +
      '    <button class="btn" id="exportFxBtn">匯出外匯 RM 交接摘要 JSON</button>' +
      '  </div>' +
      '  <p class="subtext">合規界線：依央行《外匯收支或交易申報辦法》，本工具不代簽、不自動換匯或成交，正式申報與交易由原有權人及持牌外匯銀行執行。</p>' +
      '  <div><h3>交接追蹤</h3>' + window.HNUI.renderTrace(c.trace) + '</div>' +
      '</div>';

    document.getElementById("approveScenarioBtn").addEventListener("click", function () {
      state.cfoApproved = true;
      renderAll();
    });
    document.getElementById("exportFxBtn").addEventListener("click", function () {
      window.HNUI.downloadJson("D-B2-fx-handoff-" + c.orderNo + ".json", {
        orderNo: c.orderNo,
        scenario: sc,
        totalUsd: c.totalOrderAmt,
        alreadyPaidUsd: c.alreadyPaidAmt,
        remainingUsd: rem,
        staleDocs: c.staleDocs,
        cfoApprovedConsultation: state.cfoApproved,
        autoTradeExecuted: false
      });
    });
  }

  function renderAll() {
    var weeks = computeLedger();
    renderKpis(weeks);
    renderChart(weeks);
    renderCaseList();
    renderDetail();
  }

  document.getElementById("scenarioSelect").addEventListener("change", function (e) {
    state.scenarioId = e.target.value;
    state.cfoApproved = false;
    renderAll();
  });

  renderAll();
})();
