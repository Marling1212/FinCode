(function () {
  window.HNUI = {
    esc: function (str) {
      return String(str == null ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    },
    fmtMoney: function (num, currency) {
      var cur = currency || "TWD";
      var n = Number(num || 0);
      return cur + " " + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
    },
    renderTopbar: function (activeKey, title, trackLabel) {
      var prefix = activeKey === "hub" ? "./" : "../../";
      var links = [
        { key: "hub", href: prefix + "index.html", label: "★ 9案總覽 Hub" },
        { key: "d-o2", href: prefix + "01_recommended_top4/d-o2/index.html", label: "★ D-O2 銀企驗收" },
        { key: "d-b1", href: prefix + "01_recommended_top4/d-b1/index.html", label: "★ D-B1 月結交接" },
        { key: "d-t1", href: prefix + "01_recommended_top4/d-t1/index.html", label: "★ D-T1 換帳留證" },
        { key: "d-b2", href: prefix + "01_recommended_top4/d-b2/index.html", label: "★ D-B2 出口改期" },
        { key: "d-b3", href: prefix + "02_secondary_candidates/d-b3/index.html", label: "D-B3 公告規則" },
        { key: "d-o3", href: prefix + "02_secondary_candidates/d-o3/index.html", label: "D-O3 分批出貨" },
        { key: "d-t2", href: prefix + "02_secondary_candidates/d-t2/index.html", label: "D-T2 臨櫃復原" },
        { key: "d-t3", href: prefix + "02_secondary_candidates/d-t3/index.html", label: "D-T3 撤回回執" },
        { key: "d-o1", href: prefix + "02_secondary_candidates/d-o1/index.html", label: "D-O1 代理預算" }
      ];
      var navHtml = links
        .map(function (l) {
          var cls = l.key === activeKey ? "active" : "";
          return '<a class="' + cls + '" href="' + l.href + '">' + l.label + "</a>";
        })
        .join("");

      return (
        '<header class="topbar">' +
        '  <div class="topbar-title">' +
        '    <span class="badge badge-track">' + window.HNUI.esc(trackLabel) + "</span>" +
        '    <strong style="font-size:16px;">' + window.HNUI.esc(title) + "</strong>" +
        "  </div>" +
        '  <nav class="nav-links">' + navHtml + "</nav>" +
        "</header>"
      );
    },
    badge: function (status, text) {
      var cls = "badge-neutral";
      if (status === "ok" || status === "PASS" || status === "VERIFIED") cls = "badge-ok";
      else if (status === "warn" || status === "HOLD" || status === "REVIEW") cls = "badge-warn";
      else if (status === "bad" || status === "FAIL" || status === "BLOCK") cls = "badge-bad";
      return '<span class="badge ' + cls + '">' + window.HNUI.esc(text) + "</span>";
    },
    renderTrace: function (steps) {
      return (
        '<div class="trace-box">' +
        steps
          .map(function (s, idx) {
            return (
              '<div class="trace-step"><span class="trace-tag">[STEP ' +
              (idx + 1) +
              " · " +
              window.HNUI.esc(s.actor) +
              "]</span> " +
              window.HNUI.esc(s.detail) +
              "</div>"
            );
          })
          .join("") +
        "</div>"
      );
    },
    downloadJson: function (filename, obj) {
      var blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };
})();
