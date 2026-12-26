# Google Calendar Sync Specification

## Purpose

Google ログインから独立した Google Calendar OAuth（`calendar.app.created`）によるアプリ専用カレンダーへの片方向同期、Outbox パターン（D1 `atomic batch` + Cron 再試行）、ETag/lease/削除墓標による整合性保証、および金額・通知の初期方針を定義する。

## Requirements

### Requirement: 独立 OAuth とアプリ専用カレンダーへの片方向同期
システムは Google ログインとは独立した OAuth 認可（最小スコープ `calendar.app.created`）で利用者ごとに専用カレンダーを作成し、ShiftWithMe を正本とする**片方向同期**のみを行う。Google Calendar 側での編集・削除をアプリ側のシフトや給与計算へ逆反映しては MUST ならない。

#### Scenario: ユーザーが Google Calendar でシフト予定を手動変更する
- **GIVEN** シフト S が専用カレンダーへ同期済みである
- **WHEN** ユーザーが Google Calendar 上でそのイベントの時間を変更する
- **THEN** ShiftWithMe のシフト S および見込み給与は変更されない

### Requirement: 同期対象イベントとプライバシー・通知方針
システムは「1 シフト = 1 イベント」および「1 給与期間 = 1 給料予定日終日イベント」を専用カレンダーへ同期 MUST する。イベントのタイトル・説明欄には勤務先名など最小限の識別情報のみを載せ、**給与金額・時給・個人メモを含めては MUST ならない**。給料日通知（Google Calendar の popup 通知および PWA Web Push 通知）は初期スコープ外とし、イベントに通知設定を付与 MUST しない。

#### Scenario: 給料予定日イベントが同期される
- **GIVEN** 給与期間の `expected_pay_on` が `2026-02-10` で、見込み総支給が 50,000 円である
- **WHEN** Google Calendar へ同期される
- **THEN** `2026-02-10` の終日イベント「給料予定日（勤務先名）」が通知なしで作成され、金額 50,000 円は含まれない

### Requirement: Outbox パターンによる原子保存と再試行
シフトまたは給与期間の更新と `calendar_sync_state` の更新（`desired_version` インクリメントおよび `desired_action` 設定）は、D1 の `atomic batch` 等で原子的に保存 MUST する。楽観ロック競合等で本体行が 0 件更新だった場合は、同期意図を積んでは MUST ならない。
保存後は即時送信を試行し、失敗した場合は Cron Triggers で `next_attempt_at` に基づき再試行 MUST する。Google API の障害中でもアプリ内のシフト登録・編集は成功し、UI に「未同期」状態を表示 MUST する。

#### Scenario: Google Calendar API が一時エラーを返す
- **GIVEN** Google Calendar 連携が有効なユーザーがいる
- **WHEN** シフトを新規登録した際に Google Calendar API が HTTP 503 を返す
- **THEN** シフトは D1 に正常保存され、`calendar_sync_state` に未同期状態と次回再試行時刻が記録され、後の Cron 実行で同期が完了する

#### Scenario: 本体シフトの更新が 0 件（競合）に終わる
- **GIVEN** シフト S の `revision` が更新されており競合が発生する
- **WHEN** 古い `revision` で UPDATE が実行される
- **THEN** `calendar_sync_state.desired_version` はインクリメントされず、不要な同期送信は発生しない

### Requirement: 固定イベント ID・ETag・lease・削除墓標
システムは重複イベント生成と古い応答による上書きを防ぐため、固定の `google_event_id`、希望版（`desired_version`）と反映済み版（`applied_version`）、`remote_etag`、および並列処理排他用の `lease_token` / `lease_until` を保持 MUST する。シフト削除時は Google Calendar 側での削除完了を確認するまで削除墓標（墓標状態）を保持 MUST する。

#### Scenario: 同期処理がタイムアウトしてリトライされる
- **GIVEN** シフト作成イベントが Google 側で成功したが、アプリ側への応答受信前にタイムアウトした
- **WHEN** Cron が固定 `google_event_id` を用いて再試行する
- **THEN** 重複イベントは作成されず、1 件のみの正しいイベント状態に収束する

### Requirement: 認可取消時の停止と再接続表示
Google 側から認可取消（`invalid_grant` / 401 / 403 失効）を検出した場合、システムは無限再試行を停止し、`calendar_connections.status` を再接続必要状態へ遷移させ、UI 上でユーザーに再接続を案内 MUST する。

#### Scenario: ユーザーが Google アカウント側でアクセス権を取り消す
- **GIVEN** Calendar 連携が有効であった
- **WHEN** Cron 同期が `invalid_grant` を受信する
- **THEN** 以降の自動再試行は停止され、設定画面とホームに「Google Calendar の再接続が必要」と表示される

### Requirement: 個人利用時の GCP OAuth 運用方針
個人利用段階（段階 0〜2）では、GCP OAuth の 7 日間リフレッシュトークン失効を回避するため、未審査の In Production（本人アカウントで警告承認）で運用 MUST できるものとする。一般公開向けの Google OAuth 審査対応は段階 3 とする。

#### Scenario: 個人利用開始時に Calendar 連携を行う
- **GIVEN** GCP プロジェクトが未審査 In Production に設定されている
- **WHEN** 開発者本人が警告画面を承認して Calendar OAuth を完了する
- **THEN** 7 日経過後もリフレッシュトークンによる継続同期が可能である
