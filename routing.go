package main

import (
	"cmp"
	"slices"
)

type connector struct {
	edge
	start, end       point
	fromSide, toSide int
	path             []point
}

func abs(x int) int {
	if x < 0 {
		return -x
	}
	return x
}

// Distribute ports on each face in destination order. A fan-out should not
// hide the earlier arrowheads under the last line drawn.
func (d *diagram) connections(s *scene) []connector {
	type face struct {
		id   string
		sign int
	}
	type pin struct {
		i, y  int
		start bool
	}
	ports := map[face][]pin{}
	var links []connector
	for _, e := range d.lines {
		if n := len(links); n > 0 {
			last := &links[n-1]
			if last.from == e.from && last.to == e.to && last.arrow == e.arrow {
				if last.label == "" {
					last.label = e.label
				} else if e.label != "" {
					last.label += ", " + e.label
				}
				continue
			}
		}
		a, b := s.centers[e.from], s.centers[e.to]
		left, right := 1, -1
		if abs(a.x-b.x) < 2*(halfIcon+18) {
			right = 1
		} else if a.x > b.x {
			left, right = -1, 1
		}
		a.x += left * halfIcon
		b.x += right * halfIcon
		i := len(links)
		ports[face{e.from, left}] = append(ports[face{e.from, left}], pin{i, b.y, true})
		ports[face{e.to, right}] = append(ports[face{e.to, right}], pin{i, a.y, false})
		links = append(links, connector{edge: e, start: a, end: b, fromSide: left, toSide: right})
	}
	for _, pins := range ports {
		slices.SortStableFunc(pins, func(a, b pin) int { return cmp.Compare(a.y, b.y) })
		for i, p := range pins {
			n := len(pins) - 1
			dy := (2*i - n) * min(14, 26/max(n, 1))
			if p.start {
				links[p.i].start.y += dy
			} else {
				links[p.i].end.y += dy
			}
		}
	}
	// Short, local links get their clear path before longer, skipping links.
	slices.SortStableFunc(links, func(a, b connector) int {
		return cmp.Compare(abs(a.end.x-a.start.x)+abs(a.end.y-a.start.y), abs(b.end.x-b.start.x)+abs(b.end.y-b.start.y))
	})
	var used []rect
	for i := range links {
		path := s.route(links[i], used)
		links[i].path = path
		for j := 1; j < len(path); j++ {
			used = append(used, segment(path[j-1], path[j]))
		}
	}
	return links
}

func segment(p, q point) rect {
	return rect{min(p.x, q.x) - 2, min(p.y, q.y) - 2, max(p.x, q.x) + 2, max(p.y, q.y) + 2}
}

func simplify(pts []point) []point {
	out := make([]point, 0, len(pts))
	for _, p := range pts {
		n := len(out)
		if n > 0 && p == out[n-1] {
			continue
		}
		if n >= 2 && ((p.y == out[n-1].y && p.y == out[n-2].y) || (p.x == out[n-1].x && p.x == out[n-2].x)) {
			out[n-1] = p
		} else {
			out = append(out, p)
		}
	}
	return out
}

