# koseizu

[日本語](README.md) | English

Turn Docker Compose, Kubernetes, and Cloudflare Wrangler files into editable SVG architecture diagrams. Drop your files into the [standalone editor](editor/index.html) or generate diagrams with the Go CLI. Both run locally and use the same renderer. You don't need an AI service, an API key, a Docker daemon, or access to a live cluster.

![A browser connects through Cloudflare Pages and Tunnel to a k3s cluster. A Go API connects to Redis, PostgreSQL, and object storage.](examples/rendered/hackathon.svg)

The [Kubernetes manifests](examples/k8s) define the Traefik IngressRoute, Service, Deployment, and their connections. The [supplemental YAML](examples/hackathon.yaml) adds the browser, Cloudflare services, data stores, and their links. This lets you show the full architecture without implying that Kubernetes discovered those external systems.

[Compare four example architectures](examples/README.en.md) · [Editor controls and shortcuts](editor/README.en.md) · [License](LICENSE)

## Try it in your browser

1. Download [`editor/index.html`](editor/index.html) and open the saved file in your browser. No build or local server is required.
2. Drop a manifest onto the canvas. To try the built-in example instead, select **マニフェストから生成** (Generate from manifests), then **Composeの例を入力** (Load Compose example), then **図を生成** (Generate diagram).
3. Drag a service to move it. Its connectors follow it. Double-click a service or line to edit its label.
4. Choose **SVGを保存** (Save SVG) to download an editable copy. There is no autosave.

The interface is currently in Japanese. You can bypass the menus by dropping files onto the canvas or pasting configuration text. Select related Kubernetes files together so the renderer can match Services to workloads across files. For a Cloudflare example, select the [form Worker](examples/cloudflare/web/form/wrangler.jsonc), [signup Worker](examples/cloudflare/web/signup/wrangler.jsonc), and [supplement](examples/cloudflare/web.yaml) together.

The browser runs the Go renderer as WebAssembly in a Web Worker. It does not upload your manifests, and the downloaded editor works offline. Browser generation accepts up to 64 files totaling 4 MiB, 160 nodes, 320 connections, and 64 group frames. Use the CLI for larger inputs.

## Use the CLI

Run these commands from the repository root. Building the CLI requires Go 1.23 or later and may download the YAML dependency on the first build. The repository includes the prebuilt editor, so you don't need Node.js or npm to build the CLI.

```sh
go build -trimpath -o koseizu .
```

Generate a diagram from the sample Compose file:

```sh
./koseizu -o compose.svg examples/compose.yaml
```

![The web service depends on the API, which depends on the database. The API belongs to both the front and back networks.](examples/rendered/compose.svg)

To open the diagram directly in the editor, use an `.html` output path. This example combines Kubernetes manifests with annotations to reproduce the diagram at the top of this page.

```sh
./koseizu -o demo.html -extra examples/hackathon.yaml examples/k8s
```

Open `demo.html` in a browser. On Linux, you can use `xdg-open demo.html`. The HTML contains both the diagram and the editor. Saving your work downloads an SVG rather than overwriting the HTML or the source manifests.

## Keep editing an SVG

Drop a single koseizu SVG onto the canvas or select **SVGを開く** (Open SVG). To bundle an existing diagram and the editor into one portable file, run:

```sh
./koseizu -o board.html examples/rendered/cf-web.svg
```

- **Connect services:** Select an icon, then drag from a dot on either side to another icon. Double-click a line to edit its label, or drag the label to move it.
- **Move groups:** Shift-click several items, drag a selection rectangle on empty space, or drag a dashed frame to move its contents. Drag a corner to resize a frame.
- **Save your work:** Use SVG to keep editing, or export a PNG for slides. The editor does not write changes back to the manifest or merge manual edits when you regenerate the diagram.

The SVG importer accepts individual diagrams produced by koseizu. It does not import arbitrary SVGs, the composite `variants.svg` overview, or Mermaid source. See the [editor guide](editor/README.en.md) for controls, limits, and build instructions.

