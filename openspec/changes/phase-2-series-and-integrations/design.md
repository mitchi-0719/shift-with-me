## Context

段階 0 で疎通確認した 2 Worker 構成と Google Calendar 連携、および段階 1 で構築した業務コア上に、定期シリーズと外部連携の本番機能を統合する。Web と MCP の双方が `packages/domain` および Worker A の同一ドメインサービスを呼び出すことで、計算結果と整合性制約のズレを防ぐ。

## Goals / Non-Goals

**Goals:**
- 「毎週金曜 8 回登録 → 3 回目だけ休み → 以降を 18 時開始」の操作がシフト・給与見込み・Google Calendar に一貫して反映されること。
- MCP の一括・定期変更・取消・着金登録がすべて `preview` → ユーザー確認 → `apply` / `confirm` の 2 段階設計で安全に実行できること。
- Muse 内で MF ME の振込明細と ShiftWithMe の給与予定を照合し、承認後にのみ `pay_receipts` へ二重計上なく記録できること。
- 既存シフトボードと 1 給与周期を並走し、入力時間・確認手数・差額の説明可能性・同期品質を比較できること。

**Non-Goals:**
- Google Calendar からの双方向逆同期、給料日通知（popup / PWA Push）。
- 銀行 CSV インポート、銀行直接 API 接続。
- 他 AI への個別カスタム対応や一般公開審査（段階 3）。

## Architecture Decisions

1. **Outbox と Cron 再試行**: シフト/給与期間更新と `calendar_sync_state` 更新を同一 D1 `atomic batch` に入れ、本体 0 件更新時は同期意図を積まない。即時送信失敗は Cron Triggers で `next_attempt_at` に基づき再送する。
2. **系列分割の追跡**: 「これ以降」の編集では新 `shift_series` レコードを作成して `series_group_id` を共有し、`split_from_id` に分岐元 ID を記録する。元発生枠キー `(series_id, original_local_date)` により重複生成を防ぐ。
3. **2 段階承認と冪等キー**: `preview_*` が返す対象件数・影響日・給与差額（または着金候補根拠）をユーザーへ提示した後にのみ `apply_*` / `confirm_*` を実行し、`mutation_requests` で論理再送を吸収する。
