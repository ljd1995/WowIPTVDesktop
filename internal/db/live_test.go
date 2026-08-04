package db

import "testing"

func int64Ptr(v int64) *int64 { return &v }

func TestLiveReplaceAndLoad(t *testing.T) {
	d := newTestDB(t)
	cats := []LiveCategory{{CategoryId: "1", Name: "News", ParentId: 0}, {CategoryId: "2", Name: "Sport", ParentId: 0}}
	if err := d.ReplaceLiveCategories(7, cats); err != nil {
		t.Fatal(err)
	}
	streams := []LiveStream{
		{StreamId: 101, Name: "CNN", CategoryId: strPtr("1"), TvArchive: int64Ptr(0)},
		{StreamId: 102, Name: "ESPN", CategoryId: strPtr("2")},
	}
	if err := d.ReplaceLiveStreams(7, streams); err != nil {
		t.Fatal(err)
	}
	streams[0].Name = "CNN2"
	if err := d.ReplaceLiveStreams(7, streams); err != nil {
		t.Fatal(err)
	}
	got, err := d.LoadLiveStreams(7)
	if err != nil || len(got) != 2 {
		t.Fatalf("streams: %+v %v", got, err)
	}
	if got[0].Name != "CNN2" {
		t.Fatalf("replace failed: %+v", got[0])
	}
	catsGot, err := d.LoadLiveCategories(7)
	if err != nil || len(catsGot) != 2 || catsGot[1].Name != "Sport" {
		t.Fatalf("cats: %+v %v", catsGot, err)
	}
	other, _ := d.LoadLiveStreams(8)
	if len(other) != 0 {
		t.Fatal("source isolation broken")
	}
}

func TestEpg(t *testing.T) {
	d := newTestDB(t)
	entries := []EpgEntry{
		{StreamId: 101, Title: strPtr("News at 8"), StartTimestamp: int64Ptr(1000), StopTimestamp: int64Ptr(2000)},
		{StreamId: 101, Title: strPtr("News at 9"), StartTimestamp: int64Ptr(2000), StopTimestamp: int64Ptr(3000)},
	}
	if err := d.ReplaceEpgForStream(7, 101, entries); err != nil {
		t.Fatal(err)
	}
	got, err := d.LoadEpg(7)
	if err != nil || len(got) != 2 {
		t.Fatalf("epg: %+v %v", got, err)
	}
	entries[0].Title = strPtr("Breaking")
	if err := d.ReplaceEpgForStream(7, 101, entries); err != nil {
		t.Fatal(err)
	}
	got, _ = d.LoadEpg(7)
	if *got[0].Title != "Breaking" || len(got) != 2 {
		t.Fatalf("epg replace: %+v", got)
	}
	if err := d.ReplaceEpgForSource(7, entries); err != nil {
		t.Fatal(err)
	}
	got, _ = d.LoadEpg(7)
	if len(got) != 2 {
		t.Fatalf("epg source replace: %+v", got)
	}
}
