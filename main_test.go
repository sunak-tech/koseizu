package main

import (
	"bytes"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func draw(t *testing.T, input string, args ...string) (string, string) {
	t.Helper()
	var out, diag bytes.Buffer
	if err := run(args, strings.NewReader(input), &out, &diag); err != nil {
		t.Fatal(err)
	}
	return out.String(), diag.String()
}

func contains(t *testing.T, out string, parts ...string) {
	t.Helper()
	for _, p := range parts {
		if !strings.Contains(out, p) {
			t.Errorf("missing %q in:\n%s", p, out)
		}
	}
}

func TestCompose(t *testing.T) {
	out, diag := draw(t, "", "examples/compose.yaml")
	contains(t, out, "8000 → 80", "c_api --- net_front", "c_api --- net_back",
		`c_web -.->|"depends_on"| c_api`, `c_api -.->|"depends_on"| c_db`)
	if diag != "" || strings.Contains(out, "127.0.0.1") || strings.Contains(out, " -->") {
		t.Fatal("unexpected host IP, warning or inferred connection", diag, out)
	}
}

func TestComposePortsAndOrder(t *testing.T) {
	a := `services:
  web:
    ports: ["[::1]:8000:80", "9053:53/udp"]
    environment: {TOKEN: SECRET_MARKER}
  db: {}
`
	b := `services:
  db: {}
  web:
    ports:
      - {target: 53, published: 9053, protocol: udp}
      - {target: 80, published: "8000"}
`
	got, _ := draw(t, a, "-")
	other, _ := draw(t, b, "-")
	changed, _ := draw(t, strings.ReplaceAll(a, "8000", "8500"), "-")
	if got != other || got == changed || strings.Contains(got, "SECRET_MARKER") {
		t.Fatal(got, other, changed)
	}
	contains(t, changed, "8500 → 80", "9053 → 53/udp")
}

func TestDirectoryAndNotes(t *testing.T) {
	got, diag := draw(t, "", "-extra", "examples/talk.yaml", "examples/k8s")
	other, _ := draw(t, "", "-extra", "examples/talk.yaml", "examples/k8s/edge.yaml", "examples/k8s/api.yaml")
	if got != other || diag != "" {
		t.Fatal("not deterministic", got, other, diag)
	}
	contains(t, got, `k_demo_IngressRoute_edge -->|"/api :80"| k_demo_Service_api`,
		`k_demo_Service_api -->|"selector"| k_demo_Deployment_api`,
		"Go API · Deployment", "80 → 8080", "x_tunnel --> k_demo_IngressRoute_edge")
	data, err := os.ReadFile("examples/k8s/api.yaml")
	if err != nil {
		t.Fatal(err)
	}
	updated, _ := draw(t, strings.ReplaceAll(string(data), "8080", "9090"),
		"-extra", "examples/talk.yaml", "-", "examples/k8s/edge.yaml")
	if updated != strings.ReplaceAll(got, "8080", "9090") {
		t.Fatal("unrelated edits", updated)
	}
}

func TestSameNameAndNamespace(t *testing.T) {
	deployment := `apiVersion: apps/v1
kind: Deployment
metadata: {name: api}
spec: {template: {metadata: {labels: {app: api, env: prod}}}}
`
	svc := `apiVersion: v1
kind: Service
metadata: {name: api}
spec: {selector: {app: api, env: prod}, ports: [{port: 80, targetPort: http}]}
`
	prev, _ := draw(t, deployment, "-")
	id := `k_default_Deployment_api["api · Deployment"]`
	contains(t, prev, id)
	out, diag := draw(t, strings.Join([]string{deployment, svc,
		strings.Replace(deployment, "name: api", "name: api2", 1),
		strings.Replace(deployment, "name: api", "name: api, namespace: staging", 1),
		strings.ReplaceAll(strings.Replace(deployment, "name: api", "name: api3", 1), "prod", "dev"),
	}, "---\n"), "-")
	contains(t, out, id, "80 → http", "k_staging_Deployment_api", `|"selector"| k_default_Deployment_api2`)
	if strings.Count(out, `|"selector"|`) != 2 || diag != "" {
		t.Fatal(out, diag)
	}
	for _, selector := range []string{"{}", "{noSuchKey: ''}", "{env: dev}"} {
		s := strings.Replace(svc, "{app: api, env: prod}", selector, 1)
		result, _ := draw(t, deployment+"---\n"+s, "-")
		if strings.Contains(result, "-->") {
			t.Fatal(result)
		}
	}
}

func TestListRoutesAndPrivacy(t *testing.T) {
	input := `apiVersion: v1
kind: List
items:
  - {apiVersion: v1, kind: Secret, metadata: {name: hidden}, stringData: {token: SECRET_MARKER}}
  - {apiVersion: v1, kind: Service, metadata: {name: api}}
  - {apiVersion: gateway.networking.k8s.io/v1, kind: Gateway, metadata: {name: gateway}}
  - apiVersion: gateway.networking.k8s.io/v1
    kind: HTTPRoute
    metadata: {name: route}
    spec:
      parentRefs: [{name: gateway}]
      rules: [{backendRefs: [{name: api, port: 80}]}]
  - apiVersion: networking.k8s.io/v1
    kind: Ingress
    metadata: {name: ing}
    spec:
      rules:
        - host: internal.example
          http:
            paths:
              - path: /api
                backend: {service: {name: api, port: {number: 80}}}
`
	got, diag := draw(t, input, "-md", "-")
	contains(t, got, "```mermaid\nflowchart LR", "Gateway_gateway --> k_default_HTTPRoute_route",
		`HTTPRoute_route -->|":80"| k_default_Service_api`, `Ingress_ing -->|"/api :80"| k_default_Service_api`)
	for _, s := range []string{"hidden", "SECRET_MARKER", "internal.example"} {
		if strings.Contains(got+diag, s) {
			t.Fatal(got, diag)
		}
	}
}

func TestUnresolvedReference(t *testing.T) {
	got, diag := draw(t, "services: {web: {depends_on: [unknown]}}", "-")
	if strings.Contains(got, "unknown") || !strings.Contains(diag, "c_unknown") {
		t.Fatal(got, diag)
	}
}

func TestRejectInvalidWithoutPartialOutput(t *testing.T) {
	for _, input := range []string{"", "services: [SECRET_MARKER", "services: {foo: {}}\n---\nservices: {bar: {}}",
		"services: {foo: {}}\n---\nkind: [SECRET_MARKER]", `services: {'unsafe"]': {}}`} {
		var out, diag bytes.Buffer
		err := run([]string{"-"}, strings.NewReader(input), &out, &diag)
		if err == nil || out.Len() != 0 || strings.Contains(fmt.Sprint(err)+diag.String(), "SECRET_MARKER") {
			t.Fatal("unexpected response", out.String(), err)
		}
	}
}

// The test executable stands in for wl-copy; never touch the live clipboard.
func TestMain(m *testing.M) {
	if filepath.Base(os.Args[0]) == "wl-copy" {
		data, err := io.ReadAll(os.Stdin)
		if err != nil || !bytes.HasPrefix(data, []byte("flowchart LR\n")) {
			os.Exit(3)
		}
		os.Exit(0)
	}
	os.Exit(m.Run())
}

func TestCopyWithoutRealClipboard(t *testing.T) {
	if os.PathSeparator != '/' {
		t.Skip("Wayland only")
	}
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if err := os.Symlink(exe, filepath.Join(dir, "wl-copy")); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir)
	out, diag := draw(t, "", "-copy", "-extra", "examples/talk.yaml", "examples/k8s")
	if out != "" {
		t.Fatal(out)
	}
	contains(t, diag, "図形 5、接続 4")
}
