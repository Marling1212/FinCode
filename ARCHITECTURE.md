# HuaNan FinTech — 系統架構最高指導原則（Neuro-Symbolic Pipeline）

> **適用範圍**：本文件為專案根目錄之最高架構指導原則，適用於所有個人理財（`project_A_first_pay`）、企業財務副駕駛（`project_B_sme_copilot`）及後續前端／全端演進模組。  
> **核心路線**：全面禁止「將所有問題直接丟給單一 AI 聊天室回答」的黑箱做法，強制採用 **「確定性程式碼 + 結構化 AI 管線（Neuro-Symbolic Pipeline）」**。

---

## 一、架構總覽（Neuro-Symbolic Pipeline）

```mermaid
flowchart LR
    U["使用者輸入<br/>(自然語言 / 滑桿 / 模式切換)"] --> R{"觸發類型判斷"}
    R -- "滑桿 / 改數字 / 切換模式<br/>(0 Token 即時路徑)" --> E["確定性金融引擎<br/>lib/financeEngine.ts"]
    R -- "新自然語言需求<br/>(端點 ①)" --> NLU["AI 前端萃取器 (LLM)<br/>僅輸出 UserMemory JSON Patch"]
    NLU --> M["結構化記憶層<br/>UserMemory JSON + 隱私面板"]
    M --> E
    E --> P["PipelineResult JSON<br/>(精準數字 / 三鍋水位 / 預警變色 / 手算步驟)"]
    P --> UI["即時渲染儀表板 & 進度條"]
    P -- "點擊「生成白話解析」或新需求<br/>(端點 ② + Cache)" --> NLG["AI 後端翻譯機 (LLM)<br/>輸出白話建議 & 一鍵代勞確認單"]
    NLG -- "離線 / 限流 / 無金鑰" --> FB["本地確定性白話範本<br/>(Fallback)"]
    NLG --> UI
    FB --> UI
```

---

## 二、核心開發鐵律

### 鐵律 1：職責嚴格分離（AI 不做算數、程式負責計算）
1. **100% 確定性計算層（`lib/financeEngine.ts`）**：
   - 所有金額加減乘除、每日可用預算（`dailySafeBudget`）、三鍋水位分配（保命鍋／近期鍋／第三鍋餘裕）、備用金月數（`emergencyFundMonths`）、儲蓄率（`savingsRatePct`）、風險預警變色邏輯（`SAFE` / `CAUTION` / `DANGER`）與可手算核對步驟（`auditSteps`），**一律寫在純 TypeScript 確定性函式庫 `lib/financeEngine.ts` 中**。
   - 此層 **零 Token 消耗、零網路延遲、100% 可重現與可稽核**。
2. **AI（LLM）僅允許出現在管線的兩個端點**：
   - **端點 ① — 前端萃取（NLU Extractor）**：將使用者自然語言（例如：「月薪 42000 房租 14000 想存 2 萬搬家押金」）萃取為符合 `UserMemory` Schema 的標準 JSON Patch 並寫入記憶層；**嚴禁在此端點自行計算總額或推算餘額**。
   - **端點 ② — 後端翻譯（Plain-Language Translator & Action Drafter）**：接收確定性引擎輸出的 `PipelineResult`（已算好的精準數字與預警等級），依客群身分（大學生 / 新鮮人 / 長輩大字模式）翻譯成白話建議與「一鍵代勞確認單」文案；**嚴禁篡改、四捨五入覆寫或自行發明任何數字**。
3. **合規護欄強制驗證**：
   - 任何經由端點 ② 產出的文字，必須通過後端合規正則檢查（禁止個股明牌如 `XXXX.TW`、禁止「代客下單 / 自動買進 / 保證獲利 / 穩賺不賠」等字眼）。

---

### 鐵律 2：結構化記憶儲存（Structured User Memory）
1. **單一事實來源（Single Source of Truth）**：
   - 使用者背景資料（身分階段 `mode`、收入、固定支出、已花金額、目前存款、發薪日剩餘天數、生活目標、偏好模式）必須以乾淨、可驗證的 **`UserMemory` JSON Schema** 儲存在本地狀態／記憶層中。
2. **雙向讀寫與隱私隔離**：
   - 背景更新與 **「AI 對我的了解」隱私面板** 直接讀取並修改 `UserMemory`（支援確認、編輯、刪除），避免每次對話重傳冗長的歷史聊天紀錄（大幅降低 Token 與幻覺風險）。
   - 記憶項目內建 `is_private_only` 標記；凡標記為個人端私人備忘之欄位，**永不傳送至銀行端／理專視角（RM View）或外部 API**。

---

### 鐵律 3：快速互動與低 Token 策略
1. **互動分級觸發**：
   - **本地即時路徑（0 Token）**：使用者拖曳滑桿、修改數字、勾選一次／固定支出，或切換「大學生 / 新鮮人 / 長輩大字模式」時，**只觸發 `runFinancePipeline(userMemory)`** 即時重算畫面與進度條變色。
   - **AI 按需路徑（Low Token）**：僅在使用者輸入新的自然語言需求（觸發端點 ①）或明確點擊「生成白話解析」（觸發端點 ②）時，才呼叫 LLM 端點。
