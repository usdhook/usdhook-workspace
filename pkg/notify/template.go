package notify

import (
	"fmt"
	"html"
	"net/netip"
	"net/url"
	"strings"
	"unicode/utf8"

	"github.com/usdhook/usdhook-workspace/pkg/domain"
)

const (
	LangEN = "en"
	LangZH = "zh"
)

const maxErrorSummaryRunes = 240

// InlineButton represents a Telegram InlineKeyboardButton with a URL action.
type InlineButton struct {
	Text string `json:"text"`
	URL  string `json:"url"`
}

// NormalizeLang returns LangZH for "zh" (case-insensitive) and falls back to LangEN otherwise.
func NormalizeLang(lang string) string {
	if strings.EqualFold(strings.TrimSpace(lang), LangZH) {
		return LangZH
	}
	return LangEN
}

func isPublicHTTPSURL(raw string) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || !strings.EqualFold(u.Scheme, "https") {
		return false
	}
	host := strings.ToLower(strings.TrimSpace(u.Hostname()))
	if host == "" || host == "localhost" || strings.HasSuffix(host, ".localhost") {
		return false
	}
	if addr, err := netip.ParseAddr(host); err == nil {
		addr = addr.Unmap()
		if addr.IsLoopback() || addr.IsPrivate() || addr.IsLinkLocalUnicast() ||
			addr.IsLinkLocalMulticast() || addr.IsUnspecified() || addr.IsMulticast() {
			return false
		}
	}
	return true
}

func esc(s string) string {
	return html.EscapeString(s)
}

func shortHash(s string) string {
	s = strings.TrimSpace(s)
	if len(s) <= 16 {
		return s
	}
	return s[:8] + "..." + s[len(s)-4:]
}

func truncateRunes(s string, maxLen int) string {
	s = strings.TrimSpace(s)
	if maxLen <= 0 || utf8.RuneCountInString(s) <= maxLen {
		return s
	}
	runes := []rune(s)
	if maxLen <= 3 {
		return string(runes[:maxLen])
	}
	return string(runes[:maxLen-3]) + "..."
}

func formatDuration(sec int64, lang string) string {
	if sec < 0 {
		sec = 0
	}
	if sec < 60 {
		if lang == LangZH {
			return fmt.Sprintf("%d秒", sec)
		}
		return fmt.Sprintf("%ds", sec)
	}
	if sec < 3600 {
		m := sec / 60
		s := sec % 60
		if lang == LangZH {
			if s == 0 {
				return fmt.Sprintf("%d分", m)
			}
			return fmt.Sprintf("%d分%d秒", m, s)
		}
		if s == 0 {
			return fmt.Sprintf("%dm", m)
		}
		return fmt.Sprintf("%dm %ds", m, s)
	}
	h := sec / 3600
	m := (sec % 3600) / 60
	if lang == LangZH {
		return fmt.Sprintf("%d小时%d分", h, m)
	}
	return fmt.Sprintf("%dh %dm", h, m)
}

func formatFiatComparison(currency, amount string) string {
	amount = strings.TrimSpace(amount)
	if amount == "" {
		return ""
	}
	cur := strings.ToUpper(strings.TrimSpace(currency))
	sym := ""
	switch cur {
	case "USD":
		sym = "$"
	case "CNY", "JPY":
		sym = "¥"
	case "EUR":
		sym = "€"
	case "GBP":
		sym = "£"
	case "HKD":
		sym = "HK$"
	}
	if sym != "" {
		return fmt.Sprintf("≈ %s%s %s", sym, amount, cur)
	}
	if cur != "" {
		return fmt.Sprintf("≈ %s %s", amount, cur)
	}
	return fmt.Sprintf("≈ %s", amount)
}

func renderFallbackHTML(title, body string) string {
	t := esc(strings.TrimSpace(title))
	b := esc(strings.TrimSpace(body))
	if t == "" {
		return b
	}
	if b == "" {
		return fmt.Sprintf("<b>[%s]</b>", t)
	}
	return fmt.Sprintf("<b>[%s]</b>\n%s", t, b)
}

