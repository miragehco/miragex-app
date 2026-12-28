package main

import (
	"embed"
	"io/fs"

	"github.com/miragehco/miragex-core/core/webui"
)

//go:embed all:dist
var embeddedWebDist embed.FS

func init() {
	if sub, err := fs.Sub(embeddedWebDist, "dist"); err == nil {
		webui.SetFS(sub)
	}
}
