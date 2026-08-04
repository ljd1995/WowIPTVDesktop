package services

import "github.com/wailsapp/wails/v3/pkg/application"

type OpenerService struct {
	App *application.App
}

func (o *OpenerService) OpenUrl(url string) error {
	return o.App.Browser.OpenURL(url)
}
