package db

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"

	"github.com/adrg/xdg"
	_ "modernc.org/sqlite"
)

type DB struct {
	conn *sql.DB
}

func Open() (*DB, error) {
	path, err := xdg.DataFile("WowIPTV/wowiptv.db")
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	return OpenAt(path)
}

func OpenAt(path string) (*DB, error) {
	conn, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	conn.SetMaxOpenConns(1)
	d := &DB{conn: conn}
	if err := d.migrate(); err != nil {
		conn.Close()
		return nil, err
	}
	return d, nil
}

const schema = `
CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  server_url TEXT NOT NULL,
  username TEXT NOT NULL,
  password TEXT NOT NULL,
  type TEXT DEFAULT 'xtream',
  is_active INTEGER DEFAULT 0,
  m3u_content TEXT,
  tvg_url TEXT,
  epg_updated_at INTEGER
);
CREATE TABLE IF NOT EXISTS live_categories (
  category_id TEXT, source_id INTEGER, name TEXT, parent_id INTEGER DEFAULT 0,
  PRIMARY KEY (category_id, source_id)
);
CREATE TABLE IF NOT EXISTS live_streams (
  stream_id INTEGER, source_id INTEGER, name TEXT,
  stream_icon TEXT, epg_channel_id TEXT, category_id TEXT,
  tv_archive INTEGER, m3u_url TEXT, added TEXT,
  PRIMARY KEY (stream_id, source_id)
);
CREATE TABLE IF NOT EXISTS vod_categories (
  category_id TEXT, source_id INTEGER, name TEXT, parent_id INTEGER DEFAULT 0,
  PRIMARY KEY (category_id, source_id)
);
CREATE TABLE IF NOT EXISTS vod_streams (
  stream_id INTEGER, source_id INTEGER, name TEXT,
  stream_icon TEXT, rating TEXT, category_id TEXT, container_extension TEXT, added TEXT,
  PRIMARY KEY (stream_id, source_id)
);
CREATE TABLE IF NOT EXISTS vod_infos (
  vod_id INTEGER PRIMARY KEY, name TEXT, cover TEXT, backdrop TEXT,
  genre TEXT, plot TEXT, cast TEXT, rating TEXT, director TEXT,
  releasedate TEXT, duration_secs INTEGER
);
CREATE TABLE IF NOT EXISTS series_categories (
  category_id TEXT, source_id INTEGER, name TEXT, parent_id INTEGER DEFAULT 0,
  PRIMARY KEY (category_id, source_id)
);
CREATE TABLE IF NOT EXISTS series_items (
  series_id INTEGER, source_id INTEGER, name TEXT, cover TEXT, plot TEXT, cast TEXT,
  director TEXT, genre TEXT, release_date TEXT, rating TEXT, category_id TEXT, added TEXT,
  PRIMARY KEY (series_id, source_id)
);
CREATE TABLE IF NOT EXISTS user_info (
  source_id INTEGER PRIMARY KEY,
  username TEXT, exp_date TEXT, max_connections TEXT, active_cons TEXT,
  status TEXT, auth INTEGER, created_at TEXT
);
CREATE TABLE IF NOT EXISTS series_info (
  series_id INTEGER PRIMARY KEY, name TEXT, plot TEXT, cast TEXT, director TEXT,
  genre TEXT, release_date TEXT, rating TEXT, cover TEXT
);
CREATE TABLE IF NOT EXISTS seasons (
  series_id INTEGER, season_number INTEGER, name TEXT, episode_count INTEGER,
  PRIMARY KEY (series_id, season_number)
);
CREATE TABLE IF NOT EXISTS episodes (
  series_id INTEGER, season_number INTEGER, id TEXT, episode_num TEXT,
  title TEXT, container_extension TEXT,
  PRIMARY KEY (series_id, id)
);
CREATE TABLE IF NOT EXISTS epg_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stream_id INTEGER, epg_id TEXT, title TEXT, description TEXT,
  start_timestamp INTEGER, stop_timestamp INTEGER, now_playing INTEGER, source_id INTEGER
);
CREATE TABLE IF NOT EXISTS favorite_streams (
  stream_id INTEGER, source_id INTEGER, name TEXT, icon_url TEXT, category_id INTEGER,
  PRIMARY KEY (stream_id, source_id)
);
CREATE TABLE IF NOT EXISTS favorite_vods (
  vod_id INTEGER, source_id INTEGER, name TEXT, icon_url TEXT, category_id INTEGER,
  PRIMARY KEY (vod_id, source_id)
);
CREATE TABLE IF NOT EXISTS favorite_series (
  series_id INTEGER, source_id INTEGER, name TEXT, cover_url TEXT, category_id INTEGER,
  PRIMARY KEY (series_id, source_id)
);
CREATE TABLE IF NOT EXISTS watch_progress (
  content_id TEXT, source_id INTEGER, content_type TEXT, name TEXT, icon TEXT,
  position INTEGER, duration INTEGER, last_watched INTEGER,
  PRIMARY KEY (content_id, source_id)
);
`

func (d *DB) migrate() error {
	if _, err := d.conn.Exec(schema); err != nil {
		return fmt.Errorf("create tables: %w", err)
	}
	cols, err := d.tableColumns("series_items")
	if err != nil {
		return err
	}
	if !hasColumn(cols, "source_id") {
		if _, err := d.conn.Exec("DROP TABLE series_items"); err != nil {
			return err
		}
		if _, err := d.conn.Exec(`CREATE TABLE series_items (
			series_id INTEGER, source_id INTEGER, name TEXT, cover TEXT, plot TEXT, cast TEXT,
			director TEXT, genre TEXT, release_date TEXT, rating TEXT, category_id TEXT,
			PRIMARY KEY (series_id, source_id)
		)`); err != nil {
			return err
		}
	}
	for _, table := range []string{"live_streams", "vod_streams", "series_items"} {
		cols, err := d.tableColumns(table)
		if err != nil {
			return err
		}
		if !hasColumn(cols, "added") {
			if _, err := d.conn.Exec(fmt.Sprintf("ALTER TABLE %s ADD COLUMN added TEXT", table)); err != nil {
				return err
			}
		}
	}
	cols, err = d.tableColumns("sources")
	if err != nil {
		return err
	}
	if !hasColumn(cols, "m3u_content") {
		if _, err := d.conn.Exec("ALTER TABLE sources ADD COLUMN m3u_content TEXT"); err != nil {
			return err
		}
	}
	if !hasColumn(cols, "tvg_url") {
		if _, err := d.conn.Exec("ALTER TABLE sources ADD COLUMN tvg_url TEXT"); err != nil {
			return err
		}
	}
	if !hasColumn(cols, "epg_updated_at") {
		if _, err := d.conn.Exec("ALTER TABLE sources ADD COLUMN epg_updated_at INTEGER"); err != nil {
			return err
		}
	}
	return nil
}

func (d *DB) tableColumns(table string) ([]string, error) {
	rows, err := d.conn.Query(fmt.Sprintf("PRAGMA table_info(%s)", table))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull, pk int
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err != nil {
			return nil, err
		}
		out = append(out, name)
	}
	return out, rows.Err()
}

func hasColumn(cols []string, name string) bool {
	for _, c := range cols {
		if c == name {
			return true
		}
	}
	return false
}
