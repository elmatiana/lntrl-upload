package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	maxUploadBytes  = 300 * 1024 * 1024 // 300 MB per file
	tgChunkBytes    = 19 * 1024 * 1024  // 19 MB per Telegram chunk (< 20 MB getFile limit)
	shortIDAlphabet = "abcdefghjkmnpqrstuvwxyz23456789"
)

type CDNChunk struct {
	FileID    string `json:"fileId"`
	MessageID int64  `json:"messageId"`
	Size      int64  `json:"size"`
}

type CDNFile struct {
	ID          string     `json:"id"`
	Name        string     `json:"name"`
	Ext         string     `json:"ext"`
	Mime        string     `json:"mime"`
	Size        int64      `json:"size"`
	CreatedAt   int64      `json:"createdAt"`
	ExpiresAt   int64      `json:"expiresAt"` // 0 = permanent
	DeleteToken string     `json:"deleteToken"`
	ChatID      int64      `json:"chatId"`
	Chunks      []CDNChunk `json:"chunks"`
}

type CDNStoreData struct {
	ChatID      int64               `json:"chatId"`
	BotUsername string              `json:"botUsername"`
	Files       map[string]*CDNFile `json:"files"`
}

type cachedTGPath struct {
	filePath  string
	expiresAt time.Time
}

type CDNManager struct {
	token    string
	dataFile string
	http     *http.Client
	stream   *http.Client

	cfToken     string
	cfAccount   string
	cfNamespace string
	kvHTTP      *http.Client
	kvLoaded    bool

	mu        sync.RWMutex
	store     CDNStoreData
	pathCache map[string]cachedTGPath
}

func (m *CDNManager) kvConfigured() bool {
	return m.cfToken != "" && m.cfAccount != "" && m.cfNamespace != ""
}

func (m *CDNManager) kvURL() string {
	return fmt.Sprintf("https://api.cloudflare.com/client/v4/accounts/%s/storage/kv/namespaces/%s/values/store.json", m.cfAccount, m.cfNamespace)
}

func NewCDNManager(token, dataDir string) *CDNManager {
	if dataDir == "" {
		dataDir = "/var/lib/lntrl-cdn"
	}
	_ = os.MkdirAll(dataDir, 0700)
	m := &CDNManager{
		token:       strings.TrimSpace(token),
		dataFile:    filepath.Join(dataDir, "store.json"),
		http:        &http.Client{Timeout: 180 * time.Second},
		stream:      &http.Client{Timeout: 0}, // streaming downloads have no fixed body timeout
		cfToken:     strings.TrimSpace(os.Getenv("CF_API_TOKEN")),
		cfAccount:   strings.TrimSpace(os.Getenv("CF_ACCOUNT_ID")),
		cfNamespace: strings.TrimSpace(os.Getenv("CF_KV_NAMESPACE")),
		kvHTTP:      &http.Client{Timeout: 15 * time.Second},
		store: CDNStoreData{
			Files: make(map[string]*CDNFile),
		},
		pathCache: make(map[string]cachedTGPath),
	}
	m.load()
	if envChat := strings.TrimSpace(os.Getenv("TG_CHAT_ID")); envChat != "" {
		if cid, err := strconv.ParseInt(envChat, 10, 64); err == nil && cid != 0 {
			m.mu.Lock()
			m.store.ChatID = cid
			m.mu.Unlock()
			m.save()
		}
	}
	if m.token != "" {
		go m.bootstrapBot()
		go m.cleanupLoop()
	}
	return m
}

func (m *CDNManager) load() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.kvConfigured() {
		req, err := http.NewRequest(http.MethodGet, m.kvURL(), nil)
		if err == nil {
			req.Header.Set("Authorization", "Bearer "+m.cfToken)
			if resp, rerr := m.kvHTTP.Do(req); rerr == nil {
				raw, _ := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
				resp.Body.Close()
				if resp.StatusCode == http.StatusOK {
					var data CDNStoreData
					if json.Unmarshal(raw, &data) == nil {
						if data.Files == nil {
							data.Files = make(map[string]*CDNFile)
						}
						m.store = data
						m.kvLoaded = true
						return
					}
				}
			}
		}
		fmt.Fprintf(os.Stderr, "cdn: failed to load store from Cloudflare KV, using local file\n")
	}
	raw, err := os.ReadFile(m.dataFile)
	if err != nil {
		return
	}
	var data CDNStoreData
	if err := json.Unmarshal(raw, &data); err == nil {
		if data.Files == nil {
			data.Files = make(map[string]*CDNFile)
		}
		m.store = data
	}
}

