## Context

Void SDK ではなく Cloudflare 標準の `@cloudflare/vite-plugin` + Hono + D1/Drizzle + Better Auth（Worker A）と、`workers-oauth-provider` + `createMcpHandler`（Worker B）の 2 Worker 構成を採用した。本フェーズでは、設計上の前提が Cloudflare 実環境および Muse / Google 実機で破綻しないことを証明する。

## Goals / Non-Goals

**Goals:**
- Vite+ (`vp`) モノレポ上で Worker A / Worker B をローカル開発（`vp dev`）および本番デプロイ（`shiftwithme.39panda.dev` / `mcp.shiftwithme.39panda.dev`）できること。
- D1 の複合 FK・CHECK・トリガー・`atomic batch`・0 件 UPDATE 時の同期非予約・プライマリ読取が想定通り動くこと。
- 2 アカウント間の越境アクセスが Web / MCP 両入口で拒否されること。
- Muse Custom Connector からの OAuth 認可 → 参照 → 限定変更 → 期限更新 → 即時失効が実機で動作すること。
- Google Calendar 専用カレンダー（`calendar.app.created`）の作成・更新・削除・再送重複防止・認可取消検知が実機で動作すること。

**Non-Goals:**
- 実運用 UI や 4 給与形態の計算エンジン実装。
- staging 環境構築や OAuth 本番審査。

## Architecture Decisions

1. **Worker A → Worker B の接続方向**: Worker B が外部 `/mcp` および OAuth エンドポイントを受け、Cloudflare Service Binding RPC で Worker A の Named `WorkerEntrypoint` を呼ぶ。D1 は Worker A のみが所有する。
2. **D1 プライマリ読取**: `mcp_connections.disabled_at` 検査は KV の結果整合性に頼らず D1 プライマリ読取で行う。
3. **GCP OAuth**: 個人利用中は未審査 In Production（本人警告承認）で 7 日失効を回避できることを確認する。

## Risks / Mitigations

- **Service Binding RPC の型共有・ローカル起動**: `packages/domain` に共有インターフェースと Zod スキーマを集約し、Miniflare/Wrangler ローカル連携を確認する。
- **Muse の Custom Connector 要件差異**: 発見・登録（DCR 等）や Streamable HTTP のヘッダー要件に差異があれば段階 0 内で吸収し、`remote-mcp/spec.md` を更新する。
