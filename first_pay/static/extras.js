/**
 * Secondary Views for First Pay V1.0:
 * - Reviews (F09 Daily / Weekly / Monthly + Weekly AI Adaptation trigger)
 * - Garden (F10 方案 A｜我的理財花園)
 * - Extras (S01 金融知識樹, S06 模擬銀行服務入口, S04 財務成果分享卡)
 * - Privacy & Reminders (F08 早晚提醒設定, F12 AI 記憶查看/修改/刪除與資料來源控制)
 */

import { escapeHtml, fmtMoney } from "./widgets.js";

function plantStageSvg(waterCount) {
  const stage = Math.min(5, Math.max(1, Math.ceil(((waterCount + 1) / 7) * 5)));
  const stemHeight = 20 + stage * 10;
  const leafScale = 0.6 + stage * 0.14;
  const hasFlower = waterCount >= 6;
  return `
    <svg width="140" height="140" viewBox="0 0 140 140" aria-hidden="true">
      <rect x="8" y="8" width="124" height="124" rx="22" fill="#e8ece4"/>
      <circle cx="106" cy="34" r="12" fill="#f2c96d"/>
      <ellipse cx="70" cy="112" rx="34" ry="7" fill="#c7d5c6"/>
      <path d="M48 84h44l-6 26H54z" fill="#c48763"/>
      <rect x="44" y="78" width="52" height="8" rx="3" fill="#d39672"/>
      <line x1="70" y1="78" x2="70" y2="${78 - stemHeight}" stroke="#2d5a4c" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="${70 - 12 * leafScale}" cy="${72 - stemHeight * 0.45}" rx="${11 * leafScale}" ry="${5.5 * leafScale}" transform="rotate(-22 ${70 - 12 * leafScale} ${72 - stemHeight * 0.45})" fill="#6c9a8b"/>
      <ellipse cx="${70 + 12 * leafScale}" cy="${66 - stemHeight * 0.55}" rx="${11 * leafScale}" ry="${5.5 * leafScale}" transform="rotate(22 ${70 + 12 * leafScale} ${66 - stemHeight * 0.55})" fill="#4b7d6d"/>
      ${
        hasFlower
          ? `<circle cx="70" cy="${78 - stemHeight}" r="9" fill="#e87a70"/><circle cx="70" cy="${78 - stemHeight}" r="4" fill="#f2c96d"/>`
          : ""
      }
    </svg>
  `;
}

export function renderReviewsView(snapshot) {
  const rev = snapshot.reviews || {};
  const d = rev.daily || {};
  const w = rev.weekly || {};
  const m = rev.monthly || {};

  return `
    <div class="widget-grid">
      <section class="card">
        <div class="card-header">
          <span class="card-title">📅 每日收支總結</span>
          <span class="card-sub">${escapeHtml(rev.date || "")}</span>
        </div>
        <div class="stack">
          <div class="row-between"><span class="muted">今日花費</span><strong>${fmtMoney(d.total_expense || 0)}</strong></div>
          <div class="row-between"><span class="muted">今日剩餘可用</span><strong>${fmtMoney(d.today_remaining_budget || 0)}</strong></div>
          <div class="row-between"><span class="muted">記帳筆數</span><span>${d.count || 0} 筆</span></div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <span class="card-title">🔄 每週 AI 適應檢查</span>
          <button class="btn btn-sm btn-primary" id="btnTriggerWeeklyAdapt">檢查並產生建議</button>
        </div>
        <div class="stack">
          <div class="row-between"><span class="muted">近 7 日總支出</span><strong>${fmtMoney(w.total_expense || 0)}</strong></div>
          <div class="row-between"><span class="muted">最常消費分類</span><span>${escapeHtml(w.top_category || "尚無紀錄")}</span></div>
          <div class="muted">系統會讀取近期紀錄與已確認記憶，判斷是否需要微調儀表板；確認後保留舊版設定，可隨時復原。</div>
        </div>
      </section>

      <section class="card card-wide">
        <div class="card-header">
          <span class="card-title">📈 每月簡易回顧報告</span>
          <span class="badge">收支與目標彙整</span>
        </div>
        <div class="widget-grid">
          <div class="stack">
            <div class="row-between"><span class="muted">本月總支出</span><strong>${fmtMoney(m.total_expense || 0)}</strong></div>
            <div class="row-between"><span class="muted">本月新增收入</span><strong>${fmtMoney(m.total_income || 0)}</strong></div>
            <div class="row-between"><span class="muted">虛擬金庫累積</span><strong>${fmtMoney(m.piggy_bank_balance || 0)}</strong></div>
          </div>
          <div class="stack">
            <div class="card-title" style="font-size:0.86rem;">目標完成概況</div>
            ${
              (m.goals || []).length === 0
                ? `<div class="muted">尚無進行中目標</div>`
                : (m.goals || [])
                    .map(
                      (g) =>
                        `<div class="row-between"><span>${escapeHtml(g.goal_name)}</span><span class="badge">${g.progress_pct}%（缺口 ${fmtMoney(g.remaining_gap)}）</span></div>`
                    )
                    .join("")
            }
          </div>
        </div>
      </section>
    </div>
  `;
}

