import { createRouter, createWebHashHistory } from "vue-router";

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: "/", redirect: "/live" },
    { path: "/live", name: "live", component: () => import("../views/LiveView.vue") },
    { path: "/movies", name: "movies", component: () => import("../views/MoviesView.vue") },
    { path: "/movies/:id", name: "movie-detail", component: () => import("../views/MovieDetailView.vue") },
    { path: "/series", name: "series", component: () => import("../views/SeriesView.vue") },
    { path: "/series/:id", name: "series-detail", component: () => import("../views/SeriesDetailView.vue") },
    { path: "/favorites", name: "favorites", component: () => import("../views/FavoritesView.vue") },
    { path: "/history", name: "history", component: () => import("../views/HistoryView.vue") },
    { path: "/recent", name: "recent", component: () => import("../views/RecentlyAddedView.vue") },
    { path: "/epg", name: "epg", component: () => import("../views/EpgView.vue") },
    { path: "/settings", name: "settings", component: () => import("../views/SettingsView.vue") },
    { path: "/search", name: "search", component: () => import("../views/SearchView.vue") },
  ],
});
