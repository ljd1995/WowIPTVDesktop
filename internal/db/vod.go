package db

type VodStream struct {
	StreamId           int64   `json:"streamId"`
	Name               string  `json:"name"`
	StreamIcon         *string `json:"streamIcon"`
	Rating             *string `json:"rating"`
	CategoryId         *string `json:"categoryId"`
	ContainerExtension *string `json:"containerExtension"`
	Added              *string `json:"added"`
}

type VodCategory struct {
	CategoryId string `json:"categoryId"`
	Name       string `json:"name"`
	ParentId   int64  `json:"parentId"`
}

func (d *DB) ReplaceVodCategories(sourceId int64, cats []VodCategory) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM vod_categories WHERE source_id=?", sourceId); err != nil {
		return err
	}
	for _, c := range cats {
		if _, err := tx.Exec(
			"INSERT OR REPLACE INTO vod_categories (category_id, source_id, name, parent_id) VALUES (?,?,?,?)",
			c.CategoryId, sourceId, c.Name, c.ParentId,
		); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) ReplaceVodStreams(sourceId int64, streams []VodStream) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM vod_streams WHERE source_id=?", sourceId); err != nil {
		return err
	}
	for _, s := range streams {
		if _, err := tx.Exec(
			`INSERT OR REPLACE INTO vod_streams
			 (stream_id, source_id, name, stream_icon, rating, category_id, container_extension, added)
			 VALUES (?,?,?,?,?,?,?,?)`,
			s.StreamId, sourceId, s.Name, s.StreamIcon, s.Rating, s.CategoryId, s.ContainerExtension, s.Added,
		); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) LoadVodStreams(sourceId int64) ([]VodStream, error) {
	rows, err := d.conn.Query(
		"SELECT stream_id, name, stream_icon, rating, category_id, container_extension, added FROM vod_streams WHERE source_id=?", sourceId)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []VodStream
	for rows.Next() {
		var s VodStream
		if err := rows.Scan(&s.StreamId, &s.Name, &s.StreamIcon, &s.Rating, &s.CategoryId, &s.ContainerExtension, &s.Added); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (d *DB) LoadVodCategories(sourceId int64) ([]VodCategory, error) {
	rows, err := d.conn.Query("SELECT category_id, name, parent_id FROM vod_categories WHERE source_id=?", sourceId)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []VodCategory
	for rows.Next() {
		var c VodCategory
		if err := rows.Scan(&c.CategoryId, &c.Name, &c.ParentId); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}
