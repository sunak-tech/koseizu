package main

import (
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func embedded(t *testing.T, html string) editorDocument {
	t.Helper()
	_, tail, ok := strings.Cut(html, editorScript)
	if !ok {
		t.Fatal("missing editor payload")
	}
	data, _, ok := strings.Cut(tail, "</script>")
	var doc editorDocument
	if !ok || strings.Contains(data, "<") || json.Unmarshal([]byte(data), &doc) != nil {
		t.Fatal("invalid or unescaped document")
	}
	return doc
}

func TestOfflineEditor(t *testing.T) {
	out, _ := draw(t, "", "-format", "html")
	if !strings.HasPrefix(out, "<!doctype html>") || !strings.Contains(out, editorScript+"null</script>") {
		t.Fatal("no standalone editor")
	}
	for _, marker := range []string{`<script src=`, `<link rel="stylesheet"`, `localStorage`, `sessionStorage`} {
		if strings.Contains(out, marker) {
			t.Fatal("external dependency or storage", marker)
		}
	}
	file := filepath.Join(t.TempDir(), "申込&管理.html")
	src := "services: {api: {ports: ['8000:80'], environment: {TOKEN: EXCLUDED_TEST_VALUE}}}"
	_, _ = draw(t, src, "-o", file, "-")
	b, err := os.ReadFile(file)
	if err != nil || strings.Contains(string(b), "EXCLUDED_TEST_VALUE") {
		t.Fatal("input leaked or missing file", err)
	}
	got := embedded(t, string(b))
	want, _ := draw(t, src, "-format", "svg", "-")
	if got.Name != "申込&管理.svg" || got.SVG != want {
		t.Fatal("HTML and standalone SVG differ")
	}
	for _, args := range [][]string{{"-format", "svg", "-o", file, "-"}, {"-md", "-o", file, "-"}, {"-copy", "-format", "html", "-"}, {"-format", "html", "-o", file + ".md", "-"}} {
		if run(args, strings.NewReader(src), io.Discard, io.Discard) == nil {
			t.Fatal("unsupported format combination", args)
		}
	}
}

func TestReopenLegacySVGAndEscapeText(t *testing.T) {
	file := "examples/rendered/cf-web.svg"
	svg, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	html, _ := draw(t, "", "-format", "html", file)
	if got := embedded(t, html); got.Name != "cf-web.svg" || got.SVG != string(svg) {
		t.Fatal("legacy drawing changed")
	}
	var b strings.Builder
	input := `</script><script>alert(1)</script>`
	if err := writeEditor("", input, input, &b); err != nil || embedded(t, b.String()).SVG != input || strings.Contains(b.String(), input) {
		t.Fatal("unsafe JSON embedding", err)
	}
}

func TestEditorRejectInvalidSVG(t *testing.T) {
	file := filepath.Join(t.TempDir(), "invalid.svg")
	data, err := os.ReadFile("examples/rendered/cf-web.svg")
	if err != nil {
		t.Fatal(err)
	}
	for _, added := range []string{`<script/>`, `<g onclick="alert(1)"/>`, `<image href="bad"/>`, `<svg/>`, `<g`} {
		if err := os.WriteFile(file, []byte(strings.Replace(string(data), "</svg>", added+"</svg>", 1)), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := readDiagramSVG(file); err == nil {
			t.Fatal("accepted unsupported SVG")
		}
	}
}
