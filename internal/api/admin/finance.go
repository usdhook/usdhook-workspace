package admin

import (
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/usdhook/usdhook-workspace/pkg/domain"
)

func (h *Handler) getFinanceReport(w http.ResponseWriter, r *http.Request) {
	filter, err := domain.ParseFinanceQuery(r.URL.Query(), "default", time.Now().UTC())
	if err != nil {
		writeFinanceErr(w, err)
		return
	}
	report, err := h.store.GetFinanceReport(r.Context(), filter)
	if err != nil {
		writeFinanceErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, report)
}

func (h *Handler) listFinanceLedger(w http.ResponseWriter, r *http.Request) {
	filter, err := domain.ParseFinanceQuery(r.URL.Query(), "default", time.Now().UTC())
	if err != nil {
		writeFinanceErr(w, err)
		return
	}
	page, err := h.store.ListFinanceLedger(r.Context(), filter)
	if err != nil {
		writeFinanceErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

type lazyCSVResponseWriter struct {
	w           http.ResponseWriter
	filename    string
	wroteHeader bool
}

func (lw *lazyCSVResponseWriter) Write(p []byte) (int, error) {
	if !lw.wroteHeader {
		lw.w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		lw.w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, lw.filename))
		lw.w.WriteHeader(http.StatusOK)
		lw.wroteHeader = true
	}
	return lw.w.Write(p)
}

func (h *Handler) exportFinanceCSV(w http.ResponseWriter, r *http.Request) {
	now := time.Now().UTC()
	filter, err := domain.ParseFinanceQuery(r.URL.Query(), "default", now)
	if err != nil {
		writeFinanceErr(w, err)
		return
	}
	filename := fmt.Sprintf("usdhook-finance-%s.csv", now.In(filter.Location).Format("20060102"))
	lw := &lazyCSVResponseWriter{w: w, filename: filename}
	if err := h.store.WriteFinanceCSV(r.Context(), filter, lw); err != nil {
		if !lw.wroteHeader {
			writeFinanceErr(w, err)
		}
		return
	}
}

func writeFinanceErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidInput):
		writeErr(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, domain.ErrNotFound):
		writeErr(w, http.StatusNotFound, "resource not found")
	default:
		writeErr(w, http.StatusInternalServerError, "db error")
	}
}