export function renderGardenView(snapshot) {
  const rewards = snapshot.rewards || {};
  const water = rewards.water_count || 0;
  const target = rewards.target_count || 7;
  const pct = Math.min(100, Math.round((water / target) * 100));

  return `
    <div class="widget-grid">
      <section class="card card-wide" style="text-align:center;">
        <div class="card-header">
          <span class="card-title">🌱 我的理財花園（方案 A）</span>
          <span class="badge">不扣分・不枯萎・純陪伴回饋</span>
        </div>
        <div style="margin:12px auto;">${plantStageSvg(water)}</div>
        <div style="font-weight:700;font-size:1.05rem;">目前培育：${escapeHtml(rewards.current_plant || "向日葵幼苗")}</div>
        <div class="row-between" style="max-width:420px;margin:14px auto 6px;">
          <span class="muted">已累積有效財務回顧</span>
          <strong>${water} / ${target} 次</strong>
        </div>
        <div class="progress-track" style="max-width:420px;margin:0 auto 14px;">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
          <button class="btn btn-primary" id="btnWaterDaily">完成今日回顧・澆水 (+1)</button>
          <button class="btn" id="btnWaterDemo">模擬新事件澆水（Demo 展示）</button>
        </div>
        <div class="muted" style="margin-top:10px;">
          正式系統依事件 ID（如每日回顧日期）防止重複發放；隨機機制僅用於解鎖植物外觀，不涉及真實金錢抽獎。
        </div>
      </section>

      <section class="card card-wide">
        <div class="card-header">
          <span class="card-title">🪴 已解鎖植物圖鑑</span>
          <span class="card-sub">共 ${(rewards.unlocked_plants || []).length} 種</span>
        </div>
        <div class="chip-row">
          ${(rewards.unlocked_plants || []).map((p) => `<span class="chip selected">🌿 ${escapeHtml(p)}</span>`).join("") || `<span class="muted">累積滿 7 次回顧即可解鎖第一株紀念植物！</span>`}
        </div>
      </section>
    </div>
  `;
}

