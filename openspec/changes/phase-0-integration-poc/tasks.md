## 1. モノレポ・Vite+ 基盤

- [ ] 1.1 pnpm workspace（`apps/web`, `apps/mcp`, `packages/domain`）と Vite+ (`vp`) の設定ファイルを作成する
- [ ] 1.2 `apps/web` に `@cloudflare/vite-plugin` + React + Hono + D1/Drizzle の最小起動構成を作成する
- [ ] 1.3 `apps/mcp` に `workers-oauth-provider`（KV）+ `createMcpHandler` の最小構成を作成し、`apps/web` の Named `WorkerEntrypoint` を Service Binding RPC で呼ぶ
- [ ] 1.4 ローカル環境（`vp dev`）および本番ドメイン（`shiftwithme.39panda.dev` / `mcp.shiftwithme.39panda.dev`）で疎通確認する

## 2. D1 整合性・テナント分離検証

- [ ] 2.1 `user_id` を含む複合 FK・CHECK・`revision` 楽観ロック・0 件 UPDATE 時に Outbox へ積まないトリガー/`atomic batch` のテストを作成する
- [ ] 2.2 ダミー 2 ユーザー間で Web API / MCP RPC 双方からの越境参照・更新・削除が拒否されることを確認する
- [ ] 2.3 D1 プライマリで `mcp_connections.disabled_at` を即時検出できることを確認する

## 3. 外部連携 PoC（Muse / Google Calendar）

- [ ] 3.1 Muse Custom Connector から OAuth 認可 → `list_shifts`（参照）→ ダミー `create_shift`（`request_key` 冪等再送）→ read-only 接続での変更拒否 → 失効後の新規操作拒否を実機検証する
- [ ] 3.2 Google Calendar 独立 OAuth（`calendar.app.created`、未審査 In Production）で専用カレンダーを作成し、作成・更新・削除・タイムアウト想定リトライ（固定イベント ID）で重複しないことを確認する
- [ ] 3.3 Google アカウント側で認可取消を行い、`invalid_grant` 検出後に無限再試行が止まり再接続表示になることを確認する

## 4. 結果反映

- [ ] 4.1 検証中に判明した制約や差分があれば `openspec/specs/` へ反映し、`openspec validate --all --strict` を通す
