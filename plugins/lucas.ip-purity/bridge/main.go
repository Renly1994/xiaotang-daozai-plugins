// IP purity bridge (submission version).
// - Default: measure proxy exit only (127.0.0.1:7897). Direct measurement
//   happens only on explicit POST /test-direct.
// - Pairing token required (Authorization: Bearer <token>); token is
//   generated on first run, stored next to the exe as bridge-token.txt,
//   and printed to stdout. Paste it into Daozai's loopback authorization.
// - Returns masked fields only; never the full IP.
// - POST returns immediately with {"status":"testing"}; poll GET /info.
package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type result struct {
	Via         string `json:"via"`
	Score       *int   `json:"score"`
	IPMasked    string `json:"ipMasked"`
	IPv6        bool   `json:"ipv6"`
	Place       string `json:"place"`
	ASN         int    `json:"asn"`
	Org         string `json:"org"`
	Residential *bool  `json:"residential,omitempty"`
	Broadcast   *bool  `json:"broadcast,omitempty"`
	MeasuredAt  int64  `json:"measuredAt"`
}

var (
	mu       sync.Mutex
	state    = "idle" // idle | testing | ok | failed
	last     *result
	lastErr  string
	lastTest time.Time
	token    string
)

func loadToken() string {
	exe, _ := os.Executable()
	path := filepath.Join(filepath.Dir(exe), "bridge-token.txt")
	if b, err := os.ReadFile(path); err == nil && len(strings.TrimSpace(string(b))) >= 16 {
		return strings.TrimSpace(string(b))
	}
	buf := make([]byte, 16)
	rand.Read(buf)
	t := hex.EncodeToString(buf)
	os.WriteFile(path, []byte(t), 0600)
	return t
}

func authorized(r *http.Request) bool {
	if r.Host != "127.0.0.1:18767" && r.Host != "localhost:18767" {
		return false
	}
	if o := r.Header.Get("Origin"); o != "" {
		return false // browsers always send Origin on POST; Daozai host does not
	}
	got := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	return subtle.ConstantTimeCompare([]byte(got), []byte(token)) == 1
}

func mask(ip string) (string, bool) {
	if strings.Contains(ip, ":") {
		parts := strings.Split(ip, ":")
		return parts[0] + ":…", true
	}
	p := strings.Split(ip, ".")
	if len(p) == 4 {
		return p[0] + "." + p[1] + ".*.*", false
	}
	return "未知", false
}

func measure(via string) {
	client := &http.Client{Timeout: 10 * time.Second}
	if via == "proxy" {
		pu, _ := url.Parse("http://127.0.0.1:7897")
		client.Transport = &http.Transport{Proxy: http.ProxyURL(pu)}
	} else {
		client.Transport = &http.Transport{Proxy: nil}
	}
	resp, err := client.Get("https://my.ippure.com/v1/info")
	var raw map[string]interface{}
	if err == nil {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
		resp.Body.Close()
		if resp.StatusCode != 200 || json.Unmarshal(body, &raw) != nil {
			err = fmt.Errorf("IPPure 返回异常")
		}
	}
	mu.Lock()
	defer mu.Unlock()
	if err != nil {
		state = "failed"
		if via == "proxy" {
			lastErr = "代理出口检测失败，请确认代理已开启（未改测直连）"
		} else {
			lastErr = "直连检测失败"
		}
		return
	}
	ip, _ := raw["ip"].(string)
	masked, v6 := mask(ip)
	r := &result{Via: via, IPMasked: masked, IPv6: v6, MeasuredAt: time.Now().Unix()}
	if s, ok := raw["fraudScore"].(float64); ok && s >= 0 && s <= 100 {
		v := int(s)
		r.Score = &v
	}
	place := []string{}
	for _, k := range []string{"country", "region", "city"} {
		if v, ok := raw[k].(string); ok && v != "" {
			place = append(place, v)
		}
	}
	r.Place = strings.Join(place, " · ")
	if a, ok := raw["asn"].(float64); ok {
		r.ASN = int(a)
	}
	r.Org, _ = raw["asOrganization"].(string)
	if v, ok := raw["isResidential"].(bool); ok {
		r.Residential = &v
	}
	if v, ok := raw["isBroadcast"].(bool); ok {
		r.Broadcast = &v
	}
	last = r
	state = "ok"
	lastErr = ""
}

func writeJSON(w http.ResponseWriter, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}

func main() {
	token = loadToken()
	fmt.Println("配对凭据（填到岛仔授权里）:", token)
	http.HandleFunc("/info", func(w http.ResponseWriter, r *http.Request) {
		if !authorized(r) {
			http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
			return
		}
		mu.Lock()
		defer mu.Unlock()
		out := map[string]interface{}{"status": state}
		if state == "ok" {
			out["result"] = last
		}
		if state == "failed" {
			out["error"] = lastErr
			if last != nil {
				out["result"] = last
			}
		}
		writeJSON(w, out)
	})
	start := func(via string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodPost || !authorized(r) {
				http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
				return
			}
			mu.Lock()
			if state == "testing" || time.Since(lastTest) < 5*time.Second {
				mu.Unlock()
				writeJSON(w, map[string]string{"status": "testing"})
				return
			}
			state = "testing"
			lastTest = time.Now()
			mu.Unlock()
			go measure(via)
			writeJSON(w, map[string]string{"status": "testing"})
		}
	}
	http.HandleFunc("/test", start("proxy"))
	http.HandleFunc("/test-direct", start("direct"))
	http.ListenAndServe("127.0.0.1:18767", nil)
}