export function renderExtrasView(snapshot) {
  const logs = snapshot.knowledge_logs || [];
  const mode = snapshot.active_mode;
  const rev = snapshot.reviews?.monthly || {};
  const goals = snapshot.goals || [];

  const bankRecommendations = [
    {
      tag: mode === "travel" ? "符合目前旅行模式" : "海外消費適用",
      title: "華南銀行 數位外匯／海外消費回饋卡（模擬入口）",
      desc: "出國消費免手續費試算與即時匯率提醒，僅於本人確認後開啟連結。",
    },
    {
      tag: goals.length ? "符合目標儲蓄需求" : "新手推薦",
      title: "SnY 數位帳戶 高利活存子帳戶（模擬入口）",
      desc: "將 First Pay 的「目標預留資金」實際獨立存放在專屬子帳戶。",
    },
    {
      tag: "薪轉客群升級",
      title: "華南薪轉戶專屬理財健檢預約（模擬入口）",
      desc: "需由您主動勾選同意，才會將必要摘要提供給理專接續服務。",
    },
  ];

  return `
    <div class="widget-grid">
      <!-- S01 金融知識樹 -->
      <section class="card">
        <div class="card-header">
          <span class="card-title">🌳 金融知識樹（S01 最小版）</span>
          <span class="badge">${logs.length} 筆紀錄</span>
        </div>
        <div class="stack">
          <div style="background:var(--surface-elevated);padding:12px;border-radius:10px;">
            <strong>今日微知識：什麼是「逐日現金流檢查」？</strong>
            <p class="muted" style="margin:6px 0 10px;">月底總額為正不代表每天都夠用！先扣掉未付房租與帳單，再依入帳日順序檢查，才能提早避開月中短缺。</p>
            <button class="btn btn-sm btn-primary" id="btnCompleteKnowledge">我懂了・記錄學習並獲得成長回饋</button>
          </div>
          ${logs
            .slice(0, 4)
            .map(
              (l) =>
                `<div class="tx-item"><span>📘 ${escapeHtml(l.topic)}</span><span class="muted">${escapeHtml((l.completed_at || "").slice(0, 10))}</span></div>`
            )
            .join("")}
        </div>
      </section>

      <!-- S06 模擬銀行服務入口 -->
      <section class="card">
        <div class="card-header">
          <span class="card-title">🏦 華南銀行服務入口（S06 模擬）</span>
          <span class="badge">僅為情境模擬</span>
        </div>
        <div class="stack">
          ${bankRecommendations
            .map(
              (b) => `
            <div style="background:var(--surface-elevated);padding:10px;border-radius:10px;">
              <span class="badge">${escapeHtml(b.tag)}</span>
              <div style="font-weight:600;margin-top:4px;">${escapeHtml(b.title)}</div>
              <div class="muted" style="margin:4px 0 8px;">${escapeHtml(b.desc)}</div>
              <button class="btn btn-sm" data-mock-bank="${escapeHtml(b.title)}">查看模擬服務說明</button>
            </div>`
            )
            .join("")}
        </div>
      </section>

      <!-- S04 財務成果分享卡 -->
      <section class="card card-wide">
        <div class="card-header">
          <span class="card-title">🪪 財務成果分享卡（S04 / S05 不含個資）</span>
          <button class="btn btn-sm" id="btnCopyShareCard">複製分享文案</button>
        </div>
        <div style="background:linear-gradient(135deg, #2d5a4c, #1f4237);color:#ffffff;border-radius:14px;padding:18px;">
          <div style="font-weight:800;font-size:1.1rem;">first pay. ｜ 本月生活節奏回顧</div>
          <div style="color:#d6e7df;font-size:0.82rem;margin:6px 0 12px;">生活在變，銀行也應該跟著你變。</div>
          <div style="display:flex;flex-wrap:wrap;gap:16px;">
            <div><span style="color:#c4dbd0;font-size:0.78rem;">記帳習慣</span><br/><strong>${rev.count || 0} 筆穩定紀錄</strong></div>
            <div><span style="color:#c4dbd0;font-size:0.78rem;">主要生活重心</span><br/><strong>${escapeHtml(rev.top_category || "均衡生活")}</strong></div>
            <div><span style="color:#c4dbd0;font-size:0.78rem;">理財花園</span><br/><strong>${escapeHtml(snapshot.rewards?.current_plant || "培育中")}（${snapshot.rewards?.water_count || 0}/7）</strong></div>
            <div><span style="color:#c4dbd0;font-size:0.78rem;">目前模式配置</span><br/><strong>${escapeHtml((snapshot.dashboard?.mode_configs?.[mode]?.widgets || []).join(" · "))}</strong></div>
          </div>
        </div>
      </section>
    </div>
  `;
}

