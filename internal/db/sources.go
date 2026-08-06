package db

import "database/sql"

type Source struct {
	Id           int64   `json:"id"`
	Name         string  `json:"name"`
	ServerUrl    string  `json:"serverUrl"`
	Username     string  `json:"username"`
	Password     string  `json:"password"`
	Type         string  `json:"type"`
	IsActive     int     `json:"isActive"`
	M3uContent   *string `json:"m3uContent"`
	TvgUrl       *string `json:"tvgUrl"`
	EpgUpdatedAt *int64  `json:"epgUpdatedAt"`
}

type SourceInput struct {
	Name       string  `json:"name"`
	ServerUrl  string  `json:"serverUrl"`
	Username   string  `json:"username"`
	Password   string  `json:"password"`
	Type       string  `json:"type"`
	M3uContent *string `json:"m3uContent"`
	TvgUrl     *string `json:"tvgUrl"`
}

func scanSource(row interface{ Scan(...any) error }) (Source, error) {
	var s Source
	err := row.Scan(&s.Id, &s.Name, &s.ServerUrl, &s.Username, &s.Password, &s.Type, &s.IsActive, &s.M3uContent, &s.TvgUrl, &s.EpgUpdatedAt)
	return s, err
}

func (d *DB) ListSources() ([]Source, error) {
	rows, err := d.conn.Query("SELECT id, name, server_url, username, password, type, is_active, m3u_content, tvg_url, epg_updated_at FROM sources ORDER BY id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Source
	for rows.Next() {
		s, err := scanSource(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (d *DB) CreateSource(in SourceInput) (Source, error) {
	var count int
	if err := d.conn.QueryRow("SELECT COUNT(*) FROM sources").Scan(&count); err != nil {
		return Source{}, err
	}
	isActive := 0
	if count == 0 {
		isActive = 1
	}
	res, err := d.conn.Exec(
		"INSERT INTO sources (name, server_url, username, password, type, is_active, m3u_content, tvg_url) VALUES (?,?,?,?,?,?,?,?)",
		in.Name, in.ServerUrl, in.Username, in.Password, in.Type, isActive, in.M3uContent, in.TvgUrl,
	)
	if err != nil {
		return Source{}, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return Source{}, err
	}
	return Source{
		Id: id, Name: in.Name, ServerUrl: in.ServerUrl, Username: in.Username,
		Password: in.Password, Type: in.Type, IsActive: isActive, M3uContent: in.M3uContent,
		TvgUrl: in.TvgUrl,
	}, nil
}

func (d *DB) UpdateSource(id int64, in SourceInput) error {
	_, err := d.conn.Exec(
		"UPDATE sources SET name=?, server_url=?, username=?, password=?, type=?, m3u_content=?, tvg_url=? WHERE id=?",
		in.Name, in.ServerUrl, in.Username, in.Password, in.Type, in.M3uContent, in.TvgUrl, id,
	)
	return err
}

func (d *DB) DeleteSource(id int64) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM sources WHERE id=?", id); err != nil {
		return err
	}
	var active int
	if err := tx.QueryRow("SELECT COUNT(*) FROM sources WHERE is_active=1").Scan(&active); err != nil {
		return err
	}
	if active == 0 {
		var first int64
		err := tx.QueryRow("SELECT id FROM sources ORDER BY id LIMIT 1").Scan(&first)
		if err == sql.ErrNoRows {
			return tx.Commit()
		}
		if err != nil {
			return err
		}
		if _, err := tx.Exec("UPDATE sources SET is_active=1 WHERE id=?", first); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) ActivateSource(id int64) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("UPDATE sources SET is_active=0"); err != nil {
		return err
	}
	if _, err := tx.Exec("UPDATE sources SET is_active=1 WHERE id=?", id); err != nil {
		return err
	}
	return tx.Commit()
}

func (d *DB) UpdateEpgTimestamp(id int64, ts int64) error {
	_, err := d.conn.Exec("UPDATE sources SET epg_updated_at=? WHERE id=?", ts, id)
	return err
}

type UserInfo struct {
	SourceId       int64   `json:"sourceId"`
	Username       *string `json:"username"`
	ExpDate        *string `json:"expDate"`
	MaxConnections *string `json:"maxConnections"`
	ActiveCons     *string `json:"activeCons"`
	Status         *string `json:"status"`
	Auth           *int64  `json:"auth"`
	CreatedAt      *string `json:"createdAt"`
}

func (d *DB) SaveUserInfo(info UserInfo) error {
	_, err := d.conn.Exec(
		`INSERT OR REPLACE INTO user_info
		 (source_id, username, exp_date, max_connections, active_cons, status, auth, created_at)
		 VALUES (?,?,?,?,?,?,?,?)`,
		info.SourceId, info.Username, info.ExpDate, info.MaxConnections, info.ActiveCons, info.Status, info.Auth, info.CreatedAt,
	)
	return err
}

func (d *DB) LoadUserInfo(sourceId int64) (UserInfo, error) {
	var u UserInfo
	err := d.conn.QueryRow(
		"SELECT source_id, username, exp_date, max_connections, active_cons, status, auth, created_at FROM user_info WHERE source_id=?",
		sourceId,
	).Scan(&u.SourceId, &u.Username, &u.ExpDate, &u.MaxConnections, &u.ActiveCons, &u.Status, &u.Auth, &u.CreatedAt)
	if err == sql.ErrNoRows {
		return UserInfo{}, nil
	}
	return u, err
}
