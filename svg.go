package main

import (
	"fmt"
	"html"
	"maps"
	"slices"
	"strings"
)

// Original single-colour line drawings on an 84-unit square. Expand them
// inline instead of relying on external assets, fonts, SVG use or markers.
var glyphs = map[string]string{
	"browser":  `<rect x="15" y="20" width="54" height="44" rx="4"/><path d="M15 32H69 M28 43H55 M28 52H44"/><path stroke-width="3" d="M22 26h.1 M28 26h.1 M34 26h.1"/>`,
	"worker":   `<path d="M28 28L13 42L28 56 M56 28L71 42L56 56 M49 18L35 66"/>`,
	"queue":    `<path d="M13 28H71 M13 56H71 M12 42H23 M18 37L23 42L18 47 M61 42H72 M67 37L72 42L67 47"/><rect x="29" y="34" width="10" height="16" rx="1"/><rect x="44" y="34" width="10" height="16" rx="1"/>`,
	"room":     `<path d="M20 18H51Q56 18 56 23V41Q56 46 51 46H35L23 55V46H20Q15 46 15 41V23Q15 18 20 18Z M62 33H64Q69 33 69 38V54Q69 59 64 59H61V67L49 59H39Q34 59 34 54V53"/><path stroke-width="4" d="M26 32h.1 M35 32h.1 M44 32h.1"/>`,
	"internet": `<circle cx="42" cy="42" r="25"/><ellipse cx="42" cy="42" rx="12" ry="25"/><path d="M17 42H67 M20 30H64 M20 54H64 M42 17V67"/>`,
	"cloud":    `<path d="M25 57a11 11 0 0 1-1-22 18 18 0 0 1 34 1 11 11 0 0 1 1 21Z"/>`,
	"server":   `<rect x="18" y="18" width="48" height="48" rx="3"/><path d="M18 34H66 M18 50H66 M48 26H59 M48 42H59 M48 58H59"/><path stroke-width="3" d="M25 26h.1 M31 26h.1 M37 26h.1 M25 42h.1 M31 42h.1 M37 42h.1 M25 58h.1 M31 58h.1 M37 58h.1"/>`,
	"database": `<ellipse cx="42" cy="23" rx="22" ry="8"/><path d="M20 23V61C20 72 64 72 64 61V23 M20 36C20 47 64 47 64 36 M20 49C20 60 64 60 64 49"/>`,
	"disk":     `<path d="M23 23L16 48V60Q16 64 20 64H64Q68 64 68 60V48L61 23Q60 20 57 20H27Q24 20 23 23Z M16 48H68 M24 56H39"/><circle cx="59" cy="56" r="1.5"/>`,
	"cache":    `<path d="M16 30L42 17L68 30L42 43Z M16 42L42 55L68 42 M16 54L42 67L68 54"/>`,
	"gateway":  `<path d="M15 42H31Q40 42 40 33V31Q40 24 49 24H67 M31 42Q40 42 40 51V53Q40 60 49 60H67 M59 16L67 24L59 32 M59 52L67 60L59 68"/><circle cx="20" cy="42" r="4.5" fill="#087cba"/>`,
	"service":  `<rect x="31" y="16" width="22" height="13" rx="2"/><path d="M42 29V54 M20 54V41H64V54"/><rect x="13" y="54" width="14" height="13" rx="2"/><rect x="35" y="54" width="14" height="13" rx="2"/><rect x="57" y="54" width="14" height="13" rx="2"/>`,
	"network":  `<path d="M36 26L23 51 M48 26L61 51 M28 58H56"/><circle cx="42" cy="21" r="8"/><circle cx="20" cy="58" r="8"/><circle cx="64" cy="58" r="8"/>`,
}

type svgWriter struct{ strings.Builder }

func (w *svgWriter) line(pattern string, args ...any) {
	fmt.Fprintf(&w.Builder, pattern+"\n", args...)
}

func (w *svgWriter) icon(icon string, x, y, size int) {
	w.line(`<g transform="translate(%d %d) scale(%.6f)"><rect width="84" height="84" fill="#087cba"/><g fill="none" stroke="#fff" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round">%s</g></g>`,
		x, y, float64(size)/84, glyphs[icon])
}

