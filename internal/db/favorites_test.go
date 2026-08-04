package db

import "testing"

func TestFavorites(t *testing.T) {
	d := newTestDB(t)
	f := FavoriteStream{StreamId: 1, SourceId: 5, Name: "CNN"}
	added, err := d.ToggleFavoriteStream(f)
	if err != nil || !added {
		t.Fatalf("toggle add: %v %v", added, err)
	}
	ok, _ := d.IsFavoriteStream(1, 5)
	if !ok {
		t.Fatal("should be favorite")
	}
	added, err = d.ToggleFavoriteStream(f)
	if err != nil || added {
		t.Fatalf("toggle remove: %v %v", added, err)
	}
	b, err := d.ListFavorites()
	if err != nil || len(b.Streams) != 0 {
		t.Fatalf("list after remove: %+v %v", b, err)
	}
	v := FavoriteVod{VodId: 9, SourceId: 5, Name: "Vod A"}
	if _, err := d.ToggleFavoriteVod(v); err != nil {
		t.Fatal(err)
	}
	s := FavoriteSeries{SeriesId: 3, SourceId: 5, Name: "Series A"}
	if _, err := d.ToggleFavoriteSeries(s); err != nil {
		t.Fatal(err)
	}
	b, _ = d.ListFavorites()
	if len(b.Vods) != 1 || len(b.Series) != 1 {
		t.Fatalf("list: %+v", b)
	}
	if err := d.ClearFavorites(); err != nil {
		t.Fatal(err)
	}
	b, _ = d.ListFavorites()
	if len(b.Streams)+len(b.Vods)+len(b.Series) != 0 {
		t.Fatalf("clear failed: %+v", b)
	}
}

func TestClearAll(t *testing.T) {
	d := newTestDB(t)
	if _, err := d.ToggleFavoriteStream(FavoriteStream{StreamId: 1, SourceId: 1, Name: "X"}); err != nil {
		t.Fatal(err)
	}
	if err := d.SaveProgress(WatchProgress{ContentId: "c", SourceId: 1, ContentType: "live", Name: "X"}); err != nil {
		t.Fatal(err)
	}
	if err := d.ClearAll(); err != nil {
		t.Fatal(err)
	}
	list, _ := d.ListProgress()
	if len(list) != 0 {
		t.Fatal("clear all did not clear progress")
	}
	b, _ := d.ListFavorites()
	if len(b.Streams) != 0 {
		t.Fatal("clear all did not clear favorites")
	}
}

func TestProgress(t *testing.T) {
	d := newTestDB(t)
	if err := d.SaveProgress(WatchProgress{ContentId: "c1", SourceId: 1, ContentType: "movie", Name: "M", Position: 10, Duration: 100}); err != nil {
		t.Fatal(err)
	}
	list, err := d.ListProgress()
	if err != nil || len(list) != 1 || list[0].LastWatched == 0 {
		t.Fatalf("progress: %+v %v", list, err)
	}
	if err := d.ClearHistory(); err != nil {
		t.Fatal(err)
	}
	list, _ = d.ListProgress()
	if len(list) != 0 {
		t.Fatal("clear history failed")
	}
}
