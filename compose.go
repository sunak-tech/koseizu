package main

import (
	"errors"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strings"

	"go.yaml.in/yaml/v3"
)

type composeService struct {
	DependsOn yaml.Node `yaml:"depends_on"`
	Networks  yaml.Node
	Ports     []yaml.Node
}

// Both the short sequence form and the long mapping form use service/network names.
func keys(n yaml.Node) ([]string, error) {
	if n.Kind == 0 || n.Tag == "!!null" {
		return nil, nil
	}
	if n.Kind == yaml.AliasNode && n.Alias != nil {
		n = *n.Alias
	}
	var names []string
	switch n.Kind {
	case yaml.SequenceNode:
		if n.Decode(&names) != nil {
			return nil, errors.New("名前のリストを解釈できません")
		}
	case yaml.MappingNode:
		var m map[string]yaml.Node
		if n.Decode(&m) != nil {
			return nil, errors.New("名前のマップを解釈できません")
		}
		names = slices.Sorted(maps.Keys(m))
	default:
		return nil, errors.New("リストまたはマップが必要です")
	}
	for _, name := range names {
		if !validName.MatchString(name) {
			return nil, errors.New("名前が未展開または不正です")
		}
	}
	return names, nil
}

var portRange = regexp.MustCompile(`^[0-9]{1,5}(-[0-9]{1,5})?$`)

func portLabel(source, target, protocol string) string {
	s := source + " → " + target
	if protocol != "" && !strings.EqualFold(protocol, "TCP") {
		s += "/" + strings.ToLower(protocol)
	}
	return s
}

func composePort(n yaml.Node) (string, bool) {
	var p struct{ Published, Target, Protocol string }
	if n.Kind == yaml.AliasNode && n.Alias != nil {
		n = *n.Alias
	}
	switch n.Kind {
	case yaml.ScalarNode:
		if strings.Contains(n.Value, "$") {
			return "", false
		}
		raw, protocol, _ := strings.Cut(n.Value, "/")
		parts := strings.Split(raw, ":")
		p.Protocol, p.Target = protocol, parts[len(parts)-1]
		// Take only the port pair, never the bound IP (including IPv6).
		if len(parts) >= 2 {
			p.Published = parts[len(parts)-2]
		}
	case yaml.MappingNode:
		if n.Decode(&p) != nil {
			return "", false
		}
	default:
		return "", false
	}
	if !portRange.MatchString(p.Target) || (p.Published != "" && !portRange.MatchString(p.Published)) {
		return "", false
	}
	if p.Published == "" {
		p.Published = "auto"
	}
	switch strings.ToLower(p.Protocol) {
	case "", "tcp", "udp", "sctp":
		return portLabel(p.Published, p.Target, p.Protocol), true
	}
	return "", false
}

func (g *graph) compose(services map[string]composeService) error {
	if g.hasCompose {
		return errors.New("Compose が複数あります。1プロジェクトずつ渡すか docker compose config で統合してください")
	}
	g.hasCompose = true
	for _, name := range slices.Sorted(maps.Keys(services)) {
		if !validName.MatchString(name) {
			return errors.New("Compose サービス名が未展開または不正です")
		}
		s := services[name]
		id := "c_" + escapeID.Replace(name)
		var ports []string
		for _, p := range s.Ports {
			if label, ok := composePort(p); ok {
				ports = append(ports, label)
			} else {
				g.warn("%s: ポートを解釈できません。変数展開が必要なら docker compose config の出力を渡してください", id)
			}
		}
		slices.Sort(ports)
		if err := g.add(id, node{kind: "Compose", name: name, ports: strings.Join(ports, ", ")}); err != nil {
			return err
		}
		deps, err := keys(s.DependsOn)
		if err != nil {
			return fmt.Errorf("%s depends_on: %w", id, err)
		}
		for _, dep := range deps {
			g.link(id, "c_"+escapeID.Replace(dep), "-.->", "depends_on")
		}
		nets, err := keys(s.Networks)
		if err != nil {
			return fmt.Errorf("%s networks: %w", id, err)
		}
		for _, net := range nets {
			nid := "net_" + escapeID.Replace(net)
			g.nodes[nid] = node{kind: "Network", name: net}
			g.link(id, nid, "---", "")
		}
	}
	return nil
}
