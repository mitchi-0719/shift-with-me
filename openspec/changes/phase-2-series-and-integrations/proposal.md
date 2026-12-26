## Why

段階 1 で個人利用の核が安定稼働した後、ShiftWithMe の最大の差別化である「一度の登録・変更から、定期シフト・給与見込み・Google Calendar・Muse 外部 AI・実着金照合までが一貫してつながる体験」を完成させ、既存シフトボードとの 1 給与周期並走検証を行う。

## What Changes

- 複数日一括登録（重複プレビュー・同日二部勤務許容）を実装する。
- 有限定期シリーズ（上限 52 回 / 6 ヶ月、曜日集合×合計回数、取消回補填なし、この回だけ／これ以降［系列分割］／系列全体、勤務済み・例外保護、給与見込み差額プレビュー）および登録済みシフトの勤務先変更（給与期間再割当・系列分離）を実装する。
- Google Calendar 片方向同期（`calendar.app.created`、専用カレンダー、1 シフト 1 イベント＋給料予定日終日イベント、金額・個人メモ・通知なし、Outbox + Cron リトライ + 固定イベント ID + ETag + lease + 削除墓標、認可取消時の再接続表示）を実装する。
- Remote MCP フルツール群（読み取り・1 回実行可・2 段階承認 `preview` → `apply`/`confirm`・`mutation_requests` 冪等キー・D1 プライマリ即時失効）を実装する。
- MF ME → Muse による着金候補照合フロー（既存手入力への証跡リンク・外部取引 ID 重複防止・確認待ち UX）を実装・実機検証する。

## Capabilities

### Modified Capabilities
- なし（`shifts-and-series`, `google-calendar-sync`, `remote-mcp`, `payroll-and-receipts` の段階 2 スコープを実装）

## Impact

- 影響範囲: `apps/web`（定期/一括 API・UI、`calendar_*` / `mcp_connections` / `mutation_requests` テーブル・Cron・WorkerEntrypoint）、`apps/mcp`（全 MCP ツール群）、`packages/domain`（定期展開・分割・差額計算・MCP 契約スキーマ）。
- 非対象: 他 AI 実機検証（Grok Bot / Claude Duet / Dots）・staging 環境・OAuth 審査・退会・商標最終確認（段階 3）。
