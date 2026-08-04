package services

import "github.com/wailsapp/wails/v3/pkg/application"

type DialogService struct {
	App *application.App
}

func (d *DialogService) OpenFile() (string, error) {
	path, err := d.App.Dialog.OpenFileWithOptions(&application.OpenFileDialogOptions{
		Title:          "Import M3U Playlist",
		CanChooseFiles: true,
		Filters: []application.FileFilter{
			{DisplayName: "M3U Playlist", Pattern: "*.m3u;*.m3u8;*.txt"},
		},
	}).PromptForSingleSelection()
	if err != nil {
		return "", err
	}
	return path, nil
}