func (m *CDNManager) save() {
	m.mu.RLock()
	raw, err := json.MarshalIndent(m.store, "", "  ")
	m.mu.RUnlock()
	if err != nil {
		return
	}
	tmp := m.dataFile + ".tmp"
	if err := os.WriteFile(tmp, raw, 0600); err == nil {
		_ = os.Rename(tmp, m.dataFile)
	}
	if !m.kvConfigured() || !m.kvLoaded {
		return
	}
	req, err := http.NewRequest(http.MethodPut, m.kvURL(), bytes.NewReader(raw))
	if err != nil {
		return
	}
	req.Header.Set("Authorization", "Bearer "+m.cfToken)
	req.Header.Set("Content-Type", "application/json")
	resp, err := m.kvHTTP.Do(req)
	if err != nil {
		fmt.Fprintf(os.Stderr, "cdn: kv save error: %v\n", err)
		return
	}
	resp.Body.Close()
	if resp.StatusCode >= 300 {
		fmt.Fprintf(os.Stderr, "cdn: kv save status %d\n", resp.StatusCode)
	}
}

func (m *CDNManager) bootstrapBot() {
	// Fetch bot username via getMe
	resp, err := m.http.Get(fmt.Sprintf("https://api.telegram.org/bot%s/getMe", m.token))
	if err == nil {
		var res struct {
			OK     bool `json:"ok"`
			Result struct {
				Username string `json:"username"`
			} `json:"result"`
		}
		_ = json.NewDecoder(resp.Body).Decode(&res)
		resp.Body.Close()
		if res.OK && res.Result.Username != "" {
			m.mu.Lock()
			m.store.BotUsername = res.Result.Username
			m.mu.Unlock()
			m.save()
		}
	}
	_, _ = m.ensureChatID()
}