## Choose an output format

| Goal | Command |
| --- | --- |
| Open a generated diagram in a standalone HTML editor | `./koseizu -o demo.html -extra examples/hackathon.yaml examples/k8s` |
| Export just the editor with its built-in examples | `./koseizu -o editor.html` |
| Generate an SVG for a presentation | `./koseizu -o demo.svg -extra examples/hackathon.yaml examples/k8s` |
| Print SVG source to stdout | `./koseizu -format svg examples/k8s` |
| Copy a Mermaid flowchart for FigJam on Wayland | `./koseizu -copy -extra examples/hackathon.yaml examples/k8s` |
| Save a Mermaid architecture diagram | `./koseizu -format architecture -o demo.mmd -extra examples/hackathon.yaml examples/k8s` |
| Print a fenced Mermaid block for a README | `./koseizu -md examples/k8s` |

- **SVG** preserves the icons and coordinates computed by Go. Each resource and its labels share an SVG `<g>`. Arrowheads are paths because [Figma Design omits SVG markers and patterns on import](https://help.figma.com/hc/en-us/articles/360040030374-Copy-assets-between-design-tools). The lines will not become native FigJam connectors.
- **Mermaid flowchart** is the default when you omit the format and output path. [Paste the Mermaid text into FigJam](https://help.figma.com/hc/en-us/articles/1500004414542-Create-diagrams-and-flows-with-connectors-in-FigJam) if you want native shapes and connectors. The icons and layout will differ from the SVG. [View sample output](examples/rendered/hackathon.mmd).
- **Mermaid architecture** uses [`architecture-beta`](https://mermaid.js.org/syntax/architecture) and built-in icons. Comments preserve connection labels and startup dependencies. Output that uses `align column` needs Mermaid 11.16 or later. The Mermaid renderer controls the final layout. [View sample output](examples/rendered/hackathon.architecture.mmd).

The CLI infers the output type from `.html`, `.svg`, `.mmd`, or `.md`. **An existing file at the output path will be replaced.** Don't point `-o` at a README or an SVG you edited by hand. Use `-copy` with `wl-copy` on Wayland, not together with `-o`.

## Supply inputs

Put flags before input paths. The CLI writes the diagram to stdout unless you specify an output file or the clipboard. Warnings go to stderr.

| Input | Command |
| --- | --- |
| A Compose project | `./koseizu examples/compose.yaml` |
| A directory of Kubernetes manifests | `./koseizu examples/k8s` |
| Selected manifests | `./koseizu examples/k8s/edge.yaml examples/k8s/api.yaml` |
| Wrangler files without annotations | `./koseizu -o workers.svg examples/cloudflare/web` |
| Wrangler files with a user, labels, and groups | `./koseizu -o web.svg -extra examples/cloudflare/web.yaml examples/cloudflare/web` |
| A standalone diagram defined entirely in supplemental YAML | `./koseizu -extra diagram.yaml` |
| A resolved Compose project on stdin | `docker compose config \| ./koseizu -` |
| Rendered Kustomize resources on stdin | `kubectl kustomize ./overlays/dev \| ./koseizu -` |

When given a directory, the CLI recursively reads `.yaml`, `.yml`, `wrangler.json`, and `wrangler.jsonc` files. It skips hidden files and directories, symbolic links, `vendor`, and `node_modules`. Pass a supplemental file explicitly with `-extra`.

## Read the diagram

The diagram shows declared relationships. It does not monitor traffic, check permissions, or prove that a service is running or reachable.

- **Docker Compose:** A dashed `depends_on` arrow means [startup dependency](https://docs.docker.com/compose/how-tos/startup-order/). A solid line without an arrowhead means explicit network membership. Ports use `published → container`, with `auto` for dynamic allocation. The implicit default network is not drawn.
- **Kubernetes:** A solid `selector` line means a Pod or workload's Pod template matches a [Service selector](https://kubernetes.io/docs/concepts/services-networking/service/) in the same namespace. Ports use `port → targetPort`. Supported targets are Pods, Deployments, StatefulSets, DaemonSets, ReplicaSets, Jobs, and CronJobs.
- **Ingress and routing:** The diagram shows Service references from [Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/), [Traefik IngressRoute](https://doc.traefik.io/traefik/reference/routing-configuration/kubernetes/crd/http/ingressroute/), and [HTTPRoute](https://gateway-api.sigs.k8s.io/reference/api-types/httproute/), plus parent Gateways for HTTPRoute. Only simple paths are extracted.

Use one Compose project or cluster environment per run. Multi-document YAML and Kubernetes `v1/List` are supported. Render Helm charts, Kustomize overlays, and Compose variables before passing them in. For example, use [`docker compose config`](https://docs.docker.com/reference/cli/docker/compose/config/) or [`kubectl kustomize`](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_kustomize/).

### Cloudflare Workers

The CLI recognizes [Wrangler configurations](https://developers.cloudflare.com/workers/wrangler/configuration/) named `wrangler.json` or `wrangler.jsonc`. Use one account and environment per run. Each Worker needs a unique `name`, which koseizu uses to connect references across files.

- **Included:** Static assets, service bindings, D1, Workers KV, R2, Durable Objects, queue producers and consumers, and dead-letter queues. Named databases, buckets, and queues with the same name and type share a node. KV namespaces and unnamed storage resources are keyed by Worker and binding.
- **References:** A service binding can draw a target Worker even when its configuration is missing. It documents the binding, not an observed request.
- **Not parsed:** Per-environment `env` overrides, `wrangler.toml`, Pages configurations, application code, and R2 notification rules. Use a supplement to add external users or event paths that the configuration does not describe.

## Add context without changing manifests

Put presentation labels, external systems, and extra connections in a separate YAML file. Regenerate with the same `-extra` file to keep those annotations when the manifests change. See [a small example](examples/talk.yaml) and [the complete hackathon example](examples/hackathon.yaml).

1. Run `./koseizu examples/k8s` and copy the resource IDs from the output.
2. Save the following example as `extra.yaml`. New nodes use IDs beginning with `x_` and groups use `g_`. Use `parent` to nest groups. List a node only in its immediate group.
3. Run `./koseizu -o annotated.svg -extra extra.yaml examples/k8s`. If the supplement refers to an unknown node, koseizu reports an error instead of inventing one.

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

- **Icons:** Choose `internet`, `cloud`, `gateway`, `service`, `server`, `database`, `cache`, `disk`, `network`, `browser`, `worker`, `queue`, or `room`. Otherwise koseizu picks an icon based on the resource type or name. A database icon for `db` is a visual hint, not a verified database connection.
- **Arrows:** Set `arrow` to `forward` (default), `both`, `none`, or `async` (dashed). A label that does not fit on the canvas stays in the connection's SVG `<title>`.
- **Layout:** The renderer places resources from left to right. Small Compose diagrams with up to eight services and eight networks put networks in a separate row. Cycles and dense graphs can still produce crossings.

To draw a diagram without any manifests, declare all nodes in `nodes` and pass only `-extra`. The supplement is not a FigJam synchronization mechanism. Pasting again creates a new diagram and does not restore positions, colors, or notes from a FigJam board.

## Before sharing

koseizu omits Secret and ConfigMap contents, environment variables, image names, host settings, Wrangler `vars`, account IDs, resource UUIDs, and local asset paths. **Review the output before sharing it.** Resource names, namespaces, network and binding names, routes, ports, annotations, and any notes you add can still identify your infrastructure.

## Tests and license

Run `go test ./...` to check output formats, layout, validation, and the embedded editor. Clipboard tests use a stand-in for `wl-copy` rather than your system clipboard. The [editor development guide](editor/README.en.md#development) covers the browser tests and build.

The original code and examples are available under the [MIT License](LICENSE). Third-party libraries, fonts, and runtimes retain their [respective licenses](THIRD_PARTY.md).
