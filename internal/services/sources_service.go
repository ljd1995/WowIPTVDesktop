package services

import "wowiptvdesktop/internal/db"

type SourcesService struct {
	DB *db.DB
}

func (s *SourcesService) ListSources() ([]db.Source, error) {
	return s.DB.ListSources()
}

func (s *SourcesService) CreateSource(in db.SourceInput) (db.Source, error) {
	return s.DB.CreateSource(in)
}

func (s *SourcesService) UpdateSource(id int64, in db.SourceInput) error {
	return s.DB.UpdateSource(id, in)
}

func (s *SourcesService) DeleteSource(id int64) error {
	return s.DB.DeleteSource(id)
}

func (s *SourcesService) ActivateSource(id int64) error {
	return s.DB.ActivateSource(id)
}

func (s *SourcesService) UpdateEpgTimestamp(id int64, ts int64) error {
	return s.DB.UpdateEpgTimestamp(id, ts)
}

func (s *SourcesService) SaveUserInfo(info db.UserInfo) error {
	return s.DB.SaveUserInfo(info)
}

func (s *SourcesService) LoadUserInfo(sourceId int64) (db.UserInfo, error) {
	return s.DB.LoadUserInfo(sourceId)
}
