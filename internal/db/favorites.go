package db

type FavoriteStream struct {
	StreamId   int64   `json:"streamId"`
	SourceId   int64   `json:"sourceId"`
	Name       string  `json:"name"`
	IconUrl    *string `json:"iconUrl"`
	CategoryId *int64  `json:"categoryId"`
}

type FavoriteVod struct {
	VodId      int64   `json:"vodId"`
	SourceId   int64   `json:"sourceId"`
	Name       string  `json:"name"`
	IconUrl    *string `json:"iconUrl"`
	CategoryId *int64  `json:"categoryId"`
}

type FavoriteSeries struct {
	SeriesId   int64   `json:"seriesId"`
	SourceId   int64   `json:"sourceId"`
	Name       string  `json:"name"`
	CoverUrl   *string `json:"coverUrl"`
	CategoryId *int64  `json:"categoryId"`
}

type FavoritesBundle struct {
	Streams []FavoriteStream `json:"streams"`
	Vods    []FavoriteVod    `json:"vods"`
	Series  []FavoriteSeries `json:"series"`
}

func (d *DB) ListFavorites() (FavoritesBundle, error) {
	var b FavoritesBundle
	rows, err := d.conn.Query("SELECT stream_id, source_id, name, icon_url, category_id FROM favorite_streams")
	if err != nil {
		return b, err
	}
	for rows.Next() {
		var f FavoriteStream
		if err := rows.Scan(&f.StreamId, &f.SourceId, &f.Name, &f.IconUrl, &f.CategoryId); err != nil {
			rows.Close()
			return b, err
		}
		b.Streams = append(b.Streams, f)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return b, err
	}

	rows, err = d.conn.Query("SELECT vod_id, source_id, name, icon_url, category_id FROM favorite_vods")
	if err != nil {
		return b, err
	}
	for rows.Next() {
		var f FavoriteVod
		if err := rows.Scan(&f.VodId, &f.SourceId, &f.Name, &f.IconUrl, &f.CategoryId); err != nil {
			rows.Close()
			return b, err
		}
		b.Vods = append(b.Vods, f)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return b, err
	}

	rows, err = d.conn.Query("SELECT series_id, source_id, name, cover_url, category_id FROM favorite_series")
	if err != nil {
		return b, err
	}
	for rows.Next() {
		var f FavoriteSeries
		if err := rows.Scan(&f.SeriesId, &f.SourceId, &f.Name, &f.CoverUrl, &f.CategoryId); err != nil {
			rows.Close()
			return b, err
		}
		b.Series = append(b.Series, f)
	}
	rows.Close()
	return b, rows.Err()
}

func (d *DB) IsFavoriteStream(streamId, sourceId int64) (bool, error) {
	var exists int
	err := d.conn.QueryRow("SELECT EXISTS(SELECT 1 FROM favorite_streams WHERE stream_id=? AND source_id=?)", streamId, sourceId).Scan(&exists)
	return exists == 1, err
}

func (d *DB) IsFavoriteVod(vodId, sourceId int64) (bool, error) {
	var exists int
	err := d.conn.QueryRow("SELECT EXISTS(SELECT 1 FROM favorite_vods WHERE vod_id=? AND source_id=?)", vodId, sourceId).Scan(&exists)
	return exists == 1, err
}

func (d *DB) IsFavoriteSeries(seriesId, sourceId int64) (bool, error) {
	var exists int
	err := d.conn.QueryRow("SELECT EXISTS(SELECT 1 FROM favorite_series WHERE series_id=? AND source_id=?)", seriesId, sourceId).Scan(&exists)
	return exists == 1, err
}

func (d *DB) ToggleFavoriteStream(f FavoriteStream) (bool, error) {
	exists, err := d.IsFavoriteStream(f.StreamId, f.SourceId)
	if err != nil {
		return false, err
	}
	if exists {
		_, err = d.conn.Exec("DELETE FROM favorite_streams WHERE stream_id=? AND source_id=?", f.StreamId, f.SourceId)
		return false, err
	}
	_, err = d.conn.Exec(
		"INSERT INTO favorite_streams (stream_id, source_id, name, icon_url, category_id) VALUES (?,?,?,?,?)",
		f.StreamId, f.SourceId, f.Name, f.IconUrl, f.CategoryId)
	return true, err
}

func (d *DB) ToggleFavoriteVod(f FavoriteVod) (bool, error) {
	exists, err := d.IsFavoriteVod(f.VodId, f.SourceId)
	if err != nil {
		return false, err
	}
	if exists {
		_, err = d.conn.Exec("DELETE FROM favorite_vods WHERE vod_id=? AND source_id=?", f.VodId, f.SourceId)
		return false, err
	}
	_, err = d.conn.Exec(
		"INSERT INTO favorite_vods (vod_id, source_id, name, icon_url, category_id) VALUES (?,?,?,?,?)",
		f.VodId, f.SourceId, f.Name, f.IconUrl, f.CategoryId)
	return true, err
}

func (d *DB) ToggleFavoriteSeries(f FavoriteSeries) (bool, error) {
	exists, err := d.IsFavoriteSeries(f.SeriesId, f.SourceId)
	if err != nil {
		return false, err
	}
	if exists {
		_, err = d.conn.Exec("DELETE FROM favorite_series WHERE series_id=? AND source_id=?", f.SeriesId, f.SourceId)
		return false, err
	}
	_, err = d.conn.Exec(
		"INSERT INTO favorite_series (series_id, source_id, name, cover_url, category_id) VALUES (?,?,?,?,?)",
		f.SeriesId, f.SourceId, f.Name, f.CoverUrl, f.CategoryId)
	return true, err
}

func (d *DB) ClearFavorites() error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, q := range []string{
		"DELETE FROM favorite_streams",
		"DELETE FROM favorite_vods",
		"DELETE FROM favorite_series",
	} {
		if _, err := tx.Exec(q); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) ClearAll() error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, q := range []string{
		"DELETE FROM favorite_streams",
		"DELETE FROM favorite_vods",
		"DELETE FROM favorite_series",
		"DELETE FROM watch_progress",
	} {
		if _, err := tx.Exec(q); err != nil {
			return err
		}
	}
	return tx.Commit()
}
