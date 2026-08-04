package services

import "runtime/debug"

type AppService struct{}

func (a *AppService) AppVersion() (string, error) {
	bi, ok := debug.ReadBuildInfo()
	if !ok || bi.Main.Version == "" || bi.Main.Version == "(devel)" {
		return "0.1.1", nil
	}
	return bi.Main.Version, nil
}
