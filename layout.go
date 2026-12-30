package main

import (
	"cmp"
	"maps"
	"slices"
	"strings"
)

// Measurements are in SVG user units. A panel is anchored at the height of
// its icon, not the centre of its label, so nested groups keep the flow level.
const (
	halfIcon   = 42
	nameSize   = 18
	detailSize = 14
)

type point struct{ x, y int }
type rect struct{ left, top, right, bottom int }

func (r rect) overlaps(s rect) bool {
	return r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top
}

type scene struct {
	width, height int
	centers       map[string]point
	frames        map[string]rect
	labels        map[string][]textLine
	columns       [][]string
	obstacles     []rect
}

type textLine struct {
	text string
	size int
}

func (n node) caption() []string {
	detail := ""
	if n.kind != "Compose" && n.kind != "Note" && n.kind != n.name {
		detail = n.kind
	}
	if n.ports != "" {
		if detail != "" {
			detail += " · "
		}
		detail += n.ports
	}
	if detail != "" {
		return []string{n.name, detail}
	}
	return []string{n.name}
}

// A conservative width estimate avoids a runtime dependency on system fonts.
func textWidth(s string, size int) int {
	units := 0
	for _, r := range s {
		switch {
		case strings.ContainsRune(" ilI.:/,-·", r):
			units += 34
		case strings.ContainsRune("mwWM", r):
			units += 94
		case r > 127:
			units += 103
		case r >= 'A' && r <= 'Z':
			units += 76
		default:
			units += 61
		}
	}
	return (units*size + 99) / 100
}

func wrap(s string, size, limit int) []string {
	var out []string
	start, cut := 0, 0
	for i, r := range s {
		if i > start && textWidth(s[start:i]+string(r), size) > limit {
			if cut <= start {
				cut = i
			}
			out = append(out, strings.TrimSpace(s[start:cut]))
			start = cut
		}
		if strings.ContainsRune(" -_/.,", r) {
			cut = i + 1
		}
	}
	if tail := strings.TrimSpace(s[start:]); tail != "" {
		out = append(out, tail)
	}
	return out
}

type panel struct {
	id              string
	width, up, down int
	dx, dy          int
	children        []*panel
}

// Lift each link to the two siblings immediately below its common parent.
// The group itself then participates in layout as one indivisible block.
func (d *diagram) branch(id, parent string) string {
	for id != "" && d.parent[id] != parent {
		id = d.parent[id]
	}
	return id
}

func (d *diagram) ranks(parent string) [][]string {
	pending := map[string]bool{}
	incoming := map[string]int{}
	out := map[string][]string{}
	previous := map[string][]string{}
	for _, id := range d.children[parent] {
		pending[id] = true
	}
	pairs := map[[2]string]bool{}
	for _, e := range d.lines {
		a, b := d.branch(e.from, parent), d.branch(e.to, parent)
		if a == "" || b == "" || a == b || pairs[[2]string{a, b}] {
			continue
		}
		pairs[[2]string{a, b}] = true
		incoming[b]++
		out[a] = append(out[a], b)
		previous[b] = append(previous[b], a)
	}
	var layers [][]string
	order := map[string]int{}
	for len(pending) > 0 {
		var col []string
		ids := slices.Sorted(maps.Keys(pending))
		for _, id := range ids {
			if incoming[id] == 0 {
				col = append(col, id)
			}
		}
		// Break circular dependencies for layout only, never delete their arrows.
		if len(col) == 0 {
			col = []string{slices.MinFunc(ids, func(a, b string) int { return cmp.Compare(incoming[a], incoming[b]) })}
		}
		avg := func(id string) int {
			v := 0
			for _, p := range previous[id] {
				v += order[p]
			}
			return v / max(1, len(previous[id]))
		}
		slices.SortStableFunc(col, func(a, b string) int { return cmp.Compare(avg(a), avg(b)) })
		for i, id := range col {
			delete(pending, id)
			order[id] = (2*i - len(col) + 1) * 100
			for _, next := range out[id] {
				incoming[next]--
			}
		}
		layers = append(layers, col)
	}
	return layers
}

