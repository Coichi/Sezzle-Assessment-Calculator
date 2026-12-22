// Command server runs the calculator API and, when STATIC_DIR is set, serves
// the built frontend from the same origin.
//
// Configuration (environment variables):
//
//	PORT                  port to listen on (default 4680)
//	STATIC_DIR            directory containing the built frontend (optional)
//	CORS_ALLOWED_ORIGINS  comma-separated origins allowed to call the API
//	                      cross-origin, or "*" (optional)
package main

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"calculator/internal/api"
)

const (
	defaultPort     = "4680"
	shutdownTimeout = 10 * time.Second
)

func main() {
	logger := slog.New(slog.NewTextHandler(os.Stdout, nil))
	if err := run(context.Background(), os.Getenv, logger); err != nil {
		logger.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

type config struct {
	addr           string
	staticDir      string
	allowedOrigins []string
}

func loadConfig(getenv func(string) string) (config, error) {
	port := getenv("PORT")
	if port == "" {
		port = defaultPort
	}
	if n, err := strconv.Atoi(port); err != nil || n < 1 || n > 65535 {
		return config{}, fmt.Errorf("invalid PORT %q: must be a number from 1 to 65535", port)
	}

	cfg := config{addr: ":" + port, staticDir: getenv("STATIC_DIR")}
	if cfg.staticDir != "" {
		if info, err := os.Stat(cfg.staticDir); err != nil || !info.IsDir() {
			return config{}, fmt.Errorf("invalid STATIC_DIR %q: not a directory", cfg.staticDir)
		}
	}
	for origin := range strings.SplitSeq(getenv("CORS_ALLOWED_ORIGINS"), ",") {
		if origin = strings.TrimSpace(origin); origin != "" {
			cfg.allowedOrigins = append(cfg.allowedOrigins, origin)
		}
	}
	return cfg, nil
}

// run starts the server and blocks until ctx is cancelled or the process
// receives SIGINT/SIGTERM, then shuts down gracefully.
func run(ctx context.Context, getenv func(string) string, logger *slog.Logger) error {
	cfg, err := loadConfig(getenv)
	if err != nil {
		return err
	}

	var static fs.FS
	if cfg.staticDir != "" {
		static = os.DirFS(cfg.staticDir)
	}

	srv := &http.Server{
		Addr: cfg.addr,
		Handler: api.NewHandler(api.Config{
			Static:         static,
			AllowedOrigins: cfg.allowedOrigins,
			Logger:         logger,
		}),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
		ErrorLog:          slog.NewLogLogger(logger.Handler(), slog.LevelError),
	}

	ctx, stop := signal.NotifyContext(ctx, os.Interrupt, syscall.SIGTERM)
	defer stop()

	serveErr := make(chan error, 1)
	go func() {
		logger.Info("server listening",
			"addr", cfg.addr,
			"static_dir", cfg.staticDir,
			"cors_origins", cfg.allowedOrigins,
		)
		serveErr <- srv.ListenAndServe()
	}()

	select {
	case err := <-serveErr:
		return err // ListenAndServe only returns early on failure, e.g. port in use
	case <-ctx.Done():
	}

	logger.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		return fmt.Errorf("graceful shutdown: %w", err)
	}
	if err := <-serveErr; !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
