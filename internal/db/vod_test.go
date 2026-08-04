package db

import "testing"

func TestVodReplaceAndLoad(t *testing.T) {
	d := newTestDB(t)
	cats := []VodCategory{{CategoryId: "10", Name: "Action"}}
	if err := d.ReplaceVodCategories(3, cats); err != nil {
		t.Fatal(err)
	}
	streams := []VodStream{{StreamId: 501, Name: "Movie A", CategoryId: strPtr("10"), ContainerExtension: strPtr("mp4")}}
	if err := d.ReplaceVodStreams(3, streams); err != nil {
		t.Fatal(err)
	}
	got, err := d.LoadVodStreams(3)
	if err != nil || len(got) != 1 || got[0].Name != "Movie A" {
		t.Fatalf("vod: %+v %v", got, err)
	}
	c, _ := d.LoadVodCategories(3)
	if len(c) != 1 {
		t.Fatal("vod cats missing")
	}
	streams[0].Name = "Movie B"
	if err := d.ReplaceVodStreams(3, streams); err != nil {
		t.Fatal(err)
	}
	got, _ = d.LoadVodStreams(3)
	if got[0].Name != "Movie B" {
		t.Fatalf("vod replace failed: %+v", got)
	}
	other, _ := d.LoadVodStreams(4)
	if len(other) != 0 {
		t.Fatal("source isolation broken")
	}
}