func buildAlertButtons(ev domain.AlertEvent, lang, appBaseURL string) [][]InlineButton {
	if ev.Meta == nil {
		return nil
	}
	var row []InlineButton
	if isPublicHTTPSURL(ev.Meta.ExplorerTxURL) {
		lbl := "🔍 View on Explorer"
		if lang == LangZH {
			lbl = "🔍 查看链上交易"
		}
		row = append(row, InlineButton{Text: lbl, URL: strings.TrimSpace(ev.Meta.ExplorerTxURL)})
	}
	base := strings.TrimRight(strings.TrimSpace(appBaseURL), "/")
	if isPublicHTTPSURL(base) {
		if ev.EventType == "transfer.unmatched" {
			lbl := "📋 Open in Admin"
			if lang == LangZH {
				lbl = "📋 后台查看孤儿转账"
			}
			row = append(row, InlineButton{Text: lbl, URL: base + "/admin?tab=orphans"})
		} else if ev.OrderID != "" {
			lbl := "📋 Open in Admin"
			if lang == LangZH {
				lbl = "📋 后台查看订单"
			}
			row = append(row, InlineButton{Text: lbl, URL: base + "/admin?tab=orders&q=" + url.QueryEscape(ev.OrderID)})
		}
	}
	if len(row) == 0 {
		return nil
	}
	return [][]InlineButton{row}
}

func formatHeader(icon, title, projectName string) string {
	if pn := strings.TrimSpace(projectName); pn != "" {
		return fmt.Sprintf("%s <b>%s</b> · %s", icon, title, esc(pn))
	}
	return fmt.Sprintf("%s <b>%s</b>", icon, title)
}

