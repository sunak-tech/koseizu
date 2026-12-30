//go:build !js

// koseizu converts local manifests to Mermaid, SVG or an offline SVG editor.
package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
)

func (g *graph) load(path string, stdin io.Reader) error {
	if path == "-" {
		return g.read(stdin, "stdin")
	}
	return filepath.WalkDir(path, func(file string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if file != path && (strings.HasPrefix(d.Name(), ".") || d.Name() == "node_modules" || d.Name() == "vendor") {
				return filepath.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() {
			if file == path {
				return errors.New("通常ファイル、ディレクトリ、または標準入力 - を指定してください")
			}
			return nil
		}
		name := strings.ToLower(d.Name())
		wrangler := name == "wrangler.json" || name == "wrangler.jsonc"
		if name == "wrangler.toml" {
			g.warn("wrangler.toml は対象外です。wrangler.json または wrangler.jsonc を指定してください")
			return nil
		}
		if file != path && !wrangler {
			ext := strings.ToLower(filepath.Ext(file))
			if strings.HasPrefix(d.Name(), ".") || (ext != ".yaml" && ext != ".yml") {
				return nil
			}
		}
		f, err := os.Open(file)
		if err != nil {
			return err
		}
		defer f.Close()
		if wrangler {
			return g.wrangler(f, file)
		}
		return g.read(f, file)
	})
}

func (g *graph) extra(path string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	return g.readSupplement(f)
}

// Build the complete diagram first, then replace the named output atomically.
// Never truncate an earlier diagram on invalid input or a failed write.
func saveDiagram(path, data string) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".koseizu-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, writeErr := io.WriteString(f, data)
	closeErr := f.Close()
	if writeErr != nil {
		return writeErr
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), path)
}

func run(args []string, input io.Reader, output, diag io.Writer) error {
	flags := flag.NewFlagSet("koseizu", flag.ContinueOnError)
	flags.SetOutput(diag)
	clip := flags.Bool("copy", false, "標準出力の代わりにクリップボードへコピー (Wayland / wl-copy)")
	format := flags.String("format", "", "flowchart (既定) / architecture (Mermaid) / svg / html (編集用)")
	outPath := flags.String("o", "", "図の保存先 (.html / .svg / .mmd / .md)。同名の出力は更新")
	md := flags.Bool("md", false, "README 用の Mermaid コードブロックで出力")
	extra := flags.String("extra", "", "発表用の追加要素・表示名・接続を定義した YAML")
	flags.Usage = func() {
		fmt.Fprintln(diag, "使い方: koseizu [オプション] <compose.yaml | k8s/ | wrangler.jsonc | ファイル... | ->")
		fmt.Fprintln(diag, "編集:   koseizu -o demo.html -extra examples/hackathon.yaml examples/k8s")
		fmt.Fprintln(diag, "再編集: koseizu -o board.html demo.svg")
		fmt.Fprintln(diag, "例:     koseizu -o demo.svg -extra examples/cloudflare/web.yaml examples/cloudflare/web")
		flags.PrintDefaults()
	}
	if err := flags.Parse(args); err != nil {
		return err
	}
	if *outPath != "" {
		if *clip {
			return errors.New("-o と -copy は別々に指定してください")
		}
		switch strings.ToLower(filepath.Ext(*outPath)) {
		case ".html":
			if *format != "" && *format != "html" {
				return errors.New(".html には -format html を指定してください")
			}
			*format = "html"
		case ".svg":
			if *format != "" && *format != "svg" {
				return errors.New(".svg には -format svg を指定してください")
			}
			*format = "svg"
		case ".md", ".mmd":
			if *format == "html" {
				return errors.New("エディタの出力先は .html にしてください")
			}
			if *format == "svg" {
				return errors.New("SVG の出力先は .svg にしてください")
			}
			if strings.EqualFold(filepath.Ext(*outPath), ".md") {
				*md = true
			} else if *md {
				return errors.New("-md の出力先は .md にしてください")
			}
		default:
			return errors.New("保存先の拡張子は .html / .svg / .md / .mmd のいずれかにしてください")
		}
	}
	if *format == "" {
		*format = "flowchart"
	}
	if *format != "flowchart" && *format != "svg" && *format != "architecture" && *format != "html" {
		return errors.New("-format は flowchart / architecture / svg / html から選んでください")
	}
	if *format == "html" {
		if *clip || *md {
			return errors.New("編集用 HTML は -copy や -md と一緒に使えません")
		}
		if flags.NArg() == 0 && *extra == "" {
			return writeEditor(*outPath, "", "", output)
		}
		for _, path := range flags.Args() {
			if strings.EqualFold(filepath.Ext(path), ".svg") {
				if flags.NArg() != 1 || *extra != "" {
					return errors.New("既存の SVG は1ファイルだけ指定してください。-extra はマニフェスト用です")
				}
				svg, err := readDiagramSVG(path)
				if err != nil {
					return err
				}
				return writeEditor(*outPath, filepath.Base(path), svg, output)
			}
		}
	}
	if *format == "svg" && *md {
		return errors.New("-md は Mermaid 用です。SVG は > demo.svg で保存してください")
	}
	if flags.NArg() == 0 && *extra == "" {
		flags.Usage()
		return errors.New("入力が必要です。標準入力は - で指定します")
	}
	g := newGraph()
	for _, path := range flags.Args() {
		if err := g.load(path, input); err != nil {
			return err
		}
	}
	g.resolve()
	for _, w := range slices.Sorted(maps.Keys(g.warnings)) {
		fmt.Fprintln(diag, "注意:", w)
	}
	if len(g.nodes) == 0 && flags.NArg() > 0 {
		return errors.New("描画できる Compose・Kubernetes・Wrangler のリソースがありません")
	}
	if *extra != "" {
		if err := g.extra(*extra); err != nil {
			return err
		}
	}
	if len(g.nodes) == 0 {
		return errors.New("単独の補足ファイルには nodes が必要です")
	}
	d, err := g.diagram()
	if err != nil {
		return err
	}
	var result string
	mime := "text/plain;charset=utf-8"
	switch *format {
	case "html":
		return writeEditor(*outPath, "", d.svg(), output)
	case "svg":
		result = d.svg()
		mime = "image/svg+xml"
	case "architecture":
		result = d.architecture()
	default:
		result = d.mermaid()
	}
	if *md {
		result = "```mermaid\n" + result + "```\n"
	}
	if *outPath != "" {
		return saveDiagram(*outPath, result)
	}
	if *clip {
		cmd := exec.Command("wl-copy", "--type", mime)
		cmd.Stdin = strings.NewReader(result)
		cmd.Stderr = os.Stderr
		if err := cmd.Run(); err != nil {
			return fmt.Errorf("コピー失敗 (-copy を外すと標準出力): %w", err)
		}
		fmt.Fprintf(diag, "コピーしました: 図形 %d、接続 %d\n", len(g.nodes), len(g.edges))
		return nil
	}
	_, err = io.WriteString(output, result)
	return err
}

func main() {
	if err := run(os.Args[1:], os.Stdin, os.Stdout, os.Stderr); err != nil && !errors.Is(err, flag.ErrHelp) {
		fmt.Fprintln(os.Stderr, "koseizu:", err)
		os.Exit(1)
	}
}
