package services

import "github.com/wailsapp/wails/v3/pkg/application"

type WindowService struct {
	App *application.App
	Win application.Window
}

func (w *WindowService) IsMaximised() (bool, error) {
	return w.Win.IsMaximised(), nil
}

func (w *WindowService) ToggleMaximise() error {
	w.Win.ToggleMaximise()
	return nil
}

func (w *WindowService) Minimise() error {
	w.Win.Minimise()
	return nil
}

func (w *WindowService) Close() error {
	w.Win.Close()
	return nil
}
