package main

import (
	"bytes"
	"encoding/xml"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestThreeFormats(t *testing.T) {
	for _, format := range []string{"flowchart", "architecture", "svg"} {
		opts := []string{"-format", format, "-extra", "examples/hackathon.yaml"}
		a, diag := draw(t, "", append(opts, "examples/k8s")...)
		b, _ := draw(t, "", append(opts, "examples/k8s/edge.yaml", "examples/k8s/api.yaml")...)
		if a != b || diag != "" {
			t.Fatal(format, diag)
		}
		contains(t, a, "Cloudflare", "k3s / demo", "Backend", "PostgreSQL", "Redis", "Object Storage", "Go API", "80 → 8080")
		switch format {
		case "flowchart":
			contains(t, a, "subgraph g_app", `x_db[("PostgreSQL")]`, `<-->|"SQL"|`)
		case "architecture":
			contains(t, a, "architecture-beta", "group g_app(cloud)[Backend] in g_cluster",
				"service x_db(database)[PostgreSQL] in g_data", "service x_browser(internet)",
				"k_demo_Deployment_api:R <--> L:x_db", "align column x_cache x_db x_files")
		case "svg":
			contains(t, a, `<svg xmlns="http://www.w3.org/2000/svg"`, `id="g_cluster"`, `id="g_app"`, `id="k_demo_Service_api"`, `id="k_demo_Deployment_api"`,
				`stroke-dasharray="9 7"`, ">/api :80<", ">HTTPS<", ">Web UI<", ">SQL<", ">S3 API<", ">Cache<", ">selector<")
			checkVector(t, a)
		}
	}
}

func checkVector(t *testing.T, data string) {
	t.Helper()
	dec := xml.NewDecoder(strings.NewReader(data))
	seen := map[string]bool{}
	for {
		token, err := dec.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			t.Fatal(err)
		}
		if elem, ok := token.(xml.StartElement); ok {
			switch elem.Name.Local {
			case "script", "image", "style", "foreignObject", "marker", "use":
				t.Fatal("SVG should contain only inline vector geometry and text", elem.Name.Local)
			}
			for _, attr := range elem.Attr {
				if attr.Name.Local == "href" {
					t.Fatal("external reference")
				}
				if attr.Name.Local == "id" {
					if seen[attr.Value] {
						t.Fatal("duplicate SVG ID", attr.Value)
					}
					seen[attr.Value] = true
				}
			}
		}
	}
}

func TestComposeProjection(t *testing.T) {
	g := newGraph()
	if err := g.load("examples/compose.yaml", strings.NewReader("")); err != nil {
		t.Fatal(err)
	}
	g.resolve()
	d, err := g.diagram()
	if err != nil {
		t.Fatal(err)
	}
	s := d.layout()
	w, a, db := s.centers["c_web"], s.centers["c_api"], s.centers["c_db"]
	front, back := s.centers["net_front"], s.centers["net_back"]
	if !(w.x < front.x && front.x < a.x && a.x < back.x && back.x < db.x && w.y == a.y && db.y == a.y && front.y == back.y && front.y > a.y) {
		t.Fatal(s.centers)
	}
	out := d.svg()
	checkVector(t, out)
	contains(t, out, "Docker Compose", ">depends_on<", `stroke-dasharray="7 5"`, ">Network<")
	if len(d.connections(s)) != 6 {
		t.Fatal("lost membership or dependency")
	}
}

func TestLayoutProperties(t *testing.T) {
	for _, example := range []string{"compose", "talk", "hackathon", "cycle"} {
		g := newGraph()
		switch example {
		case "compose":
			if err := g.load("examples/compose.yaml", nil); err != nil {
				t.Fatal(err)
			}
		case "cycle":
			if err := g.read(strings.NewReader("services: {a: {depends_on: [b]}, b: {depends_on: [c]}, c: {depends_on: [a]}}"), "-"); err != nil {
				t.Fatal(err)
			}
		default:
			if err := g.load("examples/k8s", nil); err != nil {
				t.Fatal(err)
			}
			if err := g.extra("examples/" + example + ".yaml"); err != nil {
				t.Fatal(err)
			}
		}
		g.resolve()
		d, err := g.diagram()
		if err != nil {
			t.Fatal(err)
		}
		s := d.layout()
		if len(s.centers) != len(g.nodes) {
			t.Fatal("lost nodes", example)
		}
		for id, p := range s.centers {
			for parent := d.parent[id]; parent != ""; parent = d.parent[parent] {
				r := s.frames[parent]
				if p.x-halfIcon < r.left || p.x+halfIcon > r.right || p.y-halfIcon < r.top+34 || p.y+halfIcon > r.bottom {
					t.Fatalf("%s not inside %s", id, parent)
				}
			}
		}
		for _, c := range d.connections(s) {
			for i := 1; i < len(c.path); i++ {
				a, b := c.path[i-1], c.path[i]
				if a.x != b.x && a.y != b.y {
					t.Fatal("diagonal", c)
				}
				for id, p := range s.centers {
					if id == c.from || id == c.to {
						continue
					}
					if segment(a, b).overlaps(rect{p.x - halfIcon, p.y - halfIcon, p.x + halfIcon, p.y + halfIcon}) {
						t.Fatal("crosses another icon", example, c, id)
					}
				}
			}
		}
	}
}

func TestGroupValidation(t *testing.T) {
	cases := []map[string]section{
		{"g_a": {Title: "A", Parent: "g_b", Nodes: []string{"c_api"}}, "g_b": {Title: "B", Parent: "g_a"}},
		{"g_a": {Title: "A", Parent: "g_missing", Nodes: []string{"c_api"}}},
		{"g_a": {Title: "A", Nodes: []string{"c_missing"}}},
		{"g_a": {Title: "A", Nodes: []string{"c_api", "c_api"}}},
		{"g_a": {Title: "<script>"}},
		{"g_a": {Title: "A"}},
	}
	for _, groups := range cases {
		g := newGraph()
		g.nodes["c_api"] = node{name: "api", kind: "Compose"}
		g.groups = groups
		if _, err := g.diagram(); err == nil {
			t.Fatal(groups)
		}
	}
}

func TestFileAndInvalidInput(t *testing.T) {
	p := filepath.Join(t.TempDir(), "example.svg")
	sample := "services: {api: {ports: ['8000:80'], environment: {TOKEN: PRIVATE_VALUE}}}"
	out, _ := draw(t, sample, "-o", p, "-")
	data, err := os.ReadFile(p)
	if out != "" || err != nil || !bytes.HasPrefix(data, []byte("<svg")) || bytes.Contains(data, []byte("PRIVATE_VALUE")) {
		t.Fatal(err, out)
	}
	for _, args := range [][]string{{"-o", p, "-"}, {"-o", p, "-md", "-"}, {"-format", "wrong", "-"}, {"-format", "svg", "-md", "-"}, {"-o", "input.yaml", "-"}} {
		if err := run(args, strings.NewReader("services: {"), io.Discard, io.Discard); err == nil {
			t.Fatal(args)
		}
	}
	saved, err := os.ReadFile(p)
	if err != nil || !bytes.Equal(data, saved) {
		t.Fatal("lost earlier diagram", err)
	}
}
