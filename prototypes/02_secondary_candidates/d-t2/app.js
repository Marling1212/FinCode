(function () {
  var cases = window.DT2_CASES;
  var state = { selectedId: cases[0].id, reviewed: {} };

  function isClosed(c) { return c.status === "RECOVERED" || !!state.reviewed[c.id]; }

  function renderKpis() {
    var closed = cases.filter(isClosed).length;
    document.getElementById("kpiStrip").innerHTML =
      '<div class="kpi"><div class="kpi-label">關懷交接案例（皆有明確責任人）</div><div class="kpi-value">' + cases.length + ' / ' + cases.length + ' 筆</div></div>' +
      '<div class="kpi"><div class="kpi-label">未覆核禁止結案</div><div class="kpi-value" style="color:var(--ok);">100% 強制落實</div></div>' +
      '<div class="kpi"><div class="kpi-label">已完成覆核復原</div><div class="kpi-value">' + closed + ' 筆</div></div>' +
      '<div class="kpi"><div class="kpi-label">高影響自動鎖帳／處置</div><div class="kpi-value" style="color:var(--ok);">0 筆（保留給有權人）</div></div>';
  }

  function renderList() {
    var el = document.getElementById("caseList");
    el.innerHTML = cases.map(function (c) {
      var b = isClosed(c) ? window.HNUI.badge("ok", "已覆核復原") : window.HNUI.badge(c.isNormal ? "warn" : "bad", c.isNormal ? "正常客戶待復原" : "高風險人工覆核");
      return (
        '<button class="case-item ' + (c.id === state.selectedId ? "active" : "") + '" data-id="' + c.id + '">' +
        '  <div class="case-item-head"><span>' + c.id + ' · ' + window.HNUI.esc(c.customer) + '</span>' + b + '</div>' +
        '  <div class="case-item-sub">責任人：' + window.HNUI.esc(c.owner) + '</div>' +
        '</button>'
      );
    }).join("");
    el.querySelectorAll(".case-item").forEach(function (btn) {
      btn.addEventListener("click", function () { state.selectedId = btn.getAttribute("data-id"); renderAll(); });
    });
  }

  function renderDetail() {
    var c = cases.find(function (x) { return x.id === state.selectedId; }) || cases[0];
    var closed = isClosed(c);

    document.getElementById("detailPane").innerHTML =
      '<div class="card stack">' +
      '  <div class="space-between">' +
      '    <div><span class="badge badge-neutral">' + c.id + '</span> <strong style="font-size:18px;">' + window.HNUI.esc(c.customer) + '</strong><p class="subtext">認領責任主管：<strong>' + window.HNUI.esc(c.owner) + '</strong></p></div>' +
           (closed ? window.HNUI.badge("ok", "已覆核結案／復原") : window.HNUI.badge("warn", "待主管覆核（未覆核不能結案）")) +
      '  </div>' +
      '  <div class="card-muted" style="border-left:4px solid var(--accent);"><strong>AI 對話摘要（僅整理已知事實，不算個人風險分或決定是否鎖帳）：</strong><p style="margin:4px 0 0;">' + window.HNUI.esc(c.dialogueSummary) + '</p></div>' +
      '  <div class="card-muted"><strong>交接客服與內稽之待核項目：</strong><ul style="margin:6px 0 0 18px;">' + (closed ? ["已完成覆核並留存紀錄，正常客戶不必重複口述"] : c.pendingFields).map(function (p) { return "<li>" + window.HNUI.esc(p) + "</li>"; }).join("") + '</ul></div>' +
      '  <div class="row">' +
      '    <button class="btn btn-primary" id="reviewBtn" ' + (closed ? "disabled" : "") + '>' + (closed ? "✓ 04 分行主管已完成覆核與留存" : "04 分行主管：完成覆核並更新客戶復原狀態") + '</button>' +
      '  </div>' +
      '</div>';

    var rBtn = document.getElementById("reviewBtn");
    if (rBtn && !closed) rBtn.addEventListener("click", function () { state.reviewed[c.id] = true; renderAll(); });
  }

  function renderAll() { renderKpis(); renderList(); renderDetail(); }
  renderAll();
})();
