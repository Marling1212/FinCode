/**
 * 3D Clay-Style Interactive Sprout Mascot ("First Pay 吉祥物助手")
 * - Layered SVG <g> rig with 4 forecast/loading states:
 *   loading (glasses + notepad), sunny (smile + gentle float),
 *   cloudy (warm chin-rest thinking), rainy (cozy mini umbrella)
 * - Proactive Speech Bubble with mode-aware insights & 2 quick-suggestion pills
 * - Corner "AI 記憶小徽章" with expandable tag list & single-click removal
 */

import { escapeHtml, fmtMoney } from "./widgets.js?v=20261204d";

let activeCleanup = null;
let currentController = null;

export function getForecastStatus(snapshot) {
  if (!snapshot) return "sunny";
  const mode = snapshot.active_mode || "daily";
  const raw =
    mode === "travel"
      ? snapshot.travel_forecast?.weather || snapshot.forecast?.weather
      : snapshot.forecast?.weather;
  if (raw === "sunny" || raw === "cloudy" || raw === "rainy") return raw;
  return "sunny";
}

function buildProactiveInsight(snapshot, forecastStatus) {
  const mode = snapshot?.active_mode || "daily";
  const f = snapshot?.forecast || {};
  const tf = snapshot?.travel_forecast || {};
  const goals = snapshot?.goals || [];

  if (mode === "travel") {
    const dest = tf.destination || snapshot?.budgets?.travel?.destination || "這趟旅程";
    const curr = tf.currency || snapshot?.budgets?.travel?.currency || "TWD";
    const daily = fmtMoney(tf.daily_allowance || 0, curr);
    let message = `「${dest}」的旅費節奏很舒服喔！每天還有 ${daily} 可以安心安排美食與小確幸。`;
    if (forecastStatus === "cloudy") {
      message = `「${dest}」旅費比預期用得快一點點，接下來幾天稍微留意伴手禮額度就剛剛好囉！`;
    } else if (forecastStatus === "rainy") {
      message = `「${dest}」旅費有點超支了，別擔心，我們一起看看後面幾天怎麼微調最輕鬆！`;
    }
    return {
      modeLabel: "旅行小提醒",
      message,
      pills: [
        { label: "🧾 記一筆旅費", action: "expense", text: "剛花了 1,200 日圓吃拉麵" },
        { label: "📅 問剩餘額度", action: "fill", text: "幫我算一下剩下的旅行天數每天還能花多少" },
      ],
    };
  }

  if (mode === "goal") {
    const g = goals[0];
    const gName = g?.goal_name || "生活小目標";
    const pct = g?.progress_pct ?? 0;
    let message = g
      ? `「${gName}」已經完成 ${pct}% 囉！照這個步調走非常穩，我們一起慢慢存～`
      : "設定一個期待的小目標吧！我會幫你把每月要存的金額算得清清楚楚。";
    if (g && forecastStatus === "cloudy") {
      message = `「${gName}」目前進度 ${pct}%，這週稍微省下一杯外送飲料就能補上節奏喔！`;
    } else if (forecastStatus === "rainy") {
      message = `這期資金稍微緊一點，我們可以先放慢「${gName}」的預留步調，生活舒服最重要。`;
    }
    return {
      modeLabel: "目標小幫手",
      message,
      pills: [
        { label: "🎯 試算新目標", action: "fill", text: "我想在三個月後存 15,000 元買網球拍，目前已存 3,000 元" },
        { label: "💡 問目標進度", action: "fill", text: "幫我看看這個月目標進度還差多少，怎麼存最輕鬆？" },
      ],
    };
  }

  if (mode === "investment") {
    let message = "投資組合目前狀態穩健！想用白話了解哪檔持倉或產業近況，隨時點我問喔。";
    if (forecastStatus === "cloudy") {
      message = "市場有點波動很正常，先顧好日常預備金，我們再慢慢看持倉重點就好。";
    } else if (forecastStatus === "rainy") {
      message = "目前日常資金比較緊，投資先不急著加碼，我陪你先把現金流顧穩！";
    }
    return {
      modeLabel: "AI 投資白話通",
      message,
      pills: [
        { label: "📊 白話看持倉", action: "fill", text: "請用白話幫我總結目前持股的風險與重點" },
        { label: "🌱 學個投資詞", action: "fill", text: "用生活例子跟我解釋什麼是 ETF 分散風險" },
      ],
    };
  }

  // daily or ai_custom
  const todayLeft = fmtMoney(f.today_remaining_budget ?? 0, f.currency || "TWD");
  let message = `今天還有 ${todayLeft} 可以安心使用，買杯喜歡的飲料也沒問題！`;
  if (forecastStatus === "cloudy") {
    message = `這幾天支出節奏稍微快了一點點，今天我們先抓在 ${todayLeft} 內就剛剛好喔。`;
  } else if (forecastStatus === "rainy") {
    message = "發現前面有個小缺口，別緊張！我撐傘陪你一起把這幾天預算稍微放輕一點。";
  }
  return {
    modeLabel: mode === "ai_custom" ? "專屬儀表板洞察" : "日常暖心洞察",
    message,
    pills: [
      { label: "🍱 極簡記帳", action: "expense", text: "午餐 120 元" },
      { label: "🎯 設個小目標", action: "fill", text: "我想在三個月後買一支15,000元的網球拍，目前已經存了3,000元。" },
    ],
  };
}

