package main

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	baseURL   = "https://spotubedl.com"
	userAgent = "Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36"
)

func randBytes(n int) []byte {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return b
}

func rpath() string {
	return fmt.Sprintf("/%s/%s/%s", hex.EncodeToString(randBytes(6)), hex.EncodeToString(randBytes(8)), hex.EncodeToString(randBytes(6)))
}

func rhdr() string {
	return "x-" + hex.EncodeToString(randBytes(8))
}

func u32BE(n uint32) []byte {
	b := make([]byte, 4)
	binary.BigEndian.PutUint32(b, n)
	return b
}

func buildInfo(kind, path string, rid []byte, ver byte, exp uint32) []byte {
	prefixes := map[string]string{
		"env":  "spdl-env:1:",
		"req":  "spdl-req:1:",
		"aad":  "spdl-aad:",
		"raqd": "spdl-req-aad:",
	}
	p := prefixes[kind]
	var buf bytes.Buffer
	buf.WriteString(p)
	if kind == "env" || kind == "req" {
		buf.WriteString(path)
		buf.WriteByte(0)
		buf.Write(rid)
		return buf.Bytes()
	}
	buf.Write([]byte{ver, 0, 0, 0, 0})
	buf.Write(u32BE(exp))
	buf.WriteString(path)
	buf.WriteByte(0)
	buf.Write(rid)
	return buf.Bytes()
}

// HKDF-SHA256 (RFC 5869) returning 32 bytes
func hkdfSHA256(secret, salt, info []byte) []byte {
	extractor := hmac.New(sha256.New, salt)
	extractor.Write(secret)
	prk := extractor.Sum(nil)

	expander := hmac.New(sha256.New, prk)
	expander.Write(info)
	expander.Write([]byte{1})
	return expander.Sum(nil)[:32]
}

func gcmEncrypt(key, iv, pt, aad []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return gcm.Seal(nil, iv, pt, aad), nil
}

func gcmDecrypt(key, iv, ct, aad []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return gcm.Open(nil, iv, ct, aad)
}

type envelope struct {
	v    byte
	f    byte
	exp  uint32
	rid  []byte
	salt []byte
	pub  []byte
	iv   []byte
	ct   []byte
}

func packEnvelope(e envelope) []byte {
	var buf bytes.Buffer
	buf.WriteByte(e.v)
	buf.WriteByte(e.f)
	buf.Write(u32BE(e.exp))
	buf.Write(e.rid)
	buf.Write(e.salt)
	buf.Write(e.pub)
	buf.Write(e.iv)
	buf.Write(u32BE(uint32(len(e.ct))))
	buf.Write(e.ct)
	return buf.Bytes()
}

func unpackEnvelope(buf []byte) (*envelope, error) {
	if len(buf) < 119 {
		return nil, errors.New("envelope short")
	}
	o := 0
	v := buf[o]
	o++
	f := buf[o]
	o++
	exp := binary.BigEndian.Uint32(buf[o : o+4])
	o += 4
	rid := buf[o : o+16]
	o += 16
	salt := buf[o : o+16]
	o += 16
	pub := buf[o : o+65]
	o += 65
	iv := buf[o : o+12]
	o += 12
	ctLen := binary.BigEndian.Uint32(buf[o : o+4])
	o += 4
	ct := buf[o:]
	if uint32(len(ct)) != ctLen {
		return nil, errors.New("ct mismatch")
	}
	return &envelope{v: v, f: f, exp: exp, rid: rid, salt: salt, pub: pub, iv: iv, ct: ct}, nil
}

type cachedStream struct {
	URL         string
	Headers     map[string]string
	ContentType string
	Source      string
	ExpiresAt   time.Time
}

type cachedYT struct {
	YTID      string
	ExpiresAt time.Time
}

type streamCall struct {
	done chan struct{}
	res  *cachedStream
	err  error
}

type SpotubeClient struct {
	base      string
	http      *http.Client
	streamCli *http.Client

	mu        sync.Mutex
	serverKey *ecdh.PublicKey

	dlMu           sync.Mutex
	lastDLCall     time.Time
	dlBackoffUntil time.Time

	cacheMu     sync.RWMutex
	ytCache     map[string]cachedYT
	streamCache map[string]cachedStream

	sfMu     sync.Mutex
	inflight map[string]*streamCall

	ytdlpSem chan struct{}
}

func NewSpotubeClient() *SpotubeClient {
	return &SpotubeClient{
		base:        baseURL,
		http:        &http.Client{Timeout: 12 * time.Second},
		streamCli:   &http.Client{Timeout: 0},
		ytCache:     make(map[string]cachedYT),
		streamCache: make(map[string]cachedStream),
		inflight:    make(map[string]*streamCall),
		ytdlpSem:    make(chan struct{}, 2),
	}
}

