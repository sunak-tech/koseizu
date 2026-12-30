package main

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"

	"go.yaml.in/yaml/v3"
)

type metadata struct {
	Name, Namespace string
	Labels          map[string]string
}

type document struct {
	APIVersion string `yaml:"apiVersion"`
	Kind       string
	Metadata   metadata
	Spec       yaml.Node
	Items      []document
	Services   map[string]composeService
}

// Restrict kinds to the API groups we understand; never infer a CRD by name.
var groups = map[string][]string{
	"Pod": {""}, "Service": {""},
	"Deployment": {"apps"}, "StatefulSet": {"apps"}, "DaemonSet": {"apps"}, "ReplicaSet": {"apps"},
	"Job": {"batch"}, "CronJob": {"batch"},
	"Ingress": {"networking.k8s.io"}, "IngressRoute": {"traefik.io", "traefik.containo.us"},
	"Gateway": {"gateway.networking.k8s.io"}, "HTTPRoute": {"gateway.networking.k8s.io"},
}

var invalidSpec = errors.New("対応するマニフェストの形式を確認してください")

func (g *graph) ingest(d document) error {
	if d.Kind == "" {
		if d.Services != nil && d.APIVersion == "" {
			return g.compose(d.Services)
		}
		return nil // Empty document or unrelated configuration.
	}
	if d.Kind == "List" && d.APIVersion == "v1" {
		for _, item := range d.Items {
			if err := g.ingest(item); err != nil {
				return err
			}
		}
		return nil
	}
	switch d.Kind {
	case "Namespace", "ConfigMap", "Secret", "ServiceAccount", "PersistentVolume", "PersistentVolumeClaim":
		return nil
	}
	group, _, ok := strings.Cut(d.APIVersion, "/")
	if !ok {
		group = ""
	}
	if d.APIVersion == "" || !slices.Contains(groups[d.Kind], group) {
		if validName.MatchString(d.Kind) {
			g.warn("対象外の種類を省略: %s", d.Kind)
		} else {
			g.warn("不明なリソースを省略")
		}
		return nil
	}
	ns, name := d.Metadata.Namespace, d.Metadata.Name
	if ns == "" {
		ns = "default"
	}
	if !validName.MatchString(ns) || !validName.MatchString(name) {
		return fmt.Errorf("%s の名前または namespace が未展開または不正です", d.Kind)
	}
	id := kubeID(ns, d.Kind, name)
	n := node{namespace: ns, kind: d.Kind, name: name}
	switch d.Kind {
	case "Service":
		var s struct {
			Selector map[string]string
			Ports    []struct {
				Port, Protocol string
				Target         string `yaml:"targetPort"`
			}
		}
		if d.Spec.Decode(&s) != nil {
			return invalidSpec
		}
		n.selector = s.Selector
		var ports []string
		for _, p := range s.Ports {
			if p.Target == "" {
				p.Target = p.Port
			}
			if !portRange.MatchString(p.Port) || !validName.MatchString(p.Target) ||
				!slices.Contains([]string{"", "TCP", "UDP", "SCTP"}, strings.ToUpper(p.Protocol)) {
				g.warn("%s: 解釈できないポートを省略", id)
				continue
			}
			ports = append(ports, portLabel(p.Port, p.Target, p.Protocol))
		}
		slices.Sort(ports)
		n.ports = strings.Join(ports, ", ")
	case "Ingress", "IngressRoute", "HTTPRoute":
		if err := g.routes(id, ns, d); err != nil {
			return err
		}
	case "Gateway":
		// Parent of HTTPRoute; do not infer routes from a shared namespace.
	case "Pod":
		n.labels = d.Metadata.Labels
	default:
		type workload struct{ Template struct{ Metadata metadata } }
		var spec struct {
			workload    `yaml:",inline"`
			JobTemplate struct{ Spec workload } `yaml:"jobTemplate"`
		}
		if d.Spec.Decode(&spec) != nil {
			return invalidSpec
		}
		n.labels = spec.Template.Metadata.Labels
		if d.Kind == "CronJob" {
			n.labels = spec.JobTemplate.Spec.Template.Metadata.Labels
		}
	}
	return g.add(id, n)
}

