# First Pay V1.0

> 生活在變，銀行也應該跟著你變。

全新獨立實作的 **First Pay V1.0**（零第三方套件依賴，可在任何具備 Python 3 的 Windows / Mac / Linux 電腦直接啟動）。

## 快速啟動

### Windows
```powershell
cd first_pay
.\start.ps1
```

### Mac / Linux
```bash
cd first_pay
chmod +x start.sh && ./start.sh
```

啟動後於瀏覽器開啟 `http://127.0.0.1:8501`。

## AWS Bedrock 設定（選用）
在 `first_pay/.env` 或專案根目錄 `.env` 填入比賽提供的 `AWS_BEARER_TOKEN_BEDROCK`、`AWS_REGION`、`BEDROCK_MODEL_ID`。若未設定或現場離線，系統會自動切換為確定性本地備援（Fallback），不影響完整 Demo。

## 架構說明
- `finance_engine.py`：100% 確定性計算層（$B = A + I - E - G$、逐日現金流檢查、目標進度與缺口、旅行模式、每日／週／月回顧）。
- `bedrock_client.py`：AWS Bedrock Converse API 串接與語意萃取／儀表板提案（含本地備援）。
- `store.py`：執行緒安全 JSON 持久化與 7 天合成 Demo Seed 資料。
- `server.py`：完整實作 V1.0 規格之 14 項 REST API 與靜態前端託管。
- `static/`：零建置模組化前端（9 大 Widget 元件庫、5 步驟 Onboarding、早晚循環模擬、理財花園、金融知識樹、模擬銀行入口、分享卡與隱私記憶管理）。
