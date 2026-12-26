# Remote MCP Specification

## Purpose

2 Worker 分離構成（`mcp.shiftwithme.39panda.dev` → Service Binding RPC → `shiftwithme.39panda.dev`）による Remote MCP サーバーのアーキテクチャ、OAuth 2.1 scope 分離、論理操作の冪等キー、2 段階承認 UX、および Muse 最優先の着金照合フローを定義する。

## Requirements

### Requirement: 2 Worker 分離と Service Binding RPC 接続
システムは MCP/OAuth 入口を本体 Worker（`shiftwithme.39panda.dev`）から分離し、専用 Worker（`mcp.shiftwithme.39panda.dev`）として配置 MUST する。専用 Worker は Cloudflare `workers-oauth-provider`（専用 KV）と stateless Streamable HTTP（`createMcpHandler`）を提供し、業務ロジックの実行は Cloudflare Service Binding RPC 経由で本体 Worker の Named `WorkerEntrypoint` を呼び出す MUST。MCP は DB への直接 SQL アクセスを行っては MUST ならない。

#### Scenario: 外部 AI が `/mcp` にツールリクエストを送信する
- **GIVEN** 外部 AI が有効な OAuth トークンを付与して `https://mcp.shiftwithme.39panda.dev/mcp` を呼び出す
- **WHEN** リクエストが `workers-oauth-provider` で検証される
- **THEN** 認証済み `user_id` と付与済み `scopes` が Service Binding RPC で本体 Worker のドメインサービスへ渡され、Web と同じ給与計算・整合性ルールで処理される

### Requirement: OAuth 2.1 scope 分離と接続停止検査
システムは読み取りと書き込みを scope（例: `shifts:read`, `shifts:write`, `pay:read`, `pay:write`）で分離 MUST する。`user_id` は検証済み OAuth トークンから取得し、ツール引数での所有者指定を受け付けては MUST ならない。各ツール呼び出し時に本体 Worker 側で D1 プライマリから `mcp_connections.disabled_at` を検査し、無効化済みの接続からの新規操作を拒否 MUST する。

#### Scenario: read-only scope で書き込みツールを呼び出す
- **GIVEN** 外部 AI が `shifts:read` のみを付与されたトークンで接続している
- **WHEN** `create_shift` を呼び出す
- **THEN** scope 不足としてエラーが返され、シフトは作成されない

#### Scenario: 無効化後の接続でツールを呼び出す
- **GIVEN** ユーザーが Web 設定画面で該当 MCP 接続を無効化した
- **WHEN** 外部 AI が同じトークンで `list_shifts` を呼び出す
- **THEN** D1 プライマリ検査により即座に拒否される

### Requirement: 論理操作の冪等キー（mutation_requests）
すべての変更系 MCP ツールはクライアントまたは呼び出し単位の冪等キー（`request_key`）を受け取り、`mutation_requests` テーブルで `(user_id, caller_namespace, operation, request_key)` の一意性を保証 MUST する。このキーは MCP JSON-RPC の `id` と同一視しては MUST ならない。同一キー・同一ペイロードハッシュの再送時は元の結果を返却し、同一キー・異なるペイロードハッシュの場合は拒否 MUST する。

#### Scenario: ネットワーク再送で同じ登録リクエストが 2 回届く
- **GIVEN** `request_key = "abc-123"` で `create_shift` が成功している
- **WHEN** 同じ `request_key` と同じ引数で再度 `create_shift` が呼ばれる
- **THEN** 新規シフトは作成されず、1 回目と同じ結果 ID・`revision` が返される

#### Scenario: 同じ冪等キーで異なる引数が送られる
- **GIVEN** `request_key = "abc-123"` が別のシフト時刻で既に使用されている
- **WHEN** 同じ `request_key` かつ異なる引数で `create_shift` が呼ばれる
- **THEN** ペイロードハッシュ不一致として 409 相当のエラーが返される

### Requirement: ツール構成と読み取り・単発書き込み
MCP は Web と共通の業務ロジックをツールとして公開 MUST する。読み取りツール（`list_workplaces`, `list_shifts`, `list_shift_patterns`, `get_expected_pay`, `get_pay_receipts`）は対応する read scope で実行でき、単発の低リスク変更（`create_shift`, `update_shift`）は冪等キー必須で 1 回の呼び出しで実行 MUST できる。

#### Scenario: 単発シフト登録を 1 回のツール呼び出しで実行する
- **GIVEN** 外部 AI が `shifts:write` scope を持つ有効なトークンで接続している
- **WHEN** `request_key` 付きで `create_shift` を呼び出す
- **THEN** 1 回の呼び出しでシフトが作成され、作成されたシフト ID と `revision` が返却される

### Requirement: 影響範囲の大きい変更の 2 段階承認 UX
一括登録（`preview_bulk_create_shifts` / `apply_bulk_create_shifts`）、定期シリーズ変更（`preview_series_change` / `apply_series_change`）、シフト取消（`preview_cancel_shift` / `apply_cancel_shift`）、および着金登録・証跡リンク（`preview_receipt_match` / `confirm_receipt_match`）は 2 段階承認 MUST とする。`preview` は対象件数・影響日・給与差額（または候補根拠）を返し、ユーザー確認後の `apply` / `confirm` で初めて適用 MUST する。

#### Scenario: 定期シリーズの変更を MCP 経由で依頼する
- **GIVEN** ユーザーが Muse に「来週以降の金曜シフトを 18 時開始にして」と依頼した
- **WHEN** Muse が `preview_series_change` を呼び出す
- **THEN** 変更件数・保護される例外件数・給与見込みの差額が返り、ユーザー確認後に `apply_series_change` を呼び出すことで初めて変更が適用される

### Requirement: Muse 最優先および他 AI 互換性と MF ME 着金照合フロー
MCP ツールおよび認可フローは特定の AI ベンダー固有の業務ロジックを持たず、Muse（Custom Connector）を最優先に、将来的に Grok Bot / Claude Duet / Dots 等からも同じ標準 Remote MCP として接続可能 MUST とする。
Money Forward ME コネクターを併用した着金照合では、Muse が ME から読み取った振込日・金額・振込元候補と ShiftWithMe の `get_expected_pay` を突き合わせ、`preview_receipt_match` で候補理由を提示し、ユーザー承認後に `confirm_receipt_match` で `pay_receipts` へ記録 MUST する。曖昧な一致は未照合のまま残す MUST。

#### Scenario: Muse 会話内で MF ME の振込明細と給与予定を照合する
- **GIVEN** ユーザーが Muse に MF ME コネクターと ShiftWithMe MCP の両方を接続している
- **WHEN** ユーザーが「今月分の給料が入ったか確認して」と依頼する
- **THEN** Muse は給与予定と振込候補を突き合わせて根拠を提示し、ユーザーが承認した場合のみ `confirm_receipt_match` で着金登録または既存手入力への証跡リンクを実行する
