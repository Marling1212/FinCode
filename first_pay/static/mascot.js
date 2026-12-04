/**
 * 3D Clay-Style Interactive Sprout Mascot ("First Pay 吉祥物助手")
 * - Layered SVG <g> rig (leaves, torso, face, left/right arms, left/right legs, sparkles)
 * - Autonomous strolling + click-to-move with floor shadow & directional flip
 * - States: idle (breathing + blink), thinking (typing/sending), happy (reply jump + stars)
 */

let activeCleanup = null;
let currentController = null;

export function renderMascotStage() {
  return `
    <div class="mascot-roam-stage" id="mascotRoamStage" data-state="idle" title="點我讓小豆芽走過去！">
      <div class="mascot-stage-hint" id="mascotStatusPill">🌱 待機散步中 · 點空白處可呼叫我</div>

      <div class="mascot-shadow-mover" id="mascotShadowMover" style="left: 50%;">
        <div class="mascot-floor-shadow"></div>
      </div>

      <div class="mascot-mover" id="mascotMover" style="left: 50%;">
        <div class="mascot-flip" id="mascotFlip">
          <div class="mascot-body-rig">
            <svg class="mascot-svg" viewBox="0 0 120 128" aria-label="First Pay 3D 小豆芽吉祥物">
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

              <!-- Sparkles (Visible in Happy state) -->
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

              <!-- Face (Eyes, Pupils, Cheeks, Mouth) -->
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

                <!-- Happy curved eyes (shown in happy state) -->
                <path class="mascot-happy-eye" d="M41 64 Q47 57 53 64" stroke="#111815" stroke-width="2.8" stroke-linecap="round" fill="none" />
                <path class="mascot-happy-eye" d="M67 64 Q73 57 79 64" stroke="#111815" stroke-width="2.8" stroke-linecap="round" fill="none" />

                <!-- Smile / Thinking Mouth -->
                <path class="mascot-mouth-idle" d="M53 73 Q60 79 67 73" stroke="#111815" stroke-width="2.4" stroke-linecap="round" fill="none" />
                <circle class="mascot-mouth-think" cx="60" cy="75" r="2.6" fill="#111815" />
                <path class="mascot-mouth-happy" d="M51 72 Q60 83 69 72 Z" fill="#111815" />
              </g>
            </svg>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function mountMascotStage(stageEl) {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
  if (!stageEl) return null;

  const mover = stageEl.querySelector("#mascotMover");
  const shadowMover = stageEl.querySelector("#mascotShadowMover");
  const flip = stageEl.querySelector("#mascotFlip");
  const statusPill = stageEl.querySelector("#mascotStatusPill");

  let posX = 50; // percentage 14..86
  let facing = 1;
  let state = "idle";
  let walkTimer = null;
  let happyTimer = null;

  const STATUS_TEXT = {
    idle: "🌱 待機散步中 · 點空白處可呼叫我",
    thinking: "🤔 思考中… 正在幫你整理與試算",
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

  function setState(nextState) {
    state = nextState;
    stageEl.dataset.state = nextState;
    if (statusPill) {
      statusPill.textContent = STATUS_TEXT[nextState] || STATUS_TEXT.idle;
    }

    clearTimeout(happyTimer);
    if (nextState === "thinking") {
      moveTo(22);
      facing = 1;
      if (flip) flip.style.transform = "scaleX(1)";
    } else if (nextState === "happy") {
      stageEl.classList.remove("is-walking");
      happyTimer = setTimeout(() => {
        setState("idle");
      }, 2200);
    }
  }

  // Click anywhere on the stage to make the mascot walk/hop there
  const onStageClick = (e) => {
    const rect = stageEl.getBoundingClientRect();
    if (!rect.width) return;
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    moveTo(pct);
  };
  stageEl.addEventListener("click", onStageClick);

  // Autonomous idle strolling every ~4.2 seconds
  const roamInterval = setInterval(() => {
    if (state !== "idle") return;
    const nextX = 16 + Math.random() * 68;
    moveTo(nextX);
  }, 4200);

  activeCleanup = () => {
    clearInterval(roamInterval);
    clearTimeout(walkTimer);
    clearTimeout(happyTimer);
    stageEl.removeEventListener("click", onStageClick);
  };

  currentController = { setState, moveTo };
  return currentController;
}

export function getMascotController() {
  return currentController;
}