// RenderTelegramAlert renders a domain.AlertEvent into Telegram HTML and optional inline buttons.
func RenderTelegramAlert(ev domain.AlertEvent, lang, appBaseURL string) (string, [][]InlineButton) {
	lang = NormalizeLang(lang)
	if ev.Meta == nil {
		return renderFallbackHTML(ev.Title, ev.Body), nil
	}
	m := ev.Meta
	chainLabel := strings.TrimSpace(m.ChainName)
	if chainLabel == "" {
		chainLabel = strings.TrimSpace(m.ChainID)
	}
	buttons := buildAlertButtons(ev, lang, appBaseURL)
	fiatCmp := formatFiatComparison(m.FiatCurrency, m.FiatAmount)

	var lines []string
	switch ev.EventType {
	case "order.paid":
		if lang == LangZH {
			lines = append(lines, formatHeader("✅", "收款已确认", m.ProjectName), "")
			amtLine := fmt.Sprintf("💰 <b>实付金额：</b><b>%s %s</b>", esc(m.PaidAmount), esc(m.Asset))
			if fiatCmp != "" {
				amtLine += fmt.Sprintf(" (%s)", esc(fiatCmp))
			}
			lines = append(lines, amtLine)
			netLine := fmt.Sprintf("⛓ <b>网络：</b>%s", esc(chainLabel))
			if m.DurationSec > 0 {
				netLine += fmt.Sprintf(" · 耗时 %s", formatDuration(m.DurationSec, lang))
			}
			lines = append(lines, netLine)
			if ev.OrderID != "" {
				lines = append(lines, fmt.Sprintf("🧾 <b>订单号：</b><code>%s</code>", esc(ev.OrderID)))
			}
			if m.MerchantOrderID != "" {
				lines = append(lines, fmt.Sprintf("🏷 <b>商户单号：</b><code>%s</code>", esc(m.MerchantOrderID)))
			}
			if m.ToAddress != "" {
				lines = append(lines, fmt.Sprintf("📥 <b>收款地址：</b><code>%s</code>", esc(shortHash(m.ToAddress))))
			}
			if m.TxHash != "" {
				lines = append(lines, fmt.Sprintf("🔗 <b>交易哈希：</b><code>%s</code>", esc(shortHash(m.TxHash))))
			}
		} else {
			lines = append(lines, formatHeader("✅", "Payment Confirmed", m.ProjectName), "")
			amtLine := fmt.Sprintf("💰 <b>Amount:</b> <b>%s %s</b>", esc(m.PaidAmount), esc(m.Asset))
			if fiatCmp != "" {
				amtLine += fmt.Sprintf(" (%s)", esc(fiatCmp))
			}
			lines = append(lines, amtLine)
			netLine := fmt.Sprintf("⛓ <b>Network:</b> %s", esc(chainLabel))
			if m.DurationSec > 0 {
				netLine += fmt.Sprintf(" · %s", formatDuration(m.DurationSec, lang))
			}
			lines = append(lines, netLine)
			if ev.OrderID != "" {
				lines = append(lines, fmt.Sprintf("🧾 <b>Order ID:</b> <code>%s</code>", esc(ev.OrderID)))
			}
			if m.MerchantOrderID != "" {
				lines = append(lines, fmt.Sprintf("🏷 <b>Merchant Ref:</b> <code>%s</code>", esc(m.MerchantOrderID)))
			}
			if m.ToAddress != "" {
				lines = append(lines, fmt.Sprintf("📥 <b>Address:</b> <code>%s</code>", esc(shortHash(m.ToAddress))))
			}
			if m.TxHash != "" {
				lines = append(lines, fmt.Sprintf("🔗 <b>Tx Hash:</b> <code>%s</code>", esc(shortHash(m.TxHash))))
			}
		}

	case "order.overpaid":
		if lang == LangZH {
			lines = append(lines, formatHeader("💰", "超额收款", m.ProjectName), "")
			amtLine := fmt.Sprintf("💵 <b>实付金额：</b><b>%s %s</b>", esc(m.PaidAmount), esc(m.Asset))
			if fiatCmp != "" {
				amtLine += fmt.Sprintf(" (%s)", esc(fiatCmp))
			}
			lines = append(lines, amtLine)
			if m.ExpectedAmount != "" || m.OverpaidAmount != "" {
				lines = append(lines, fmt.Sprintf("📊 <b>金额核对：</b>应收 %s · 多付 +%s", esc(m.ExpectedAmount), esc(m.OverpaidAmount)))
			}
			netLine := fmt.Sprintf("⛓ <b>网络：</b>%s", esc(chainLabel))
			if m.DurationSec > 0 {
				netLine += fmt.Sprintf(" · 耗时 %s", formatDuration(m.DurationSec, lang))
			}
			lines = append(lines, netLine)
			if ev.OrderID != "" {
				lines = append(lines, fmt.Sprintf("🧾 <b>订单号：</b><code>%s</code>", esc(ev.OrderID)))
			}
			if m.MerchantOrderID != "" {
				lines = append(lines, fmt.Sprintf("🏷 <b>商户单号：</b><code>%s</code>", esc(m.MerchantOrderID)))
			}
			if m.ToAddress != "" {
				lines = append(lines, fmt.Sprintf("📥 <b>收款地址：</b><code>%s</code>", esc(shortHash(m.ToAddress))))
			}
			if m.TxHash != "" {
				lines = append(lines, fmt.Sprintf("🔗 <b>交易哈希：</b><code>%s</code>", esc(shortHash(m.TxHash))))
			}
		} else {
			lines = append(lines, formatHeader("💰", "Overpayment Confirmed", m.ProjectName), "")
			amtLine := fmt.Sprintf("💵 <b>Amount:</b> <b>%s %s</b>", esc(m.PaidAmount), esc(m.Asset))
			if fiatCmp != "" {
				amtLine += fmt.Sprintf(" (%s)", esc(fiatCmp))
			}
			lines = append(lines, amtLine)
			if m.ExpectedAmount != "" || m.OverpaidAmount != "" {
				lines = append(lines, fmt.Sprintf("📊 <b>Breakdown:</b> expected %s · +%s over", esc(m.ExpectedAmount), esc(m.OverpaidAmount)))
			}
			netLine := fmt.Sprintf("⛓ <b>Network:</b> %s", esc(chainLabel))
			if m.DurationSec > 0 {
				netLine += fmt.Sprintf(" · %s", formatDuration(m.DurationSec, lang))
			}
			lines = append(lines, netLine)
			if ev.OrderID != "" {
				lines = append(lines, fmt.Sprintf("🧾 <b>Order ID:</b> <code>%s</code>", esc(ev.OrderID)))
			}
			if m.MerchantOrderID != "" {
				lines = append(lines, fmt.Sprintf("🏷 <b>Merchant Ref:</b> <code>%s</code>", esc(m.MerchantOrderID)))
			}
			if m.ToAddress != "" {
				lines = append(lines, fmt.Sprintf("📥 <b>Address:</b> <code>%s</code>", esc(shortHash(m.ToAddress))))
			}
			if m.TxHash != "" {
				lines = append(lines, fmt.Sprintf("🔗 <b>Tx Hash:</b> <code>%s</code>", esc(shortHash(m.TxHash))))
			}
		}

	case "order.late_paid":
		if lang == LangZH {
			lines = append(lines, formatHeader("⏰", "宽限期迟付", m.ProjectName), "")
			lines = append(lines, fmt.Sprintf("💰 <b>入账金额：</b><b>%s %s</b>", esc(m.PaidAmount), esc(m.Asset)))
			lines = append(lines, fmt.Sprintf("⛓ <b>网络：</b>%s", esc(chainLabel)))
			if ev.OrderID != "" {
				lines = append(lines, fmt.Sprintf("🧾 <b>订单号：</b><code>%s</code>", esc(ev.OrderID)))
			}
			if m.MerchantOrderID != "" {
				lines = append(lines, fmt.Sprintf("🏷 <b>商户单号：</b><code>%s</code>", esc(m.MerchantOrderID)))
			}
			if m.TxHash != "" {
				lines = append(lines, fmt.Sprintf("🔗 <b>交易哈希：</b><code>%s</code>", esc(shortHash(m.TxHash))))
			}
			lines = append(lines, "", "ℹ️ 订单已过期但在宽限期内收到入账，请人工核查后处理。")
		} else {
			lines = append(lines, formatHeader("⏰", "Late Payment (Grace Period)", m.ProjectName), "")
			lines = append(lines, fmt.Sprintf("💰 <b>Received:</b> <b>%s %s</b>", esc(m.PaidAmount), esc(m.Asset)))
			lines = append(lines, fmt.Sprintf("⛓ <b>Network:</b> %s", esc(chainLabel)))
			if ev.OrderID != "" {
				lines = append(lines, fmt.Sprintf("🧾 <b>Order ID:</b> <code>%s</code>", esc(ev.OrderID)))
			}
			if m.MerchantOrderID != "" {
				lines = append(lines, fmt.Sprintf("🏷 <b>Merchant Ref:</b> <code>%s</code>", esc(m.MerchantOrderID)))
			}
			if m.TxHash != "" {
				lines = append(lines, fmt.Sprintf("🔗 <b>Tx Hash:</b> <code>%s</code>", esc(shortHash(m.TxHash))))
			}
			lines = append(lines, "", "ℹ️ Payment arrived after expiry within grace period. Manual review required.")
		}

	case "transfer.unmatched":
		if lang == LangZH {
			lines = append(lines, formatHeader("⚠️", "未匹配转账", m.ProjectName), "")
			lines = append(lines, fmt.Sprintf("💰 <b>入账金额：</b><b>%s %s</b>", esc(m.PaidAmount), esc(m.Asset)))
			lines = append(lines, fmt.Sprintf("⛓ <b>网络：</b>%s", esc(chainLabel)))
			if m.ToAddress != "" {
				lines = append(lines, fmt.Sprintf("📥 <b>收款地址：</b><code>%s</code>", esc(shortHash(m.ToAddress))))
			}
			if m.FromAddress != "" {
				lines = append(lines, fmt.Sprintf("📤 <b>付款地址：</b><code>%s</code>", esc(shortHash(m.FromAddress))))
			}
			if m.TxHash != "" {
				lines = append(lines, fmt.Sprintf("🔗 <b>交易哈希：</b><code>%s</code>", esc(shortHash(m.TxHash))))
			}
		} else {
			lines = append(lines, formatHeader("⚠️", "Unmatched Transfer", m.ProjectName), "")
			lines = append(lines, fmt.Sprintf("💰 <b>Amount:</b> <b>%s %s</b>", esc(m.PaidAmount), esc(m.Asset)))
			lines = append(lines, fmt.Sprintf("⛓ <b>Network:</b> %s", esc(chainLabel)))
			if m.ToAddress != "" {
				lines = append(lines, fmt.Sprintf("📥 <b>To:</b> <code>%s</code>", esc(shortHash(m.ToAddress))))
			}
			if m.FromAddress != "" {
				lines = append(lines, fmt.Sprintf("📤 <b>From:</b> <code>%s</code>", esc(shortHash(m.FromAddress))))
			}
			if m.TxHash != "" {
				lines = append(lines, fmt.Sprintf("🔗 <b>Tx Hash:</b> <code>%s</code>", esc(shortHash(m.TxHash))))
			}
		}

	case "chain.reorg":
		if lang == LangZH {
			lines = append(lines, formatHeader("🚨", "链重组回滚告警", m.ProjectName), "")
			if ev.OrderID != "" {
				lines = append(lines, fmt.Sprintf("🧾 <b>订单号：</b><code>%s</code>", esc(ev.OrderID)))
			}
			lines = append(lines, fmt.Sprintf("⛓ <b>网络：</b>%s", esc(chainLabel)))
			lines = append(lines, fmt.Sprintf("💰 <b>受影响金额：</b><b>%s %s</b>", esc(m.PaidAmount), esc(m.Asset)))
			if m.TxHash != "" {
				lines = append(lines, fmt.Sprintf("🔗 <b>受影响哈希：</b><code>%s</code>", esc(shortHash(m.TxHash))))
			}
		} else {
			lines = append(lines, formatHeader("🚨", "Chain Reorg Detected", m.ProjectName), "")
			if ev.OrderID != "" {
				lines = append(lines, fmt.Sprintf("🧾 <b>Order ID:</b> <code>%s</code>", esc(ev.OrderID)))
			}
			lines = append(lines, fmt.Sprintf("⛓ <b>Network:</b> %s", esc(chainLabel)))
			lines = append(lines, fmt.Sprintf("💰 <b>Affected Amount:</b> <b>%s %s</b>", esc(m.PaidAmount), esc(m.Asset)))
			if m.TxHash != "" {
				lines = append(lines, fmt.Sprintf("🔗 <b>Affected Tx:</b> <code>%s</code>", esc(shortHash(m.TxHash))))
			}
		}

	case "settlement.anomaly":
		summary := truncateRunes(m.ErrorSummary, maxErrorSummaryRunes)
		if lang == LangZH {
			lines = append(lines, formatHeader("🚨", "结算异常隔离", m.ProjectName), "")
			if ev.OrderID != "" {
				lines = append(lines, fmt.Sprintf("🧾 <b>订单号：</b><code>%s</code>", esc(ev.OrderID)))
			}
			if chainLabel != "" {
				lines = append(lines, fmt.Sprintf("⛓ <b>网络：</b>%s", esc(chainLabel)))
			}
			if m.TxHash != "" {
				lines = append(lines, fmt.Sprintf("🔗 <b>交易哈希：</b><code>%s</code>", esc(shortHash(m.TxHash))))
			}
			if summary != "" {
				lines = append(lines, fmt.Sprintf("❗ <b>错误摘要：</b><code>%s</code>", esc(summary)))
			}
		} else {
			lines = append(lines, formatHeader("🚨", "Settlement Anomaly Isolated", m.ProjectName), "")
			if ev.OrderID != "" {
				lines = append(lines, fmt.Sprintf("🧾 <b>Order ID:</b> <code>%s</code>", esc(ev.OrderID)))
			}
			if chainLabel != "" {
				lines = append(lines, fmt.Sprintf("⛓ <b>Network:</b> %s", esc(chainLabel)))
			}
			if m.TxHash != "" {
				lines = append(lines, fmt.Sprintf("🔗 <b>Tx Hash:</b> <code>%s</code>", esc(shortHash(m.TxHash))))
			}
			if summary != "" {
				lines = append(lines, fmt.Sprintf("❗ <b>Error:</b> <code>%s</code>", esc(summary)))
			}
		}

	default:
		return renderFallbackHTML(ev.Title, ev.Body), buttons
	}

	return strings.Join(lines, "\n"), buttons
}

// RenderTelegramTestAlert renders a rich HTML preview card for testing Telegram notifications.
func RenderTelegramTestAlert(lang string) string {
	lang = NormalizeLang(lang)
	if lang == LangZH {
		return strings.Join([]string{
			"✅ <b>USDHook 测试通知</b>",
			"",
			"Telegram 实时富文本告警已配置成功，可以正常接收通知。",
			"🌐 <b>通知语言：</b>简体中文",
			"🧾 <b>示例单号：</b><code>ord_test_demo001</code>",
			"🔗 <b>示例哈希：</b><code>0x54503c...d504</code>",
		}, "\n")
	}
	return strings.Join([]string{
		"✅ <b>USDHook Test Alert</b>",
		"",
		"Telegram rich HTML instant alerts are configured and working properly.",
		"🌐 <b>Language:</b> English",
		"🧾 <b>Sample Order:</b> <code>ord_test_demo001</code>",
		"🔗 <b>Sample Tx:</b> <code>0x54503c...d504</code>",
	}, "\n")
}