export function renderMascotStage(snapshot = null, uiState = {}) {
  const forecastStatus = getForecastStatus(snapshot);
  const isLoading = Boolean(uiState.isLoading);
  const initialState = isLoading ? "loading" : forecastStatus;
  const memories = snapshot?.agent_memory?.confirmed_preferences || [];
  const memoryOpen = Boolean(uiState.memoryOpen);
  const insight = buildProactiveInsight(snapshot, forecastStatus);

  const STATUS_TEXT = {
    loading: "📝 正在幫你整理數字與白話建議...",
    sunny: "☀️ 晴天充裕 · 今天預算很從容喔",
    cloudy: "⛅ 多雲留意 · 一起抓個舒服的節奏",
    rainy: "☔ 雨天陪伴 · 別擔心，我們一起調整",
    happy: "✨ 算好囉！看看下面結果",
  };

  return `
    <div class="mascot-hub" id="mascotHub">
      <div class="mascot-roam-stage" id="mascotRoamStage" data-state="${initialState}" data-forecast="${forecastStatus}" title="點空白處讓小豆芽走過去！">
        <!-- Ambient Weather Accents -->
        <div class="mascot-ambient mascot-ambient-sun" aria-hidden="true">☀️</div>
        <div class="mascot-ambient mascot-ambient-cloud" aria-hidden="true">☁️</div>
        <div class="mascot-ambient mascot-ambient-rain" aria-hidden="true">
          <span>💧</span><span>💧</span><span>💧</span>
        </div>

        <div class="mascot-stage-hint" id="mascotStatusPill">${STATUS_TEXT[initialState] || STATUS_TEXT.sunny}</div>

        <!-- Corner AI Memory Badge -->
        <div class="mascot-memory-corner">
          <button type="button" class="mascot-memory-badge" id="btnMascotMemory" aria-expanded="${memoryOpen}" title="檢視或管理 AI 記住的生活偏好">
            <span>🧠 已記住 ${memories.length} 項生活偏好</span>
            <span class="mascot-memory-caret">${memoryOpen ? "▴" : "▾"}</span>
          </button>
        </div>

        <div class="mascot-shadow-mover" id="mascotShadowMover" style="left: 50%;">
          <div class="mascot-floor-shadow"></div>
        </div>

        <div class="mascot-mover" id="mascotMover" style="left: 50%;">
          <div class="mascot-flip" id="mascotFlip">
            <div class="mascot-body-rig">
              <svg class="mascot-svg" viewBox="0 0 120 132" aria-label="First Pay 3D 小豆芽吉祥物">
                <defs>
                  <!-- 3D Clay Green Body Gradient -->
                  <radialGradient id="fpClayBody" cx="35%" cy="28%" r="72%">
                    <stop offset="0%" stop-color="#9be8b8" />
                    <stop offset="42%" stop-color="#3fb97a" />
                    <stop offset="85%" stop-color="#0e6b4e" />
                    <stop offset="100%" stop-color="#084733" />
                  </radialGradient>

                  <!-- Belly Soft Highlight -->
                  <radialGradient id="fpClayBelly" cx="45%" cy="35%" r="65%">
                    <stop offset="0%" stop-color="#d7f9e4" stop-opacity="0.92" />
                    <stop offset="100%" stop-color="#76d89f" stop-opacity="0.2" />
                  </radialGradient>

                  <!-- 3D Leaf Gradient -->
                  <linearGradient id="fpClayLeaf" x1="15%" y1="10%" x2="85%" y2="90%">
                    <stop offset="0%" stop-color="#b4f2c8" />
                    <stop offset="55%" stop-color="#35b06f" />
                    <stop offset="100%" stop-color="#0b553e" />
                  </linearGradient>

                  <!-- 3D Limb Gradient -->
                  <radialGradient id="fpClayLimb" cx="35%" cy="30%" r="70%">
                    <stop offset="0%" stop-color="#7ce0a5" />
                    <stop offset="65%" stop-color="#19835e" />
                    <stop offset="100%" stop-color="#0b4d38" />
                  </radialGradient>

                  <!-- Umbrella Clay Gradient -->
                  <linearGradient id="fpUmbrellaTop" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#8ec5fc" />
                    <stop offset="55%" stop-color="#5b9bd5" />
                    <stop offset="100%" stop-color="#3c6e9f" />
                  </linearGradient>

                  <!-- Rosy Cheek -->
                  <radialGradient id="fpCheek" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stop-color="#ff8fa3" stop-opacity="0.85" />
                    <stop offset="100%" stop-color="#ff8fa3" stop-opacity="0" />
                  </radialGradient>

                  <!-- Soft 3D Drop Shadow -->
                  <filter id="fpClayShadow" x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#0a3b2b" flood-opacity="0.25" />
                  </filter>
                </defs>

                <!-- Sparkles (Visible in Happy / Sunny accent) -->
                <g class="mascot-sparkles">
                  <path class="mascot-star s1" d="M18 34 L21 27 L24 34 L31 37 L24 40 L21 47 L18 40 L11 37 Z" fill="#f5b82e" />
                  <path class="mascot-star s2" d="M100 28 L102 22 L104 28 L110 30 L104 32 L102 38 L100 32 L94 30 Z" fill="#ffd166" />
                  <circle class="mascot-star s3" cx="22" cy="72" r="3.5" fill="#7ee0b8" />
                  <circle class="mascot-star s4" cx="102" cy="68" r="3" fill="#f5b82e" />
                </g>

                <!-- Left & Right Legs -->
                <g class="mascot-leg mascot-leg-left">
                  <rect x="42" y="96" width="12" height="18" rx="6" fill="url(#fpClayLimb)" />
                  <ellipse cx="49" cy="113" rx="8" ry="4.5" fill="#0b4d38" />
                </g>
                <g class="mascot-leg mascot-leg-right">
                  <rect x="66" y="96" width="12" height="18" rx="6" fill="url(#fpClayLimb)" />
                  <ellipse cx="73" cy="113" rx="8" ry="4.5" fill="#0b4d38" />
                </g>

                <!-- Left Arm (behind/side) -->
                <g class="mascot-arm mascot-arm-left">
                  <rect x="19" y="64" width="14" height="22" rx="7" transform="rotate(24 26 68)" fill="url(#fpClayLimb)" />
                </g>

                <!-- Right Arm (front/side) -->
                <g class="mascot-arm mascot-arm-right">
                  <rect x="87" y="64" width="14" height="22" rx="7" transform="rotate(-24 94 68)" fill="url(#fpClayLimb)" />
                </g>

                <!-- Cozy Umbrella (Visible in Rainy state) -->
                <g class="mascot-umbrella" filter="url(#fpClayShadow)">
                  <path d="M95 72 L95 16" stroke="#c98b3a" stroke-width="3.2" stroke-linecap="round" />
                  <path d="M95 72 Q95 78 90 78" stroke="#c98b3a" stroke-width="3" stroke-linecap="round" fill="none" />
                  <path d="M56 19 C60 2, 114 2, 118 19 Q107 15 95 19 Q83 15 72 19 Q64 15 56 19 Z" fill="url(#fpUmbrellaTop)" />
                  <circle cx="95" cy="5" r="2.6" fill="#ffd166" />
                </g>

                <!-- Tender Sprout Leaves on Top -->
                <g class="mascot-leaves" filter="url(#fpClayShadow)">
                  <path d="M60 36 C60 27, 60 22, 60 18" stroke="#19835e" stroke-width="5" stroke-linecap="round" fill="none" />
                  <path d="M59 23 C45 6, 26 12, 30 25 C34 36, 51 31, 59 25 Z" fill="url(#fpClayLeaf)" />
                  <path d="M61 23 C75 6, 94 12, 90 25 C86 36, 69 31, 61 25 Z" fill="url(#fpClayLeaf)" />
                  <path d="M37 21 C44 18, 50 20, 56 23" stroke="#d7f9e4" stroke-width="1.6" stroke-linecap="round" fill="none" opacity="0.7" />
                  <path d="M83 21 C76 18, 70 20, 64 23" stroke="#d7f9e4" stroke-width="1.6" stroke-linecap="round" fill="none" opacity="0.7" />
                </g>

                <!-- Plump 3D Clay Torso -->
                <g class="mascot-torso" filter="url(#fpClayShadow)">
                  <ellipse cx="60" cy="69" rx="34" ry="33" fill="url(#fpClayBody)" />
                  <ellipse cx="60" cy="76" rx="22" ry="18" fill="url(#fpClayBelly)" />
                  <!-- Specular Gloss Highlight -->
                  <ellipse cx="45" cy="48" rx="9" ry="5" transform="rotate(-25 45 48)" fill="#ffffff" opacity="0.42" />
                </g>

                <!-- Face (Eyes, Pupils, Glasses, Cheeks, Mouths) -->
                <g class="mascot-face">
                  <ellipse cx="38" cy="72" rx="7" ry="4.5" fill="url(#fpCheek)" />
                  <ellipse cx="82" cy="72" rx="7" ry="4.5" fill="url(#fpCheek)" />

                  <g class="mascot-eye mascot-eye-left">
                    <ellipse cx="47" cy="63" rx="5.2" ry="6.4" fill="#111815" />
                    <circle class="mascot-pupil" cx="45.5" cy="60.8" r="2.1" fill="#ffffff" />
                    <circle cx="48.5" cy="65" r="0.9" fill="#ffffff" opacity="0.75" />
                  </g>

                  <g class="mascot-eye mascot-eye-right">
                    <ellipse cx="73" cy="63" rx="5.2" ry="6.4" fill="#111815" />
                    <circle class="mascot-pupil" cx="71.5" cy="60.8" r="2.1" fill="#ffffff" />
                    <circle cx="74.5" cy="65" r="0.9" fill="#ffffff" opacity="0.75" />
                  </g>

                  <!-- Happy curved eyes (shown in happy / sunny-blink accent) -->
                  <path class="mascot-happy-eye" d="M41 64 Q47 57 53 64" stroke="#111815" stroke-width="2.8" stroke-linecap="round" fill="none" />
                  <path class="mascot-happy-eye" d="M67 64 Q73 57 79 64" stroke="#111815" stroke-width="2.8" stroke-linecap="round" fill="none" />

                  <!-- Thinking / Loading Glasses -->
                  <g class="mascot-glasses">
                    <circle cx="47" cy="63" r="9.5" fill="rgba(255,255,255,0.22)" stroke="#d99b26" stroke-width="2.4" />
                    <circle cx="73" cy="63" r="9.5" fill="rgba(255,255,255,0.22)" stroke="#d99b26" stroke-width="2.4" />
                    <path d="M56.5 63 Q60 60 63.5 63" stroke="#d99b26" stroke-width="2.4" fill="none" />
                    <line x1="33" y1="61" x2="37.5" y2="62.5" stroke="#d99b26" stroke-width="2" stroke-linecap="round" />
                    <line x1="82.5" y1="62.5" x2="87" y2="61" stroke="#d99b26" stroke-width="2" stroke-linecap="round" />
                  </g>

                  <!-- Mouths -->
                  <path class="mascot-mouth-idle" d="M52 73 Q60 80 68 73" stroke="#111815" stroke-width="2.4" stroke-linecap="round" fill="none" />
                  <circle class="mascot-mouth-think" cx="60" cy="75" r="2.5" fill="#111815" />
                  <path class="mascot-mouth-cloudy" d="M54 75 Q57 77 60 74 Q63 77 66 75" stroke="#111815" stroke-width="2.2" stroke-linecap="round" fill="none" />
                  <path class="mascot-mouth-rainy" d="M53 74 Q60 78 67 74" stroke="#111815" stroke-width="2.3" stroke-linecap="round" fill="none" />
                  <path class="mascot-mouth-happy" d="M51 72 Q60 83 69 72 Z" fill="#111815" />
                </g>

                <!-- Notepad & Pencil (Visible in Loading state) -->
                <g class="mascot-notepad" filter="url(#fpClayShadow)">
                  <rect x="74" y="76" width="22" height="24" rx="4" fill="#fffdf7" stroke="#d9c8a9" stroke-width="1.5" />
                  <line x1="78" y1="83" x2="91" y2="83" stroke="#9ecbb6" stroke-width="1.8" stroke-linecap="round" />
                  <line x1="78" y1="88" x2="88" y2="88" stroke="#9ecbb6" stroke-width="1.8" stroke-linecap="round" />
                  <line x1="78" y1="93" x2="86" y2="93" stroke="#9ecbb6" stroke-width="1.8" stroke-linecap="round" />
                  <g class="mascot-pencil">
                    <path d="M90 73 L99 64 L103 68 L94 77 Z" fill="#f5b82e" />
                    <path d="M88 78 L90 73 L94 77 Z" fill="#111815" />
                  </g>
                </g>
              </svg>
            </div>
          </div>
        </div>
      </div>

      <!-- Expandable AI Memory Popover -->
      <div class="mascot-memory-popover ${memoryOpen ? "" : "hidden"}" id="mascotMemoryPopover">
        <div class="mascot-memory-popover-head">
          <span>AI 記住的生活偏好</span>
          <span class="muted" style="font-size:0.72rem;">點擊 × 可立即忘記</span>
        </div>
        ${
          memories.length
            ? `<div class="mascot-memory-tags">
                ${memories
                  .map(
                    (m) => `
                  <span class="mascot-memory-tag">
                    <span>${escapeHtml(m.key ? `${m.key}：${m.value}` : m.value)}</span>
                    <button type="button" class="mascot-memory-del" data-mascot-del-mem="${escapeHtml(m.id)}" title="移除這項記憶" aria-label="移除記憶">×</button>
                  </span>`
                  )
                  .join("")}
              </div>`
            : `<div class="muted" style="font-size:0.78rem;">目前還沒有儲存的偏好，在下方對話確認建議後就會出現在這裡喔！</div>`
        }
      </div>

      <!-- Proactive Speech Bubble -->
      <div class="mascot-speech-bubble" id="mascotSpeechBubble">
        <div class="mascot-speech-meta">
          <span class="mascot-speech-badge">${escapeHtml(insight.modeLabel)}</span>
        </div>
        <p class="mascot-speech-text">${escapeHtml(insight.message)}</p>
        <div class="mascot-quick-pills">
          ${insight.pills
            .map(
              (p) =>
                `<button type="button" class="mascot-quick-pill" data-mascot-pill-action="${escapeHtml(p.action)}" data-mascot-pill-text="${escapeHtml(p.text)}">${escapeHtml(p.label)}</button>`
            )
            .join("")}
        </div>
      </div>
    </div>
  `;
}

