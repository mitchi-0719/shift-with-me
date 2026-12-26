# ShiftWithMe（シフトウィズミー）

> 「いつものAIと、シフトも給料も。」

一度登録したシフトを、給与見込み・Google Calendar・外部AI（Muse 最優先）・実際の着金確認までつなぐ個人向けシフト・給与管理アプリ。AI が給与を計算するのではなく、信頼できる勤務・給与データをアプリが管理し、AI は利用者の許可された操作を呼び出す。

## 1. 正本管理ルール（Single Source of Truth）

- **詳細・実装仕様の正本**: 本リポジトリの `openspec/specs/`。仕様変更は OpenSpec の Change（`openspec/changes/`）を通じて合意・反映し、ベースラインへ統合する。
- **Notion の役割**: [ShiftWithMe Project DB ページ](https://app.notion.com/p/442d2e9e813c81bca9d8c5241f878b87) は企画・進捗・大方針のサマリーとして運用する。細かな要件・スキーマ・受入条件は本リポジトリで管理する。
- **言語規約**: OpenSpec のドキュメント本文は日本語で記述し、構造見出し（`## Purpose`, `## Requirements`, `### Requirement:`, `#### Scenario:` 等）と要件キーワード（`MUST` / `SHALL` / `SHOULD` / `MAY`）は英語を維持する。

## 2. 技術スタック・アーキテクチャ

Void SDK は採用せず、Cloudflare 標準の Worker 分離構成と **Vite+ (`vp`)** 統合ツールチェーンを採用する。

| 層 | 採用技術 |
| --- | --- |
| パッケージ/モノレポ | pnpm workspace（`apps/web`, `apps/mcp`, `packages/domain`） |
| ツールチェーン | Vite+ (`vp`): Vite / Rolldown / Vitest / Oxlint / Oxfmt / Vite Task |
| 言語・検証 | TypeScript strict + Zod による外部入力のランタイム検証 |
| フロントエンド | React 19 + TanStack Router（型安全ファイルベース）+ TanStack Query（キャッシュ同期・API差し替え境界）+ Tailwind CSS v4 + shadcn/ui スタイル共通 UI + Lucide React + Recharts |
| Worker A（本体） | `shiftwithme.39panda.dev` / `@cloudflare/vite-plugin` + React SPA/PWA + Hono（**Hono RPC `hc<AppType>`**）+ Drizzle ORM + Cron Triggers + Named `WorkerEntrypoint`（RPC 公開） |
| Worker B（MCP/OAuth） | `mcp.shiftwithme.39panda.dev` / Cloudflare `workers-oauth-provider`（専用 KV）+ stateless Streamable HTTP（`createMcpHandler`）→ Service Binding RPC 経由で Worker A を呼び出し |
| データベース | Cloudflare D1（SQLite）+ Drizzle ORM（複合 FK・CHECK・SQLite トリガー・`atomic batch` を直接制御） |
| Web 認証 | Better Auth（**Google ログイン単体**）。Google Calendar OAuth 認可とは完全分離 |
| 外部連携 | Google Calendar API（既存カレンダー選択または専用カレンダー作成、色同期 3 モード、片方向同期・Outbox + Cron 再試行）、Remote MCP（Muse 最優先） |

### モノレポ構成方針

```text
shift-with-me/
├── apps/
│   ├── web/              # Worker A: React SPA/PWA + Hono RPC API + Better Auth + D1 + Drizzle + Cron + WorkerEntrypoint
│   │   └── src/
│   │       ├── app/          # Router・QueryClientProvider・レスポンシブShell（モバイル下部タブ / PCサイドバー）
│   │       ├── routes/       # TanStack Router の薄型ルート定義（features/*/pages/ を呼ぶのみ）
│   │       ├── features/     # 関心分離ドメイン単位（auth, workplaces, shifts, payroll, integrations）
│   │       │   └── <domain>/ # api/（TanStack Queryフック）, components/, pages/
│   │       └── shared/       # api/（ApiClient境界 + mockClient → 将来 Hono RPC httpClient）, ui/, lib/
│   └── mcp/              # Worker B: workers-oauth-provider + KV + createMcpHandler (Service Binding RPC)
├── packages/
│   └── domain/           # 共有型・Zodスキーマ・給与計算エンジン（純粋関数）・祝日判定・定期展開
└── openspec/             # 仕様の正本（specs/）および段階別変更提案（changes/）
```

### モバイル最適 UI・ナビゲーション方針

- 4 タブ構成：**カレンダー（`/` ホーム）**・**給与（`/payroll`）**・**勤務先（`/workplaces`）**・**設定（`/settings`）**（ユーザー切替 UI は設けない）。
- カレンダーの日付タップで即座にボトムシート型シフト設定モーダルが開き、シフトボードを参考にしたワンタップパターンバー・休憩チップ・連続タップの「まとめ入力」モードを提供する。
- Google Calendar 接続時は接続先カレンダーの選択・新規作成ができ、勤務先デフォルトおよび個別シフト単位で 3 つの色同期モード（カレンダー既定色 / GCal 予定色 `colorId` 変更 / アプリ内のみ変更）を切り替えられる。

### FE → BE（Hono RPC + Drizzle）移行方針

- フロントエンドの各 `features/*/api/` は必ず `apps/web/src/shared/api/client.ts` の `ShiftWithMeApiClient` インターフェース経由でデータを取得・更新する。
- 初期段階は `localStorage` 永続化＋`packages/domain` の本物給与計算エンジンを使う `mock-client.ts` で動作させ、BE（Hono + Drizzle + D1）実装後は **Hono RPC（`hc<AppType>`）を用いた `http-client.ts` へ 1 箇所差し替える**ことで各 feature の画面・フックをそのまま本番接続する。

### 環境構成

- 初期は **ローカル開発（`vp dev` + ローカル D1）** と **本番（`shiftwithme.39panda.dev` / `mcp.shiftwithme.39panda.dev`）** の 2 環境で開始する。
- staging 環境、退会フロー、一般公開向け OAuth 審査、濫用防止・利用上限は **段階 3（公開候補）** で追加する。
- ただし全業務テーブルの `user_id` 分離・複合 FK・認可境界は **段階 0** から厳密に設計・実装する。

## 3. 論理データモデル概要（Better Auth 4 表 + 自前 15 表 + OAuth 専用 KV）

Notion 原案からの主な確定変更点:
1. **凍結ボタン廃止**: `pay_periods` の `closed_at` / `frozen_estimated_gross_yen` による編集ロックを廃止し、明細登録時の見込み額スナップショット（`snapshot_estimated_gross_yen`, `snapshot_taken_at`）を自動保存する方式に変更。
2. **4 給与形態・手当ルール対応**: 基本時給（改定履歴）／曜日別時給／時間帯別時給／日給・コマ給を扱える構造に整理。交通費・深夜割増・休日/土日祝割増を初期必須とし、割増の重なり方は加算方式に統一。
3. **銀行 CSV 取込削除**: 着金確認は手入力と Muse/ME 照合の 2 経路に限定。
4. **年間目標上限額**: `user_settings` テーブルに年間目標上限額（1 つ設定可）を保持。

| 区分 | テーブル | 役割 |
| --- | --- | --- |
| 認証（Better Auth） | `user`, `account`, `session`, `verification` | Google ログインと Web セッション管理（Calendar 認可とは分離） |
| ユーザー設定 | `user_settings` | 年間目標上限額（`annual_target_yen`）等の個人設定 |
| 勤務先・給与ルール | `workplaces`, `wage_rates`, `workplace_pay_policies` | 複数勤務先、丸め設定、給料日土日祝移動、4 給与形態、交通費/深夜/休日ルール |
| シフト・パターン | `shift_patterns`, `shift_series`, `shifts`, `shift_breaks` | 直近履歴/ピン、有限定期シリーズ（上限52回/6ヶ月）、出勤日基準シフト、任意休憩区間 |
| 給与・入金 | `pay_periods`, `pay_line_items`, `pay_receipts` | 締め期間（半開区間）・明細時スナップショット、計算内訳（将来残業/調整拡張余地あり）、確認済み着金 |
| 外部連携・冪等性 | `calendar_connections`, `calendar_sync_state`, `mcp_connections`, `mutation_requests` | GCal 独立認可、Outbox/Cron/ETag/lease/墓標、MCP 即時停止、論理操作の冪等キー |
| OAuth KV | Cloudflare KV | `workers-oauth-provider` が管理するクライアント登録・認可コード・トークン |

### 整合性・設計原則

- 金額（円）と時間（分）は**整数**で扱い、乗算後に勤務先所定の丸めを行う（浮動小数点誤差を回避）。
- 全業務テーブルに `user_id` を持たせ、親子関係には `(user_id, id)` および必要に応じ `(user_id, workplace_id, id)` を含む**複合 FK** を張る。
- 楽観ロック（`revision` 条件付き UPDATE）を行い、0 件更新時に同期 Outbox へ意図を入れないトリガー/条件制御を行う。
- 月間・年間集計は二重保管せず、元データから事前集計クエリで算出する（1:N 複数 JOIN の重複集計を防止）。

## 4. 明示的なスコープ外・初期見送り事項

- Muse 等の外部 AI エージェントのアプリ内チャット埋め込み、独自 LLM チャット、会話履歴・記憶の取り込み
- 銀行直接 API 接続、全取引同期、銀行 CSV インポート
- Google Calendar からの編集をアプリ給与へ逆反映する双方向同期
- 給料日通知（Google Calendar popup 通知 / PWA Web Push 通知とも初期対象外）
- 締め確定の凍結ボタン（ロック解除手続き）
- 残業割増（日 8h 超 / 週 40h 超）、シフト個別調整額（`adjustment_yen`）※将来拡張余地は `pay_line_items` で維持
- 税・社会保険料の厳密な法定給与計算、企業のシフト提出・勤怠承認 / Air シフト連携、振込処理
- シフトボードからの過去データ移行
- 無期限に実体シフトを生成する定期設定
- 一般公開向け要件（staging 環境、退会フロー、正式商標確定、Google OAuth 審査、濫用防止/利用上限、他 AI 実機検証）は段階 3 へ先送り

## 5. 段階別ロードマップと受入基準

| 段階 | OpenSpec Change | 目的・主な内容 |
| --- | --- | --- |
| 段階 0 | `phase-0-integration-poc` | Vite+ モノレポ + 2 Worker 構成の最小雛形、Service Binding RPC、D1 複合 FK/トリガー/`atomic batch`、2 ユーザー越境拒否、Muse OAuth MCP 疎通/失効、GCal 作成/更新/削除/再送重複防止の実機証明 |
| 段階 1 | `phase-1-personal-mvp` | Better Auth Google ログイン、勤務先・4 給与形態・交通費/深夜/休日ルール、単発シフト・休憩・履歴/ピン、給与期間・見込み計算・単価ロック・明細時スナップショット・手入力着金、3 時間軸グラフ・年間目標上限バー、JSON/CSV エクスポート、モバイル優先 SPA/PWA |
| 段階 2 | `phase-2-series-and-integrations` | 複数日一括登録、有限定期シリーズ・系列分割・例外保護・勤務先変更、GCal 片方向 Outbox/Cron 同期、Muse Remote MCP フルツール群＋2 段階承認 UX、MF ME → Muse 着金照合、既存シフトボードと 1 給与周期の並走検証 |
| 段階 3 | （将来） | 他 AI 実機検証（Grok Bot / Claude Duet / Dots）、staging 環境、OAuth 本番審査、退会・濫用防止・監視・障害対応・商標確認 |
