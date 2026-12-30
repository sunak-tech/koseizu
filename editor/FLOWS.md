# koseizu Editor

## Open an existing diagram
- Start with the editable Cloudflare example. Use the filename menu for the other examples or a blank board. Open, drop or paste an individual koseizu SVG.
- Expect original marks, text, positions, line paths and viewBox. Reject malformed, active or unsupported files without losing the open diagram. Ask before replacing unsaved changes.

## Change the drawing
- Select, move and double-click a node. Move, rename and resize a frame. Move a line label. Change a name, glyph, colour or arrow. Try Shift-selection, marquee, arrow keys, undo and redo.
- Expect live connectors, attached frame contents and one history step per drag. A frame can be removed without deleting its contents.

## Add and connect
- Add a service, connector, text, note or frame from the tool palette. Drag between resources or click the two endpoints. Duplicate and delete a selection.
- Expect original icon style, editable text, no dangling edges. Escape cancels active tools.

## Navigate and save
- Pan, zoom around the cursor, fit and use touch gestures. Save SVG, open it again and continue moving linked resources. Export a PNG and inspect dimensions.
- Expect no editor chrome, complete bounds and no dependency on a network, cookies, browser storage or a running development server. Verify at mobile and desktop widths.

## Generate a new diagram from local manifests
- Choose マニフェストから生成 or drop one or more YAML/JSONC files. Alternatively paste a Compose example. Try cancelling before replacing a modified drawing.
- Compare the generated SVG with the native CLI for Compose, multi-file Kubernetes and Wrangler. Verify invalid input preserves the last drawing. Test both hosted static assets and the offline file with networking disabled.
