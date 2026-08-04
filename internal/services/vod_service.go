package services

import "wowiptvdesktop/internal/db"

type VodService struct {
	DB *db.DB
}

func (s *VodService) ReplaceVodCategories(sourceId int64, cats []db.VodCategory) error {
	return s.DB.ReplaceVodCategories(sourceId, cats)
}

func (s *VodService) ReplaceVodStreams(sourceId int64, streams []db.VodStream) error {
	return s.DB.ReplaceVodStreams(sourceId, streams)
}

func (s *VodService) LoadVodStreams(sourceId int64) ([]db.VodStream, error) {
	return s.DB.LoadVodStreams(sourceId)
}

func (s *VodService) LoadVodCategories(sourceId int64) ([]db.VodCategory, error) {
	return s.DB.LoadVodCategories(sourceId)
}
