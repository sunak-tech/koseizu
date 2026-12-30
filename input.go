package main

import (
	"errors"
	"fmt"
	"io"

	"go.yaml.in/yaml/v3"
)

// Both the CLI and the browser supply readers. Neither the parser nor the
// layout engine needs filesystem, clipboard, network, or editor access.
func (g *graph) read(r io.Reader, source string) error {
	dec := yaml.NewDecoder(r)
	for i := 1; ; i++ {
		var doc document
		err := dec.Decode(&doc)
		if err == io.EOF {
			return nil
		}
		if err != nil {
			// Decoder errors may contain excerpts of the input. Do not echo them.
			return fmt.Errorf("%s (文書 %d): YAML を読み込めません。構文とフィールドの型を確認してください", source, i)
		}
		if err := g.ingest(doc); err != nil {
			return fmt.Errorf("%s (文書 %d): %w", source, i, err)
		}
	}
}

func (g *graph) readSupplement(r io.Reader) error {
	var s supplement
	dec := yaml.NewDecoder(r)
	dec.KnownFields(true)
	if dec.Decode(&s) != nil || dec.Decode(&struct{}{}) != io.EOF {
		return errors.New("補足ファイルは nodes / rename / links / icons / groups を使った1つの YAML 文書にしてください")
	}
	return g.annotate(s)
}
