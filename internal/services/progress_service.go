package services

import "wowiptvdesktop/internal/db"

type ProgressService struct {
	DB *db.DB
}

func (s *ProgressService) ListProgress() ([]db.WatchProgress, error) {
	return s.DB.ListProgress()
}

func (s *ProgressService) SaveProgress(p db.WatchProgress) error {
	return s.DB.SaveProgress(p)
}

func (s *ProgressService) ClearHistory() error {
	return s.DB.ClearHistory()
}
