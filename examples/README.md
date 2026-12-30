# Cloudflare の3構成と自前の k3s

日本語 | [English](README.en.md)

同じイベントの「申込」「ライブクイズ」「写真投稿」を題材にした、独立した設計例です。最初の3つはブラウザ以外の処理と保存を Cloudflare のサービスで完結させます。最後の例は、同じ申込処理を自前の k3s に置いた場合の比較用です。

![4つの構成を並べた図](rendered/variants.svg)

下記のコマンドはビルド後に `koseizu` のプロジェクト直下で実行します。設定ファイルは図の再生成に必要な項目を抜粋したもので、アプリ本体、実環境の ID、認証情報を含むデプロイ用セットではありません。

## 申込フォーム：画面と登録処理を分ける

![申込フォーム](rendered/cf-web.svg)

受付用の Worker は [Static Assets](https://developers.cloudflare.com/workers/static-assets/binding/) から画面を返し、申込を [Service Binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/) で別の Worker に渡す設計です。表示用の開催情報は [Workers KV](https://developers.cloudflare.com/kv/concepts/how-kv-works/) に置きます。KV の更新がすぐに全拠点へ反映されるとは限らないため、申込の可否は KV の表示値ではなく [D1](https://developers.cloudflare.com/d1/worker-api/) の台帳をもとに判断します。

- **設定から読むもの**：[入口](cloudflare/web/form/wrangler.jsonc)の ASSETS・API、[申込側](cloudflare/web/signup/wrangler.jsonc)の DB・INFO です。
- **補足したもの**：[申込者と HTTPS 接続、日本語の表示名、枠](cloudflare/web.yaml)です。
- **編集用**：[FigJam 向け Mermaid](rendered/cf-web.mmd) / [Mermaid Architecture](rendered/cf-web.architecture.mmd)

```sh
./koseizu -o web.svg -extra examples/cloudflare/web.yaml examples/cloudflare/web
```

## ライブクイズ：同じ部屋の回答をまとめる

![リアルタイムのクイズ](rendered/cf-live.svg)

司会者と参加者が同じ部屋に接続する例です。入口の Worker は部屋 ID に対応する Durable Object へ Upgrade 要求を渡し、[そのオブジェクトが WebSocket を受け付けます](https://developers.cloudflare.com/durable-objects/examples/websocket-hibernation-server/)。進行状態・得点に使う [SQLite](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) は、独立した共有 DB ではなく各オブジェクトの内部ストレージです。

- **設定から読むもの**：[ASSETS と ROOMS のバインディング](cloudflare/live/wrangler.jsonc)です。
- **補足したもの**：[司会者、参加者、WSS、部屋単位の SQLite と保存する内容](cloudflare/live.yaml)です。部屋の選び方や書き込み処理はアプリ側の設計です。
- **編集用**：[FigJam 向け Mermaid](rendered/cf-live.mmd) / [Mermaid Architecture](rendered/cf-live.architecture.mmd)

```sh
./koseizu -o live.svg -extra examples/cloudflare/live.yaml examples/cloudflare/live
```

## 写真投稿：保存と一覧反映を分ける

![写真投稿の非同期処理](rendered/cf-photos.svg)

[投稿用 Worker が R2 に写真を保存](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/)したら受付を返し、一覧への登録は後から進めます。キューに流すのは写真そのものではなく、オブジェクトのキーやサイズを含む [R2 の作成通知](https://developers.cloudflare.com/r2/buckets/event-notifications/)です。通知は[重複し得る](https://developers.cloudflare.com/queues/reference/delivery-guarantees/)ので、投稿ごとに一意のキーを付け、そのキーで台帳を更新する設計です。再試行上限に達した通知は[失敗用キュー](https://developers.cloudflare.com/queues/configuration/dead-letter-queues/)に残します。

- **設定から読むもの**：[投稿側](cloudflare/photos/upload/wrangler.jsonc)の R2 参照、[登録側](cloudflare/photos/indexer/wrangler.jsonc)のキュー受信・失敗用キュー・D1 参照です。
- **補足したもの**：[投稿者と R2 から Queues への作成通知](cloudflare/photos.yaml)です。バケットの通知ルールは Worker の設定とは別に必要です。破線が非同期の経路です。
- **編集用**：[FigJam 向け Mermaid](rendered/cf-photos.mmd) / [Mermaid Architecture](rendered/cf-photos.architecture.mmd)

```sh
./koseizu -o photos.svg -extra examples/cloudflare/photos.yaml examples/cloudflare/photos
```

## 自前の k3s：同じ申込フォームを別の環境で動かす

![k3s の受付システム](rendered/k3s-signup.svg)

ブラウザからの要求を [Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/) で `/` と `/api` に分ける例です。画面は Web 用の Deployment、申込は Go API、台帳は PostgreSQL が担当します。`selector` は [Service が対象を選ぶ条件](https://kubernetes.io/docs/concepts/services-networking/service/) を表し、実際の通信量や稼働状態を表すものではありません。

- **設定から読むもの**：[Ingress の経路とポート、3つの Service とワークロードの対応](selfhost/resources.yaml)です。
- **補足したもの**：[利用者、API が DB にアクセスする SQL 接続、表示名とグループ](selfhost.yaml)です。DB の永続化やバックアップの設定はこの例の対象外です。
- **編集用**：[FigJam 向け Mermaid](rendered/k3s-signup.mmd) / [Mermaid Architecture](rendered/k3s-signup.architecture.mmd)

```sh
./koseizu -o k3s.svg -extra examples/selfhost.yaml examples/selfhost
```
