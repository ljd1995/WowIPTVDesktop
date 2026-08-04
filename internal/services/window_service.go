package services

import "github.com/wailsapp/wails/v3/pkg/application"

type WindowService struct {
	App *application.App
}

func (w *WindowService) IsMaximised() (bool, error) {
	return w.App.Window.Current().IsMaximised(), nil
}

func (w *WindowService) ToggleMaximise() error {
	w.App.Window.Current().ToggleMaximise()
	return nil
}

func (w *WindowService) Minimise() error {
	w.App.Window.Current().Minimise()
	return nil
}

func (w *WindowService) Close() error {
	w.App.Window.Current().Close()
	return nil
}
