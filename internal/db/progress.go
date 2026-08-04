package db

import "time"

type WatchProgress struct {
	ContentId   string  `json:"contentId"`
	SourceId    int64   `json:"sourceId"`
	ContentType string  `json:"contentType"`
	Name        string  `json:"name"`
	Icon        *string `json:"icon"`
	Position    int64   `json:"position"`
	Duration    int64   `json:"duration"`
	LastWatched int64   `json:"lastWatched"`
}

func (d *DB) ListProgress() ([]WatchProgress, error) {
	rows, err := d.conn.Query(
		"SELECT content_id, source_id, content_type, name, icon, position, duration, last_watched FROM watch_progress ORDER BY last_watched DESC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []WatchProgress
	for rows.Next() {
		var p WatchProgress
		if err := rows.Scan(&p.ContentId, &p.SourceId, &p.ContentType, &p.Name, &p.Icon, &p.Position, &p.Duration, &p.LastWatched); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (d *DB) SaveProgress(p WatchProgress) error {
	_, err := d.conn.Exec(
		`INSERT OR REPLACE INTO watch_progress
		 (content_id, source_id, content_type, name, icon, position, duration, last_watched)
		 VALUES (?,?,?,?,?,?,?,?)`,
		p.ContentId, p.SourceId, p.ContentType, p.Name, p.Icon, p.Position, p.Duration, time.Now().Unix(),
	)
	return err
}

func (d *DB) ClearHistory() error {
	_, err := d.conn.Exec("DELETE FROM watch_progress")
	return err
}