export function renderPrivacyView(snapshot) {
  const mems = snapshot.agent_memory?.confirmed_preferences || [];
  const policy = snapshot.data_source_policy || {};
  const rem = snapshot.profile?.reminder_preferences || {};

  return `
    <div class="widget-grid">
      <!-- F12 AI 記憶與資料來源控制 -->
      <section class="card">
        <div class="card-header">
          <span class="card-title">🧠 AI 記憶查看與修正（F12）</span>
          <button class="btn btn-sm" id="btnAddMemory">+ 新增記憶</button>
        </div>
        <div class="stack">
          <label class="row-between" style="background:var(--surface-elevated);padding:10px;border-radius:10px;cursor:pointer;">
            <span>允許 AI 記住我的偏好與生活目標</span>
            <input type="checkbox" id="chkAiMemoryEnabled" style="width:auto;" ${policy.ai_memory_enabled ? "checked" : ""} />
          </label>
          <div class="muted">資料來源標記：目前預設為 <strong>${escapeHtml(policy.default_source || "simulated")}</strong>（與真實銀行帳戶隔離，不會誤稱模擬帳務為真實存款）。</div>
          ${
            mems.length === 0
              ? `<div class="muted">目前沒有已儲存的 AI 記憶。</div>`
              : mems
                  .map(
                    (m) => `
                  <div class="tx-item">
                    <div>
                      <strong>${escapeHtml(m.key)}</strong>
                      <div class="muted">${escapeHtml(m.value)}</div>
                    </div>
                    <div style="display:flex;gap:4px;">
                      <button class="btn btn-sm" data-edit-mem="${escapeHtml(m.id)}">編輯</button>
                      <button class="btn btn-sm" data-del-mem="${escapeHtml(m.id)}">刪除</button>
                    </div>
                  </div>`
                  )
                  .join("")
          }
        </div>
      </section>

      <!-- F08 早晚提醒設定 -->
      <section class="card">
        <div class="card-header">
          <span class="card-title">⏰ 早晚提醒與通知設定（F08）</span>
          <span class="badge">${escapeHtml(rem.timezone || "Asia/Taipei")}</span>
        </div>
        <form id="reminderForm" class="stack">
          <label class="row-between">
            <span>開啟通知提醒</span>
            <input type="checkbox" name="notification_enabled" style="width:auto;" ${rem.notification_enabled ? "checked" : ""} />
          </label>
          <label>
            <span class="muted">提醒頻率</span>
            <select name="reminder_frequency">
              <option value="twice_daily" ${rem.reminder_frequency === "twice_daily" ? "selected" : ""}>每日兩次（早晚各一次）</option>
              <option value="once_daily" ${rem.reminder_frequency === "once_daily" ? "selected" : ""}>每日一次</option>
              <option value="weekly" ${rem.reminder_frequency === "weekly" ? "selected" : ""}>每週一次</option>
              <option value="off" ${rem.reminder_frequency === "off" ? "selected" : ""}>完全關閉</option>
            </select>
          </label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <label>
              <span class="muted">早晨預報時間</span>
              <input type="time" name="morning_reminder_time" value="${escapeHtml(rem.morning_reminder_time || "08:00")}" />
            </label>
            <label>
              <span class="muted">晚間回顧時間</span>
              <input type="time" name="evening_reminder_time" value="${escapeHtml(rem.evening_reminder_time || "21:00")}" />
            </label>
          </div>
          <label class="row-between">
            <span>每週 AI 調整建議</span>
            <input type="checkbox" name="weekly_review_enabled" style="width:auto;" ${rem.weekly_review_enabled ? "checked" : ""} />
          </label>
          <label class="row-between">
            <span>每月簡易回顧報告</span>
            <input type="checkbox" name="monthly_review_enabled" style="width:auto;" ${rem.monthly_review_enabled ? "checked" : ""} />
          </label>
          <button type="submit" class="btn btn-primary">儲存提醒設定</button>
        </form>
      </section>
    </div>
  `;
}
