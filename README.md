# koseizu

日本語 | [English](README.en.md)

Generate editable SVG architecture diagrams from Docker Compose, Kubernetes and Cloudflare Wrangler files. Download [the standalone editor](editor/index.html), open the file in your browser, then drop in a manifest. The Go CLI and the WebAssembly editor use the same renderer. No account or upload is required.

Docker Compose・Kubernetes の YAML と Cloudflare Workers の Wrangler 設定から、アイコンと接続線の付いた構成図を生成します。ブラウザでも CLI でも動作し、生成と編集に AI、API キー、Docker デーモン、クラスタ接続は不要です。

**[構成例を見比べる](examples/README.md)**：Cloudflare のサービスだけで作る申込フォーム、ライブクイズ、写真投稿の3例と、同じ申込フォームを k3s に置く例があります。マニフェスト外の情報は、構成図専用の補足 YAML に分けています。

![ハッカソン向け構成例。Browser から Cloudflare、k3s、データサービスへ続く](examples/rendered/hackathon.svg)

上の例では、Traefik の IngressRoute、Service、Deployment とその間の接続は `examples/k8s` の YAML に基づきます。ブラウザ、Cloudflare、データサービス、これらに接続する線は、発表のために `examples/hackathon.yaml` に明記した架空の構成です。図の左右にある外部サービスは自動検出したものではありません。

## ブラウザで試す

1. [editor/index.html](editor/index.html) をダウンロードし、ブラウザで開きます。ビルドやローカルサーバーは不要です。
2. 「マニフェストから生成」→「Composeの例を入力」→「図を生成」で試せます。手元のファイルはキャンバスに直接ドロップできます。
3. アイコンをドラッグして配置を調整し、ダブルクリックして説明を編集します。「SVGを保存」で再編集できる図を残せます。

複数の Kubernetes YAML をまとめて選ぶと、ファイルをまたいで Service とワークロードを対応付けます。Cloudflare の例では [フォーム](examples/cloudflare/web/form/wrangler.jsonc)、[登録処理](examples/cloudflare/web/signup/wrangler.jsonc)、[補足 YAML](examples/cloudflare/web.yaml) の3ファイルをまとめて選択します。

変換はブラウザの Web Worker 内で Go の WebAssembly 版を実行します。マニフェストをサーバーへ送らず、ダウンロード版はオフラインでも動きます。ブラウザ生成の上限は64ファイル・合計4 MiB・図形160個・接続320本・グループ枠64個です。より大きな入力には CLI を使ってください。

## CLI で試す

ソースから使う場合は Go 1.23 以降で `go build -trimpath -o koseizu .` を実行します。初回ビルドでは YAML ライブラリの取得が必要な場合があります。エディタはビルド済みの `editor/index.html` を CLI に埋め込むため、通常の利用に npm は不要です。

Linux でビルド済みのエディタを開くには、プロジェクト直下で次の1行を実行します。

```sh
xdg-open editor/index.html
```

マニフェストから直接、編集画面で開くには出力を `.html` にします。

```sh
./koseizu -o demo.html -extra examples/hackathon.yaml examples/k8s && xdg-open demo.html
```

HTML は1ファイルで開けます。クリックで選択、ドラッグで移動、ダブルクリックで文字の編集ができます。アイコンを動かすと線が追従します。右上の「SVGを保存」で編集結果をダウンロードしてください。最初に開いた HTML や元のマニフェストを上書きする操作ではありません。

## SVG を続きから編集する

前に作った SVG はエディタにドロップするか、「SVGを開く」から選択します。編集して保存した SVG も同じ手順で開けます。ファイルを指定してエディタごと1枚にまとめることもできます。

```sh
./koseizu -o board.html examples/rendered/cf-web.svg && xdg-open board.html
```

- **線と文字**：アイコンの左右の丸から別アイコンへドラッグすると接続できます。線のダブルクリックで名前を変更し、ラベルは直接移動できます。
- **まとめて動かす**：Shift + クリック、余白のドラッグ、または破線の枠をドラッグします。枠の四隅でサイズを変えられます。
- **保存**：SVG は再編集用、PNG はスライドに貼り付ける画像用です。自動保存はありません。ブラウザ内だけで処理し、サーバーに図を送りません。
- **対象**：koseizu が出力した単体の SVG 専用です。一覧画像 `variants.svg`、他社の SVG、Mermaid の貼り付けには対応していません。編集結果をマニフェストに同期する機能もありません。詳しい操作は [エディタの説明](editor/README.md) を参照してください。

編集を省略して SVG だけを直接生成することもできます。

```sh
./koseizu -o demo.svg -extra examples/hackathon.yaml examples/k8s && xdg-open demo.svg
```

補足ファイルなしでもアイコン、接続、枠が自動で付きます。最小の出力例は [Kubernetes](examples/rendered/k8s.svg) と [Docker Compose](examples/rendered/compose.svg) です。

![Docker Compose の起動依存と２つのネットワークへの所属](examples/rendered/compose.svg)

## 出力形式を選ぶ

