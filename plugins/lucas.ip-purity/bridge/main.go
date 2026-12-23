// IP purity bridge: measure once at startup and on POST /test.
// Tries Clash proxy 127.0.0.1:7897 first (airport node exit);
// if that fails, falls back to direct connection and tags _via.
package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"sync"
	"time"
)

var (
	mu     sync.Mutex
	cached []byte
)

func fetch(client *http.Client) ([]byte, error) {
	resp, err := client.Get("https://my.ippure.com/v1/info")
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	return io.ReadAll(io.LimitReader(resp.Body, 64*1024))
}

func tag(data []byte, via string) []byte {
	var m map[string]interface{}
	if json.Unmarshal(data, &m) != nil {
		return data
	}
	m["_via"] = via
	out, err := json.Marshal(m)
	if err != nil {
		return data
	}
	return out
}

func measure() ([]byte, error) {
	proxyURL, _ := url.Parse("http://127.0.0.1:7897")
	viaProxy := &http.Client{
		Timeout:   8 * time.Second,
		Transport: &http.Transport{Proxy: http.ProxyURL(proxyURL)},
	}
	data, err := fetch(viaProxy)
	via := "proxy"
	if err != nil || len(data) == 0 {
		direct := &http.Client{
			Timeout:   10 * time.Second,
			Transport: &http.Transport{Proxy: nil},
		}
		data, err = fetch(direct)
		via = "direct"
	}
	if err == nil && len(data) > 0 {
		data = tag(data, via)
		mu.Lock()
		cached = data
		mu.Unlock()
	}
	return data, err
}

func main() {
	go measure()
	http.HandleFunc("/info", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		data := cached
		mu.Unlock()
		if data == nil {
			http.Error(w, `{"error":"not measured yet"}`, http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(data)
	})
	http.HandleFunc("/test", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, `{"error":"POST only"}`, http.StatusMethodNotAllowed)
			return
		}
		data, err := measure()
		if err != nil || len(data) == 0 {
			http.Error(w, `{"error":"fetch failed"}`, http.StatusBadGateway)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(data)
	})
	http.ListenAndServe("127.0.0.1:18767", nil)
}
