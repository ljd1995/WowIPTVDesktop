package services

import "wowiptvdesktop/internal/db"

type SeriesService struct {
	DB *db.DB
}

func (s *SeriesService) ReplaceSeriesCategories(sourceId int64, cats []db.SeriesCategory) error {
	return s.DB.ReplaceSeriesCategories(sourceId, cats)
}

func (s *SeriesService) ReplaceSeriesItems(sourceId int64, items []db.SeriesItem) error {
	return s.DB.ReplaceSeriesItems(sourceId, items)
}

func (s *SeriesService) LoadSeriesItems(sourceId int64) ([]db.SeriesItem, error) {
	return s.DB.LoadSeriesItems(sourceId)
}

func (s *SeriesService) LoadSeriesCategories(sourceId int64) ([]db.SeriesCategory, error) {
	return s.DB.LoadSeriesCategories(sourceId)
}