func (c *SpotubeClient) resetServerPub() {
	c.mu.Lock()
	c.serverKey = nil
	c.mu.Unlock()
}

func (c *SpotubeClient) getServerPub() (*ecdh.PublicKey, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.serverKey != nil {
		return c.serverKey, nil
	}
	req, err := http.NewRequest("GET", c.base+rpath(), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Origin", c.base)
	req.Header.Set("Referer", c.base+"/")
	req.Header.Set("Accept", "text/plain")
	req.Header.Set("Cache-Control", "no-store")

	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("key status %d", resp.StatusCode)
	}
	rawTxt, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	rawKey, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(rawTxt)))
	if err != nil || len(rawKey) != 65 {
		return nil, errors.New("bad server key")
	}
	pub, err := ecdh.P256().NewPublicKey(rawKey)
	if err != nil {
		return nil, err
	}
	c.serverKey = pub
	return pub, nil
}

func (c *SpotubeClient) SecurePost(apiPath string, body any) (map[string]any, error) {
	return c.SecurePostContext(context.Background(), apiPath, body)
}

func (c *SpotubeClient) SecurePostContext(ctx context.Context, apiPath string, body any) (map[string]any, error) {
	out, err := c.securePostOnce(ctx, apiPath, body)
	if err != nil && ctx.Err() == nil && strings.Contains(err.Error(), "message authentication failed") {
		c.resetServerPub()
		return c.securePostOnce(ctx, apiPath, body)
	}
	return out, err
}

func (c *SpotubeClient) securePostOnce(ctx context.Context, apiPath string, body any) (map[string]any, error) {
	postPath := rpath()
	postURL := c.base + postPath
	if !strings.HasPrefix(apiPath, "/") {
		apiPath = "/" + apiPath
	}
	payloadBytes, err := json.Marshal(map[string]any{
		"path":   apiPath,
		"method": "POST",
		"body":   body,
	})
	if err != nil {
		return nil, err
	}

	serverPub, err := c.getServerPub()
	if err != nil {
		return nil, err
	}

	privKey, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	clientPubBytes := privKey.PublicKey().Bytes()

	sh, err := privKey.ECDH(serverPub)
	if err != nil {
		return nil, err
	}

	rid := randBytes(16)
	salt := randBytes(16)
	iv := randBytes(12)
	exp := uint32(time.Now().Unix() + 60)

	key := hkdfSHA256(sh, salt, buildInfo("req", postPath, rid, 0, 0))
	aad := buildInfo("raqd", postPath, rid, 1, exp)
	ct, err := gcmEncrypt(key, iv, payloadBytes, aad)
	if err != nil {
		return nil, err
	}

	envBytes := packEnvelope(envelope{
		v:    1,
		f:    2,
		exp:  exp,
		rid:  rid,
		salt: salt,
		pub:  clientPubBytes,
		iv:   iv,
		ct:   ct,
	})

	req, err := http.NewRequestWithContext(ctx, "POST", postURL, bytes.NewReader(envBytes))
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Origin", c.base)
	req.Header.Set("Referer", c.base+"/")
	req.Header.Set(rhdr(), base64.StdEncoding.EncodeToString(clientPubBytes))
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("Accept", "application/octet-stream, application/json")

	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}

	ctype := strings.ToLower(resp.Header.Get("Content-Type"))
	if !strings.Contains(ctype, "octet-stream") {
		var out map[string]any
		if err := json.Unmarshal(respBytes, &out); err != nil {
			return nil, fmt.Errorf("status %d: %s", resp.StatusCode, string(respBytes))
		}
		if resp.StatusCode >= 400 {
			if msg, ok := out["error"].(string); ok && msg != "" {
				return out, fmt.Errorf("status %d: %s", resp.StatusCode, strings.TrimSpace(msg))
			}
			return out, fmt.Errorf("status %d", resp.StatusCode)
		}
		return out, nil
	}

	respPath := postPath
	if resp.Request != nil && resp.Request.URL != nil && resp.Request.URL.Path != "" {
		respPath = resp.Request.URL.Path
	}

	env, err := unpackEnvelope(respBytes)
	if err != nil {
		return nil, err
	}
	peerPub, err := ecdh.P256().NewPublicKey(env.pub)
	if err != nil {
		return nil, err
	}
	sh2, err := privKey.ECDH(peerPub)
	if err != nil {
		return nil, err
	}
	key2 := hkdfSHA256(sh2, env.salt, buildInfo("env", respPath, env.rid, 0, 0))
	plain, err := gcmDecrypt(key2, env.iv, env.ct, buildInfo("aad", respPath, env.rid, env.v, env.exp))
	if err != nil {
		return nil, err
	}

	var out map[string]any
	if err := json.Unmarshal(plain, &out); err != nil {
		return nil, err
	}
	if resp.StatusCode >= 400 {
		if msg, ok := out["error"].(string); ok && msg != "" {
			return out, fmt.Errorf("status %d: %s", resp.StatusCode, strings.TrimSpace(msg))
		}
		return out, fmt.Errorf("status %d", resp.StatusCode)
	}
	return out, nil
}