func (m *CDNManager) ensureChatID() (int64, error) {
	m.mu.RLock()
	cid := m.store.ChatID
	m.mu.RUnlock()
	if cid != 0 {
		return cid, nil
	}
	if m.token == "" {
		return 0, errors.New("telegram bot token not configured")
	}

	resp, err := m.http.Get(fmt.Sprintf("https://api.telegram.org/bot%s/getUpdates?limit=25", m.token))
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()

	var updates struct {
		OK     bool `json:"ok"`
		Result []struct {
			Message *struct {
				Chat struct {
					ID int64 `json:"id"`
				} `json:"chat"`
			} `json:"message"`
			ChannelPost *struct {
				Chat struct {
					ID int64 `json:"id"`
				} `json:"chat"`
			} `json:"channel_post"`
			MyChatMember *struct {
				Chat struct {
					ID int64 `json:"id"`
				} `json:"chat"`
			} `json:"my_chat_member"`
		} `json:"result"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&updates); err != nil || !updates.OK {
		return 0, errors.New("failed to query bot updates")
	}

	var found int64
	for i := len(updates.Result) - 1; i >= 0; i-- {
		u := updates.Result[i]
		if u.ChannelPost != nil && u.ChannelPost.Chat.ID != 0 {
			found = u.ChannelPost.Chat.ID
			break
		}
		if u.Message != nil && u.Message.Chat.ID != 0 {
			found = u.Message.Chat.ID
			break
		}
		if u.MyChatMember != nil && u.MyChatMember.Chat.ID != 0 {
			found = u.MyChatMember.Chat.ID
			break
		}
	}

	if found == 0 {
		return 0, errors.New("storage chat belum terhubung: kirim /start ke bot Telegram terlebih dahulu")
	}

	m.mu.Lock()
	m.store.ChatID = found
	m.mu.Unlock()
	m.save()
	return found, nil
}

func (m *CDNManager) genShortID() string {
	b := make([]byte, 7)
	_, _ = rand.Read(b)
	out := make([]byte, 7)
	for i := range b {
		out[i] = shortIDAlphabet[int(b[i])%len(shortIDAlphabet)]
	}
	return string(out)
}

func parseExpirySeconds(val string) int64 {
	switch strings.ToLower(strings.TrimSpace(val)) {
	case "1m", "60":
		return 60
	case "30m", "1800":
		return 1800
	case "1h", "3600":
		return 3600
	case "3d", "259200":
		return 259200
	case "never", "permanent", "0", "anytime", "":
		return 0
	default:
		return 0
	}
}

func cleanExt(filename string) string {
	ext := strings.ToLower(filepath.Ext(filename))
	if len(ext) > 12 {
		ext = ext[:12]
	}
	for _, r := range ext {
		if !((r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '.') {
			return ""
		}
	}
	return ext
}

func detectSafeMime(filename string, sample []byte) string {
	ext := strings.ToLower(filepath.Ext(filename))
	if byExt, ok := mimeTypes[ext]; ok {
		return byExt
	}
	if m := mime.TypeByExtension(ext); m != "" {
		return m
	}
	if len(sample) > 0 {
		return http.DetectContentType(sample)
	}
	return "application/octet-stream"
}

func (m *CDNManager) uploadChunkToTG(chatID int64, tmpPath, chunkName, caption string) (CDNChunk, error) {
	f, err := os.Open(tmpPath)
	if err != nil {
		return CDNChunk{}, err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return CDNChunk{}, err
	}

	// Build multipart header & footer in memory so Content-Length is exact while file body streams from disk
	var headBuf, tailBuf bytes.Buffer
	mw := multipart.NewWriter(&headBuf)
	_ = mw.WriteField("chat_id", strconv.FormatInt(chatID, 10))
	_ = mw.WriteField("disable_notification", "true")
	_ = mw.WriteField("disable_content_type_detection", "true")
	if caption != "" {
		_ = mw.WriteField("caption", caption)
	}
	_, err = mw.CreateFormFile("document", chunkName)
	if err != nil {
		return CDNChunk{}, err
	}
	boundary := mw.Boundary()
	contentType := mw.FormDataContentType()
	tailBuf.WriteString(fmt.Sprintf("\r\n--%s--\r\n", boundary))

	bodyReader := io.MultiReader(&headBuf, f, &tailBuf)
	totalLen := int64(headBuf.Len()) + st.Size() + int64(tailBuf.Len())

	apiURL := fmt.Sprintf("https://api.telegram.org/bot%s/sendDocument", m.token)
	req, err := http.NewRequest("POST", apiURL, bodyReader)
	if err != nil {
		return CDNChunk{}, err
	}
	req.ContentLength = totalLen
	req.Header.Set("Content-Type", contentType)

	resp, err := m.http.Do(req)
	if err != nil {
		return CDNChunk{}, err
	}
	defer resp.Body.Close()

	var tgResp struct {
		OK          bool   `json:"ok"`
		Description string `json:"description"`
		Result      struct {
			MessageID int64 `json:"message_id"`
			Document  *struct {
				FileID   string `json:"file_id"`
				FileSize int64  `json:"file_size"`
			} `json:"document"`
			Audio *struct {
				FileID   string `json:"file_id"`
				FileSize int64  `json:"file_size"`
			} `json:"audio"`
			Video *struct {
				FileID   string `json:"file_id"`
				FileSize int64  `json:"file_size"`
			} `json:"video"`
			Animation *struct {
				FileID   string `json:"file_id"`
				FileSize int64  `json:"file_size"`
			} `json:"animation"`
			Sticker *struct {
				FileID   string `json:"file_id"`
				FileSize int64  `json:"file_size"`
			} `json:"sticker"`
			Voice *struct {
				FileID   string `json:"file_id"`
				FileSize int64  `json:"file_size"`
			} `json:"voice"`
		} `json:"result"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&tgResp); err != nil {
		return CDNChunk{}, err
	}
	if !tgResp.OK {
		return CDNChunk{}, fmt.Errorf("telegram error: %s", tgResp.Description)
	}

	var fileID string
	switch {
	case tgResp.Result.Document != nil:
		fileID = tgResp.Result.Document.FileID
	case tgResp.Result.Video != nil:
		fileID = tgResp.Result.Video.FileID
	case tgResp.Result.Audio != nil:
		fileID = tgResp.Result.Audio.FileID
	case tgResp.Result.Animation != nil:
		fileID = tgResp.Result.Animation.FileID
	case tgResp.Result.Sticker != nil:
		fileID = tgResp.Result.Sticker.FileID
	case tgResp.Result.Voice != nil:
		fileID = tgResp.Result.Voice.FileID
	}
	if fileID == "" {
		return CDNChunk{}, errors.New("telegram returned empty file_id")
	}

	return CDNChunk{
		FileID:    fileID,
		MessageID: tgResp.Result.MessageID,
		Size:      st.Size(),
	}, nil
}

