package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
)

// Only read the resource topology. Account IDs, vars, secrets, domains,
// resource UUIDs and local paths are not part of this model.
type cfBinding struct {
	Binding, Service, Name, Queue string
	Database                      string `json:"database_name"`
	Bucket                        string `json:"bucket_name"`
	Class                         string `json:"class_name"`
	Script                        string `json:"script_name"`
	Dead                          string `json:"dead_letter_queue"`
}

type cfConfig struct {
	Name     string
	Pages    string `json:"pages_build_output_dir"`
	Assets   *struct{ Binding string }
	Services []cfBinding
	D1       []cfBinding                    `json:"d1_databases"`
	KV       []cfBinding                    `json:"kv_namespaces"`
	R2       []cfBinding                    `json:"r2_buckets"`
	Objects  struct{ Bindings []cfBinding } `json:"durable_objects"`
	Queues   struct{ Producers, Consumers []cfBinding }
	Env      map[string]json.RawMessage
}

// Replace comments and trailing commas outside JSON strings. Leave escapes
// and URL-like strings untouched; encoding/json still validates the result.
func cleanJSONC(data []byte) []byte {
	data = bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf})
	quoted := false
	last := -1
	for i := 0; i < len(data); i++ {
		c := data[i]
		if quoted {
			if c == '\\' {
				i++
				continue
			}
			if c == '"' {
				quoted = false
				last = i
			}
			continue
		}
		if c == '"' {
			quoted = true
			continue
		}
		if c == '/' && i+1 < len(data) {
			switch data[i+1] {
			case '/':
				for i < len(data) && data[i] != '\n' && data[i] != '\r' {
					data[i] = ' '
					i++
				}
				continue
			case '*':
				n := bytes.Index(data[i+2:], []byte("*/"))
				if n < 0 {
					return nil
				}
				end := i + 4 + n
				for ; i < end; i++ {
					data[i] = ' '
				}
				i--
				continue
			}
		}
		if c == ' ' || c == '\t' || c == '\n' || c == '\r' {
			continue
		}
		if (c == '}' || c == ']') && last >= 0 && data[last] == ',' {
			data[last] = ' '
		}
		last = i
	}
	return data
}

func (g *graph) wrangler(r io.Reader, path string) error {
	const maxSize = 8 << 20
	data, err := io.ReadAll(io.LimitReader(r, maxSize+1))
	if err != nil {
		return err
	}
	if len(data) > maxSize {
		return fmt.Errorf("%s: Wrangler 設定が 8 MiB を超えています", path)
	}
	if strings.HasSuffix(strings.ToLower(path), ".jsonc") {
		data = cleanJSONC(data)
	}
	var cfg cfConfig
	if json.Unmarshal(data, &cfg) != nil || !validName.MatchString(cfg.Name) {
		return fmt.Errorf("%s: Wrangler 設定の構文と name を確認してください", path)
	}
	if cfg.Pages != "" {
		return fmt.Errorf("%s: Pages 用設定は対象外です。Workers 用設定を指定してください", path)
	}
	if g.workers == nil {
		g.workers = map[string]bool{}
	}
	if g.workers[cfg.Name] {
		return fmt.Errorf("Worker の name が重複しています: %s", cfg.Name)
	}
	g.workers[cfg.Name] = true
	if len(cfg.Env) > 0 {
		g.warn("%s: env 別の設定は含めず、トップレベルのバインディングだけを使用しました", cfg.Name)
	}

	// All files in one invocation describe one environment/account. Named
	// resources can be shared. A binding without a name stays Worker-local.
	resource := func(id, kind, name, icon string) string {
		g.nodes[id] = node{kind: kind, name: name, icon: icon}
		return id
	}
	worker := func(name string) string {
		return resource("cf_worker_"+escapeID.Replace(name), "Worker", name, "worker")
	}
	queue := func(name string) string {
		return resource("cf_queue_"+escapeID.Replace(name), "Queues", name, "queue")
	}
	bad := errors.New("Wrangler のバインディング名または参照先が不正です")
	src := worker(cfg.Name)
	owner := escapeID.Replace(cfg.Name)
	if cfg.Assets != nil {
		label := cfg.Assets.Binding
		arrow := "-->"
		if label == "" {
			label = "同梱"
			arrow = "---"
		} else if !validName.MatchString(label) {
			return bad
		}
		g.link(src, resource("cf_assets_"+owner, "Static Assets", "HTML / JS", "browser"), arrow, label)
	}
	for _, b := range cfg.Services {
		if !validName.MatchString(b.Binding) || !validName.MatchString(b.Service) {
			return bad
		}
		g.link(src, worker(b.Service), "-->", b.Binding)
	}
	for _, t := range []struct {
		list               []cfBinding
		prefix, kind, icon string
	}{
		{cfg.D1, "cf_d1_", "D1", "database"},
		{cfg.KV, "cf_kv_", "Workers KV", "cache"},
		{cfg.R2, "cf_r2_", "R2", "disk"},
	} {
		for _, b := range t.list {
			if !validName.MatchString(b.Binding) {
				return bad
			}
			name := ""
			switch t.kind {
			case "D1":
				name = b.Database
			case "R2":
				name = b.Bucket
			}
			key := owner + "_" + escapeID.Replace(b.Binding)
			if name != "" {
				if !validName.MatchString(name) {
					return bad
				}
				key = escapeID.Replace(name)
			} else {
				name = b.Binding
			}
			g.link(src, resource(t.prefix+key, t.kind, name, t.icon), "-->", b.Binding)
		}
	}
	for _, b := range cfg.Objects.Bindings {
		if b.Script == "" {
			b.Script = cfg.Name
		}
		if !validName.MatchString(b.Name) || !validName.MatchString(b.Class) || !validName.MatchString(b.Script) {
			return bad
		}
		id := "cf_do_" + escapeID.Replace(b.Script) + "_" + escapeID.Replace(b.Class)
		g.link(src, resource(id, "Durable Objects", b.Class, "room"), "-->", b.Name)
	}
	for _, b := range cfg.Queues.Producers {
		if !validName.MatchString(b.Binding) || !validName.MatchString(b.Queue) {
			return bad
		}
		g.link(src, queue(b.Queue), "-.->", b.Binding)
	}
	for _, b := range cfg.Queues.Consumers {
		if !validName.MatchString(b.Queue) {
			return bad
		}
		id := queue(b.Queue)
		g.link(id, src, "-.->", "配信")
		if b.Dead != "" {
			if !validName.MatchString(b.Dead) {
				return bad
			}
			g.link(id, queue(b.Dead), "-.->", "再試行上限")
		}
	}
	return nil
}