export function mountMascotStage(rootEl, options = {}) {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
  if (!rootEl) return null;

  const stageEl = rootEl.id === "mascotRoamStage" ? rootEl : rootEl.querySelector("#mascotRoamStage");
  if (!stageEl) return null;

  const mover = stageEl.querySelector("#mascotMover");
  const shadowMover = stageEl.querySelector("#mascotShadowMover");
  const flip = stageEl.querySelector("#mascotFlip");
  const statusPill = stageEl.querySelector("#mascotStatusPill");

  let posX = 50; // percentage 14..86
  let facing = 1;
  let forecastStatus = stageEl.dataset.forecast || options.forecastStatus || "sunny";
  let isLoading = stageEl.dataset.state === "loading" || Boolean(options.isLoading);
  let state = stageEl.dataset.state || forecastStatus;
  let walkTimer = null;
  let happyTimer = null;

  const STATUS_TEXT = {
    loading: "📝 正在幫你整理數字與白話建議...",
    sunny: "☀️ 晴天充裕 · 今天預算很從容喔",
    cloudy: "⛅ 多雲留意 · 一起抓個舒服的節奏",
    rainy: "☔ 雨天陪伴 · 別擔心，我們一起調整",
    happy: "✨ 算好囉！看看下面結果",
  };

  function moveTo(targetX) {
    const clamped = Math.max(14, Math.min(86, targetX));
    const delta = clamped - posX;
    if (Math.abs(delta) < 2) return;

    facing = delta >= 0 ? 1 : -1;
    if (flip) {
      flip.style.transform = `scaleX(${facing})`;
    }

    posX = clamped;
    stageEl.classList.add("is-walking");
    if (mover) mover.style.left = `${posX}%`;
    if (shadowMover) shadowMover.style.left = `${posX}%`;

    clearTimeout(walkTimer);
    walkTimer = setTimeout(() => {
      stageEl.classList.remove("is-walking");
    }, 950);
  }

  function applyState(nextState) {
    const normalized =
      nextState === "thinking"
        ? "loading"
        : nextState === "idle"
          ? forecastStatus
          : nextState;

    state = normalized;
    stageEl.dataset.state = normalized;
    if (statusPill) {
      statusPill.textContent = STATUS_TEXT[normalized] || STATUS_TEXT[forecastStatus] || STATUS_TEXT.sunny;
    }

    clearTimeout(happyTimer);
    if (normalized === "loading") {
      moveTo(24);
      facing = 1;
      if (flip) flip.style.transform = "scaleX(1)";
    } else if (normalized === "happy") {
      stageEl.classList.remove("is-walking");
      happyTimer = setTimeout(() => {
        if (!isLoading) applyState(forecastStatus);
      }, 2200);
    }
  }

  function setState(nextState) {
    if (nextState === "loading" || nextState === "thinking") {
      isLoading = true;
    } else if (nextState === "idle") {
      isLoading = false;
    }
    applyState(nextState);
  }

  function setLoading(loading) {
    isLoading = Boolean(loading);
    applyState(isLoading ? "loading" : forecastStatus);
  }

  function setForecastStatus(nextForecast) {
    if (nextForecast === "sunny" || nextForecast === "cloudy" || nextForecast === "rainy") {
      forecastStatus = nextForecast;
      stageEl.dataset.forecast = nextForecast;
      if (!isLoading && state !== "happy") {
        applyState(forecastStatus);
      }
    }
  }

  // Click anywhere on the stage (except memory badge) to make the mascot walk there
  const onStageClick = (e) => {
    if (e.target.closest(".mascot-memory-corner")) return;
    const rect = stageEl.getBoundingClientRect();
    if (!rect.width) return;
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    moveTo(pct);
  };
  stageEl.addEventListener("click", onStageClick);

  // Memory badge toggle & single-click delete
  const hubEl = rootEl.id === "mascotHub" ? rootEl : stageEl.closest("#mascotHub") || rootEl;
  const memBtn = hubEl.querySelector("#btnMascotMemory");
  const memPopover = hubEl.querySelector("#mascotMemoryPopover");

  const onMemToggle = (e) => {
    e.stopPropagation();
    if (!memPopover) return;
    const willOpen = memPopover.classList.contains("hidden");
    memPopover.classList.toggle("hidden", !willOpen);
    memBtn?.setAttribute("aria-expanded", String(willOpen));
    const caret = memBtn?.querySelector(".mascot-memory-caret");
    if (caret) caret.textContent = willOpen ? "▴" : "▾";
    if (typeof options.onMemoryToggle === "function") {
      options.onMemoryToggle(willOpen);
    }
  };
  memBtn?.addEventListener("click", onMemToggle);

  const memDelHandlers = [];
  hubEl.querySelectorAll("[data-mascot-del-mem]").forEach((btn) => {
    const fn = (e) => {
      e.stopPropagation();
      const memId = btn.dataset.mascotDelMem;
      if (memId && typeof options.onDeleteMemory === "function") {
        options.onDeleteMemory(memId);
      }
    };
    btn.addEventListener("click", fn);
    memDelHandlers.push({ btn, fn });
  });

  // Quick suggestion pills in the proactive speech bubble
  const pillHandlers = [];
  hubEl.querySelectorAll("[data-mascot-pill-action]").forEach((btn) => {
    const fn = (e) => {
      e.stopPropagation();
      const action = btn.dataset.mascotPillAction;
      const text = btn.dataset.mascotPillText || "";
      if (action === "expense" && typeof options.onOpenQuickExpense === "function") {
        options.onOpenQuickExpense(text);
      } else if (typeof options.onFillChat === "function") {
        options.onFillChat(text);
      }
    };
    btn.addEventListener("click", fn);
    pillHandlers.push({ btn, fn });
  });

  // Autonomous idle strolling every ~4.5 seconds when not loading/happy
  const roamInterval = setInterval(() => {
    if (isLoading || state === "loading" || state === "happy") return;
    const nextX = 16 + Math.random() * 68;
    moveTo(nextX);
  }, 4500);

  activeCleanup = () => {
    clearInterval(roamInterval);
    clearTimeout(walkTimer);
    clearTimeout(happyTimer);
    stageEl.removeEventListener("click", onStageClick);
    memBtn?.removeEventListener("click", onMemToggle);
    memDelHandlers.forEach(({ btn, fn }) => btn.removeEventListener("click", fn));
    pillHandlers.forEach(({ btn, fn }) => btn.removeEventListener("click", fn));
  };

  currentController = { setState, setLoading, setForecastStatus, moveTo };
  return currentController;
}

export function getMascotController() {
  return currentController;
}