func (w *svgWriter) text(value string, x, y, size, weight int, align, color string) {
	w.line(`<text x="%d" y="%d" font-size="%d" font-weight="%d" fill="%s" text-anchor="%s">%s</text>`,
		x, y, size, weight, color, align, html.EscapeString(value))
}

func (w *svgWriter) arrow(p point, side int, color string) {
	w.line(`<path d="M%d %d l%d -6 v12 Z" fill="%s"/>`, p.x, p.y, side*12, color)
}

func (w *svgWriter) connection(c connector, index int) {
	stroke, dash := "#17212b", ""
	if c.arrow == "-.->" {
		dash = ` stroke-dasharray="7 5"`
	}
	if c.arrow == "---" {
		stroke = "#576c7e"
	}
	w.line(`<g data-edge="edge_%d"><title>%s</title>`, index, html.EscapeString(strings.TrimSpace(c.from+" "+c.arrow+" "+c.to+" "+c.label)))
	w.WriteString(`<path d="`)
	for i, p := range c.path {
		if i == 0 {
			w.WriteString("M")
		} else {
			w.WriteString("L")
		}
		fmt.Fprintf(&w.Builder, "%d %d", p.x, p.y)
	}
	w.line(`" fill="none" stroke="%s" stroke-width="2.6"%s/>`, stroke, dash)
	if c.arrow != "---" {
		w.arrow(c.end, c.toSide, stroke)
	}
	if c.arrow == "<-->" {
		w.arrow(c.start, c.fromSide, stroke)
	}
	w.line("</g>")
}

func (d *diagram) svg() string {
	s := d.layout()
	conns := d.connections(s)
	var w svgWriter
	w.line(`<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d" font-family="Arial, 'Noto Sans CJK JP', sans-serif">`, s.width, s.height, s.width, s.height)
	w.line(`<title>構成図</title><rect id="canvas" width="%d" height="%d" fill="#fff"/>`, s.width, s.height)
	// Plain shapes and text with one named group per resource for vector editors.
	w.line(`<g id="boundaries">`)
	for _, id := range slices.Sorted(maps.Keys(s.frames)) {
		r := s.frames[id]
		w.line(`<g id="%s"><rect x="%d" y="%d" width="%d" height="%d" stroke="#a7b1bb" stroke-width="1.8" stroke-dasharray="9 7" fill="none"/>`,
			id, r.left, r.top, r.right-r.left, r.bottom-r.top)
		w.icon("cloud", r.left, r.top, 34)
		w.text(d.titles[id], r.left+43, r.top+23, 17, 500, "start", "#253441")
		w.line("</g>")
	}
	w.line(`</g><g id="connections">`)
	busy := slices.Clone(s.obstacles)
	for i, c := range conns {
		w.connection(c, i+1)
		for i := 1; i < len(c.path); i++ {
			busy = append(busy, segment(c.path[i-1], c.path[i]))
		}
	}
	w.line(`</g><g id="edgeLabels">`)
	for i, c := range conns {
		if c.label == "" {
			continue
		}
		if p, ok := s.labelPosition(c, busy); ok {
			width := textWidth(c.label, detailSize) + 8
			busy = append(busy, rect{p.x - width/2, p.y - 10, p.x + width/2, p.y + 10})
			w.line(`<rect x="%d" y="%d" width="%d" height="20" fill="#fff" data-edge="edge_%d"/>`, p.x-width/2, p.y-10, width, i+1)
			w.text(c.label, p.x, p.y+5, detailSize, 500, "middle", "#354959")
		}
	}
	w.line(`</g><g id="resources">`)
	for _, id := range slices.Sorted(maps.Keys(d.nodes)) {
		n, p := d.nodes[id], s.centers[id]
		w.line(`<g id="%s" transform="translate(%d %d)" data-symbol="%s"><title>%s</title>`, id, p.x, p.y, n.symbol(), html.EscapeString(strings.Join(n.caption(), " · ")))
		w.icon(n.symbol(), -halfIcon, -halfIcon, 2*halfIcon)
		y := halfIcon + 8
		for _, label := range s.labels[id] {
			weight, color := 400, "#526479"
			if label.size == nameSize {
				weight, color = 600, "#172634"
			}
			y += label.size
			w.text(label.text, 0, y, label.size, weight, "middle", color)
			y += 4
		}
		w.line("</g>")
	}
	w.line("</g></svg>")
	return w.String()
}