// Network membership is not another service in the startup chain. For small
// stacks give networks a separate row, near the services which use them.
func (d *diagram) networkRow(p *panel) bool {
	var services, nets []*panel
	for _, item := range p.children {
		if d.nodes[item.id].kind == "Network" {
			nets = append(nets, item)
		} else {
			services = append(services, item)
		}
	}
	if len(nets) == 0 || len(services) == 0 || len(services) > 8 || len(nets) > 8 {
		return false
	}
	centers := map[string]int{}
	step := 300
	for _, q := range services {
		step = max(step, 2*q.width+68)
	}
	p.up, p.down = 0, 0
	for i, q := range services {
		centers[q.id] = i * step
		q.dx, q.dy = i*step-q.width/2, 0
		p.up = max(p.up, q.up)
		p.down = max(p.down, q.down)
	}
	row := p.down + 76 + halfIcon
	for _, q := range nets {
		sum, count := 0, 0
		for _, e := range d.lines {
			if x, ok := centers[e.from]; ok && e.to == q.id && e.arrow == "---" {
				sum += x
				count++
			}
		}
		q.dx, q.dy = sum/max(1, count)-q.width/2, row
		p.down = max(p.down, row+q.down)
	}
	slices.SortStableFunc(nets, func(a, b *panel) int { return cmp.Compare(a.dx, b.dx) })
	center := func() int {
		a, b := nets[0], nets[len(nets)-1]
		return (a.dx + a.width/2 + b.dx + b.width/2) / 2
	}
	ideal := center()
	for i := 1; i < len(nets); i++ {
		nets[i].dx = max(nets[i].dx, nets[i-1].dx+nets[i-1].width+52)
	}
	shift := center() - ideal
	for _, q := range nets {
		q.dx -= shift
	}
	lo, hi := 0, 0
	for _, q := range p.children {
		lo = min(lo, q.dx)
		hi = max(hi, q.dx+q.width)
	}
	for _, q := range p.children {
		q.dx -= lo
	}
	p.width = hi - lo
	return true
}

func (d *diagram) layout() *scene {
	s := &scene{centers: map[string]point{}, frames: map[string]rect{}, labels: map[string][]textLine{}}
	var measure func(string) *panel
	measure = func(id string) *panel {
		p := &panel{id: id}
		if n, leaf := d.nodes[id]; leaf {
			p.width, p.up, p.down = 116, halfIcon, halfIcon+10
			for i, line := range n.caption() {
				size := nameSize
				if i > 0 {
					size = detailSize
				}
				for _, part := range wrap(line, size, 196) {
					p.width = max(p.width, textWidth(part, size)+12)
					p.down += size + 5
					s.labels[id] = append(s.labels[id], textLine{part, size})
				}
			}
			return p
		}
		firstCol := len(s.columns)
		ranks := d.ranks(id)
		for rank, col := range ranks {
			w, y := 0, 0
			var stack []*panel
			var sameX []string
			for i, child := range col {
				q := measure(child)
				if i > 0 {
					gap := 102
					if len(q.children) > 0 || len(stack[i-1].children) > 0 {
						gap = 30
					}
					y += stack[i-1].down + gap + q.up
				}
				q.dy = y
				w = max(w, q.width)
				stack = append(stack, q)
				if len(q.children) == 0 {
					sameX = append(sameX, child)
				}
			}
			if len(sameX) > 1 {
				s.columns = append(s.columns, sameX)
			}
			if rank > 0 {
				p.width += 88
			}
			for _, q := range stack {
				q.dx = p.width + (w-q.width)/2
				q.dy -= y / 2
				p.up = max(p.up, q.up-q.dy)
				p.down = max(p.down, q.dy+q.down)
				p.children = append(p.children, q)
			}
			p.width += w
		}
		if id == "stack_compose" && d.networkRow(p) {
			s.columns = s.columns[:firstCol]
		}
		padding := 24
		if id == "" {
			padding = 38
			p.up += 36
			p.down += 36
		} else {
			if len(ranks) == 1 && len(p.children) > 1 {
				// Keep incoming branch labels clear of group borders.
				padding = 42
			}
			padding = max(padding, (textWidth(d.titles[id], 17)+64-p.width+1)/2)
			p.up += 60
			p.down += 25
		}
		p.width += padding * 2
		for _, q := range p.children {
			q.dx += padding
		}
		return p
	}
	root := measure("")
	s.width, s.height = root.width, root.up+root.down
	var place func(*panel, int, int)
	place = func(p *panel, x, y int) {
		if len(p.children) == 0 {
			cx := x + p.width/2
			s.centers[p.id] = point{cx, y}
			s.obstacles = append(s.obstacles,
				rect{cx - halfIcon - 6, y - halfIcon - 6, cx + halfIcon + 6, y + halfIcon + 6},
				rect{x, y + halfIcon + 3, x + p.width, y + p.down + 3})
			return
		}
		if p.id != "" {
			s.frames[p.id] = rect{x, y - p.up, x + p.width, y + p.down}
			s.obstacles = append(s.obstacles, rect{x - 2, y - p.up - 2, x + textWidth(d.titles[p.id], 17) + 50, y - p.up + 39})
		}
		for _, q := range p.children {
			place(q, x+q.dx, y+q.dy)
		}
	}
	place(root, 0, root.up)
	return s
}
