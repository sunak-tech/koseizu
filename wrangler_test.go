package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestWorkerFilesAndVersions(t *testing.T) {
	a := "examples/cloudflare/web/form/wrangler.jsonc"
	b := "examples/cloudflare/web/signup/wrangler.jsonc"
	for _, format := range []string{"flowchart", "architecture", "svg"} {
		got, diag := draw(t, "", "-format", format, "examples/cloudflare/web")
		reversed, _ := draw(t, "", "-format", format, b, a)
		if diag != "" || got != reversed {
			t.Fatal("unstable result", diag)
		}
		contains(t, got, "cf_worker_form", "cf_worker_signup", "cf_d1_entries", "cf_kv_signup_INFO", "Cloudflare", "ASSETS")
		if strings.Contains(got, "x_user") {
			t.Fatal("invented client")
		}
	}
	g := newGraph()
	if err := g.load("examples/cloudflare/web", nil); err != nil {
		t.Fatal(err)
	}
	if len(g.nodes) != 5 || len(g.edges) != 4 || !g.edges[edge{"cf_worker_form", "cf_worker_signup", "-->", "API"}] {
		t.Fatal(g)
	}
	if err := g.load(a, nil); err == nil {
		t.Fatal("accepted duplicate name")
	}
}

func TestWranglerNamesAndIsolation(t *testing.T) {
	src := `{
		"name":"media-api", /* contains // and " */
		"vars":{"DO_NOT_PRINT":"https://private.example/a//b/*txt*/\"secret\""},
		"account_id":"PRIVATE_ACCOUNT",
		"assets":{"directory":"/private/dist"},
		"kv_namespaces":[{"binding":"CFG","id":"PRIVATE_UUID"},],
		"r2_buckets":[{"bucket_name":"pictures","binding":"BUCKET"}],
		"durable_objects":{"bindings":[{"name":"ROOM","class_name":"Room","script_name":"chat"}]},
		"queues":{"producers":[{"binding":"EVENTS","queue":"events"}]},
		"env":{"staging":{"services":[{"binding":"DIFFERENT","service":"preview"}]}}, // selected environment only
	}`
	p := filepath.Join(t.TempDir(), "wrangler.jsonc")
	if err := os.WriteFile(p, []byte(src), 0600); err != nil {
		t.Fatal(err)
	}
	for _, f := range []string{"flowchart", "architecture", "svg"} {
		got, diag := draw(t, "", "-format", f, p)
		contains(t, got, "cf_worker_media_hapi", "cf_kv_media_hapi_CFG", "cf_r2_pictures", "cf_do_chat_Room", "cf_queue_events")
		contains(t, diag, "トップレベル")
		for _, s := range []string{"PRIVATE_", "private", "secret", "DO_NOT_PRINT", "DIFFERENT", "preview"} {
			if strings.Contains(got+diag, s) {
				t.Fatal("unexpected field", s)
			}
		}
	}
	var g = newGraph()
	if err := g.wrangler(strings.NewReader(src), "wrangler.json"); err == nil {
		t.Fatal("strict JSON should reject comments")
	}
	if err := g.wrangler(strings.NewReader(`{"name":"site","services":[{"binding":"API","service":"handler"}]}`), "wrangler.json"); err != nil {
		t.Fatal(err)
	}
	if err := g.wrangler(strings.NewReader(`{"name":"a" /* broken }`), "wrangler.jsonc"); err == nil {
		t.Fatal("unclosed comment")
	}
}

func TestNotificationIsExplicit(t *testing.T) {
	raw, _ := draw(t, "", "examples/cloudflare/photos")
	contains(t, raw, `cf_queue_events -.->|"配信"| cf_worker_indexer`, `cf_queue_events -.->|"再試行上限"| cf_queue_failed`)
	if strings.Contains(raw, "cf_r2_photos -.->") {
		t.Fatal("inferred an R2 notification")
	}
	extra, _ := draw(t, "", "-extra", "examples/cloudflare/photos.yaml", "examples/cloudflare/photos")
	contains(t, extra, `cf_r2_photos -.->|"作成通知"| cf_queue_events`)
}

func TestNewExamples(t *testing.T) {
	for _, c := range []struct {
		folder string
		n      int
		labels []string
	}{
		{"cloudflare/web", 6, []string{">ASSETS<", ">API<", ">DB<", ">INFO<"}},
		{"cloudflare/live", 6, []string{">WSS<", ">ROOMS<", ">SQLite<", ">進行と得点<"}},
		{"cloudflare/photos", 7, []string{">作成通知<", ">配信<", ">再試行上限<", ">写真の一覧<"}},
		{"selfhost", 8, []string{">/api :80<", ">PostgreSQL<", ">SQL<", ">HTTPS<"}},
	} {
		base := "examples/" + c.folder
		got, diag := draw(t, "", "-format", "svg", "-extra", base+".yaml", base)
		if diag != "" {
			t.Fatal(c.folder, diag)
		}
		checkVector(t, got)
		contains(t, got, c.labels...)
		count := strings.Count(got, `" transform="translate(`)
		if count != c.n {
			t.Fatalf("%s: %d nodes, want %d", c.folder, count, c.n)
		}
		if strings.Contains(got, "event.example.test") || strings.Contains(got, "event-tls") {
			t.Fatal("private host or secret name")
		}
	}
}

func TestStandaloneDiagram(t *testing.T) {
	path := filepath.Join(t.TempDir(), "diagram.yaml")
	data := "nodes: {x_ui: Web, x_q: Jobs}\nicons: {x_q: queue}\nlinks: [{from: x_ui, to: x_q, arrow: async}]\n"
	if err := os.WriteFile(path, []byte(data), 0600); err != nil {
		t.Fatal(err)
	}
	out, _ := draw(t, "", "-extra", path)
	contains(t, out, "x_ui -.-> x_q")
}
