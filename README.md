# 一年讀經計畫（《靈命日糧》讀經表）

依照《靈命日糧》365 天讀經表設計的一站式讀經進度追蹤網站，每天並行閱讀舊約與新約，一年讀完一遍聖經（涵蓋全本 66 卷、1,189 章）。

## 功能特色

- **今日讀經焦點**：自動對應今日日期，顯示當日舊約與新約經文，支援獨立勾選、一鍵「標記今日完成」、前後日切換與靈修筆記。
- **年度進度與 365 天熱力圖**：即時統計總完成天數、百分比、連續閱讀天數與新舊約進度，並提供可點擊跳轉的全年 365 天進度圖。
- **12 個月完整讀經表**：支援月份切換、書卷關鍵字搜尋（如「詩篇」、「約翰福音」）、狀態篩選（全部／未完成／已完成／有筆記）及整月一鍵標記。
- **聖經 66 卷書卷總覽**：自動彙整舊約 39 卷與新約 27 卷的完成率，點擊書卷即可篩選該書卷的讀經日程。
- **年份切換／歷年封存**：跨入新的一年時會自動建立全新的空白進度（例如 2027 年從 `0 / 365` 開始），同時保留歷年紀錄，隨時可從頁首切換回過去年份翻看進度與靈修筆記。
- **Google 雲端硬碟跨裝置同步**：資料直接儲存於**使用者自己的 Google Drive**（`drive.appdata` 隱藏應用程式資料夾），支援多年度紀錄與手機／電腦自動雙向合併同步，不經過任何第三方資料庫。
- **線上閱讀連結**：每日經文附有新標點和合本（YouVersion CUNP）連結，方便隨時線上閱讀。
- **日間／夜間模式與本機備份**：所有進度與筆記皆自動儲存於瀏覽器 `localStorage`，並支援 JSON 匯出／匯入備份及「指定日期前補登」。

---

## 如何啟用 Google 雲端硬碟跨裝置同步（一次性設定）

本網站為純前端架構，可直接部署在 GitHub Pages。若要讓所有使用者都能將進度存進**各自自己的 Google Drive**，只需在 Google Cloud 建立一個免費的 OAuth 2.0 Client ID：

1. 前往 [Google Cloud Console](https://console.cloud.google.com/) 建立一個新專案（或選擇現有專案）。
2. 在左側選單進入 **「API 和服務」→「已啟用的 API 和服務」**，搜尋並啟用 **`Google Drive API`**。
3. 進入 **「OAuth 同意畫面」（Google Auth Platform → Branding / Audience）**：
   - 使用者類型選擇 **「外部（External）」**，填寫應用程式名稱（如 `一年讀經計畫`）與聯絡 Email。
   - 在 **資料存取權（Scopes）** 加入 `.../auth/drive.appdata`（僅存取應用程式專屬資料夾）。
   - 若為測試階段，在 **測試使用者（Test users）** 加入您自己與親友的 Gmail 帳號即可立即使用（若要公開給不特定大眾使用，再送出免費的 OAuth 應用程式驗證）。
4. 進入 **「憑證 / 用戶端（Clients）」→「建立用戶端」**：
   - 應用程式類型選擇 **「網頁應用程式（Web application）」**。
   - 在 **「已授權的重新導向 URI（Authorized redirect URIs）」** 加入您的網站完整網址（含結尾斜線 `/`），例如：
     - `https://readbible-omega.vercel.app/`
     - `https://abraham755193.github.io/ReadBible/`
   - （可選）在 **「已授權的 JavaScript 來源（Authorized JavaScript origins）」** 也加入對應網域（不含結尾斜線）。
5. 複製產生的 **用戶端 ID（`xxxx.apps.googleusercontent.com`）**，貼入專案中的 [`config.js`](config.js)：
   ```js
   window.APP_CONFIG = {
     googleClientId: '您的-CLIENT-ID.apps.googleusercontent.com',
   };
   ```
   （也可以直接在網站的「備份與設定 → 設定 Google OAuth Client ID」中貼上並測試。）

---

## 本機執行

此專案為純靜態網頁（HTML / CSS / JavaScript），無須建置工具即可直接透過任意靜態伺服器運行：

```bash
python3 -m http.server 8080
```
