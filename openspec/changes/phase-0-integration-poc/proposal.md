## Why

ShiftWithMe の差別化の核である **2 Worker 分離構成（Vite+ / `@cloudflare/vite-plugin` + MCP/OAuth 専用 Worker）・D1 の制約制御・Muse OAuth MCP・Google Calendar 片方向同期** は、まだ実機で疎通証明ができていない。業務機能の実装に入る前にダミーデータで不確実性を先に潰す。

## What Changes

- pnpm workspace モノレポ（`apps/web`, `apps/mcp`, `packages/domain`）と Vite+ (`vp`) 開発環境の最小雛形を作成する。
- Worker A（`apps/web`）に D1 + Drizzle の最小検証スキーマ（複合 FK・CHECK・トリガー・`atomic batch`）、Better Auth（Google ログイン）、Named `WorkerEntrypoint`（RPC）を実装する。
- Worker B（`apps/mcp`）に `workers-oauth-provider`（KV）+ `createMcpHandler`（stateless Streamable HTTP）を実装し、Service Binding RPC で Worker A を呼び出す。
- ダミー 2 アカウント・ダミーシフトを用いて、越境拒否・scope 分離・MCP 失効・トークン更新・Google Calendar（`calendar.app.created`）の作成/更新/削除/再送重複防止・認可取消時の再接続表示を実機検証する。

## Capabilities

### Modified Capabilities
- なし（ベースライン仕様 `openspec/specs/` の実機疎通検証を行うフェーズ）

### New Capabilities
- なし（`auth-and-tenancy`, `google-calendar-sync`, `remote-mcp` の PoC 検証）

## Impact

- 影響範囲: リポジトリ初期構造、`apps/web`、`apps/mcp`、`packages/domain`、Cloudflare Workers / D1 / KV / GCP OAuth 設定。
- 非対象: 本番用の勤務先・給与ルール・定期シリーズ UI・MF ME 照合（段階 1・2 で実装）。
