package db

import (
	"path/filepath"
	"testing"
)

func TestOpenCreatesTables(t *testing.T) {
	d, err := OpenAt(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.conn.Close()
	var n int
	if err := d.conn.QueryRow("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 17 {
		t.Fatalf("expected 17 tables, got %d", n)
	}
}

func TestMigrateAddsColumns(t *testing.T) {
	path := filepath.Join(t.TempDir(), "old.db")
	d, err := OpenAt(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := d.conn.Exec("ALTER TABLE live_streams DROP COLUMN added"); err != nil {
		t.Fatal(err)
	}
	if _, err := d.conn.Exec("ALTER TABLE sources DROP COLUMN m3u_content"); err != nil {
		t.Fatal(err)
	}
	d.conn.Close()
	d2, err := OpenAt(path)
	if err != nil {
		t.Fatal(err)
	}
	defer d2.conn.Close()
	cols, err := d2.tableColumns("live_streams")
	if err != nil {
		t.Fatal(err)
	}
	if !hasColumn(cols, "added") {
		t.Fatal("added column not re-added")
	}
	cols, err = d2.tableColumns("sources")
	if err != nil {
		t.Fatal(err)
	}
	if !hasColumn(cols, "m3u_content") {
		t.Fatal("m3u_content column not re-added")
	}
}