2. **確定性快取與無縫降級（Cache + Fallback）**：
   - 每個 `PipelineResult` 均附帶由輸入狀態雜湊產生的 `cacheKey`，相同數值與模式下的白話解析直接命中快取，不重複消耗 Token。
   - 系統必須內建 `< 1 RPS` 限流保護與**本地確定性白話降級備援（Fallback）**，確保在無網路、無 API 金鑰或上游限流時，所有功能與 Demo 仍可 100% 流暢運作。

---

### 鐵律 4：多端公式一致、金額精度與寫入冪等
1. **多端確定性公式校驗（Formula Parity）**：
   - 核心計算同時存在於 `lib/financeEngine.ts`（TypeScript）、`project_A_first_pay/engine.py`（Python）、`project_A_first_pay/static/fallback_engine.js`（瀏覽器 JS），以及 `project_B_sme_copilot` 之確定性與離線引擎。
   - 任一端修改計算公式或預警門檻時，必須以同一組**黃金測試向量（Golden Test Cases）**驗證各端輸出完全一致（數字、`alert.level`、三鍋分配），禁止前後端或離線降級算出不同結果。
2. **金額精度與捨入守恆（Precision & Rounding）**：
   - 禁止以浮點數直接進行累進加減而產生誤差。
   - **台幣（NTD）**：以整數「元」為計算與顯示最小單位，除法（如 `dailySafeBudget`）一律採**無條件捨去（`Math.floor`）**，避免高估可用預算導致月底透支。
   - **外幣（如 SME 外銷訂單）**：明確定義小數位數與匯率基準時點，並標註僅供試算、以銀行實際掛牌為準。
   - **加總守恆**：三鍋水位分配加總必須嚴格等於總可用額，任何捨入餘數一律歸入指定吸收鍋（保命鍋或第三鍋餘裕），不得憑空多出或短少 1 元。
3. **狀態寫入冪等性與來源優先權（Idempotency & Source Precedence）**：
   - 所有涉及金額異動、記憶寫入或確認單送出的請求必須具備 `idempotencyKey` 與時間戳，防止網路重試或連點造成重複計算／重複執行。
   - `UserMemory` 寫入需區分來源與確認狀態（`confirmed` vs. `inferred`）；**未經使用者明確確認之 AI 推論值（端點 ①），不得直接覆寫使用者已手動確認（`confirmed`）的數字**。

---

## 三、模組對齊與目錄配置

| 模組路徑 | 職責定位 | 對齊狀態 |
| :--- | :--- | :--- |
| `lib/financeEngine.ts` | 核心確定性 TypeScript 金融引擎、`UserMemory` 與 `PipelineResult` 型別與驗證器 | **最高規格骨架（本階段建立）** |
| `project_A_first_pay/engine.py` | Python 後端確定性三鍋、流水歸類、月度模擬與三道防詐閘門引擎 | 已對齊（純確定性計算＋合規攔截） |
| `project_A_first_pay/bedrock_client.py` | Amazon Bedrock Converse API 串接（`< 1 RPS` 限流 + 本地 Mock/Fallback） | 已對齊（端點 ② 翻譯與降級備援） |
| `project_A_first_pay/static/fallback_engine.js` | 前端離線確定性計算與本地規則萃取／白話範本（對應 `lib/financeEngine.ts` 之瀏覽器版本） | 已對齊（需持續與 `lib/financeEngine.ts` 公式同步） |
| `project_A_first_pay/static/app.js` | 前端狀態管理、「AI 對我的了解」記憶面板、三模式切換與授權傳送控制 | 已對齊（切換模式／更新時即時重算，未重傳冗長對話） |
| `project_B_sme_copilot/core/deterministic_engine.py` | 中小企業版確定性防誤匯狀態機與現金流缺口試算 | 已對齊（AI 與計算分離） |

---

## 四、後續開發檢核清單（PR / 功能上線前必查）

- [ ] 新增的數字計算是否 100% 位於 `lib/financeEngine.ts`（或對應確定性引擎）且附有 `auditSteps`？
- [ ] LLM 呼叫是否僅限於「自然語言 → `UserMemory` JSON」或「`PipelineResult` → 白話翻譯」？
- [ ] 拖曳滑桿、修改數字或切換模式時，是否完全不呼叫 LLM？
- [ ] 是否已實作 `cacheKey` 快取與無網路時的本地 Fallback？
- [ ] `is_private_only` 私人記憶是否嚴格隔離，未出現在銀行端授權 payload 中？
- [ ] 修改確定性公式後，是否已驗證 TS / Python / 瀏覽器 JS 三端對同一組測試資料的輸出完全一致？
- [ ] 台幣除法與三鍋分配是否遵守無條件捨去與加總守恆（無浮點數誤差或 1 元差額）？
- [ ] AI NLU 萃取（`inferred`）是否不會未經確認就覆寫使用者已確認（`confirmed`）的數值，且寫入具備冪等防護？