type LyricLine struct {
	Time float64 `json:"time"`
	Text string  `json:"text"`
}

type EnrichedTrack struct {
	ID          string      `json:"id"`
	Title       string      `json:"title"`
	Artist      string      `json:"artist"`
	Album       string      `json:"album"`
	Duration    int         `json:"duration"`
	ReleaseDate string      `json:"releaseDate"`
	CoverURL    string      `json:"coverUrl"`
	AudioURL    string      `json:"audioUrl"`
	YoutubeID   string      `json:"youtubeId"`
	Lyrics      []LyricLine `json:"lyrics"`
}

var lrcLineRe = regexp.MustCompile(`\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)`)

func parseLRC(raw string) []LyricLine {
	var lines []LyricLine
	for _, line := range strings.Split(raw, "\n") {
		m := lrcLineRe.FindStringSubmatch(strings.TrimSpace(line))
		if m == nil {
			continue
		}
		min, _ := strconv.Atoi(m[1])
		sec, _ := strconv.Atoi(m[2])
		ms := 0.0
		if m[3] != "" {
			val, _ := strconv.ParseFloat("0."+m[3], 64)
			ms = val
		}
		txt := strings.TrimSpace(m[4])
		if txt == "" {
			continue
		}
		lines = append(lines, LyricLine{
			Time: float64(min*60+sec) + ms,
			Text: txt,
		})
	}
	return lines
}

