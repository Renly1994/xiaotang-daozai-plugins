# 創想列印進度

適用於島仔 v0.6.70 以上的本機試裝版本。Windows 狀態橋需要 Node.js 22 以上，使用內建 WebSocket。它透過區網讀取印表機，島仔從本機 HTTP 端點取得狀態。

1. 把 `printers.example.json` 複製成 `printers.json`。將第一台的範例 IP 換成 Ender-3 V3 KE 螢幕網路設定顯示的 IPv4。K2 Pro 到手後填第二台 IP，保留兩個位置。
2. 在這個資料夾執行 `node bridge.mjs`，保持視窗開啟。可先在瀏覽器開啟 `http://127.0.0.1:39779/status`，確認第一台回傳 `"online":true`。
3. 在島仔的「設定 → 插件 → 已安裝 → 開發者工具 → 安裝本地插件」選取 `plugin.json`，啟用插件並授權 `http://127.0.0.1:39779/status`。
4. 打開島仔的「狀態詳情」。插件設定的顯示印表機填 `1` 或 `2`。另一台的摘要會列在同一頁。

狀態橋約 25 秒收不到有效資料時會斷線重連。島仔每 60 秒更新一次卡片。剩餘時間使用印表機上報的秒數，欄位依機型與韌體供應。K2 Pro 腔溫有上報才顯示。

島仔主程式與實機相容性仍需現場確認。若授權後顯示「印表機離線」，先確認電腦與印表機可透過區網互通、IP 正確，再確認原廠韌體是否提供 TCP 9999 的 WebSocket。

參考 [島仔原插件的資料源與試裝方式](https://github.com/Renly1994/xiaotang-daozai-plugins/blob/a21e4bff6ef9fcd6bd672fd07caa05562756a202/plugins/ou0826.bambu-print/README.md) 與 [創想區網協定研究](https://github.com/ChestnutLabs/printer-protocol-orchard/blob/main/protocols/creality.md)。