func (m *CDNManager) deleteFromTG(chatID int64, chunks []CDNChunk) {
	if m.token == "" || chatID == 0 {
		return
	}
	for _, ch := range chunks {
		if ch.MessageID == 0 {
			continue
		}
		u := fmt.Sprintf(
			"https://api.telegram.org/bot%s/deleteMessage?chat_id=%d&message_id=%d",
			m.token,
			chatID,
			ch.MessageID,
		)
		resp, err := m.http.Get(u)
		if err == nil {
			resp.Body.Close()
		}
	}
}

func (m *CDNManager) cleanupLoop() {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	for range ticker.C {
		now := time.Now().Unix()
		var expired []*CDNFile

		m.mu.Lock()
		for id, f := range m.store.Files {
			if f.ExpiresAt > 0 && now >= f.ExpiresAt {
				expired = append(expired, f)
				delete(m.store.Files, id)
			}
		}
		m.mu.Unlock()

		if len(expired) > 0 {
			m.save()
			for _, f := range expired {
				m.deleteFromTG(f.ChatID, f.Chunks)
			}
		}
	}
}

func (m *CDNManager) resolveTGFilePath(fileID string) (string, error) {
	m.mu.RLock()
	cached, ok := m.pathCache[fileID]
	m.mu.RUnlock()
	if ok && time.Now().Before(cached.expiresAt) {
		return cached.filePath, nil
	}

	u := fmt.Sprintf("https://api.telegram.org/bot%s/getFile?file_id=%s", m.token, url.QueryEscape(fileID))
	resp, err := m.http.Get(u)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	var res struct {
		OK          bool   `json:"ok"`
		Description string `json:"description"`
		Result      struct {
			FilePath string `json:"file_path"`
		} `json:"result"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&res); err != nil || !res.OK || res.Result.FilePath == "" {
		return "", fmt.Errorf("getFile failed: %s", res.Description)
	}

	m.mu.Lock()
	m.pathCache[fileID] = cachedTGPath{
		filePath:  res.Result.FilePath,
		expiresAt: time.Now().Add(40 * time.Minute),
	}
	m.mu.Unlock()

	return res.Result.FilePath, nil
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func publicOrigin(r *http.Request) string {
	proto := r.Header.Get("X-Forwarded-Proto")
	if proto == "" {
		proto = "https"
		if strings.HasPrefix(r.Host, "127.0.0.1") || strings.HasPrefix(r.Host, "localhost") {
			proto = "http"
		}
	}
	host := r.Header.Get("X-Forwarded-Host")
	if host == "" {
		host = r.Host
	}
	if host == "" || host == "lntrl.dev" || host == "www.lntrl.dev" {
		host = "upload.lntrl.dev"
	}
	return proto + "://" + host
}

func (m *CDNManager) HandleStats(w http.ResponseWriter, r *http.Request) {
	chatID, _ := m.ensureChatID()
	now := time.Now().Unix()

	m.mu.RLock()
	totalFiles := 0
	var totalBytes int64
	for _, f := range m.store.Files {
		if f.ExpiresAt > 0 && now >= f.ExpiresAt {
			continue
		}
		totalFiles++
		totalBytes += f.Size
	}
	botUser := m.store.BotUsername
	m.mu.RUnlock()

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":           true,
		"connected":    m.token != "" && chatID != 0,
		"botUsername":  botUser,
		"totalFiles":   totalFiles,
		"totalBytes":   totalBytes,
		"maxFileBytes": maxUploadBytes,
	})
}

func (m *CDNManager) HandleUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "error": "method not allowed"})
		return
	}

	chatID, err := m.ensureChatID()
	if err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"ok": false, "error": err.Error()})
		return
	}

	// Cap total request body slightly above the per-file limit for multipart overhead
	r.Body = http.MaxBytesReader(w, r.Body, maxUploadBytes+16*1024*1024)
	mr, err := r.MultipartReader()
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "invalid multipart upload"})
		return
	}

	expiryDur := parseExpirySeconds(r.URL.Query().Get("expires"))
	var uploaded []map[string]any
	origin := publicOrigin(r)

	for {
		part, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "upload stream interrupted: " + err.Error()})
			return
		}

		fieldName := part.FormName()
		if fieldName == "expires" {
			valBytes, _ := io.ReadAll(io.LimitReader(part, 64))
			expiryDur = parseExpirySeconds(string(valBytes))
			part.Close()
			continue
		}

		origName := strings.TrimSpace(part.FileName())
		if origName == "" {
			part.Close()
			continue
		}
		origName = filepath.Base(origName)

		m.mu.RLock()
		var id string
		for tries := 0; tries < 10; tries++ {
			cand := m.genShortID()
			if _, exists := m.store.Files[cand]; !exists {
				id = cand
				break
			}
		}
		m.mu.RUnlock()
		if id == "" {
			id = hex.EncodeToString(randBytes(5))
		}

		ext := cleanExt(origName)
		var chunks []CDNChunk
		var totalSize int64
		var sample []byte
		chunkIdx := 0

		for {
			tmpFile, err := os.CreateTemp("", "lntrl-tgchunk-*")
			if err != nil {
				part.Close()
				m.deleteFromTG(chatID, chunks)
				writeJSON(w, http.StatusInternalServerError, map[string]any{"ok": false, "error": "temp storage error"})
				return
			}
			tmpPath := tmpFile.Name()

			var written int64
			if chunkIdx == 0 {
				head := make([]byte, 512)
				n, rerr := io.ReadFull(part, head)
				if n > 0 {
					sample = append(sample, head[:n]...)
					_, _ = tmpFile.Write(head[:n])
					written += int64(n)
				}
				if rerr == nil {
					more, cerr := io.CopyN(tmpFile, part, tgChunkBytes-written)
					written += more
					if cerr != nil && !errors.Is(cerr, io.EOF) {
						tmpFile.Close()
						_ = os.Remove(tmpPath)
						part.Close()
						m.deleteFromTG(chatID, chunks)
						writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "read error"})
						return
					}
				}
			} else {
				more, cerr := io.CopyN(tmpFile, part, tgChunkBytes)
				written += more
				if cerr != nil && !errors.Is(cerr, io.EOF) {
					tmpFile.Close()
					_ = os.Remove(tmpPath)
					part.Close()
					m.deleteFromTG(chatID, chunks)
					writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "read error"})
					return
				}
			}
			tmpFile.Close()

			if written == 0 {
				_ = os.Remove(tmpPath)
				break
			}

			totalSize += written
			if totalSize > maxUploadBytes {
				_ = os.Remove(tmpPath)
				part.Close()
				m.deleteFromTG(chatID, chunks)
				writeJSON(w, http.StatusRequestEntityTooLarge, map[string]any{"ok": false, "error": "file melebihi batas maksimum 300 MB"})
				return
			}

			chunkName := fmt.Sprintf("%s%s", id, ext)
			if chunkIdx > 0 || written == tgChunkBytes {
				chunkName = fmt.Sprintf("%s.part%02d", id, chunkIdx+1)
			}
			caption := fmt.Sprintf("lntrl-cdn // %s // %s (part %d)", id, origName, chunkIdx+1)

			ch, uerr := m.uploadChunkToTG(chatID, tmpPath, chunkName, caption)
			_ = os.Remove(tmpPath)
			if uerr != nil {
				part.Close()
				m.deleteFromTG(chatID, chunks)
				writeJSON(w, http.StatusBadGateway, map[string]any{"ok": false, "error": uerr.Error()})
				return
			}
			chunks = append(chunks, ch)
			chunkIdx++

			if written < tgChunkBytes {
				break
			}
		}
		part.Close()

		if len(chunks) == 0 {
			continue
		}

		now := time.Now().Unix()
		var expiresAt int64
		if expiryDur > 0 {
			expiresAt = now + expiryDur
		}
		delToken := hex.EncodeToString(randBytes(16))
		mimeType := detectSafeMime(origName, sample)

		entry := &CDNFile{
			ID:          id,
			Name:        origName,
			Ext:         ext,
			Mime:        mimeType,
			Size:        totalSize,
			CreatedAt:   now,
			ExpiresAt:   expiresAt,
			DeleteToken: delToken,
			ChatID:      chatID,
			Chunks:      chunks,
		}

		m.mu.Lock()
		m.store.Files[id] = entry
		m.mu.Unlock()
		m.save()

		fileURL := fmt.Sprintf("%s/f/%s%s", origin, id, ext)
		uploaded = append(uploaded, map[string]any{
			"id":          id,
			"name":        origName,
			"ext":         ext,
			"mime":        mimeType,
			"size":        totalSize,
			"url":         fileURL,
			"createdAt":   now,
			"expiresAt":   expiresAt,
			"deleteToken": delToken,
		})
	}

	if len(uploaded) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "tidak ada file yang dikirim"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":    true,
		"files": uploaded,
	})
}

func (m *CDNManager) HandleDelete(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodDelete && r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "error": "method not allowed"})
		return
	}
	id := strings.TrimPrefix(r.URL.Path, "/api/cdn/file/")
	id = strings.Split(id, "/")[0]
	id = strings.Split(id, ".")[0]
	token := strings.TrimSpace(r.URL.Query().Get("token"))

	m.mu.Lock()
	f, exists := m.store.Files[id]
	if !exists {
		m.mu.Unlock()
		writeJSON(w, http.StatusNotFound, map[string]any{"ok": false, "error": "file tidak ditemukan"})
		return
	}
	if token == "" || f.DeleteToken != token {
		m.mu.Unlock()
		writeJSON(w, http.StatusForbidden, map[string]any{"ok": false, "error": "invalid delete token"})
		return
	}
	delete(m.store.Files, id)
	m.mu.Unlock()
	m.save()

	go m.deleteFromTG(f.ChatID, f.Chunks)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "deleted": id})
}

func parseByteRange(rangeHeader string, totalSize int64) (int64, int64, bool) {
	if !strings.HasPrefix(rangeHeader, "bytes=") || totalSize <= 0 {
		return 0, totalSize - 1, false
	}
	spec := strings.TrimPrefix(rangeHeader, "bytes=")
	if strings.Contains(spec, ",") {
		return 0, totalSize - 1, false
	}
	parts := strings.SplitN(spec, "-", 2)
	if len(parts) != 2 {
		return 0, totalSize - 1, false
	}
	var start, end int64
	var err error
	if parts[0] == "" {
		suffix, err := strconv.ParseInt(parts[1], 10, 64)
		if err != nil || suffix <= 0 {
			return 0, totalSize - 1, false
		}
		if suffix > totalSize {
			suffix = totalSize
		}
		return totalSize - suffix, totalSize - 1, true
	}
	start, err = strconv.ParseInt(parts[0], 10, 64)
	if err != nil || start < 0 || start >= totalSize {
		return 0, totalSize - 1, false
	}
	if parts[1] == "" {
		end = totalSize - 1
	} else {
		end, err = strconv.ParseInt(parts[1], 10, 64)
		if err != nil || end < start {
			return 0, totalSize - 1, false
		}
		if end >= totalSize {
			end = totalSize - 1
		}
	}
	return start, end, true
}

func (m *CDNManager) HandleServeFile(w http.ResponseWriter, r *http.Request) {
	rawSeg := strings.TrimPrefix(r.URL.Path, "/f/")
	rawSeg = strings.Split(rawSeg, "/")[0]
	id := strings.Split(rawSeg, ".")[0]
	if id == "" {
		http.NotFound(w, r)
		return
	}

	now := time.Now().Unix()
	m.mu.RLock()
	f, exists := m.store.Files[id]
	m.mu.RUnlock()

	if !exists {
		http.NotFound(w, r)
		return
	}
	if f.ExpiresAt > 0 && now >= f.ExpiresAt {
		m.mu.Lock()
		delete(m.store.Files, id)
		m.mu.Unlock()
		m.save()
		go m.deleteFromTG(f.ChatID, f.Chunks)
		http.NotFound(w, r)
		return
	}

	// Prevent active script execution on user-uploaded HTML/SVG/JS
	contentType := f.Mime
	disposition := "inline"
	lowerExt := strings.ToLower(f.Ext)
	if lowerExt == ".html" || lowerExt == ".htm" || lowerExt == ".xhtml" {
		contentType = "text/plain; charset=utf-8"
	}
	if lowerExt == ".svg" || lowerExt == ".xml" || lowerExt == ".js" || lowerExt == ".mjs" {
		w.Header().Set("Content-Security-Policy", "sandbox")
	}
	if r.URL.Query().Get("dl") == "1" {
		disposition = "attachment"
	}

	safeName := strings.ReplaceAll(f.Name, `"`, "_")
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Accept-Ranges", "bytes")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`%s; filename="%s"`, disposition, safeName))
	if f.ExpiresAt == 0 {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		rem := f.ExpiresAt - now
		if rem < 0 {
			rem = 0
		}
		w.Header().Set("Cache-Control", fmt.Sprintf("public, max-age=%d", rem))
	}

	start, end, isPartial := parseByteRange(r.Header.Get("Range"), f.Size)
	contentLen := end - start + 1
	w.Header().Set("Content-Length", strconv.FormatInt(contentLen, 10))
	if isPartial {
		w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, end, f.Size))
		w.WriteHeader(http.StatusPartialContent)
	} else {
		w.WriteHeader(http.StatusOK)
	}

	if r.Method == http.MethodHead {
		return
	}

	// Stream requested byte window seamlessly across 1..N Telegram chunks
	var offset int64
	for _, ch := range f.Chunks {
		chunkStart := offset
		chunkEnd := offset + ch.Size - 1
		offset += ch.Size

		if chunkEnd < start {
			continue
		}
		if chunkStart > end {
			break
		}

		relStart := int64(0)
		if start > chunkStart {
			relStart = start - chunkStart
		}
		relEnd := ch.Size - 1
		if end < chunkEnd {
			relEnd = end - chunkStart
		}

		tgPath, err := m.resolveTGFilePath(ch.FileID)
		if err != nil {
			return
		}
		dlURL := fmt.Sprintf("https://api.telegram.org/file/bot%s/%s", m.token, tgPath)
		req, err := http.NewRequestWithContext(r.Context(), "GET", dlURL, nil)
		if err != nil {
			return
		}
		if relStart > 0 || relEnd < ch.Size-1 {
			req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", relStart, relEnd))
		}

		resp, err := m.stream.Do(req)
		if err != nil {
			return
		}
		if resp.StatusCode == http.StatusOK && (relStart > 0 || relEnd < ch.Size-1) {
			// Upstream ignored Range header; slice manually
			if relStart > 0 {
				_, _ = io.CopyN(io.Discard, resp.Body, relStart)
			}
			_, _ = io.CopyN(w, resp.Body, relEnd-relStart+1)
		} else {
			_, _ = io.Copy(w, resp.Body)
		}
		resp.Body.Close()
	}
}

// Unused helper to keep deterministic ordering if ever listing admin files
func (m *CDNManager) countFiles() int {
	m.mu.RLock()
	defer m.mu.RUnlock()
	keys := make([]string, 0, len(m.store.Files))
	for k := range m.store.Files {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return len(keys)
}