func fetchLRCLib(client *http.Client, title, artist string, dur int) []LyricLine {
	queries := []string{
		fmt.Sprintf("https://lrclib.net/api/search?track_name=%s&artist_name=%s", url.QueryEscape(title), url.QueryEscape(artist)),
		fmt.Sprintf("https://lrclib.net/api/search?q=%s", url.QueryEscape(title+" "+artist)),
	}
	// Also strip "(slowed + reverb)" if needed as fallback
	cleanTitle := strings.TrimSpace(strings.Split(title, "(")[0])
	cleanTitle = strings.TrimSpace(strings.Split(cleanTitle, "-")[0])
	cleanArtist := strings.TrimSpace(strings.Split(artist, ",")[0])
	if cleanTitle != title {
		queries = append(queries, fmt.Sprintf("https://lrclib.net/api/search?q=%s", url.QueryEscape(cleanTitle+" "+cleanArtist)))
	}

	for _, u := range queries {
		req, err := http.NewRequest("GET", u, nil)
		if err != nil {
			continue
		}
		req.Header.Set("User-Agent", "lntrl-portfolio/2.0 (https://lntrl.dev)")
		resp, err := client.Do(req)
		if err != nil {
			continue
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()

		var items []map[string]any
		if err := json.Unmarshal(body, &items); err != nil || len(items) == 0 {
			continue
		}
		// Pick first item with syncedLyrics, or plainLyrics
		for _, item := range items {
			if synced, ok := item["syncedLyrics"].(string); ok && strings.TrimSpace(synced) != "" {
				parsed := parseLRC(synced)
				if len(parsed) > 0 {
					return parsed
				}
			}
		}
		for _, item := range items {
			if plain, ok := item["plainLyrics"].(string); ok && strings.TrimSpace(plain) != "" {
				rawLines := strings.Split(plain, "\n")
				var out []LyricLine
				step := 4.0
				if dur > 0 && len(rawLines) > 0 {
					step = float64(dur) / float64(len(rawLines)+1)
				}
				t := 2.0
				for _, rl := range rawLines {
					rl = strings.TrimSpace(rl)
					if rl == "" {
						continue
					}
					out = append(out, LyricLine{Time: t, Text: rl})
					t += step
				}
				if len(out) > 0 {
					return out
				}
			}
		}
	}
	return nil
}

var (
	spotifyIDRe      = regexp.MustCompile(`^[A-Za-z0-9]{22}$`)
	ytIDRe           = regexp.MustCompile(`^[a-zA-Z0-9_-]{11}$`)
	ytURLRe          = regexp.MustCompile(`(?:youtu\.be/|v=|/embed/)([a-zA-Z0-9_-]{11})`)
	spotifyPreviewRe = regexp.MustCompile(`https://p\.scdn\.co/mp3-preview/[a-f0-9]+`)
)

func extractYTFromURL(raw string) string {
	raw = strings.TrimSpace(raw)
	if m := ytURLRe.FindStringSubmatch(raw); m != nil {
		return m[1]
	}
	if ytIDRe.MatchString(raw) {
		return raw
	}
	return ""
}

func formatRelayExp(v any) string {
	switch x := v.(type) {
	case float64:
		return strconv.FormatInt(int64(x), 10)
	case int64:
		return strconv.FormatInt(x, 10)
	case string:
		return strings.TrimSpace(x)
	default:
		return ""
	}
}

func audioMimeForExt(ext string) string {
	switch strings.ToLower(strings.TrimPrefix(strings.TrimSpace(ext), ".")) {
	case "m4a", "mp4":
		return "audio/mp4"
	case "webm", "opus":
		return "audio/webm"
	case "ogg":
		return "audio/ogg"
	case "flac":
		return "audio/flac"
	case "wav":
		return "audio/wav"
	default:
		return "audio/mpeg"
	}
}

func (c *SpotubeClient) resolveYouTubeID(ctx context.Context, trackID string) (string, error) {
	c.cacheMu.RLock()
	if entry, ok := c.ytCache[trackID]; ok && time.Now().Before(entry.ExpiresAt) {
		c.cacheMu.RUnlock()
		return entry.YTID, nil
	}
	c.cacheMu.RUnlock()

	mctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	meta, err := c.SecurePostContext(mctx, "/api/metadata", map[string]any{"id": trackID})
	if err != nil {
		return "", err
	}

	ytID := ""
	if raw, ok := meta["youtube_url"].(string); ok {
		ytID = extractYTFromURL(raw)
	}
	if ytID == "" {
		if vids := extractYTIDs(meta); len(vids) > 0 {
			ytID = vids[0]
		}
	}
	if ytID == "" {
		return "", errors.New("no youtube source in metadata")
	}

	c.cacheMu.Lock()
	c.ytCache[trackID] = cachedYT{YTID: ytID, ExpiresAt: time.Now().Add(24 * time.Hour)}
	c.cacheMu.Unlock()
	return ytID, nil
}

func (c *SpotubeClient) trySpotubeFreeDownload(ctx context.Context, ytID string) (*cachedStream, error) {
	c.dlMu.Lock()
	if time.Now().Before(c.dlBackoffUntil) {
		c.dlMu.Unlock()
		return nil, errors.New("spotubedl download cooling down")
	}
	if wait := 2200*time.Millisecond - time.Since(c.lastDLCall); wait > 0 {
		c.dlMu.Unlock()
		select {
		case <-time.After(wait):
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		c.dlMu.Lock()
	}
	c.lastDLCall = time.Now()
	c.dlMu.Unlock()

	callFree := func(fallbackOnly bool, failedProvider string) (map[string]any, error) {
		body := map[string]any{
			"id":           ytID,
			"engine":       "free",
			"quality":      "128",
			"format":       "mp3",
			"fallbackOnly": fallbackOnly,
		}
		if failedProvider != "" {
			body["failedProvider"] = failedProvider
		}
		dctx, cancel := context.WithTimeout(ctx, 6*time.Second)
		defer cancel()
		return c.SecurePostContext(dctx, "/api/download", body)
	}

	dl, err := callFree(false, "")
	if err != nil || dl == nil {
		c.dlMu.Lock()
		c.dlBackoffUntil = time.Now().Add(10 * time.Minute)
		c.dlMu.Unlock()
		if err != nil {
			return nil, err
		}
		return nil, errors.New("empty spotubedl download response")
	}

	buildRelay := func(resp map[string]any) *cachedStream {
		rawURL, _ := resp["url"].(string)
		if !strings.HasPrefix(rawURL, "http") {
			return nil
		}
		target := rawURL
		if ra, ok := resp["relayAccess"].(map[string]any); ok {
			q := url.Values{}
			q.Set("url", rawURL)
			if exp := formatRelayExp(ra["expiresAt"]); exp != "" {
				q.Set("exp", exp)
			}
			if sig, ok := ra["signature"].(string); ok && sig != "" {
				q.Set("sig", sig)
			}
			target = c.base + "/api/download/audiorelay?" + q.Encode()
		}
		srcFmt, _ := resp["sourceFormat"].(string)
		return &cachedStream{
			URL: target,
			Headers: map[string]string{
				"User-Agent": userAgent,
				"Origin":     c.base,
				"Referer":    c.base + "/",
			},
			ContentType: audioMimeForExt(srcFmt),
			Source:      "spotubedl",
			ExpiresAt:   time.Now().Add(20 * time.Minute),
		}
	}

	if cs := buildRelay(dl); cs != nil {
		return cs, nil
	}

	hasFallback, _ := dl["hasFallback"].(bool)
	provider, _ := dl["provider"].(string)
	if hasFallback && provider != "" {
		select {
		case <-time.After(2200 * time.Millisecond):
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		c.dlMu.Lock()
		c.lastDLCall = time.Now()
		c.dlMu.Unlock()
		if dl2, err2 := callFree(true, provider); err2 == nil && dl2 != nil {
			if cs := buildRelay(dl2); cs != nil {
				return cs, nil
			}
		}
	}

	c.dlMu.Lock()
	c.dlBackoffUntil = time.Now().Add(10 * time.Minute)
	c.dlMu.Unlock()
	return nil, errors.New("spotubedl free engine returned no url")
}

func (c *SpotubeClient) tryYTDLP(ctx context.Context, ytID string) (*cachedStream, error) {
	if !ytIDRe.MatchString(ytID) {
		return nil, errors.New("invalid youtube id")
	}
	bin, err := exec.LookPath("yt-dlp")
	if err != nil {
		return nil, err
	}

	select {
	case c.ytdlpSem <- struct{}{}:
		defer func() { <-c.ytdlpSem }()
	case <-ctx.Done():
		return nil, ctx.Err()
	}

	yctx, cancel := context.WithTimeout(ctx, 18*time.Second)
	defer cancel()

	targetURL := "https://music.youtube.com/watch?v=" + ytID
	cmd := exec.CommandContext(
		yctx,
		bin,
		"--no-warnings",
		"--no-playlist",
		"--dump-single-json",
		"-f", "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio",
		"--",
		targetURL,
	)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return nil, fmt.Errorf("yt-dlp failed: %w (%s)", err, strings.TrimSpace(stderr.String()))
	}

	var parsed struct {
		URL         string            `json:"url"`
		Ext         string            `json:"ext"`
		HTTPHeaders map[string]string `json:"http_headers"`
	}
	if err := json.Unmarshal(stdout.Bytes(), &parsed); err != nil {
		return nil, err
	}
	if !strings.HasPrefix(parsed.URL, "http") {
		return nil, errors.New("yt-dlp returned empty url")
	}

	ttl := 45 * time.Minute
	if u, err := url.Parse(parsed.URL); err == nil {
		if expStr := u.Query().Get("expire"); expStr != "" {
			if expSec, err := strconv.ParseInt(expStr, 10, 64); err == nil {
				until := time.Until(time.Unix(expSec, 0)) - 10*time.Minute
				if until > 2*time.Minute && until < 3*time.Hour {
					ttl = until
				}
			}
		}
	}

	headers := map[string]string{}
	for k, v := range parsed.HTTPHeaders {
		kl := strings.ToLower(k)
		if kl == "user-agent" || kl == "accept" || kl == "accept-language" {
			headers[k] = v
		}
	}
	if headers["User-Agent"] == "" {
		headers["User-Agent"] = userAgent
	}

	return &cachedStream{
		URL:         parsed.URL,
		Headers:     headers,
		ContentType: audioMimeForExt(parsed.Ext),
		Source:      "yt-dlp",
		ExpiresAt:   time.Now().Add(ttl),
	}, nil
}

func (c *SpotubeClient) trySpotifyPreview(ctx context.Context, trackID string) (*cachedStream, error) {
	pctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()

	if resp, err := c.SecurePostContext(pctx, "/api/spotify/preview", map[string]any{"id": trackID}); err == nil && resp != nil {
		if u, ok := resp["url"].(string); ok && strings.HasPrefix(u, "https://") {
			return &cachedStream{
				URL:         u,
				Headers:     map[string]string{"User-Agent": userAgent},
				ContentType: "audio/mpeg",
				Source:      "spotify-preview",
				ExpiresAt:   time.Now().Add(6 * time.Hour),
			}, nil
		}
	}

	req, err := http.NewRequestWithContext(pctx, "GET", "https://open.spotify.com/embed/track/"+trackID, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
	if err != nil {
		return nil, err
	}
	if match := spotifyPreviewRe.FindString(string(body)); match != "" {
		return &cachedStream{
			URL:         match,
			Headers:     map[string]string{"User-Agent": userAgent},
			ContentType: "audio/mpeg",
			Source:      "spotify-preview",
			ExpiresAt:   time.Now().Add(6 * time.Hour),
		}, nil
	}
	return nil, errors.New("spotify preview unavailable")
}

func (c *SpotubeClient) InvalidateStream(trackID string, failedSource string) {
	c.cacheMu.Lock()
	delete(c.streamCache, trackID)
	c.cacheMu.Unlock()
	if failedSource == "spotubedl" {
		c.dlMu.Lock()
		c.dlBackoffUntil = time.Now().Add(10 * time.Minute)
		c.dlMu.Unlock()
	}
}

func (c *SpotubeClient) ResolveStream(trackID string) (*cachedStream, error) {
	c.cacheMu.RLock()
	if entry, ok := c.streamCache[trackID]; ok && time.Now().Before(entry.ExpiresAt) {
		c.cacheMu.RUnlock()
		cp := entry
		return &cp, nil
	}
	c.cacheMu.RUnlock()

	c.sfMu.Lock()
	if call, ok := c.inflight[trackID]; ok {
		c.sfMu.Unlock()
		<-call.done
		return call.res, call.err
	}
	call := &streamCall{done: make(chan struct{})}
	c.inflight[trackID] = call
	c.sfMu.Unlock()

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	var resolved *cachedStream
	var lastErr error

	ytID, err := c.resolveYouTubeID(ctx, trackID)
	if err == nil && ytID != "" {
		if cs, derr := c.trySpotubeFreeDownload(ctx, ytID); derr == nil && cs != nil {
			resolved = cs
		} else {
			lastErr = derr
			if cs, yerr := c.tryYTDLP(ctx, ytID); yerr == nil && cs != nil {
				resolved = cs
			} else if yerr != nil {
				lastErr = yerr
			}
		}
	} else {
		lastErr = err
	}

	if resolved == nil {
		if cs, perr := c.trySpotifyPreview(ctx, trackID); perr == nil && cs != nil {
			resolved = cs
		} else if lastErr == nil {
			lastErr = perr
		}
	}

	if resolved != nil {
		c.cacheMu.Lock()
		c.streamCache[trackID] = *resolved
		c.cacheMu.Unlock()
		call.res = resolved
	} else {
		if lastErr == nil {
			lastErr = errors.New("stream unavailable")
		}
		call.err = lastErr
	}

	c.sfMu.Lock()
	delete(c.inflight, trackID)
	close(call.done)
	c.sfMu.Unlock()

	return call.res, call.err
}

func (c *SpotubeClient) proxyStream(w http.ResponseWriter, r *http.Request, cs *cachedStream) (int, error) {
	method := http.MethodGet
	if r.Method == http.MethodHead {
		method = http.MethodHead
	}
	req, err := http.NewRequestWithContext(r.Context(), method, cs.URL, nil)
	if err != nil {
		return 0, err
	}
	for k, v := range cs.Headers {
		req.Header.Set(k, v)
	}
	if rng := r.Header.Get("Range"); rng != "" {
		req.Header.Set("Range", rng)
	}

	resp, err := c.streamCli.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusGone || resp.StatusCode >= 500 {
		return resp.StatusCode, fmt.Errorf("upstream status %d", resp.StatusCode)
	}

	ct := resp.Header.Get("Content-Type")
	if ct == "" || strings.HasPrefix(strings.ToLower(ct), "application/octet-stream") {
		ct = cs.ContentType
	}
	if ct != "" {
		w.Header().Set("Content-Type", ct)
	}
	if cl := resp.Header.Get("Content-Length"); cl != "" {
		w.Header().Set("Content-Length", cl)
	}
	if cr := resp.Header.Get("Content-Range"); cr != "" {
		w.Header().Set("Content-Range", cr)
	}
	if ar := resp.Header.Get("Accept-Ranges"); ar != "" {
		w.Header().Set("Accept-Ranges", ar)
	} else {
		w.Header().Set("Accept-Ranges", "bytes")
	}
	w.Header().Set("Cache-Control", "private, max-age=300")
	w.Header().Set("X-Stream-Source", cs.Source)
	w.WriteHeader(resp.StatusCode)

	if method == http.MethodHead {
		return resp.StatusCode, nil
	}
	_, _ = io.Copy(w, resp.Body)
	return resp.StatusCode, nil
}

func extractYTIDs(objs ...any) []string {
	seen := map[string]bool{}
	var out []string
	var walk func(v any)
	walk = func(v any) {
		switch x := v.(type) {
		case string:
			s := strings.TrimSpace(x)
			if ytIDRe.MatchString(s) {
				if !seen[s] {
					seen[s] = true
					out = append(out, s)
				}
			} else if m := ytURLRe.FindStringSubmatch(s); m != nil {
				if !seen[m[1]] {
					seen[m[1]] = true
					out = append(out, m[1])
				}
			}
		case []any:
			for _, item := range x {
				walk(item)
			}
		case map[string]any:
			for _, item := range x {
				walk(item)
			}
		}
	}
	for _, o := range objs {
		walk(o)
	}
	return out
}

func (c *SpotubeClient) ResolveTrack(id, fallbackTitle, fallbackArtist string) (*EnrichedTrack, error) {
	tr, err := c.SecurePost("/api/info/track", map[string]any{"id": id})
	if err != nil {
		return nil, err
	}
	meta, _ := c.SecurePost("/api/metadata", map[string]any{"id": id})

	title, _ := tr["name"].(string)
	if title == "" {
		title = fallbackTitle
	}
	artist, _ := tr["artist"].(string)
	if artist == "" {
		artist = fallbackArtist
	}
	album, _ := tr["album_name"].(string)
	cover, _ := tr["cover_url"].(string)
	relDate, _ := tr["release_date"].(string)
	dur := 0
	if d, ok := tr["duration"].(float64); ok {
		dur = int(d)
	}

	ytID := ""
	if raw, ok := meta["youtube_url"].(string); ok {
		ytID = extractYTFromURL(raw)
	}
	if ytID == "" {
		if vids := extractYTIDs(meta, tr); len(vids) > 0 {
			ytID = vids[0]
		}
	}
	if ytID != "" {
		c.cacheMu.Lock()
		c.ytCache[id] = cachedYT{YTID: ytID, ExpiresAt: time.Now().Add(24 * time.Hour)}
		c.cacheMu.Unlock()
	}

	audioURL := ""
	if cs, serr := c.ResolveStream(id); serr == nil && cs != nil {
		audioURL = cs.URL
	}

	lyrics := fetchLRCLib(c.http, title, artist, dur)

	return &EnrichedTrack{
		ID:          id,
		Title:       title,
		Artist:      artist,
		Album:       album,
		Duration:    dur,
		ReleaseDate: relDate,
		CoverURL:    cover,
		AudioURL:    audioURL,
		YoutubeID:   ytID,
		Lyrics:      lyrics,
	}, nil
}

var mimeTypes = map[string]string{
	".html":        "text/html; charset=utf-8",
	".css":         "text/css; charset=utf-8",
	".js":          "application/javascript; charset=utf-8",
	".mjs":         "application/javascript; charset=utf-8",
	".json":        "application/json; charset=utf-8",
	".svg":         "image/svg+xml",
	".png":         "image/png",
	".jpg":         "image/jpeg",
	".jpeg":        "image/jpeg",
	".gif":         "image/gif",
	".webp":        "image/webp",
	".avif":        "image/avif",
	".mp4":         "video/mp4",
	".webm":        "video/webm",
	".mp3":         "audio/mpeg",
	".m4a":         "audio/mp4",
	".wav":         "audio/wav",
	".ogg":         "audio/ogg",
	".flac":        "audio/flac",
	".pdf":         "application/pdf",
	".txt":         "text/plain; charset=utf-8",
	".zip":         "application/zip",
	".woff2":       "font/woff2",
	".ico":         "image/x-icon",
	".webmanifest": "application/manifest+json; charset=utf-8",
}

func runServer() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "10000"
	}
	host := os.Getenv("HOST")
	if host == "" {
		host = "0.0.0.0"
	}
	wd, _ := os.Getwd()
	distDir := filepath.Join(wd, "dist")

	spClient := NewSpotubeClient()
	cdnMgr := NewCDNManager(os.Getenv("TG_BOT_TOKEN"), os.Getenv("CDN_DATA_DIR"))

	mux := http.NewServeMux()

	// Telegram Cloud CDN endpoints
	mux.HandleFunc("/api/cdn/stats", cdnMgr.HandleStats)
	mux.HandleFunc("/api/upload", cdnMgr.HandleUpload)
	mux.HandleFunc("/api/cdn/file/", cdnMgr.HandleDelete)
	mux.HandleFunc("/f/", cdnMgr.HandleServeFile)

	// Live stream resolve & proxy endpoint (local audio -> SpotubeDL free -> yt-dlp -> Spotify preview)
	audioDir := strings.TrimSpace(os.Getenv("AUDIO_DIR"))
	if audioDir == "" {
		if cdnDir := strings.TrimSpace(os.Getenv("CDN_DATA_DIR")); cdnDir != "" {
			audioDir = filepath.Join(cdnDir, "audio")
		}
	}
	findLocalAudio := func(trackID string) string {
		dirs := []string{}
		if audioDir != "" {
			dirs = append(dirs, audioDir)
		}
		dirs = append(dirs, filepath.Join(distDir, "audio"))
		for _, dir := range dirs {
			for _, ext := range []string{".mp3", ".m4a", ".ogg", ".webm"} {
				p := filepath.Join(dir, trackID+ext)
				if st, err := os.Stat(p); err == nil && !st.IsDir() {
					return p
				}
			}
		}
		return ""
	}

	mux.HandleFunc("/api/stream/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		trackID := strings.TrimSpace(strings.TrimPrefix(r.URL.Path, "/api/stream/"))
		if !spotifyIDRe.MatchString(trackID) {
			http.Error(w, "invalid track id", http.StatusBadRequest)
			return
		}
		if localPath := findLocalAudio(trackID); localPath != "" {
			w.Header().Set("Content-Type", audioMimeForExt(filepath.Ext(localPath)))
			w.Header().Set("X-Stream-Source", "local")
			http.ServeFile(w, r, localPath)
			return
		}

		cs, err := spClient.ResolveStream(trackID)
		if err != nil || cs == nil || cs.URL == "" {
			http.Error(w, "stream unavailable", http.StatusBadGateway)
			return
		}

		status, perr := spClient.proxyStream(w, r, cs)
		if perr != nil && r.Context().Err() == nil && (status == http.StatusForbidden || status == http.StatusGone || status >= 500) {
			spClient.InvalidateStream(trackID, cs.Source)
			if fresh, ferr := spClient.ResolveStream(trackID); ferr == nil && fresh != nil && fresh.URL != "" {
				if _, perr2 := spClient.proxyStream(w, r, fresh); perr2 == nil {
					return
				}
			}
			http.Error(w, "stream unavailable", http.StatusBadGateway)
		}
	})

	// Static file server with Subdomain detection, SPA fallback and immutable caching
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		hostHeader := strings.ToLower(r.Header.Get("X-Forwarded-Host"))
		if hostHeader == "" {
			hostHeader = strings.ToLower(r.Host)
		}
		isUploadSubdomain := true

		// Redirect /upload on production main domain (lntrl.dev) to upload.lntrl.dev
		isMainProdDomain := hostHeader == "lntrl.dev" || hostHeader == "www.lntrl.dev"
		if isMainProdDomain && (r.URL.Path == "/upload" || r.URL.Path == "/upload/") {
			http.Redirect(w, r, "https://upload.lntrl.dev/", http.StatusMovedPermanently)
			return
		}

		cleanPath := filepath.Clean(r.URL.Path)
		if strings.Contains(cleanPath, "..") {
			cleanPath = "/"
		}

		var fullPath string
		if isUploadSubdomain && (cleanPath == "/" || cleanPath == "/index.html") {
			fullPath = filepath.Join(distDir, "upload", "index.html")
		} else {
			fullPath = filepath.Join(distDir, cleanPath)
			st, err := os.Stat(fullPath)
			if err == nil && st.IsDir() {
				fullPath = filepath.Join(fullPath, "index.html")
				st, err = os.Stat(fullPath)
			}
			if err != nil || st.IsDir() {
				if isUploadSubdomain {
					fullPath = filepath.Join(distDir, "upload", "index.html")
				} else {
					fullPath = filepath.Join(distDir, "index.html")
				}
			}
		}

		ext := strings.ToLower(filepath.Ext(fullPath))
		if ct, ok := mimeTypes[ext]; ok {
			w.Header().Set("Content-Type", ct)
		}
		if strings.HasPrefix(r.URL.Path, "/_astro/") || strings.HasPrefix(r.URL.Path, "/fonts/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "public, max-age=0, must-revalidate")
		}
		http.ServeFile(w, r, fullPath)
	})

	addr := host + ":" + port
	fmt.Printf("lntrl Go server listening on http://%s (dir=%s)\n", addr, distDir)
	srv := &http.Server{
		Addr:              addr,
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
	}
	if err := srv.ListenAndServe(); err != nil {
		fmt.Fprintf(os.Stderr, "server error: %v\n", err)
		os.Exit(1)
	}
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "scrape" {
		client := NewSpotubeClient()
		targets := []struct {
			ID     string
			Title  string
			Artist string
		}{
			{"61iJknbAXSuBflDz3vSQ0b", "u weren't here i really miss you", "cult member"},
			{"1gCpf5jhAqegPJeXG0BCn5", "i love u. - slowed + reverb", "wiv"},
			{"5mdNm7u0Ir3isz6rqdgjrq", "starly", "LONOWN, riserayss"},
			{"57APJu1T2SP0JFR94PKDfu", "addiction", "LONOWN, Asenssia"},
		}
		var results []*EnrichedTrack
		for _, t := range targets {
			fmt.Fprintf(os.Stderr, "Scraping %s (%s)...\n", t.Title, t.ID)
			res, err := client.ResolveTrack(t.ID, t.Title, t.Artist)
			if err != nil {
				fmt.Fprintf(os.Stderr, "Error on %s: %v\n", t.ID, err)
				continue
			}
			results = append(results, res)
		}
		enc, _ := json.MarshalIndent(results, "", "  ")
		fmt.Println(string(enc))
		return
	}

	if len(os.Args) > 2 && os.Args[1] == "info" {
		client := NewSpotubeClient()
		res, err := client.ResolveTrack(os.Args[2], "", "")
		if err != nil {
			fmt.Fprintf(os.Stderr, "error: %v\n", err)
			os.Exit(1)
		}
		enc, _ := json.MarshalIndent(res, "", "  ")
		fmt.Println(string(enc))
		return
	}

	runServer()
}
