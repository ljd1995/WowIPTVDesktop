package services

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

type ProxyServer struct {
	server  *http.Server
	port    int
	origins sync.Map
}

func NewProxyServer() *ProxyServer {
	return &ProxyServer{}
}

func (p *ProxyServer) Port() int {
	return p.port
}

func (p *ProxyServer) Origin() string {
	return fmt.Sprintf("http://127.0.0.1:%d", p.port)
}

func (p *ProxyServer) Start() error {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return fmt.Errorf("proxy listen: %w", err)
	}
	p.port = ln.Addr().(*net.TCPAddr).Port

	mux := http.NewServeMux()
	mux.HandleFunc("/proxy", p.handleProxy)
	mux.HandleFunc("/proxy-origin", p.handleProxyOrigin)

	p.server = &http.Server{
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}
	go p.server.Serve(ln)
	return nil
}

func (p *ProxyServer) Stop() {
	if p.server != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		p.server.Shutdown(ctx)
	}
}

func (p *ProxyServer) handleProxy(w http.ResponseWriter, r *http.Request) {
	target := r.URL.Query().Get("url")
	if target == "" {
		http.Error(w, "missing url", http.StatusBadRequest)
		return
	}

	decoded, err := url.QueryUnescape(target)
	if err != nil {
		decoded = target
	}

	p.proxyFetch(w, r, decoded)
}

func (p *ProxyServer) handleProxyOrigin(w http.ResponseWriter, r *http.Request) {
	target := r.URL.Query().Get("url")
	if target == "" {
		http.Error(w, "missing url", http.StatusBadRequest)
		return
	}

	p.proxyFetch(w, r, target)
}

func (p *ProxyServer) proxyFetch(w http.ResponseWriter, r *http.Request, target string) {
	proxyReq, err := http.NewRequestWithContext(r.Context(), http.MethodGet, target, nil)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	// Use custom UA from query param if provided
	customUA := r.URL.Query().Get("ua")
	if customUA != "" {
		proxyReq.Header.Set("User-Agent", customUA)
	}

	// Forward headers from original request
	for key, values := range r.Header {
		lk := strings.ToLower(key)
		if lk == "host" || lk == "origin" || lk == "referer" ||
			lk == "sec-fetch-dest" || lk == "sec-fetch-mode" || lk == "sec-fetch-site" ||
			lk == "accept-encoding" {
			continue
		}
		// When custom UA is set, skip forwarding browser's User-Agent
		if customUA != "" && lk == "user-agent" {
			continue
		}
		for _, v := range values {
			proxyReq.Header.Add(key, v)
		}
	}

	// Do NOT set User-Agent by default — the server at live.catvod.com
	// returns fake content when it detects a browser UA string.

	resp, err := http.DefaultClient.Do(proxyReq)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	// Forward response headers
	for key, values := range resp.Header {
		lk := strings.ToLower(key)
		if lk == "transfer-encoding" || lk == "content-encoding" {
			continue
		}
		for _, v := range values {
			w.Header().Add(key, v)
		}
	}
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	w.Header().Set("Pragma", "no-cache")
	w.WriteHeader(resp.StatusCode)
	io.Copy(w, resp.Body)
}
