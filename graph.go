package main

import (
	"errors"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strings"
)

// Only these fields can reach the renderer. Never pass arbitrary YAML to it.
type node struct {
	namespace, kind, name, ports, icon string
	labels, selector                   map[string]string
}

type edge struct{ from, to, arrow, label string }

type graph struct {
	nodes      map[string]node
	edges      map[edge]bool
	warnings   map[string]bool
	hasCompose bool
	groups     map[string]section
	workers    map[string]bool
}

func newGraph() *graph {
	return &graph{nodes: make(map[string]node), edges: make(map[edge]bool), warnings: make(map[string]bool)}
}

var validName = regexp.MustCompile(`^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$`)
var escapeID = strings.NewReplacer("_", "_u", "-", "_h", ".", "_d")

// Stable across file order, selector edits and same-name resources of other kinds.
func kubeID(ns, kind, name string) string {
	return "k_" + escapeID.Replace(ns) + "_" + kind + "_" + escapeID.Replace(name)
}

func (g *graph) add(id string, n node) error {
	if _, exists := g.nodes[id]; exists {
		return fmt.Errorf("同じリソースが複数あります: %s", id)
	}
	g.nodes[id] = n
	return nil
}

func (g *graph) link(from, to, arrow, label string) {
	g.edges[edge{from, to, arrow, label}] = true
}

func (g *graph) warn(format string, args ...any) {
	g.warnings[fmt.Sprintf(format, args...)] = true
}

func matches(selector, labels map[string]string) bool {
	if len(selector) == 0 {
		return false
	}
	for k, v := range selector {
		if got, ok := labels[k]; !ok || got != v {
			return false
		}
	}
	return true
}

// Resolve only after every document has been read. A selector is not live traffic.
func (g *graph) resolve() {
	for id, svc := range g.nodes {
		if svc.kind != "Service" || len(svc.selector) == 0 {
			continue
		}
		found := false
		for target, workload := range g.nodes {
			if svc.namespace == workload.namespace && matches(svc.selector, workload.labels) {
				g.link(id, target, "-->", "selector")
				found = true
			}
		}
		if !found {
			g.warn("%s: 入力内に selector が一致する対象がありません", id)
		}
	}
	for e := range g.edges {
		_, fromOK := g.nodes[e.from]
		_, toOK := g.nodes[e.to]
		if !fromOK || !toOK {
			g.warn("参照先を確認できないため省略: %s → %s", e.from, e.to)
			delete(g.edges, e)
		}
	}
}

// Optional, explicit annotations live separately from the generated diagram.
type supplement struct {
	Nodes  map[string]string
	Rename map[string]string
	Links  []struct{ From, To, Label, Arrow string }
	Icons  map[string]string
	Groups map[string]section
}

type section struct {
	Title, Parent string
	Nodes         []string
}

var noteID = regexp.MustCompile(`^x_[a-zA-Z0-9_]+$`)
var noteText = regexp.MustCompile(`^[\p{L}\p{M}\p{N} ._:/,()+→・·（）-]{1,100}$`)

func (g *graph) annotate(s supplement) error {
	for id, title := range s.Nodes {
		if !noteID.MatchString(id) || !noteText.MatchString(title) || strings.TrimSpace(title) == "" {
			return errors.New("追加ノードには x_ から始まる英数字のIDと短い表示名が必要です")
		}
		if err := g.add(id, node{kind: "Note", name: title}); err != nil {
			return err
		}
	}
	for id, title := range s.Rename {
		n, ok := g.nodes[id]
		if !ok || !noteText.MatchString(title) || strings.TrimSpace(title) == "" {
			return errors.New("rename の対象IDまたは表示名を確認してください")
		}
		n.name = title
		g.nodes[id] = n
	}
	for id, icon := range s.Icons {
		n, ok := g.nodes[id]
		if !ok || !slices.Contains(iconNames, icon) {
			return fmt.Errorf("icons の対象IDまたは種類が不正です。種類: %s", strings.Join(iconNames, ", "))
		}
		n.icon = icon
		g.nodes[id] = n
	}
	g.groups = s.Groups
	for _, l := range s.Links {
		_, a := g.nodes[l.From]
		_, b := g.nodes[l.To]
		if !a || !b || (l.Label != "" && !noteText.MatchString(l.Label)) {
			return errors.New("links の両端のIDまたはラベルを確認してください")
		}
		arrow := map[string]string{"": "-->", "forward": "-->", "both": "<-->", "none": "---", "async": "-.->"}[l.Arrow]
		if arrow == "" {
			return errors.New("arrow は forward / both / none / async から選んでください")
		}
		g.link(l.From, l.To, arrow, l.Label)
	}
	return nil
}

func (n node) shape() string {
	title := n.name
	if n.kind != "Compose" && n.kind != "Note" {
		title += " · " + n.kind
	}
	if n.ports != "" {
		title += " · " + n.ports
	}
	switch n.symbol() {
	case "database", "disk", "cache":
		return `[("` + title + `")]`
	case "gateway", "network", "cloud":
		return `("` + title + `")`
	case "service", "internet":
		return `(["` + title + `"])`
	default:
		return `["` + title + `"]`
	}
}

func (d *diagram) mermaid() string {
	var b strings.Builder
	b.WriteString("flowchart LR\n")
	var write func(string, string)
	write = func(parent, indent string) {
		for _, id := range d.children[parent] {
			if title, ok := d.titles[id]; ok {
				fmt.Fprintf(&b, "%ssubgraph %s [\"%s\"]\n", indent, id, title)
				write(id, indent+"  ")
				fmt.Fprintln(&b, indent+"end")
			} else {
				fmt.Fprintf(&b, "%s%s%s\n", indent, id, d.nodes[id].shape())
			}
		}
	}
	write("", "  ")
	for _, e := range d.lines {
		label := ""
		if e.label != "" {
			label = `|"` + e.label + `"|`
		}
		fmt.Fprintf(&b, "  %s %s%s %s\n", e.from, e.arrow, label, e.to)
	}
	if len(d.groups) > 0 {
		for _, id := range slices.Sorted(maps.Keys(d.titles)) {
			fmt.Fprintf(&b, "  style %s fill:#ffffff,stroke:#9eabb6,stroke-width:2px,stroke-dasharray:6 5,color:#293441\n", id)
		}
		b.WriteString("  classDef tile fill:#087cb9,stroke:#09669a,color:#ffffff\n")
		fmt.Fprintf(&b, "  class %s tile\n", strings.Join(slices.Sorted(maps.Keys(d.nodes)), ","))
	}
	return b.String()
}
