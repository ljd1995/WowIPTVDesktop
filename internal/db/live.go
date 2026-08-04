package db

import "database/sql"

type LiveStream struct {
	StreamId     int64   `json:"streamId"`
	Name         string  `json:"name"`
	StreamIcon   *string `json:"streamIcon"`
	EpgChannelId *string `json:"epgChannelId"`
	CategoryId   *string `json:"categoryId"`
	TvArchive    *int64  `json:"tvArchive"`
	M3uUrl       *string `json:"m3uUrl"`
	Added        *string `json:"added"`
}

type LiveCategory struct {
	CategoryId string `json:"categoryId"`
	Name       string `json:"name"`
	ParentId   int64  `json:"parentId"`
}

type EpgEntry struct {
	StreamId       int64   `json:"streamId"`
	EpgId          *string `json:"epgId"`
	Title          *string `json:"title"`
	Description    *string `json:"description"`
	StartTimestamp *int64  `json:"startTimestamp"`
	StopTimestamp  *int64  `json:"stopTimestamp"`
	NowPlaying     *int64  `json:"nowPlaying"`
}

func (d *DB) ReplaceLiveCategories(sourceId int64, cats []LiveCategory) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM live_categories WHERE source_id=?", sourceId); err != nil {
		return err
	}
	for _, c := range cats {
		if _, err := tx.Exec(
			"INSERT OR REPLACE INTO live_categories (category_id, source_id, name, parent_id) VALUES (?,?,?,?)",
			c.CategoryId, sourceId, c.Name, c.ParentId,
		); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) ReplaceLiveStreams(sourceId int64, streams []LiveStream) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM live_streams WHERE source_id=?", sourceId); err != nil {
		return err
	}
	for _, s := range streams {
		if _, err := tx.Exec(
			`INSERT OR REPLACE INTO live_streams
			 (stream_id, source_id, name, stream_icon, epg_channel_id, category_id, tv_archive, m3u_url, added)
			 VALUES (?,?,?,?,?,?,?,?,?)`,
			s.StreamId, sourceId, s.Name, s.StreamIcon, s.EpgChannelId, s.CategoryId, s.TvArchive, s.M3uUrl, s.Added,
		); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) LoadLiveStreams(sourceId int64) ([]LiveStream, error) {
	rows, err := d.conn.Query(
		"SELECT stream_id, name, stream_icon, epg_channel_id, category_id, tv_archive, m3u_url, added FROM live_streams WHERE source_id=?", sourceId)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []LiveStream
	for rows.Next() {
		var s LiveStream
		if err := rows.Scan(&s.StreamId, &s.Name, &s.StreamIcon, &s.EpgChannelId, &s.CategoryId, &s.TvArchive, &s.M3uUrl, &s.Added); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (d *DB) LoadLiveCategories(sourceId int64) ([]LiveCategory, error) {
	rows, err := d.conn.Query("SELECT category_id, name, parent_id FROM live_categories WHERE source_id=?", sourceId)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []LiveCategory
	for rows.Next() {
		var c LiveCategory
		if err := rows.Scan(&c.CategoryId, &c.Name, &c.ParentId); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (d *DB) ReplaceEpgForStream(sourceId, streamId int64, entries []EpgEntry) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM epg_entries WHERE source_id=? AND stream_id=?", sourceId, streamId); err != nil {
		return err
	}
	for _, e := range entries {
		if err := insertEpg(tx, sourceId, e); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) ReplaceEpgForSource(sourceId int64, entries []EpgEntry) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM epg_entries WHERE source_id=?", sourceId); err != nil {
		return err
	}
	for _, e := range entries {
		if err := insertEpg(tx, sourceId, e); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func insertEpg(tx *sql.Tx, sourceId int64, e EpgEntry) error {
	_, err := tx.Exec(
		`INSERT OR REPLACE INTO epg_entries
		 (stream_id, epg_id, title, description, start_timestamp, stop_timestamp, now_playing, source_id)
		 VALUES (?,?,?,?,?,?,?,?)`,
		e.StreamId, e.EpgId, e.Title, e.Description, e.StartTimestamp, e.StopTimestamp, e.NowPlaying, sourceId,
	)
	return err
}

func (d *DB) LoadEpg(sourceId int64) ([]EpgEntry, error) {
	rows, err := d.conn.Query(
		"SELECT stream_id, title, description, start_timestamp, stop_timestamp, now_playing FROM epg_entries WHERE source_id=?", sourceId)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []EpgEntry
	for rows.Next() {
		var e EpgEntry
		if err := rows.Scan(&e.StreamId, &e.Title, &e.Description, &e.StartTimestamp, &e.StopTimestamp, &e.NowPlaying); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}
