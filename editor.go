//go:build !js

package main

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"encoding/xml"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
)

// The checked-in, self-contained asset is also the standalone local editor.
// No Node toolchain, listener, outbound request or remote service at runtime.
//
//go:embed editor/index.html
var editorHTML string

const editorScript = `<script type="application/json" id="koseizu-document">`
const editorMaxBytes = 4 << 20

type editorDocument struct {
	Name string `json:"name"`
	SVG  string `json:"svg"`
}

func writeEditor(path, name, svg string, output io.Writer) error {
	if len(svg) > editorMaxBytes {
		return errors.New("エディタでは 4 MB 以内の SVG を指定してください")
	}
	result := editorHTML
	if svg != "" {
		if name == "" {
			name = "koseizu.svg"
			if path != "" {
				name = strings.TrimSuffix(filepath.Base(path), filepath.Ext(path)) + ".svg"
			}
		}
		// Keep the default HTML escaping. Never inject literal SVG or a filename
		// into executable script, even if a pasted label contains </script>.
		data, err := json.Marshal(editorDocument{Name: name, SVG: svg})
		if err != nil {
			return err
		}
		marker := editorScript + "null</script>"
		if strings.Count(result, marker) != 1 {
			return errors.New("エディタの埋め込み位置が見つかりません。editor を再ビルドしてください")
		}
		result = strings.Replace(result, marker, editorScript+string(data)+"</script>", 1)
	}
	if path != "" {
		return saveDiagram(path, result)
	}
	_, err := io.WriteString(output, result)
	return err
}

// Check the file envelope before replacing a previous HTML file. The browser
// checks every SVG attribute and the connection graph before mounting it.
func readDiagramSVG(path string) (string, error) {
	info, err := os.Lstat(path)
	if err != nil {
		return "", err
	}
	if !info.Mode().IsRegular() || info.Size() > editorMaxBytes {
		return "", errors.New("4 MB 以内の通常の SVG ファイルを指定してください")
	}
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, editorMaxBytes+1))
	if err != nil {
		return "", err
	}
	bad := errors.New("koseizu の単体 SVG を指定してください")
	dec := xml.NewDecoder(bytes.NewReader(data))
	seen := map[string]bool{}
	depth, roots := 0, 0
	for {
		token, err := dec.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return "", bad
		}
		switch tok := token.(type) {
		case xml.StartElement:
			if tok.Name.Space != "http://www.w3.org/2000/svg" || depth > 12 {
				return "", bad
			}
			switch tok.Name.Local {
			case "svg":
				if depth != 0 || roots != 0 {
					return "", bad
				}
				roots++
			case "g", "rect", "text", "circle", "ellipse", "path", "title":
				if depth == 0 {
					return "", bad
				}
			default:
				return "", bad
			}
			for _, a := range tok.Attr {
				k := strings.ToLower(a.Name.Local)
				if strings.HasPrefix(k, "on") || k == "href" || k == "style" || strings.Contains(strings.ToLower(a.Value), "url(") {
					return "", bad
				}
				if depth == 1 && k == "id" && (tok.Name.Local == "g" || (tok.Name.Local == "rect" && a.Value == "canvas")) {
					seen[a.Value] = true
				}
			}
			depth++
		case xml.EndElement:
			depth--
		case xml.Directive:
			return "", bad
		case xml.ProcInst:
			if tok.Target != "xml" {
				return "", bad
			}
		case xml.CharData:
			if depth == 0 && len(bytes.TrimSpace(tok)) != 0 {
				return "", bad
			}
		}
	}
	for _, layer := range []string{"canvas", "boundaries", "resources", "connections", "edgeLabels"} {
		if !seen[layer] {
			return "", bad
		}
	}
	return string(data), nil
}
