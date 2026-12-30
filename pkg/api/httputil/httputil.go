package httputil

import (
	"encoding/json"
	"net/http"
	"strings"
)

const DefaultMaxBodyBytes = 1 << 20 // 1 MiB

// WriteJSON writes a JSON response with proper Content-Type.
func WriteJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// WriteErr writes a standardized JSON error payload.
func WriteErr(w http.ResponseWriter, status int, msg string) {
	WriteJSON(w, status, map[string]string{"error": msg})
}

// DecodeJSON enforces a request body cap via MaxBytesReader and decodes JSON into dst.
func DecodeJSON(w http.ResponseWriter, r *http.Request, dst any, maxBytes int64) error {
	if maxBytes <= 0 {
		maxBytes = DefaultMaxBodyBytes
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	return json.NewDecoder(r.Body).Decode(dst)
}

// SafeCSVCell neutralizes spreadsheet formula injection (=, +, -, @, tab, CR).
func SafeCSVCell(s string) string {
	if s == "" {
		return s
	}
	switch s[0] {
	case '=', '+', '-', '@', '\t', '\r':
		return "'" + s
	}
	return s
}

// SecurityHeadersMiddleware adds baseline hardening headers on all responses.
func SecurityHeadersMiddleware(next http.Handler) http.Handler {
	const (
		cspDefault  = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'"
		cspCheckout = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'"
	)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Robots-Tag", "noindex, nofollow, noarchive")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		if !strings.HasPrefix(r.URL.Path, "/checkout/") {
			h.Set("X-Frame-Options", "DENY")
			h.Set("Content-Security-Policy", cspDefault)
		} else {
			h.Set("Content-Security-Policy", cspCheckout)
		}
		next.ServeHTTP(w, r)
	})
}
