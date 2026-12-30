# Architecture examples: Cloudflare and self-hosted k3s

[日本語](README.md) | English · [Back to koseizu](../README.en.md)

These four diagrams show three features of a fictional event app: registration, a live quiz, and photo uploads. The first three designs use Cloudflare for all processing and storage outside the browser. The fourth moves the registration flow to a self-hosted k3s cluster for comparison.

![Four diagrams comparing registration, a live quiz, photo uploads, and registration on k3s](rendered/variants.svg)

Run the commands from the repository root after [building the CLI](../README.en.md#use-the-cli). The inputs contain just enough information to reproduce the diagrams. They are not deployment packages and do not include application code, real account IDs, or credentials.

To use the [browser editor](../editor/README.en.md), drop the input files for one example together, including its supplemental YAML. To edit an existing diagram, open its individual SVG rather than the combined overview. The supplemental files give many nodes Japanese display names. Edit the `rename` entries to use your own labels.

## Registration: separate the form from signup

![The form Worker serves static files and calls a signup Worker connected to D1 and Workers KV](rendered/cf-web.svg)

The `form` Worker serves the registration page from [Static Assets](https://developers.cloudflare.com/workers/static-assets/binding/) and forwards submissions to `signup` through a [service binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/). The page displays event information from [Workers KV](https://developers.cloudflare.com/kv/concepts/how-kv-works/). Because KV updates may not be visible everywhere immediately, the example uses the [D1](https://developers.cloudflare.com/d1/worker-api/) registration records to decide whether to accept a signup.

- **From configuration:** The [form Worker](cloudflare/web/form/wrangler.jsonc) declares `ASSETS` and `API`. The [signup Worker](cloudflare/web/signup/wrangler.jsonc) declares `DB` and `INFO`.
- **From the [supplement](cloudflare/web.yaml):** The applicant, the HTTPS connection, display names, and grouping frames.
- **Other formats:** [Mermaid flowchart for FigJam](rendered/cf-web.mmd) · [Mermaid architecture](rendered/cf-web.architecture.mmd).

```sh
./koseizu -o web.svg -extra examples/cloudflare/web.yaml examples/cloudflare/web
```

## Live quiz: keep scores per room

![The host and players connect over WSS to a Worker that routes requests to a room's Durable Object and SQLite storage](rendered/cf-live.svg)

The host and players join the same room. The Worker uses the room ID to forward the upgrade request to the corresponding Durable Object, which [accepts the WebSocket connection](https://developers.cloudflare.com/durable-objects/examples/websocket-hibernation-server/). The [SQLite storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) shown in the room holds progress and scores for that object, not a separate database shared by all rooms.

- **From configuration:** The [live quiz Worker](cloudflare/live/wrangler.jsonc) declares `ASSETS` and `ROOMS`.
- **From the [supplement](cloudflare/live.yaml):** The host, players, WSS links, and per-room SQLite storage. The application chooses the room and decides what to write.
- **Other formats:** [Mermaid flowchart for FigJam](rendered/cf-live.mmd) · [Mermaid architecture](rendered/cf-live.architecture.mmd).

```sh
./koseizu -o live.svg -extra examples/cloudflare/live.yaml examples/cloudflare/live
```

## Photo uploads: update the gallery asynchronously

![The upload Worker stores photos in R2. An event queue feeds an indexing Worker that updates D1, with a dead-letter queue for failed messages.](rendered/cf-photos.svg)

The upload Worker responds after it [writes the photo to R2](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/). A separate Worker updates the gallery later. The queue carries an [object creation notification](https://developers.cloudflare.com/r2/buckets/event-notifications/) with the object key and size, not the image itself.

[Cloudflare Queues may deliver a message more than once](https://developers.cloudflare.com/queues/reference/delivery-guarantees/), so the example uses a unique object key to update the same gallery record on retries. Messages that exhaust the retry limit go to a [dead-letter queue](https://developers.cloudflare.com/queues/configuration/dead-letter-queues/).

- **From configuration:** The [upload Worker](cloudflare/photos/upload/wrangler.jsonc) references R2. The [indexing Worker](cloudflare/photos/indexer/wrangler.jsonc) declares the consumer, dead-letter queue, and D1 binding.
- **From the [supplement](cloudflare/photos.yaml):** The uploader and the event connection from R2 to Queues. The bucket notification rule must be configured separately. Dashed arrows show the asynchronous path.
- **Other formats:** [Mermaid flowchart for FigJam](rendered/cf-photos.mmd) · [Mermaid architecture](rendered/cf-photos.architecture.mmd).

```sh
./koseizu -o photos.svg -extra examples/cloudflare/photos.yaml examples/cloudflare/photos
```

## Self-hosted k3s: run the same registration flow

![Traefik routes requests to a web Deployment and a Go API. The API connects to PostgreSQL through a Service.](rendered/k3s-signup.svg)

This design uses [Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/) to route `/` to the web frontend and `/api` to the Go API. PostgreSQL holds the registration records. A `selector` line indicates a [Service selector](https://kubernetes.io/docs/concepts/services-networking/service/) match, not observed traffic or a health check.

- **From configuration:** The [Kubernetes resources](selfhost/resources.yaml) define the Ingress routes, ports, and how the three Services match their workloads.
- **From the [supplement](selfhost.yaml):** The applicant, the SQL connection from the API to the database Service, display names, and groups. The example omits database persistence and backups.
- **Other formats:** [Mermaid flowchart for FigJam](rendered/k3s-signup.mmd) · [Mermaid architecture](rendered/k3s-signup.architecture.mmd).

```sh
./koseizu -o k3s.svg -extra examples/selfhost.yaml examples/selfhost
```
