# koseizu Editor

[日本語](README.md) | English · [Back to koseizu](../README.en.md)

Download [`index.html`](index.html) and open it in a browser. This single file includes the editor and the WebAssembly renderer. It works offline without a local server, Node.js, or an API key. The first diagram is a Cloudflare example. Click the filename at the top left to switch between eight examples or start a blank diagram.

## Create or open a diagram

- **From files:** Drop Compose or Kubernetes YAML files, or Wrangler JSON or JSONC files, onto the canvas. Drop related files together to generate a single diagram. You can include one [supplemental YAML file](../README.en.md#add-context-without-changing-manifests) with `nodes`, `groups`, `rename`, `links`, or `icons`.
- **From text:** Choose **マニフェストから生成** (Generate from manifests), paste the configuration into **コードを貼り付け** (Paste code), and select **図を生成** (Generate diagram). Choose **Composeの例を入力** (Load Compose example) if you want sample input.
- **From an existing SVG:** Drop a koseizu SVG onto the canvas, paste its SVG source, or use **SVGを開く** (Open SVG). If you have unsaved changes, the editor asks before replacing your current drawing.

## Edit and save

1. Drag an icon to move a service. Its connections follow it and keep their right-angle bends. Double-click a service, frame title, or line to edit the text. Select **完了** (Done) to apply the change.
2. To connect two services, drag from a dot on the left or right of the selected icon to the other icon. Alternatively, choose **接続線** (Connector) and click the two endpoints in order.
3. Select a line to change the arrow style or reverse its direction. Drag a label or a handle on an interior segment to reposition it.
4. Drag a dashed frame to move the enclosed items. Resize it from the corners. Deleting a frame leaves its contents in place.
5. Choose **SVGを保存** (Save SVG) to download a file you can reopen. For a slide or document, open the menu beside Save, select **PNG画像に書き出す** (Export PNG), then choose **PNGを保存** (Save PNG).

**There is no autosave.** Save an SVG before closing the tab. A PNG is a flat image, not an editable backup. The editor does not overwrite the original manifest or apply manual edits to the next diagram you generate.

## Keyboard and touch controls

| Action | Shortcut |
| --- | --- |
| Select or pan | `V` to select, `H` to pan, or hold Space and drag |
| Select multiple items | Shift-click items or drag over empty space |
| Add a service, connector, or frame | `N`, `C`, or `F` |
| Add text or a sticky note | `T` or `S` |
| Insert a line break in a note | Shift + Enter |
| Move a selection | Arrow keys, or Shift + arrow keys for 10 units |
| Disable snapping while dragging | Hold Alt |
| Duplicate or delete | Ctrl + D or Delete |
| Undo or redo | Ctrl + Z or Ctrl + Shift + Z |
| Fit the diagram or display at 100% | `0` or `1` |
| Open or save | Ctrl + O or Ctrl + S |
| Show the controls or cancel an action | `?` or Esc |

On macOS, use Command in place of Ctrl. On a touch screen, pinch to zoom, drag empty space to pan, and double-tap an item to edit it.

## File handling and limits

The editor validates the SVG as XML and displays its original elements without converting to Mermaid or recalculating the layout. Selection outlines and handles live in a separate layer. If you make no edits, the editor saves the original SVG text.

- **Editable SVG:** Edited diagrams use standard paths, shapes, and text. The `data-edge` attribute associates each label with its connection. For older files, the editor uses the connection's `<title>` and the positions of the line and label. Frame membership follows the items' positions when you start dragging.
- **Privacy:** The browser processes manifests locally. The saved SVG contains the diagram, not the input files, undo history, zoom, or selection. The editor does not persist diagrams in browser storage or send them to an external service. Review resource names, paths, ports, and notes before sharing.
- **Generation:** Up to 64 files totaling 4 MiB, 160 nodes, 320 connections, and 64 group frames. A job stops after 20 seconds. Use the [CLI](../README.en.md#use-the-cli) for larger inputs.
- **SVG import:** One koseizu diagram per file, up to 4 MiB, 1,100 shapes and frames combined, 2,100 connections, and 24,000 XML elements. The composite `variants.svg`, arbitrary third-party SVGs, images, scripts, and external references are not supported.
- **PNG export:** The default scale is 2×. The editor reduces it if the longest side would exceed 8,192 pixels or the image would exceed 24 million pixels. Text widths can vary slightly with the fonts installed on your device.

## Development

Rebuilding the editor requires Go 1.23 or later, Node.js 22.12 or later, and npm. Run the following from the repository root:

```sh
npm --prefix editor ci --ignore-scripts && npm --prefix editor test && npm --prefix editor run build
```

The CLI embeds the standalone HTML. After changing the renderer or editor, rebuild the HTML first, then rebuild the CLI with `go build -trimpath -o koseizu .`. Commit the updated `editor/index.html` alongside the source changes.

| Path or command | Purpose |
| --- | --- |
| `editor/index.html` | Standalone offline editor with WebAssembly embedded. |
| `editor/dist/public/` | Static hosting build. Keep `index.html` and `koseizu-worker.js` together. The page loads the generator on demand. |
| `npm --prefix editor run dev` | Start the development server. |
| `npm --prefix editor run wasm` | Compile the Go renderer and pair it with the same Go SDK's `wasm_exec.js`. Each conversion runs in a fresh Web Worker. |
| `npm --prefix editor run sync` | Refresh the icons from `svg.go` and the eight sample SVGs from `examples/rendered/`. Do not substitute private diagrams. |

For a public site, serve the static hosting build, not a CLI-generated HTML file containing a private diagram. The hosted build loads its engine separately, while the standalone version includes the same code in the HTML.

### Source and tests

- [`svg.ts`](client/src/svg.ts) validates SVG input and reads legacy files. [`drawing.ts`](client/src/drawing.ts) edits the SVG elements, and [`geometry.ts`](client/src/geometry.ts) routes connectors and places labels.
- [`studio.ts`](client/src/studio.ts) manages interactions and history. [`Board.tsx`](client/src/Board.tsx) separates the drawing from the selection layer. [`generator.ts`](client/src/generator.ts) runs the WebAssembly worker.
- [Diagram tests](test/diagram.test.ts) cover all eight examples, connector endpoints, reopening edited diagrams, notes, colors, duplication, deletion, and invalid input. [Generator tests](test/generator.test.ts) compare the compiled WebAssembly output with the CLI. See [FLOWS.md](FLOWS.md) for manual browser checks.

The bundle includes Geist and a subset of Noto Sans CJK JP for the Japanese interface. See the [third-party notices](../THIRD_PARTY.md) for licenses and attribution.
