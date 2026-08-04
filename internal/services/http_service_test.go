package services

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestBuildURL(t *testing.T) {
	got := buildURL("http://h/player_api.php", map[string]string{"username": "a b", "password": "p%q"})
	want := "http://h/player_api.php?password=p%25q&username=a%20b"
	if got != want {
		t.Fatalf("got %q want %q", got, want)
	}
	if buildURL("http://h?x=1", map[string]string{"y": "2"}) != "http://h?x=1&y=2" {
		t.Fatal("existing query sep must be &")
	}
	if buildURL("http://h", nil) != "http://h" {
		t.Fatal("empty query must return base unchanged")
	}
}

func TestHttpRequestCacheHit(t *testing.T) {
	var calls int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"ok":true}`))
	}))
	defer srv.Close()
	h := NewHttpService()
	r1, err := h.HttpRequest(srv.URL, nil, 5000, "GET")
	if err != nil || !r1.Ok || r1.Body != `{"ok":true}` {
		t.Fatalf("first call failed: %+v %v", r1, err)
	}
	r2, err := h.HttpRequest(srv.URL, nil, 5000, "GET")
	if err != nil || r2.Body != r1.Body {
		t.Fatalf("second call failed: %+v %v", r2, err)
	}
	if calls != 1 {
		t.Fatalf("expected 1 server call, got %d", calls)
	}
}

func TestHttpRequestCacheExpiry(t *testing.T) {
	var calls int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Write([]byte(`ok`))
	}))
	defer srv.Close()
	h := NewHttpService()
	h.maxAge = 10 * time.Millisecond
	if _, err := h.HttpRequest(srv.URL, nil, 5000, "GET"); err != nil {
		t.Fatal(err)
	}
	time.Sleep(20 * time.Millisecond)
	if _, err := h.HttpRequest(srv.URL, nil, 5000, "GET"); err != nil {
		t.Fatal(err)
	}
	if calls != 2 {
		t.Fatalf("expected 2 server calls after expiry, got %d", calls)
	}
}

func TestHttpImageNon2xx(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "nope", http.StatusNotFound)
	}))
	defer srv.Close()
	h := NewHttpService()
	_, err := h.HttpImage(srv.URL)
	if err == nil || !strings.Contains(err.Error(), "HTTP 404") {
		t.Fatalf("expected HTTP 404 error, got %v", err)
	}
}

func TestHttpImageBase64(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		w.Write([]byte{0x89, 0x50, 0x4E, 0x47})
	}))
	defer srv.Close()
	h := NewHttpService()
	img, err := h.HttpImage(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	if img.Mime != "image/png" || img.Base64 != "iVBORw==" {
		t.Fatalf("got %+v", img)
	}
}
