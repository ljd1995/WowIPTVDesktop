package main

import (
	"embed"
	"log"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"wowiptvdesktop/internal/db"
	"wowiptvdesktop/internal/services"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	var app *application.App
	var win *application.WebviewWindow
	database, err := db.Open()
	if err != nil {
		log.Fatal(err)
	}
	winSvc := &services.WindowService{App: app}
	app = application.New(application.Options{
		Name:        "WowIPTV",
		Description: "WowIPTV Desktop (Wails v3)",
		Services: []application.Service{
			application.NewService(services.NewHttpService()),
			application.NewService(&services.FileService{}),
			application.NewService(&services.AppService{}),
			application.NewService(&services.DialogService{App: app}),
			application.NewService(&services.OpenerService{App: app}),
			application.NewService(winSvc),
			application.NewService(&services.SourcesService{DB: database}),
			application.NewService(&services.LiveService{DB: database}),
			application.NewService(&services.VodService{DB: database}),
			application.NewService(&services.SeriesService{DB: database}),
			application.NewService(&services.FavoritesService{DB: database}),
			application.NewService(&services.ProgressService{DB: database}),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		SingleInstance: &application.SingleInstanceOptions{
			UniqueID: "com.dream.wowiptvdesktop",
			OnSecondInstanceLaunch: func(data application.SecondInstanceData) {
				win.UnMinimise()
				win.Show()
				win.Focus()
			},
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	app.Window.OnCreate(func(w application.Window) {
		if ww, ok := w.(*application.WebviewWindow); ok {
			ww.SetMinSize(720, 520)
		}
	})

	win = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "WowIPTV",
		Width:            1280,
		Height:           800,
		MinWidth:         720,
		MinHeight:        520,
		Frameless:        true,
		StartState:       application.WindowStateMaximised,
		BackgroundColour: application.NewRGB(6, 7, 15),
		URL:              "/",
	})
	winSvc.Win = win

	win.OnWindowEvent(events.Common.WindowDidResize, func(event *application.WindowEvent) {
		maximised := win.IsMaximised()
		app.Event.Emit("window:resize", maximised)
	})

	err = app.Run()
	if err != nil {
		log.Fatal(err)
	}
}
