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

	proxy := services.NewProxyServer()
	if err := proxy.Start(); err != nil {
		log.Fatal(err)
	}
	defer proxy.Stop()

	proxySvc := &services.ProxyService{Proxy: proxy}
	winSvc := &services.WindowService{App: app}
	dialogSvc := &services.DialogService{}
	openerSvc := &services.OpenerService{}
	app = application.New(application.Options{
		Name:        "WowIPTV",
		Description: "WowIPTV Desktop (Wails v3)",
		Windows: application.WindowsOptions{
			AdditionalBrowserArgs: []string{"--disable-web-security"},
		},
		Services: []application.Service{
			application.NewService(services.NewHttpService()),
			application.NewService(&services.FileService{}),
			application.NewService(&services.AppService{}),
			application.NewService(dialogSvc),
			application.NewService(openerSvc),
			application.NewService(winSvc),
			application.NewService(proxySvc),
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

	win = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "WowIPTV",
		Width:            1280,
		Height:           800,
		MinWidth:         1000,
		MinHeight:        800,
		Frameless:        true,
		StartState:       application.WindowStateMaximised,
		BackgroundColour: application.NewRGB(6, 7, 15),
		URL:              "/",
	})
	winSvc.Win = win
	dialogSvc.App = app
	openerSvc.App = app

	win.OnWindowEvent(events.Common.WindowRuntimeReady, func(event *application.WindowEvent) {
		win.SetMinSize(1000, 800)
	})

	win.OnWindowEvent(events.Common.WindowDidResize, func(event *application.WindowEvent) {
		maximised := win.IsMaximised()
		app.Event.Emit("window:resize", maximised)
	})

	err = app.Run()
	if err != nil {
		log.Fatal(err)
	}
}
