# Auth and Tenancy Specification

## Purpose

ShiftWithMe における Web 認証（Better Auth による Google ログイン単体）、外部連携認可との分離、全業務データの利用者単位分離（`user_id` および複合 FK）、ならびに MCP 接続の即時無効化を定義する。

## Requirements

### Requirement: Better Auth による Google ログイン単体
システムは Web アプリケーションの認証手段として Better Auth による Google ログインのみを提供 MUST する。認証テーブル（`user`, `account`, `session`, `verification`）は Better Auth の生成スキーマを正とし、別系統の `users` テーブルを作成 MUST しない。

#### Scenario: 未認証ユーザーが保護された API にアクセスする
- **GIVEN** 有効な Web セッションを持たないクライアントである
- **WHEN** 認証必須の業務 API にリクエストを送信する
- **THEN** システムは HTTP 401 を返し、業務データを返却しない

#### Scenario: Google ログインでセッションを確立する
- **GIVEN** ユーザーが Google OAuth 認証を正常に完了した
- **WHEN** コールバックが処理される
- **THEN** `user`・`account`・`session` が D1 に作成または更新され、以降のリクエストで認証済み `user_id` が特定される

### Requirement: Google ログインと Google Calendar OAuth の資格情報分離
システムは Web ログイン用の Google OAuth（`account` テーブル）と、Google Calendar 同期用の OAuth（`calendar_connections` テーブル）のスコープおよび資格情報を完全に分離 MUST する。Web ログイン時には Calendar スコープを要求 MUST しない。

#### Scenario: Web ログインのみを実行する
- **GIVEN** ユーザーが初めて ShiftWithMe に Google ログインする
- **WHEN** 同意画面が表示される
- **THEN** 基本プロフィールとメールアドレスのみが要求され、Calendar へのアクセス権は要求されない

#### Scenario: Calendar 連携を解除する
- **GIVEN** ユーザーが Google ログイン済みかつ Google Calendar 連携を有効にしている
- **WHEN** 設定画面から Calendar 連携を解除する
- **THEN** `calendar_connections` が無効化されるが、Web ログインセッションは維持される

### Requirement: 所有者分離と複合外部キーによる越境防止
すべての業務テーブルおよび連携テーブルは `user_id` を保持 MUST し、親子関係には `(user_id, id)` および必要に応じて `(user_id, workplace_id, id)` を含む複合外部キー制約を定義 MUST する。すべての読み取り・更新・削除クエリは認証コンテキストから取得した `user_id` でフィルタ MUST し、リクエストボディや MCP 引数による所有者指定を受け付けては MUST ならない。

#### Scenario: 他ユーザーのシフト ID を指定して取得または更新する
- **GIVEN** ユーザー A とユーザー B がそれぞれ自分の勤務先とシフトを保有している
- **WHEN** ユーザー A が Web API または MCP 経由でユーザー B のシフト ID を指定して参照・更新・削除を試みる
- **THEN** システムは対象が存在しないかのように拒否（404 またはアクセス拒否）し、ユーザー B のデータを返却・変更しない

#### Scenario: 異なる勤務先の給与期間や別人の勤務先へ紐づけを試みる
- **GIVEN** ユーザー A の勤務先 X とユーザー B の勤務先 Y が存在する
- **WHEN** 勤務先 X のシフトにユーザー B の `user_id` または勤務先 Y の `pay_period_id` を設定して DB へ書き込む
- **THEN** D1 の複合外部キー制約により書き込みが拒否される

### Requirement: MCP 接続の即時無効化（D1 プライマリ検査）
システムは `mcp_connections` テーブルに同意単位の接続状態（`disabled_at`）を保持し、MCP からのすべての操作処理前に D1 プライマリ読取で対象接続が有効か検査 MUST する。KV の結果整合性のみに依存して失効を判定しては MUST ならない。

#### Scenario: ユーザーが MCP 接続を無効化した直後にトークンが使用される
- **GIVEN** 外部 AI が有効な OAuth アクセストークンを保持している
- **WHEN** ユーザーが設定画面で該当 `mcp_connections` を無効化した直後に外部 AI が MCP ツールを呼び出す
- **THEN** D1 プライマリで `disabled_at IS NOT NULL` が検出され、新規操作は即座に拒否される

### Requirement: 秘匿情報の非公開
システムはアクセストークン、リフレッシュトークン、OAuth クライアントシークレット、暗号化済み資格情報、内部スタックトレースをアプリケーションログ、API 応答、MCP ツール応答、およびエクスポートデータに出力 MUST しない。

#### Scenario: エクスポートまたは MCP 応答を生成する
- **GIVEN** ユーザーが Google Calendar と MCP を連携している
- **WHEN** データエクスポートまたは MCP の読み取りツールを実行する
- **THEN** 出力内容にトークンや資格情報が含まれない
