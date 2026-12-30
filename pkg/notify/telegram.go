package notify

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/usdhook/usdhook-workspace/pkg/domain"
)

var telegramBotTokenRE = regexp.MustCompile(`^\d+:[A-Za-z0-9_-]{20,}$`)

const defaultTelegramAPIBase = "https://api.telegram.org"

type tgMessage struct {
	isEvent bool
	event   domain.AlertEvent
	title   string
	body    string
}

// TelegramNotifier sends non-blocking operational alerts via a bounded queue (no unbounded goroutines)
// and strips BOT_TOKEN from all error logs.
type TelegramNotifier struct {
	mu           sync.RWMutex
	enabled      bool
	botToken     string
	chatID       string
	lang         string
	appBaseURL   string
	apiBaseURL   string
	client       *http.Client
	queue        chan tgMessage
	once         sync.Once
	workerCtx    context.Context
	workerCancel context.CancelFunc
	done         chan struct{}
	closed       bool
}

func NewTelegramNotifier(botToken, chatID string) *TelegramNotifier {
	botToken = strings.TrimSpace(botToken)
	chatID = strings.TrimSpace(chatID)
	if botToken == "" || chatID == "" {
		return nil
	}
	return NewDynamicTelegramNotifier(true, botToken, chatID)
}

func NewDynamicTelegramNotifier(enabled bool, botToken, chatID string) *TelegramNotifier {
	wCtx, wCancel := context.WithCancel(context.Background())
	t := &TelegramNotifier{
		enabled:    enabled,
		botToken:   strings.TrimSpace(botToken),
		chatID:     strings.TrimSpace(chatID),
		lang:       LangEN,
		apiBaseURL: defaultTelegramAPIBase,
		client: &http.Client{
			Timeout: 5 * time.Second,
			CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
		queue:        make(chan tgMessage, 64),
		workerCtx:    wCtx,
		workerCancel: wCancel,
		done:         make(chan struct{}),
	}
	t.startWorker()
	return t
}

func (t *TelegramNotifier) startWorker() {
	t.once.Do(func() {
		go func() {
			defer close(t.done)
			for {
				select {
				case <-t.workerCtx.Done():
					return
				case msg := <-t.queue:
					ctx, cancel := context.WithTimeout(t.workerCtx, 6*time.Second)
					if msg.isEvent {
						if err := t.SendEvent(ctx, msg.event); err != nil && t.workerCtx.Err() == nil {
							slog.Warn("telegram alert failed", "event_type", msg.event.EventType, "title", msg.event.Title, "err", err)
						}
					} else {
						if err := t.Send(ctx, msg.title, msg.body); err != nil && t.workerCtx.Err() == nil {
							slog.Warn("telegram alert failed", "title", msg.title, "err", err)
						}
					}
					cancel()
				}
			}
		}()
	})
}

// Close cancels the background worker and waits briefly for any in-flight alert to terminate cleanly.
func (t *TelegramNotifier) Close() {
	if t == nil {
		return
	}
	t.mu.Lock()
	alreadyClosed := t.closed
	if !t.closed {
		t.closed = true
		if t.workerCancel != nil {
			t.workerCancel()
		}
	}
	t.mu.Unlock()
	if !alreadyClosed && t.done != nil {
		select {
		case <-t.done:
		case <-time.After(2 * time.Second):
		}
	}
}

func (t *TelegramNotifier) Update(enabled bool, botToken, chatID string) {
	if t == nil {
		return
	}
	t.mu.Lock()
	t.enabled = enabled
	t.botToken = strings.TrimSpace(botToken)
	t.chatID = strings.TrimSpace(chatID)
	t.mu.Unlock()
}

func (t *TelegramNotifier) UpdateWithLang(enabled bool, botToken, chatID, lang string) {
	if t == nil {
		return
	}
	t.mu.Lock()
	t.enabled = enabled
	t.botToken = strings.TrimSpace(botToken)
	t.chatID = strings.TrimSpace(chatID)
	t.lang = NormalizeLang(lang)
	t.mu.Unlock()
}

func (t *TelegramNotifier) SetLang(lang string) {
	if t == nil {
		return
	}
	t.mu.Lock()
	t.lang = NormalizeLang(lang)
	t.mu.Unlock()
}

func (t *TelegramNotifier) SetAppBaseURL(baseURL string) {
	if t == nil {
		return
	}
	t.mu.Lock()
	t.appBaseURL = strings.TrimSpace(baseURL)
	t.mu.Unlock()
}

func (t *TelegramNotifier) credentials() (string, string, bool) {
	if t == nil {
		return "", "", false
	}
	t.mu.RLock()
	defer t.mu.RUnlock()
	if !t.enabled || t.botToken == "" || t.chatID == "" {
		return "", "", false
	}
	return t.botToken, t.chatID, true
}

func (t *TelegramNotifier) renderOptions() (string, string) {
	if t == nil {
		return LangEN, ""
	}
	t.mu.RLock()
	defer t.mu.RUnlock()
	return NormalizeLang(t.lang), t.appBaseURL
}

func (t *TelegramNotifier) SendAsync(title, body string) {
	if _, _, ok := t.credentials(); !ok {
		return
	}
	select {
	case t.queue <- tgMessage{title: title, body: body}:
	default:
		slog.Warn("telegram alert queue full, dropping alert", "title", title)
	}
}

func (t *TelegramNotifier) SendEventAsync(ev domain.AlertEvent) {
	if _, _, ok := t.credentials(); !ok {
		return
	}
	select {
	case t.queue <- tgMessage{isEvent: true, event: ev}:
	default:
		slog.Warn("telegram alert queue full, dropping alert", "event_type", ev.EventType, "title", ev.Title)
	}
}

func (t *TelegramNotifier) SendEvent(ctx context.Context, ev domain.AlertEvent) error {
	if _, _, ok := t.credentials(); !ok {
		return nil
	}
	lang, appBaseURL := t.renderOptions()
	htmlText, buttons := RenderTelegramAlert(ev, lang, appBaseURL)
	return t.SendHTML(ctx, htmlText, buttons)
}

func (t *TelegramNotifier) SendHTML(ctx context.Context, htmlText string, buttons [][]InlineButton) error {
	botToken, chatID, ok := t.credentials()
	if !ok {
		return nil
	}
	body := map[string]any{
		"chat_id":    chatID,
		"text":       htmlText,
		"parse_mode": "HTML",
		"link_preview_options": map[string]any{
			"is_disabled": true,
		},
	}
	if len(buttons) > 0 {
		body["reply_markup"] = map[string]any{
			"inline_keyboard": buttons,
		}
	}
	return t.postMessage(ctx, botToken, body)
}

func (t *TelegramNotifier) Send(ctx context.Context, title, body string) error {
	botToken, chatID, ok := t.credentials()
	if !ok {
		return nil
	}
	// Plain text avoids Markdown 400 errors on underscores in order IDs / hashes.
	return t.postMessage(ctx, botToken, map[string]any{
		"chat_id": chatID,
		"text":    fmt.Sprintf("[%s]\n%s", title, body),
	})
}

func (t *TelegramNotifier) postMessage(ctx context.Context, botToken string, body map[string]any) error {
	if !telegramBotTokenRE.MatchString(botToken) {
		return fmt.Errorf("invalid telegram bot token format")
	}
	payload, err := json.Marshal(body)
	if err != nil {
		return err
	}
	t.mu.RLock()
	apiBase := t.apiBaseURL
	t.mu.RUnlock()
	if apiBase == "" {
		apiBase = defaultTelegramAPIBase
	}
	endpoint := fmt.Sprintf("%s/bot%s/sendMessage", strings.TrimRight(apiBase, "/"), botToken)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return fmt.Errorf("build telegram request failed")
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := t.client.Do(req)
	if err != nil {
		// Sanitize *url.Error so BOT_TOKEN is never leaked into logs!
		var ue *url.Error
		if errors.As(err, &ue) {
			return fmt.Errorf("telegram request failed: %v", ue.Err)
		}
		return fmt.Errorf("telegram request failed")
	}
	defer func() {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		_ = resp.Body.Close()
	}()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("telegram api status %d", resp.StatusCode)
	}
	return nil
}
