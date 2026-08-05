package services

import (
	"encoding/base64"
	"fmt"
	"hash/fnv"
	"io"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"
)

type HttpResponse struct {
	Ok          bool   `json:"ok"`
	Status      int    `json:"status"`
	Body        string `json:"body"`
	ContentType string `json:"contentType"`
}

type ImageResponse struct {
	Base64 string `json:"base64"`
	Mime   string `json:"mime"`
}

type cacheEntry struct {
	created     time.Time
	body        []byte
	contentType string
}

type HttpService struct {
	mu       sync.Mutex
	cache    map[uint64]cacheEntry
	maxAge   time.Duration
	imageAge time.Duration
}

func NewHttpService() *HttpService {
	return &HttpService{
		cache:    make(map[uint64]cacheEntry),
		maxAge:   300 * time.Second,
		imageAge: 3600 * time.Second,
	}
}

func (h *HttpService) cacheKey(s string) uint64 {
	sum := fnv.New64a()
	sum.Write([]byte(s))
	return sum.Sum64()
}

func (h *HttpService) cacheGet(key uint64, maxAge time.Duration) ([]byte, string, bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	e, ok := h.cache[key]
	if !ok || time.Since(e.created) > maxAge {
		return nil, "", false
	}
	return e.body, e.contentType, true
}

func (h *HttpService) cachePut(key uint64, body []byte, contentType string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.cache) >= 200 {
		var oldestKey uint64
		var oldest time.Time
		first := true
		for k, e := range h.cache {
			if first || e.created.Before(oldest) {
				oldest, oldestKey, first = e.created, k, false
			}
		}
		delete(h.cache, oldestKey)
	}
	h.cache[key] = cacheEntry{created: time.Now(), body: body, contentType: contentType}
}

func buildURL(base string, query map[string]string) string {
	if len(query) == 0 {
		return base
	}
	keys := make([]string, 0, len(query))
	for k := range query {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, k+"="+urlencode(query[k]))
	}
	sep := "?"
	if strings.Contains(base, "?") {
		sep = "&"
	}
	return base + sep + strings.Join(parts, "&")
}

func urlencode(s string) string {
	const hex = "0123456789ABCDEF"
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case c >= 'a' && c <= 'z', c >= 'A' && c <= 'Z', c >= '0' && c <= '9',
			c == '-', c == '_', c == '.', c == '~':
			b.WriteByte(c)
		default:
			b.WriteByte('%')
			b.WriteByte(hex[c>>4])
			b.WriteByte(hex[c&0xF])
		}
	}
	return b.String()
}

func (h *HttpService) HttpRequest(url string, query map[string]string, timeoutMs int64, method string, userAgent string) (HttpResponse, error) {
	full := buildURL(url, query)
	key := h.cacheKey(full)
	if body, ct, ok := h.cacheGet(key, h.maxAge); ok {
		return HttpResponse{Ok: true, Status: 200, Body: string(body), ContentType: ct}, nil
	}
	timeout := 30 * time.Second
	if timeoutMs > 0 {
		timeout = time.Duration(timeoutMs) * time.Millisecond
	}
	client := &http.Client{Timeout: timeout}
	req, err := http.NewRequest(http.MethodGet, full, nil)
	if err != nil {
		return HttpResponse{}, err
	}
	req.Header.Set("User-Agent", userAgent)
	resp, err := client.Do(req)
	if err != nil {
		return HttpResponse{}, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return HttpResponse{}, err
	}
	ct := resp.Header.Get("Content-Type")
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		h.cachePut(key, body, ct)
	}
	return HttpResponse{
		Ok:          resp.StatusCode >= 200 && resp.StatusCode < 300,
		Status:      resp.StatusCode,
		Body:        string(body),
		ContentType: ct,
	}, nil
}

type HeadResponse struct {
	Ok          bool   `json:"ok"`
	Status      int    `json:"status"`
	ContentType string `json:"contentType"`
}

func (h *HttpService) HttpHead(url string, userAgent string) (HeadResponse, error) {
	if userAgent == "" {
		userAgent = "WowIPTV/0.1"
	}
	client := &http.Client{
		Timeout:       5 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error { return http.ErrUseLastResponse },
	}
	cur := url
	for i := 0; i < 10; i++ {
		req, err := http.NewRequest(http.MethodHead, cur, nil)
		if err != nil {
			return HeadResponse{}, err
		}
		req.Header.Set("User-Agent", userAgent)
		resp, err := client.Do(req)
		if err != nil {
			return HeadResponse{}, err
		}
		io.Copy(io.Discard, resp.Body)
		resp.Body.Close()
		ct := resp.Header.Get("Content-Type")
		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			return HeadResponse{Ok: true, Status: resp.StatusCode, ContentType: ct}, nil
		}
		loc := resp.Header.Get("Location")
		if loc == "" {
			return HeadResponse{Ok: false, Status: resp.StatusCode, ContentType: ct}, nil
		}
		if loc[0] == '/' {
			cur = resp.Request.URL.Scheme + "://" + resp.Request.URL.Host + loc
		} else {
			cur = loc
		}
	}
	return HeadResponse{Ok: false, Status: 0, ContentType: ""}, fmt.Errorf("too many redirects")
}

func (h *HttpService) HttpImage(url string) (ImageResponse, error) {
	key := h.cacheKey("img:" + url)
	if body, ct, ok := h.cacheGet(key, h.imageAge); ok {
		return ImageResponse{Base64: base64.StdEncoding.EncodeToString(body), Mime: ct}, nil
	}
	client := &http.Client{Timeout: 20 * time.Second}
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return ImageResponse{}, err
	}
	req.Header.Set("User-Agent", "WowIPTV/0.1")
	resp, err := client.Do(req)
	if err != nil {
		return ImageResponse{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return ImageResponse{}, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return ImageResponse{}, err
	}
	ct := resp.Header.Get("Content-Type")
	if ct == "" {
		ct = "image/jpeg"
	}
	h.cachePut(key, body, ct)
	return ImageResponse{Base64: base64.StdEncoding.EncodeToString(body), Mime: ct}, nil
}
