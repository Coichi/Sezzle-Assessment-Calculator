package main

import (
	"context"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

func env(vars map[string]string) func(string) string {
	return func(key string) string { return vars[key] }
}

func TestLoadConfig(t *testing.T) {
	staticDir := t.TempDir()
	notADir := filepath.Join(staticDir, "file.txt")
	if err := os.WriteFile(notADir, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}

	tests := []struct {
		name    string
		vars    map[string]string
		want    config
		wantErr string
	}{
		{name: "defaults", vars: nil, want: config{addr: ":4680"}},
		{name: "custom port", vars: map[string]string{"PORT": "3000"}, want: config{addr: ":3000"}},
		{name: "static dir", vars: map[string]string{"STATIC_DIR": staticDir}, want: config{addr: ":4680", staticDir: staticDir}},
		{
			name: "cors origins are trimmed and blanks dropped",
			vars: map[string]string{"CORS_ALLOWED_ORIGINS": " http://localhost:4681 , ,https://calc.example"},
			want: config{addr: ":4680", allowedOrigins: []string{"http://localhost:4681", "https://calc.example"}},
		},
		{name: "non-numeric port", vars: map[string]string{"PORT": "http"}, wantErr: "invalid PORT"},
		{name: "port zero", vars: map[string]string{"PORT": "0"}, wantErr: "invalid PORT"},
		{name: "port too large", vars: map[string]string{"PORT": "65536"}, wantErr: "invalid PORT"},
		{name: "missing static dir", vars: map[string]string{"STATIC_DIR": filepath.Join(staticDir, "nope")}, wantErr: "invalid STATIC_DIR"},
		{name: "static dir is a file", vars: map[string]string{"STATIC_DIR": notADir}, wantErr: "invalid STATIC_DIR"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := loadConfig(env(tt.vars))
			if tt.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tt.wantErr) {
					t.Fatalf("error = %v, want one containing %q", err, tt.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got.addr != tt.want.addr || got.staticDir != tt.want.staticDir || !slices.Equal(got.allowedOrigins, tt.want.allowedOrigins) {
				t.Fatalf("config = %+v, want %+v", got, tt.want)
			}
		})
	}
}

func TestRunServesAndShutsDownGracefully(t *testing.T) {
	staticDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(staticDir, "index.html"), []byte("<title>calc</title>"), 0o600); err != nil {
		t.Fatal(err)
	}
	port := freePort(t)

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() {
		done <- run(ctx, env(map[string]string{"PORT": port, "STATIC_DIR": staticDir}), discardLogger())
	}()

	client := &http.Client{Transport: &http.Transport{}, Timeout: 2 * time.Second}
	base := "http://127.0.0.1:" + port
	waitForHealthy(t, client, base+"/api/health")

	resp, err := client.Post(base+"/api/v1/add", "application/json", strings.NewReader(`{"a":2,"b":3}`))
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK || !strings.Contains(string(body), `"result":5`) {
		t.Fatalf("POST /api/v1/add = %d %s", resp.StatusCode, body)
	}

	resp, err = client.Get(base + "/")
	if err != nil {
		t.Fatal(err)
	}
	body, _ = io.ReadAll(resp.Body)
	resp.Body.Close()
	if !strings.Contains(string(body), "<title>calc</title>") {
		t.Fatalf("GET / did not serve index.html: %s", body)
	}

	// Shutdown waits for open connections, so release the client's pooled ones first.
	client.CloseIdleConnections()
	cancel()
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("run returned %v after shutdown, want nil", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("server did not shut down")
	}
}

func TestRunRejectsInvalidConfig(t *testing.T) {
	err := run(context.Background(), env(map[string]string{"PORT": "nope"}), discardLogger())
	if err == nil || !strings.Contains(err.Error(), "invalid PORT") {
		t.Fatalf("error = %v, want invalid PORT", err)
	}
}

func TestRunReportsPortInUse(t *testing.T) {
	l, err := net.Listen("tcp", ":0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	port := strconv.Itoa(l.Addr().(*net.TCPAddr).Port)

	done := make(chan error, 1)
	go func() { done <- run(context.Background(), env(map[string]string{"PORT": port}), discardLogger()) }()

	select {
	case err := <-done:
		if err == nil {
			t.Fatal("run returned nil, want a listen error")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("run did not fail on a port that is already in use")
	}
}

func freePort(t *testing.T) string {
	t.Helper()
	l, err := net.Listen("tcp", ":0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	return strconv.Itoa(l.Addr().(*net.TCPAddr).Port)
}

func waitForHealthy(t *testing.T, client *http.Client, url string) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if resp, err := client.Get(url); err == nil {
			resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				return
			}
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("server at %s never became healthy", url)
}

func discardLogger() *slog.Logger { return slog.New(slog.DiscardHandler) }
