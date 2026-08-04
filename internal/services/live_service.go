package services

import "wowiptvdesktop/internal/db"

type LiveService struct {
	DB *db.DB
}

func (s *LiveService) ReplaceLiveCategories(sourceId int64, cats []db.LiveCategory) error {
	return s.DB.ReplaceLiveCategories(sourceId, cats)
}

func (s *LiveService) ReplaceLiveStreams(sourceId int64, streams []db.LiveStream) error {
	return s.DB.ReplaceLiveStreams(sourceId, streams)
}

func (s *LiveService) LoadLiveStreams(sourceId int64) ([]db.LiveStream, error) {
	return s.DB.LoadLiveStreams(sourceId)
}

func (s *LiveService) LoadLiveCategories(sourceId int64) ([]db.LiveCategory, error) {
	return s.DB.LoadLiveCategories(sourceId)
}

func (s *LiveService) ReplaceEpgForStream(sourceId, streamId int64, entries []db.EpgEntry) error {
	return s.DB.ReplaceEpgForStream(sourceId, streamId, entries)
}

func (s *LiveService) ReplaceEpgForSource(sourceId int64, entries []db.EpgEntry) error {
	return s.DB.ReplaceEpgForSource(sourceId, entries)
}

func (s *LiveService) LoadEpg(sourceId int64) ([]db.EpgEntry, error) {
	return s.DB.LoadEpg(sourceId)
}
