package db

type SeriesItem struct {
	SeriesId    int64   `json:"seriesId"`
	Name        string  `json:"name"`
	Cover       *string `json:"cover"`
	Plot        *string `json:"plot"`
	Cast        *string `json:"cast"`
	Director    *string `json:"director"`
	Genre       *string `json:"genre"`
	ReleaseDate *string `json:"releaseDate"`
	Rating      *string `json:"rating"`
	CategoryId  *string `json:"categoryId"`
	Added       *string `json:"added"`
}

type SeriesCategory struct {
	CategoryId string `json:"categoryId"`
	Name       string `json:"name"`
	ParentId   int64  `json:"parentId"`
}

func (d *DB) ReplaceSeriesCategories(sourceId int64, cats []SeriesCategory) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM series_categories WHERE source_id=?", sourceId); err != nil {
		return err
	}
	for _, c := range cats {
		if _, err := tx.Exec(
			"INSERT OR REPLACE INTO series_categories (category_id, source_id, name, parent_id) VALUES (?,?,?,?)",
			c.CategoryId, sourceId, c.Name, c.ParentId,
		); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) ReplaceSeriesItems(sourceId int64, items []SeriesItem) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM series_items WHERE source_id=?", sourceId); err != nil {
		return err
	}
	for _, s := range items {
		if _, err := tx.Exec(
			`INSERT OR REPLACE INTO series_items
			 (series_id, source_id, name, cover, plot, cast, director, genre, release_date, rating, category_id, added)
			 VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
			s.SeriesId, sourceId, s.Name, s.Cover, s.Plot, s.Cast, s.Director, s.Genre, s.ReleaseDate, s.Rating, s.CategoryId, s.Added,
		); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) LoadSeriesItems(sourceId int64) ([]SeriesItem, error) {
	rows, err := d.conn.Query(
		"SELECT series_id, name, cover, plot, \"cast\", director, genre, release_date, rating, category_id, added FROM series_items WHERE source_id=?", sourceId)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SeriesItem
	for rows.Next() {
		var s SeriesItem
		if err := rows.Scan(&s.SeriesId, &s.Name, &s.Cover, &s.Plot, &s.Cast, &s.Director, &s.Genre, &s.ReleaseDate, &s.Rating, &s.CategoryId, &s.Added); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (d *DB) LoadSeriesCategories(sourceId int64) ([]SeriesCategory, error) {
	rows, err := d.conn.Query("SELECT category_id, name, parent_id FROM series_categories WHERE source_id=?", sourceId)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SeriesCategory
	for rows.Next() {
		var c SeriesCategory
		if err := rows.Scan(&c.CategoryId, &c.Name, &c.ParentId); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}
