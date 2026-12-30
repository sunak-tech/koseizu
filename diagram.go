package main

import (
	"cmp"
	"errors"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strings"
)

var iconNames = []string{"internet", "cloud", "gateway", "service", "server", "database", "cache", "disk", "network", "worker", "queue", "room", "browser"}
var groupID = regexp.MustCompile(`^g_[A-Za-z0-9_]+$`)

// These are visual hints only. Names never create or remove connections.
func (n node) symbol() string {
	if n.icon != "" {
		return n.icon
	}
	switch n.kind {
	case "Ingress", "IngressRoute", "HTTPRoute", "Gateway":
		return "gateway"
	case "Service":
		return "service"
	case "Network":
		return "network"
	}
	parts := strings.FieldsFunc(strings.ToLower(n.name), func(r rune) bool { return strings.ContainsRune(" .-_/", r) })
	for _, word := range parts {
		switch word {
		case "postgres", "postgresql", "db", "database", "mysql", "mariadb", "mongo", "mongodb", "d1":
			return "database"
		case "redis", "valkey", "memcached", "cache":
			return "cache"
		case "s3", "r2", "minio", "disk", "storage":
			return "disk"
		case "browser", "user", "client", "internet":
			return "internet"
		case "cloudflare", "tunnel", "cloud":
			return "cloud"
		}
	}
	return "server"
}

// All renderers share the same containment tree and canonical edge order.
type diagram struct {
	*graph
	titles   map[string]string
	parent   map[string]string
	children map[string][]string
	lines    []edge
}

func (g *graph) diagram() (*diagram, error) {
	d := &diagram{graph: g, titles: map[string]string{}, parent: map[string]string{}, children: map[string][]string{}}
	for _, id := range slices.Sorted(maps.Keys(g.groups)) {
		part := g.groups[id]
		if !groupID.MatchString(id) || !noteText.MatchString(part.Title) || strings.TrimSpace(part.Title) == "" {
			return nil, errors.New("groups には g_ で始まる英数字のIDと title が必要です")
		}
		if part.Parent != "" {
			if _, ok := g.groups[part.Parent]; !ok {
				return nil, fmt.Errorf("%s: 親グループがありません", id)
			}
		}
		d.titles[id] = part.Title
		d.parent[id] = part.Parent
		for _, member := range part.Nodes {
			if _, ok := g.nodes[member]; !ok {
				return nil, fmt.Errorf("%s: nodes に存在しないIDがあります", id)
			}
			if _, ok := d.parent[member]; ok {
				return nil, fmt.Errorf("%s のグループが重複しています", member)
			}
			d.parent[member] = id
		}
	}
	for id := range d.titles {
		for cur, depth := id, 0; cur != ""; cur, depth = d.parent[cur], depth+1 {
			if depth >= len(g.groups) {
				return nil, errors.New("グループの親子関係が循環しています")
			}
		}
	}
	for id, n := range g.nodes {
		if _, manual := d.parent[id]; manual {
			continue
		}
		p := ""
		if n.namespace != "" {
			p = "ns_" + escapeID.Replace(n.namespace)
			d.titles[p] = "namespace: " + n.namespace
		} else if n.kind == "Compose" || n.kind == "Network" {
			p = "stack_compose"
			d.titles[p] = "Docker Compose"
		} else if strings.HasPrefix(id, "cf_") {
			p = "stack_cf"
			d.titles[p] = "Cloudflare"
		}
		if p != "" {
			d.parent[p] = ""
		}
		d.parent[id] = p
	}
	for _, id := range slices.Sorted(maps.Keys(d.parent)) {
		p := d.parent[id]
		d.children[p] = append(d.children[p], id)
	}
	for id := range d.titles {
		if len(d.children[id]) == 0 {
			return nil, fmt.Errorf("%s: 空のグループです", id)
		}
	}
	d.lines = slices.Collect(maps.Keys(g.edges))
	slices.SortFunc(d.lines, func(a, b edge) int {
		return cmp.Or(cmp.Compare(a.from, b.from), cmp.Compare(a.to, b.to), cmp.Compare(a.arrow, b.arrow), cmp.Compare(a.label, b.label))
	})
	return d, nil
}

// Mermaid's built-in architecture icon set is smaller than our native SVG set.
func (n node) archIcon() string {
	switch s := n.symbol(); s {
	case "gateway", "network":
		return "cloud"
	case "cache":
		return "database"
	case "service", "worker", "room", "queue":
		return "server"
	case "browser":
		return "internet"
	default:
		return s
	}
}

func (d *diagram) architecture() string {
	var b strings.Builder
	b.WriteString("architecture-beta\n")
	layout := d.layout()
	var write func(string)
	write = func(parent string) {
		where := ""
		if parent != "" {
			where = " in " + parent
		}
		for _, id := range d.children[parent] {
			if title, ok := d.titles[id]; ok {
				fmt.Fprintf(&b, "  group %s(cloud)[%s]%s\n", id, title, where)
				write(id)
			} else {
				n := d.nodes[id]
				fmt.Fprintf(&b, "  service %s(%s)[%s]%s\n", id, n.archIcon(), strings.Join(n.caption(), " · "), where)
			}
		}
	}
	write("")
	// Keep one visible link per port pair. Mermaid architecture does not display
	// edge labels or dashed dependencies, so retain their meaning in comments.
	seen := map[edge]bool{}
	for _, e := range d.lines {
		if e.label != "" {
			fmt.Fprintf(&b, "  %%%% %s %s %s : %s\n", e.from, e.arrow, e.to, e.label)
		}
		e.label = ""
		if seen[e] {
			continue
		}
		seen[e] = true
		a, z := "R", "L"
		if layout.centers[e.from].x > layout.centers[e.to].x {
			a, z = "L", "R"
		}
		arrow := map[string]string{"---": "--", "-.->": "-->", "-->": "-->", "<-->": "<-->"}[e.arrow]
		fmt.Fprintf(&b, "  %s:%s %s %s:%s\n", e.from, a, arrow, z, e.to)
	}
	for _, col := range layout.columns {
		if len(col) > 1 {
			fmt.Fprintf(&b, "  align column %s\n", strings.Join(col, " "))
		}
	}
	return b.String()
}
