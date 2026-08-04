package db

import (
	"path/filepath"
	"testing"
)

func newTestDB(t *testing.T) *DB {
	t.Helper()
	d, err := OpenAt(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.conn.Close() })
	return d
}

func strPtr(s string) *string { return &s }

func TestSourceCRUD(t *testing.T) {
	d := newTestDB(t)
	s1, err := d.CreateSource(SourceInput{Name: "A", ServerUrl: "http://a", Username: "u", Password: "p", Type: "xtream"})
	if err != nil {
		t.Fatal(err)
	}
	if s1.IsActive != 1 {
		t.Fatalf("first source must be active, got %d", s1.IsActive)
	}
	s2, err := d.CreateSource(SourceInput{Name: "B", ServerUrl: "http://b", Username: "u", Password: "p", Type: "m3u", M3uContent: strPtr("#EXTM3U")})
	if err != nil {
		t.Fatal(err)
	}
	if s2.IsActive != 0 {
		t.Fatalf("second source must be inactive, got %d", s2.IsActive)
	}
	if err := d.ActivateSource(s2.Id); err != nil {
		t.Fatal(err)
	}
	list, err := d.ListSources()
	if err != nil || len(list) != 2 {
		t.Fatalf("list: %v %v", list, err)
	}
	if list[1].IsActive != 1 || list[0].IsActive != 0 {
		t.Fatalf("activation failed: %+v", list)
	}
	if err := d.UpdateSource(s1.Id, SourceInput{Name: "A2", ServerUrl: "http://a2", Username: "u", Password: "p", Type: "xtream"}); err != nil {
		t.Fatal(err)
	}
	if err := d.DeleteSource(s2.Id); err != nil {
		t.Fatal(err)
	}
	list, _ = d.ListSources()
	if len(list) != 1 || list[0].Name != "A2" || list[0].IsActive != 1 {
		t.Fatalf("after delete: %+v", list)
	}
	if err := d.DeleteSource(list[0].Id); err != nil {
		t.Fatal(err)
	}
	s3, err := d.CreateSource(SourceInput{Name: "C", ServerUrl: "http://c", Username: "", Password: "", Type: "xtream"})
	if err != nil || s3.IsActive != 1 {
		t.Fatalf("create after empty: %+v %v", s3, err)
	}
}
