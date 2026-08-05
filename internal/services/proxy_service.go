package services

import "fmt"

type ProxyService struct {
	Proxy *ProxyServer
}

func (p *ProxyService) ProxyUrl(url string) string {
	return fmt.Sprintf("http://127.0.0.1:%d/proxy?url=%s", p.Proxy.Port(), urlEncode(url))
}

func (p *ProxyService) Origin() string {
	return p.Proxy.Origin()
}

func urlEncode(s string) string {
	const hex = "0123456789ABCDEF"
	out := make([]byte, 0, len(s)*3)
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case c >= 'a' && c <= 'z', c >= 'A' && c <= 'Z', c >= '0' && c <= '9',
			c == '-', c == '_', c == '.', c == '~':
			out = append(out, c)
		default:
			out = append(out, '%', hex[c>>4], hex[c&0xF])
		}
	}
	return string(out)
}