type ref struct {
	Name, Kind, Group, Namespace, Port string
}

type ingressBackend struct {
	Service struct {
		Name string
		Port struct{ Number, Name string }
	}
}

var simplePath = regexp.MustCompile(`^/[a-zA-Z0-9_./~-]*$`)
var traefikPath = regexp.MustCompile(`Path(Prefix)?\(\s*[\x60"](/[a-zA-Z0-9_./~-]*)[\x60"]\s*\)`)

func (g *graph) routes(id, ns string, d document) error {
	var r struct {
		Default *ingressBackend `yaml:"defaultBackend"`
		Parents []ref           `yaml:"parentRefs"`
		Rules   []struct {
			HTTP struct {
				Paths []struct {
					Path    string
					Backend ingressBackend
				}
			}
			Backends []ref `yaml:"backendRefs"`
			Matches  []struct{ Path struct{ Value string } }
		}
		Routes []struct {
			Match    string
			Services []ref
		}
	}
	if d.Spec.Decode(&r) != nil {
		return invalidSpec
	}

	// Never emit full hostnames, header predicates or raw Traefik expressions.
	backend := func(v ref, path string) {
		if v.Group != "" || (v.Kind != "" && v.Kind != "Service") || !validName.MatchString(v.Name) {
			g.warn("%s: 通常の Service 以外の転送先を省略", id)
			return
		}
		if v.Namespace == "" {
			v.Namespace = ns
		}
		if !validName.MatchString(v.Namespace) {
			g.warn("%s: 無効な参照先 namespace", id)
			return
		}
		if v.Namespace != ns {
			g.warn("%s: 別 namespace の参照を表示。許可や到達性は未確認です", id)
		}
		if !simplePath.MatchString(path) {
			path = ""
		}
		if validName.MatchString(v.Port) {
			path = strings.TrimSpace(path + " :" + v.Port)
		}
		g.link(id, kubeID(v.Namespace, "Service", v.Name), "-->", path)
	}
	ingress := func(v ingressBackend, path string) {
		port := v.Service.Port.Number
		if port == "" {
			port = v.Service.Port.Name
		}
		backend(ref{Name: v.Service.Name, Port: port}, path)
	}
	switch d.Kind {
	case "Ingress":
		if r.Default != nil {
			ingress(*r.Default, "")
		}
		for _, rule := range r.Rules {
			for _, p := range rule.HTTP.Paths {
				ingress(p.Backend, p.Path)
			}
		}
	case "IngressRoute":
		for _, route := range r.Routes {
			path := ""
			if m := traefikPath.FindAllStringSubmatch(route.Match, -1); len(m) == 1 && !strings.ContainsAny(route.Match, "!|") {
				path = m[0][2]
			}
			for _, service := range route.Services {
				backend(service, path)
			}
		}
	case "HTTPRoute":
		for _, parent := range r.Parents {
			if parent.Namespace == "" {
				parent.Namespace = ns
			}
			if (parent.Group == "" || parent.Group == "gateway.networking.k8s.io") &&
				(parent.Kind == "" || parent.Kind == "Gateway") &&
				validName.MatchString(parent.Namespace) && validName.MatchString(parent.Name) {
				g.link(kubeID(parent.Namespace, "Gateway", parent.Name), id, "-->", "")
			} else {
				g.warn("%s: 対象外の parentRef を省略", id)
			}
		}
		for _, rule := range r.Rules {
			for _, v := range rule.Backends {
				if len(rule.Matches) == 0 {
					backend(v, "")
				}
				for _, match := range rule.Matches {
					backend(v, match.Path.Value)
				}
			}
		}
	}
	return nil
}
