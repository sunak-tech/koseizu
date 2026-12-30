//go:build js && wasm

package main

import (
	"encoding/json"
	"syscall/js"
)

// The host runs one conversion in a dedicated Web Worker, then terminates
// it. It is not a server, and the CLI's embedded HTML is not part of Wasm.
func renderJS(_ js.Value, args []js.Value) (result any) {
	const invalid = `{"error":"入力を解析できませんでした。形式とサイズを確認してください。"}`
	defer func() {
		if recover() != nil {
			result = invalid
		}
	}()
	var files []browserFile
	if len(args) != 1 || json.Unmarshal([]byte(args[0].String()), &files) != nil {
		return invalid
	}
	rendered, err := generateInBrowser(files)
	if err != nil {
		b, _ := json.Marshal(map[string]string{"error": err.Error()})
		return string(b)
	}
	b, err := json.Marshal(rendered)
	if err != nil {
		return invalid
	}
	return string(b)
}

func main() {
	js.Global().Set("koseizuGenerate", js.FuncOf(renderJS))
	select {}
}