// Search the horizontal and vertical channels between tiles. Intersecting
// an icon, a caption or a group header costs much more than adding two bends.
func (s *scene) route(c connector, used []rect) []point {
	a, b := c.start, c.end
	a.x += c.fromSide * 18
	b.x += c.toSide * 18
	bestCost := int(^uint(0) >> 1)
	var best []point
	try := func(points ...point) {
		p := simplify(points)
		cost := len(p) * 24
		for i := 1; i < len(p); i++ {
			r := segment(p[i-1], p[i])
			if r.left < 1 || r.top < 1 || r.right >= s.width || r.bottom >= s.height {
				return
			}
			cost += r.right - r.left + r.bottom - r.top
			if cost >= bestCost {
				return
			}
			for _, wall := range s.obstacles {
				if r.overlaps(wall) {
					cost += 100000
				}
			}
			for _, other := range used {
				if !r.overlaps(other) {
					continue
				}
				if (r.right-r.left == 4) == (other.right-other.left == 4) {
					cost += 800
				} else {
					cost += 70
				}
			}
		}
		if cost < bestCost {
			bestCost = cost
			best = p
		}
	}
	mid := (a.x + b.x) / 2
	if c.fromSide == c.toSide {
		mid = max(a.x, b.x) + 22
	}
	for _, delta := range []int{0, 16, -16, 32, -32} {
		x := mid + delta
		if (x-a.x)*c.fromSide < 0 || (x-b.x)*c.toSide < 0 {
			continue
		}
		try(a, point{x, a.y}, point{x, b.y}, b)
	}
	distance := abs(a.x-b.x) + abs(a.y-b.y)
	if bestCost > distance+170 {
		ys := []int{16, s.height - 16}
		for _, r := range s.obstacles {
			if r.right < min(a.x, b.x) || r.left > max(a.x, b.x) {
				continue
			}
			ys = append(ys, r.top-16, r.bottom+16)
		}
		slices.Sort(ys)
		for _, y := range slices.Compact(ys) {
			for _, delta := range []int{22, 46, 0} {
				x1, x2 := a.x+c.fromSide*delta, b.x+c.toSide*delta
				if c.fromSide != c.toSide && (x2-x1)*c.fromSide < 0 {
					continue
				}
				try(a, point{x1, a.y}, point{x1, y}, point{x2, y}, point{x2, b.y}, b)
			}
		}
	}
	if best == nil {
		best = []point{a, {mid, a.y}, {mid, b.y}, b}
	}
	return simplify(append(append([]point{c.start}, best...), c.end))
}

// Place text in empty space near an edge, never on a service or a caption.
// If it cannot fit, it is still available in the connection's SVG title.
func (s *scene) labelPosition(c connector, busy []rect) (point, bool) {
	w := textWidth(c.label, detailSize)/2 + 5
	var best point
	score := -1
	for i := len(c.path) - 1; i > 0; i-- {
		p, q := c.path[i-1], c.path[i]
		if p.y != q.y {
			continue
		}
		span := abs(p.x - q.x)
		if span < 2*w+4 {
			continue
		}
		mid := (p.x + q.x) / 2
		for _, dy := range []int{-15, -13, 15, 13} {
			for off := 0; off <= min(100, span/2-w-1); off += 4 {
				for _, x := range []int{mid + off, mid - off} {
					pt := point{x, p.y + dy}
					bounds := rect{pt.x - w, pt.y - 10, pt.x + w, pt.y + 10}
					if bounds.left < 1 || bounds.right >= s.width || bounds.top < 1 || bounds.bottom >= s.height {
						continue
					}
					value := span + 200 - off
					if value <= score || slices.ContainsFunc(busy, bounds.overlaps) {
						continue
					}
					for _, r := range s.frames {
						if bounds.bottom > r.top && bounds.top < r.bottom &&
							((bounds.left <= r.left && bounds.right >= r.left) || (bounds.left <= r.right && bounds.right >= r.right)) {
							value -= 150
							break
						}
					}
					if value > score {
						score, best = value, pt
					}
				}
			}
		}
	}
	if score > 0 {
		return best, true
	}
	// A short horizontal arm can still have a long vertical run. Place the
	// condition beside the run rather than hiding the meaning of the branch.
	for i := len(c.path) - 1; i > 0; i-- {
		p, q := c.path[i-1], c.path[i]
		if p.x != q.x || abs(p.y-q.y) < 36 {
			continue
		}
		for _, side := range []int{-1, 1} {
			pt := point{p.x + side*(w+6), (p.y + q.y) / 2}
			bounds := rect{pt.x - w, pt.y - 10, pt.x + w, pt.y + 10}
			if bounds.left < 1 || bounds.right >= s.width || bounds.top < 1 || bounds.bottom >= s.height || slices.ContainsFunc(busy, bounds.overlaps) {
				continue
			}
			return pt, true
		}
	}
	return point{}, false
}
