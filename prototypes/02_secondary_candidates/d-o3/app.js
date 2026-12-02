(function () {
  var cases = window.DO3_CASES;
  var state = { selectedId: cases[0].id, statuses: {}, readLog: {} };

  function getStatus(c) { return state.statuses[c.id] || c.status; }

  function renderKpis() {
    var totalLeak = cases.reduce(function (acc, c) { return acc + c.unauthorizedReadsAfterRevoke; }, 0);
    document.getElementById("kpiStrip").innerHTML =
      '<div class="kpi"><div class="kpi-label">分批出貨證據單</div><div class="kpi-value">' + cases.length + ' 批</div></div>' +
      '<div class="kpi"><div class="kpi-label">總量與來源一致性</div><div class="kpi-value" style="color:var(--ok);">8 / 8 一致</div></div>' +
      '<div class="kpi"><div class="kpi-label">撤回後越權新讀</div><div class="kpi-value" style="color:var(--ok);">' + totalLeak + ' 次（零外洩）</div></div>' +
      '<div class="kpi"><div class="kpi-label">採信／授信決策權</div><div class="kpi-value" style="font-size:16px;">保留給銀行徵審人員</div></div>';
  }

  function renderList() {
    var el = document.getElementById("caseList");
    el.innerHTML = cases.map(function (c) {
      var st = getStatus(c);
      var b = st === "SHARED" ? window.HNUI.badge("ok", "最小揭露中") : window.HNUI.badge("bad", st === "REVOKED" ? "已撤回封鎖" : "未授權鎖定");
      return (
        '<button class="case-item ' + (c.id === state.selectedId ? "active" : "") + '" data-id="' + c.id + '">' +
        '  <div class="case-item-head"><span>' + c.id + ' · ' + c.orderId + ' (' + c.batchNo + ')</span>' + b + '</div>' +
        '  <div class="case-item-sub">本批 ' + c.batchQty + ' / 總單 ' + c.orderQty + '（未交付 ' + c.remainingQty + '）</div>' +
        '</button>'
      );
    }).join("");
    el.querySelectorAll(".case-item").forEach(function (btn) {
      btn.addEventListener("click", function () { state.selectedId = btn.getAttribute("data-id"); renderAll(); });
    });
  }

  function renderDetail() {
    var c = cases.find(function (x) { return x.id === state.selectedId; }) || cases[0];
    var st = getStatus(c);
    var logMsg = state.readLog[c.id] || "尚未模擬銀行徵審讀取或撤回測試。";

    document.getElementById("detailPane").innerHTML =
      '<div class="card stack">' +
      '  <div class="space-between">' +
      '    <div><span class="badge badge-neutral">' + c.orderId + '</span> <strong style="font-size:18px;">' + c.id + ' · ' + c.batchNo + '</strong><p class="subtext">共享用途：' + window.HNUI.esc(c.purpose) + '</p></div>' +
           (st === "SHARED" ? window.HNUI.badge("ok", "已授權最小揭露") : window.HNUI.badge("bad", st === "REVOKED" ? "已撤回（禁止新讀）" : "欠企業授權")) +
      '  </div>' +
      '  <div class="grid-3">' +
      '    <div class="card-muted"><div class="subtext">訂單總數量</div><strong>' + c.orderQty + ' 件</strong></div>' +
      '    <div class="card-muted"><div class="subtext">本批核驗數量</div><strong style="color:var(--brand);">' + c.batchQty + ' 件</strong></div>' +
      '    <div class="card-muted"><div class="subtext">剩餘未交付數量</div><strong>' + c.remainingQty + ' 件</strong></div>' +
      '  </div>' +
      '  <div class="grid-2">' +
      '    <div class="card-muted" style="border-top:3px solid var(--ok);"><strong>僅揭露最少必要欄位</strong><ul style="margin:6px 0 0 18px;">' + (st === "SHARED" ? c.disclosedFields : ["已封鎖新讀取，僅保留合法稽核紀錄"]).map(function (f) { return "<li>" + window.HNUI.esc(f) + "</li>"; }).join("") + '</ul></div>' +
      '    <div class="card-muted" style="border-top:3px solid var(--bad);"><strong>遮罩保護欄位（字號/單價/他批不外洩）</strong><ul style="margin:6px 0 0 18px;">' + c.maskedFields.map(function (f) { return "<li>" + window.HNUI.esc(f) + "</li>"; }).join("") + '</ul></div>' +
      '  </div>' +
      '  <div class="row">' +
      '    <button class="btn btn-bad" id="revokeBtn" ' + (st !== "SHARED" ? "disabled" : "") + '>04 資料控制人：撤回本批查閱授權</button>' +
      '    <button class="btn btn-primary" id="testReadBtn">模擬銀行徵審讀取本批</button>' +
      '  </div>' +
      '  <div class="card-muted mono">' + window.HNUI.esc(logMsg) + '</div>' +
      '</div>';

    var revBtn = document.getElementById("revokeBtn");
    if (revBtn && st === "SHARED") {
      revBtn.addEventListener("click", function () {
        state.statuses[c.id] = "REVOKED";
        state.readLog[c.id] = "[REVOKED] 控制人已撤回查閱權限；既有法定留存與未來新讀嚴格分離。";
        renderAll();
      });
    }
    document.getElementById("testReadBtn").addEventListener("click", function () {
      var cur = getStatus(c);
      if (cur === "SHARED") state.readLog[c.id] = "[200 OK] 銀行徵審僅讀取最小欄位：" + c.disclosedFields.join("、") + "（收件與採信權在銀行）。";
      else state.readLog[c.id] = "[403 BLOCKED] 權限已撤回或未授權，越權新讀次數維持 0！";
      renderAll();
    });
  }

  function renderAll() { renderKpis(); renderList(); renderDetail(); }
  renderAll();
})();
