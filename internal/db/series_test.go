package db

import "testing"

func TestSeriesReplaceAndLoad(t *testing.T) {
	d := newTestDB(t)
	cats := []SeriesCategory{{CategoryId: "20", Name: "Drama"}}
	if err := d.ReplaceSeriesCategories(2, cats); err != nil {
		t.Fatal(err)
	}
	items := []SeriesItem{{SeriesId: 301, Name: "Series A", CategoryId: strPtr("20"), Rating: strPtr("8.5")}}
	if err := d.ReplaceSeriesItems(2, items); err != nil {
		t.Fatal(err)
	}
	got, err := d.LoadSeriesItems(2)
	if err != nil || len(got) != 1 || got[0].Name != "Series A" {
		t.Fatalf("series: %+v %v", got, err)
	}
	c, _ := d.LoadSeriesCategories(2)
	if len(c) != 1 {
		t.Fatal("series cats missing")
	}
	items[0].Name = "Series B"
	if err := d.ReplaceSeriesItems(2, items); err != nil {
		t.Fatal(err)
	}
	got, _ = d.LoadSeriesItems(2)
	if got[0].Name != "Series B" {
		t.Fatalf("series replace failed: %+v", got)
	}
	other, _ := d.LoadSeriesItems(3)
	if len(other) != 0 {
		t.Fatal("source isolation broken")
	}
}
