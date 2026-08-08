package services

import "runtime/debug"

type AppService struct {
	Version string
}

func (a *AppService) AppVersion() (string, error) {
	if a.Version != "" {
		return a.Version, nil
	}
	bi, ok := debug.ReadBuildInfo()
	if !ok || bi.Main.Version == "" || bi.Main.Version == "(devel)" {
		return "unknown", nil
	}
	return bi.Main.Version, nil
}