| 使い道 | コマンド |
|---|---|
| 編集用の HTML を生成 | `./koseizu -o demo.html -extra examples/hackathon.yaml examples/k8s` |
| サンプルを含むエディタ本体を書き出す | `./koseizu -o editor.html` |
| 発表用の SVG ファイル | `./koseizu -o demo.svg -extra examples/hackathon.yaml examples/k8s` |
| Compose だけを SVG にする | `./koseizu -o compose.svg examples/compose.yaml` |
| FigJam に貼り付ける Mermaid をコピー | `./koseizu -copy -extra examples/hackathon.yaml examples/k8s` |
| アイコン付きの Mermaid コードを保存 | `./koseizu -format architecture -o demo.mmd -extra examples/hackathon.yaml examples/k8s` |
| SVG のソースを標準出力に流す | `./koseizu -format svg examples/k8s` |

- **SVG**：Go で直接座標を決めて描画します。図形とラベルをリソースごとの `<g>` にまとめます。[Figma Design では SVG の marker と pattern が取り込まれない](https://help.figma.com/hc/en-us/articles/360040030374-Copy-assets-between-design-tools)ため、矢印の先端もパスです。SVG の線は FigJam の追従コネクタにはなりません。
- **flowchart**（既定）：図形とコネクタを手で調整したい場合の [FigJam の標準貼り付け](https://help.figma.com/hc/en-us/articles/1500004414542-Create-diagrams-and-flows-with-connectors-in-FigJam) 用です。`-copy` の後、ボードの空きスペースに貼り付けます。SVG と同じアイコンや位置になるわけではありません。[出力例](examples/rendered/hackathon.mmd)
- **architecture**：Mermaid の [architecture-beta](https://mermaid.js.org/syntax/architecture) を出力します。組み込みアイコンに置き換え、線のラベルと起動依存の情報はコメントにも残します。複数の要素を縦に整列させる `align column` には Mermaid 11.16 以降が必要です。配置は描画側に依存します。[出力例](examples/rendered/hackathon.architecture.mmd)

`-o` は保存先の拡張子 `.html`、`.svg`、`.mmd`、`.md` に合わせて出力し、同名ファイルを置き換えます。既存の README や手で編集した SVG を保存先に指定しないでください。`-copy` と `-o` は同時には使いません。

## 入力の例

| やりたいこと | コマンド |
|---|---|
| Compose を確認 | `./koseizu examples/compose.yaml` |
| Wrangler の設定だけで図にする | `./koseizu -o workers.svg examples/cloudflare/web` |
| 申込者や日本語の説明を追加 | `./koseizu -o web.svg -extra examples/cloudflare/web.yaml examples/cloudflare/web` |
| マニフェストなしで作図用 YAML だけを使う | `./koseizu -extra diagram.yaml` |
| Kubernetes のディレクトリをまとめて変換 | `./koseizu examples/k8s` |
| 選んだマニフェストだけ変換 | `./koseizu examples/k8s/edge.yaml examples/k8s/api.yaml` |
| README に貼るコードブロックを出力 | `./koseizu -md examples/k8s` |
| 手元の Compose プロジェクトで変数・上書きを解決して変換 | `docker compose config \| ./koseizu -` |
| 手元の Kustomize を展開して変換 | `kubectl kustomize ./overlays/dev \| ./koseizu -` |

オプションは入力の前に置きます。`-copy` は Wayland で `wl-copy` を呼びます。標準出力は図だけ、警告は標準エラー出力です。ディレクトリでは `.yaml`、`.yml`、`wrangler.json`、`wrangler.jsonc` を再帰的に調べ、隠しファイル、隠しディレクトリ、シンボリックリンク、`vendor`、`node_modules` はたどりません。

## Cloudflare の読み取り範囲

ファイル名が `wrangler.json` または `wrangler.jsonc` の [Workers 設定](https://developers.cloudflare.com/workers/wrangler/configuration/)を読みます。1回の実行では同じアカウント・環境を想定します。複数の Worker は `name` をキーに接続します。`name` が必要で、同じ名前の設定が2件あればエラーです。

- **描画する項目**：静的アセット、サービス間のバインディング、D1、Workers KV、R2、Durable Objects、Queues の送信元・受信先・失敗用キューです。同じ名前のバケット・データベース・キューは共有と扱います。KV や名前を指定していないストレージは Worker とバインディング名の組で区別します。
- **線の意味**：バインディングは設定で宣言した参照先です。実際の呼び出しを観測した線ではありません。呼び先の Worker の設定が手元になくても、参照された Worker 名は図に載ります。
- **含めないもの**：`env` ごとの設定、`wrangler.toml`、Pages 用の設定、アプリのコード、R2 のイベント通知ルールは自動解析しません。`vars`、アカウント ID、リソースの UUID、ローカルのパスは図に出力しませんが、名前とバインディング名は含まれます。
- **補足ファイル**：外部の利用者、バケット通知、画面上の説明などは `-extra` に書けます。入力を省いて `-extra` だけを渡す場合は、登場する全要素を `nodes` に列挙します。

## 手書きの部分を残す

[小さな補足ファイル](examples/talk.yaml)と[発表用の例](examples/hackathon.yaml)を用意しています。実際に検出した情報と自分で足した情報を別ファイルに分けると、発表直前にポートを変えても説明用の要素を再利用できます。

1. **ID の確認**：`./koseizu examples/k8s` の出力から、つなぎたい図形の ID をコピーします。例は `k_demo_IngressRoute_edge` です。
2. **補足の作成**：`nodes` に `x_` で始まる ID と表示名、`links` に接続元と接続先を指定します。`rename` の表示名は図だけに反映し、元の YAML は変更しません。
3. **再生成**：同じ `-extra` を付けて再実行します。補足が存在しない ID を参照した場合は、黙って架空の箱を増やさずエラーにします。

次は `examples/k8s` に対する最小の補足例です。`groups` では `g_` で始まる ID を付け、`parent` で外側の枠を指定します。ノードは直接所属する枠に一度だけ書きます。

```yaml
nodes:
  x_browser: Browser
icons:
  x_browser: internet
rename:
  k_demo_Deployment_api: Go API
groups:
  g_cluster:
    title: k3s / demo
    nodes: [k_demo_IngressRoute_edge]
  g_app:
    title: Backend
    parent: g_cluster
    nodes: [k_demo_Service_api, k_demo_Deployment_api]
links:
  - {from: x_browser, to: k_demo_IngressRoute_edge, label: HTTPS}
```

- **アイコン**：SVG では `internet`、`cloud`、`gateway`、`service`、`server`、`database`、`cache`、`disk`、`network`、`browser`、`worker`、`queue`、`room` を指定できます。指定がなければ種類や名前から選びます。例えば `db` のアイコンはデータベースの候補を示すだけで、実際の中身や通信先を保証しません。
- **線**：補足の `links` には `arrow: forward`（既定の片方向）、`arrow: both`（双方向）、`arrow: none`（矢印なし）、`arrow: async`（非同期・破線）を指定できます。SVG でラベルの収まる余白がない場合は接続の `<title>` に残します。
- **配置**：個別の座標は不要です。SVG では起点から左→右に並べ、小さな Compose 構成（サービス、ネットワークが各 8 件以下）ではネットワークを下段に分けます。複雑な循環や多数の接続があると線が交差することがあります。

**FigJam 上の既存図を更新するプラグインではありません。** 貼り直すたびに新しい図として扱ってください。`-extra` に書いた名前や接続は再現できますが、ボードで動かした座標、色、付箋は読み戻しません。

## 図の読み方と制約

- **Compose**：点線の `depends_on` は[起動依存](https://docs.docker.com/compose/how-tos/startup-order/)、矢印のない実線は明示されたネットワークへの所属です。実際の通信を推測しません。ポートは「公開側 → コンテナ側」で、自動割当は `auto` と表記します。暗黙の既定ネットワークは補完しません。
- **Kubernetes**：実線の `selector` は、同じ namespace 内の Pod またはワークロードの Pod テンプレートが [Service の selector](https://kubernetes.io/docs/concepts/services-networking/service/) に一致したことを示します。ポートは `port → targetPort` です。Deployment、StatefulSet、DaemonSet、ReplicaSet、Job、CronJob、Pod を対象にします。
- **入口**：[Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/)、[Traefik IngressRoute](https://doc.traefik.io/traefik/reference/routing-configuration/kubernetes/crd/http/ingressroute/)、[HTTPRoute](https://gateway-api.sigs.k8s.io/reference/api-types/httproute/) の Service 参照と HTTPRoute の親 Gateway を表示します。パスは単純な形式だけ抜き出します。アクセス許可、実際の到達性、稼働状態は判定しません。
- **対象範囲**：一度にひとつの Compose プロジェクト・クラスタ環境を指定します。複数 YAML 文書と Kubernetes の `v1/List` が使えます。Helm や Kustomize のテンプレート、Compose の変数などは展開しません。必要なら [docker compose config](https://docs.docker.com/reference/cli/docker/compose/config/)、[kubectl kustomize](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_kustomize/) 等で展開後の YAML を渡します。
- **共有前の確認**：Secret や ConfigMap の内容、環境変数、イメージ名、ホスト設定は図に取り込みません。リソース名、ネットワーク名、namespace、パス、ポート、発表用の補足は図に含まれるので、外部に貼る前に標準出力を確認してください。

## テスト

`go test ./...` で実行します。各形式の出力、エディタに埋め込んだ SVG の一致、並び順の再現性、入れ子の枠、直交する線、設定エラー、保存したファイルの保護を確認します。コピーのテストは本物のクリップボードを使わず、代わりのプロセスに出力を渡して確認します。エディタのテストとビルドは [開発手順](editor/README.md#開発する) を参照してください。

## ライセンス

koseizu 独自のコードおよびサンプルは [MIT License](LICENSE) で公開しています。外部ライブラリ、フォント、ランタイムの条件と権利表示は [Third-party notices](THIRD_PARTY.md) を参照してください。
