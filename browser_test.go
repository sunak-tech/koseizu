package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBrowserMatchesCLI(t *testing.T) {
	for _, test := range []struct {
		name  string
		paths []string
	}{
		{"compose", []string{"examples/compose.yaml"}},
		{"k8s", []string{"examples/k8s/edge.yaml", "examples/k8s/api.yaml"}},
		{"hackathon", []string{"-extra", "examples/hackathon.yaml", "examples/k8s/api.yaml", "examples/k8s/edge.yaml"}},
		{"wrangler", []string{"-extra", "examples/cloudflare/web.yaml", "examples/cloudflare/web/form/wrangler.jsonc", "examples/cloudflare/web/signup/wrangler.jsonc"}},
		{"selfhost", []string{"-extra", "examples/selfhost.yaml", "examples/selfhost/resources.yaml"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			var inputs []browserFile
			for _, path := range test.paths {
				if path == "-extra" {
					continue
				}
				src, err := os.ReadFile(path)
				if err != nil {
					t.Fatal(err)
				}
				inputs = append(inputs, browserFile{filepath.Base(path), string(src)})
			}
			result, err := generateInBrowser(inputs)
			if err != nil {
				t.Fatal(err)
			}
			want, _ := draw(t, "", append([]string{"-format", "svg"}, test.paths...)...)
			if result.SVG != want {
				t.Fatal("browser and CLI produced different SVGs")
			}
			checkVector(t, result.SVG)
		})
	}
}

func TestBrowserInputSafety(t *testing.T) {
	sample := []browserFile{{"PRIVATE_FILE.yaml", "services: {api: {environment: {TOKEN: EXCLUDED_TEST_VALUE}, depends_on: [db]}}"}}
	result, err := generateInBrowser(sample)
	if err != nil || len(result.Warnings) != 1 {
		t.Fatal(result.Warnings, err)
	}
	if strings.Contains(result.SVG, "PRIVATE_FILE") || strings.Contains(result.SVG+strings.Join(result.Warnings, ","), "EXCLUDED_TEST_VALUE") {
		t.Fatal("source text or filename leaked")
	}
	for _, files := range [][]browserFile{
		nil, make([]browserFile, 65),
		{{"a.txt", "not supported"}},
		{{"a.yaml", "kind: [EXCLUDED_TEST_VALUE"}},
		{{"a.yml", "kind: Secret\napiVersion: v1\nstringData: {v: EXCLUDED_TEST_VALUE}"}},
		{{"a.jsonc", "{ /* EXCLUDED_TEST_VALUE"}},
		{{"a.yaml", "nodes: {x_a: A}"}, {"b.yaml", "nodes: {x_b: B}"}},
		{{"large.yaml", strings.Repeat("x", (4<<20)+1)}},
	} {
		r, e := generateInBrowser(files)
		if e == nil || r.SVG != "" || strings.Contains(e.Error(), "EXCLUDED_TEST_VALUE") {
			t.Fatal("invalid input accepted or echoed", e)
		}
	}
}
