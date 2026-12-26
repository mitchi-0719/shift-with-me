## Why

段階 0 で基盤と連携の安全性が証明された後、まず AI なしでも日常のシフト・給与管理を完結できる個人向け MVP を構築し、実用を開始できる状態にする。

## What Changes

- Better Auth（Google ログイン単体）による認証・セッション管理を実装する。
- 複数勤務先と 4 給与形態（基本時給・曜日別時給・時間帯別時給・日給/コマ給）、交通費・深夜割増・休日/土日祝割増（加算方式・整数演算）、丸め設定、給料日の土日祝調整（日本の祝日判定内蔵）を実装する。
- 単発シフト（出勤日基準帰属・`revision` 楽観ロック・勤務済み単価ロック・過去シフト通常編集）、休憩（合計分＋任意区間＋暫定表示）、直近履歴・ピン留めを実装する。
- 給与期間（半開区間）・見込み計算・明細登録時の見込みスナップショット・手入力着金（`pay_receipts`）・3 時間軸切替・月間/年間グラフ・年間目標上限バー（`user_settings`）・JSON/CSV エクスポートを実装する。
- モバイル優先の React SPA/PWA UI（ホーム・カレンダー・登録・給与・設定）を実装する。

## Capabilities

### Modified Capabilities
- なし（`auth-and-tenancy`, `workplaces-and-pay-rules`, `shifts-and-series`, `payroll-and-receipts` の段階 1 スコープを実装）

## Impact

- 影響範囲: `packages/domain`（給与計算・祝日判定・Zod スキーマ）、`apps/web`（D1 スキーマ/マイグレーション・API・UI・Vitest/Playwright テスト）。
- 非対象: 一括登録・定期シリーズ（段階 2）、Google Calendar 同期（段階 2）、Remote MCP 本機能と MF ME 照合（段階 2）、銀行 CSV（不採用）。
