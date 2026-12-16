// Package dockernel provides a zero-dependency Go net/http middleware
// exposing /__docos/manifest for DocKernel live product discovery.
package dockernel

import (
	"encoding/json"
	"net/http"
	"time"
)

type RouteSpec struct {
	Method string `json:"method"`
	Path   string `json:"path"`
}

type InspectorConfig struct {
	AppName     string      `json:"appName"`
	AppVersion  string      `json:"appVersion"`
	Environment string      `json:"environment"`
	Roles       []string    `json:"roles"`
	Routes      []RouteSpec `json:"routes"`
}

func Middleware(cfg InspectorConfig, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/__docos/manifest" && r.Method == http.MethodGet {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"sdk":         "dockernel-inspector-go",
				"version":     "0.1.0",
				"appName":     cfg.AppName,
				"appVersion":  cfg.AppVersion,
				"environment": cfg.Environment,
				"roles":       cfg.Roles,
				"routes":      cfg.Routes,
				"exposedAt":   time.Now().UTC().Format(time.RFC3339),
			})
			return
		}
		if next != nil {
			next.ServeHTTP(w, r)
		}
	})
}
