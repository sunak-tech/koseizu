package main

import (
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"

	"go.yaml.in/yaml/v3"
)

// Browser imports are one-shot. Only the resulting SVG and notices cross
// back from the Web Worker. Never include source bytes in a diagnostic.
type browserFile struct {
	Name string `json:"name"`
	Text string `json:"text"`
}

type browserResult struct {
	SVG      string   `json:"svg"`
	Warnings []string `json:"warnings,omitempty"`
}

// Only treat documents whose root keys all belong to the supplement
// schema as annotations. In particular, not an arbitrary resource's spec.
func looksLikeSupplement(source string) bool {
	var root yaml.Node
	if yaml.NewDecoder(strings.NewReader(source)).Decode(&root) != nil || len(root.Content) != 1 {
		return false
	}
	m := root.Content[0]
	if m.Kind != yaml.MappingNode || len(m.Content) == 0 {
		return false
	}
	for i := 0; i < len(m.Content); i += 2 {
		switch m.Content[i].Value {
		case "nodes", "links", "rename", "groups", "icons":
		default:
			return false
		}
	}
	return true
}

func generateInBrowser(files []browserFile) (browserResult, error) {
	var empty browserResult
	if len(files) == 0 || len(files) > 64 {
		return empty, errors.New("ファイルを1〜64個選択してください")
	}
	const limit = 4 << 20
	total := 0
	g := newGraph()
	var extra string
	complex := errors.New("ブラウザ版では図形160個、接続320本、グループ枠64個までです。大きな図は CLI で生成してください")
	for i, f := range files {
		total += len(f.Text)
		if total > limit {
			return empty, errors.New("ファイルの合計は4 MiB以内にしてください")
		}
		title := fmt.Sprintf("ファイル%d", i+1)
		name := strings.ToLower(f.Name)
		content := strings.NewReader(f.Text)
		var err error
		switch {
		case strings.HasSuffix(name, ".jsonc"):
			err = g.wrangler(content, title+".jsonc")
		case strings.HasSuffix(name, ".json"):
			err = g.wrangler(content, title+".json")
		case strings.HasSuffix(name, ".yml"), strings.HasSuffix(name, ".yaml"):
			if looksLikeSupplement(f.Text) {
				if extra != "" {
					return empty, errors.New("補足 YAML は1ファイルだけ指定してください")
				}
				extra = f.Text
				continue
			}
			err = g.read(content, title)
		default:
			return empty, errors.New("Compose・Kubernetes の YAML または Wrangler の JSON / JSONC を指定してください")
		}
		if err != nil {
			return empty, err
		}
		if len(g.nodes) > 160 || len(g.edges) > 320 {
			return empty, complex
		}
	}
	g.resolve()
	if extra != "" {
		if err := g.readSupplement(strings.NewReader(extra)); err != nil {
			return empty, err
		}
	}
	if len(g.nodes) == 0 {
		return empty, errors.New("図にできるリソースがありません。Compose・Kubernetes の YAML または Wrangler の JSON / JSONC を確認してください")
	}
	if len(g.nodes) > 160 || len(g.edges) > 320 || len(g.groups) > 64 {
		return empty, complex
	}
	for id, n := range g.nodes {
		if len(id) > 510 || len(n.name) > 512 || len(n.ports) > 1024 {
			return empty, errors.New("名前またはポート一覧が長すぎます。入力を短くしてください")
		}
	}
	d, err := g.diagram()
	if err != nil {
		return empty, err
	}
	if len(d.titles) > 64 {
		return empty, complex
	}
	return browserResult{SVG: d.svg(), Warnings: slices.Sorted(maps.Keys(g.warnings))}, nil
}
