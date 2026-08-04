package services

import "wowiptvdesktop/internal/db"

type FavoritesService struct {
	DB *db.DB
}

func (s *FavoritesService) ListFavorites() (db.FavoritesBundle, error) {
	return s.DB.ListFavorites()
}

func (s *FavoritesService) IsFavoriteStream(streamId, sourceId int64) (bool, error) {
	return s.DB.IsFavoriteStream(streamId, sourceId)
}

func (s *FavoritesService) ToggleFavoriteStream(f db.FavoriteStream) (bool, error) {
	return s.DB.ToggleFavoriteStream(f)
}

func (s *FavoritesService) IsFavoriteVod(vodId, sourceId int64) (bool, error) {
	return s.DB.IsFavoriteVod(vodId, sourceId)
}

func (s *FavoritesService) ToggleFavoriteVod(f db.FavoriteVod) (bool, error) {
	return s.DB.ToggleFavoriteVod(f)
}

func (s *FavoritesService) IsFavoriteSeries(seriesId, sourceId int64) (bool, error) {
	return s.DB.IsFavoriteSeries(seriesId, sourceId)
}

func (s *FavoritesService) ToggleFavoriteSeries(f db.FavoriteSeries) (bool, error) {
	return s.DB.ToggleFavoriteSeries(f)
}

func (s *FavoritesService) ClearFavorites() error {
	return s.DB.ClearFavorites()
}

func (s *FavoritesService) ClearAll() error {
	return s.DB.ClearAll()
}
