"""The terminal user interface (built with Textual)."""

from __future__ import annotations

from datetime import date

from textual.app import App, ComposeResult
from textual.binding import Binding
from textual.containers import Grid, Horizontal, VerticalScroll
from textual.reactive import reactive
from textual.theme import Theme
from textual.widgets import Footer, Label, Select, Static, TabbedContent, TabPane

from spotify_wrapped_core.formatting import format_duration, format_number, plural
from spotify_wrapped_core.statistics import Report, WrappedStatistics
from .widgets import (
    ColumnChart, Equalizer, GenreHourChart, GenrePie, Heatmap, HighlightCard, HorizontalBars, MoodHeatmap,
    RainbowTitle, RankingTable, Section, StatCard, TopDaysTable, TrinityRadar, animations_enabled,
)

THEMES = [
    Theme(
        name="wrapped-dark", dark=True,
        primary="#1ED760", secondary="#B49BFC", accent="#F573A0",
        warning="#FFC864", error="#F15E6C", success="#1ED760",
        foreground="#EDEDED", background="#121212", surface="#1C1C1C", panel="#262626",
        variables={"wrapped-cyan": "#4CC9F0", "wrapped-orange": "#FF8A4C", "wrapped-blue": "#5B9BFF"},
    ),
    Theme(
        name="wrapped-light", dark=False,
        primary="#0E8A3E", secondary="#6B45D9", accent="#C2185B",
        warning="#B26A00", error="#C62828", success="#0E8A3E",
        foreground="#191414", background="#F7F7F5", surface="#FFFFFF", panel="#ECECE8",
        variables={"wrapped-cyan": "#0A7EA4", "wrapped-orange": "#D35400", "wrapped-blue": "#2A78D6"},
    ),
]


def _date(iso: str) -> str:
    return date.fromisoformat(iso[:10]).strftime("%d %b %Y")


class ViewPane(TabPane):
    """A tab whose content is rebuilt whenever the selected year changes.

    Every tab has its own accent color (a theme variable); charts inside use it.
    """

    stats: reactive[WrappedStatistics | None] = reactive(None, recompose=True)
    accent_variable = "primary"

    def __init__(self, title: str, id: str) -> None:
        super().__init__(title, id=id, classes=f"tone-{self.accent_variable}")

    def compose(self) -> ComposeResult:
        if self.stats is not None:
            with VerticalScroll():
                yield from self.build(self.stats)

    def watch_stats(self) -> None:
        self.call_after_refresh(self.fade_in)

    def replay(self) -> None:
        """Play the entrance animations again (when the tab is shown)."""
        for widget in self.query("ThemedWidget, RankingTable, StatCard"):
            replay = getattr(widget, "replay", None)
            if callable(replay):
                replay()
        self.fade_in()

    def fade_in(self) -> None:
        """Fade the panels in one after another."""
        if not animations_enabled(self):
            return
        scroll = self.query(VerticalScroll)
        if not scroll:
            return
        panels = list(scroll.first().children)
        for index, panel in enumerate(panels):
            panel.styles.opacity = 0.0
            panel.styles.animate("opacity", 1.0, duration=0.45, delay=0.07 * index, easing="out_cubic")

    def build(self, s: WrappedStatistics) -> ComposeResult:
        raise NotImplementedError


class OverviewPane(ViewPane):
    def build(self, s: WrappedStatistics) -> ComposeResult:
        o = s.overview
        with Grid(classes="stat-grid"):
            cards = [
                StatCard("Streams", o.total_streams, f"{o.average_stream_minutes:.1f} min per stream"),
                StatCard("Listening time", o.total_minutes, f"{format_number(o.total_minutes)} minutes",
                         format=lambda n: format_duration(round(n))),
                StatCard("Artists", o.unique_artists, f"{o.streams_per_artist:.1f} streams each"),
                StatCard("Tracks", o.unique_tracks, f"{o.streams_per_track:.1f} streams each"),
                StatCard("Active days", o.active_days, f"{o.active_day_share}% of the period",
                         format=lambda n: f"{round(n)} / {o.days_in_period}"),
                StatCard("Longest streak", o.longest_streak,
                         f"{format_duration(o.average_minutes_per_active_day)} per active day",
                         format=lambda n: plural(round(n), "day")),
            ]
            for index, card in enumerate(cards):
                card.add_class(f"c{index % 6}")
                yield card
        with Grid(classes="highlight-grid"):
            for index, highlight in enumerate(s.highlights):
                yield HighlightCard(highlight, classes=f"c{index % 6}")


class ArtistsPane(ViewPane):
    accent_variable = "accent"

    def build(self, s: WrappedStatistics) -> ComposeResult:
        with Horizontal(classes="columns"):
            yield Section(f"Top {len(s.top_artists)} artists · by streams", RankingTable(s.top_artists))
            yield Section(f"Top {len(s.top_artists_by_time)} artists · by listening time",
                          RankingTable(s.top_artists_by_time, metric="minutes"))
        yield Section("Least streamed artists", RankingTable(s.least_streamed_artists),
                      subtitle="the long tail of your library")


class TracksPane(ViewPane):
    accent_variable = "secondary"

    def build(self, s: WrappedStatistics) -> ComposeResult:
        yield Section(f"Top {len(s.top_tracks)} tracks · by streams", RankingTable(s.top_tracks))
        yield Section(f"Top {len(s.top_tracks_by_time)} tracks · by listening time",
                      RankingTable(s.top_tracks_by_time, metric="minutes"))
        if s.top_albums:
            yield Section(f"Top {len(s.top_albums)} albums", RankingTable(s.top_albums))


class TimelinePane(ViewPane):
    accent_variable = "wrapped-cyan"

    def build(self, s: WrappedStatistics) -> ComposeResult:
        busiest = max(s.weekly, key=lambda b: b.streams)
        yield Section(
            "Streams per week",
            ColumnChart(s.weekly, label_every=max(len(s.weekly) // 6, 1), gap=len(s.weekly) <= 30,
                        short_label=lambda b: _date(str(b.key)), id="weekly-chart"),
            subtitle=f"busiest week: {_date(str(busiest.key))} ({format_number(busiest.streams)} streams)",
        )
        yield Section("Streams per month", ColumnChart(
            s.monthly, label_every=max(len(s.monthly) // 6, 1), short_label=lambda b: b.label, id="monthly-chart"))
        yield Section("Your biggest days", TopDaysTable(s.top_days))


class HabitsPane(ViewPane):
    accent_variable = "wrapped-orange"

    def build(self, s: WrappedStatistics) -> ComposeResult:
        o = s.overview
        yield Section("When do you listen?", ColumnChart(s.hours, label_every=3), id="hours",
                      subtitle=f"peak at {o.peak_hour:02d}:00")
        with Horizontal(classes="columns"):
            yield Section("Weekdays", HorizontalBars(s.weekdays), id="weekdays")
            yield Section("Weekday × hour", Heatmap(s.heatmap), id="heatmap")


class TastePane(ViewPane):
    accent_variable = "wrapped-blue"

    def build(self, s: WrappedStatistics) -> ComposeResult:
        t = s.taste
        if t is None:
            yield Section("No genre data", Static(
                "Your Spotify export contains no genres. Start with [b]--genres[/b] to look up the genres of "
                "your most played artists on MusicBrainz (only artist names are sent, results are cached), "
                "or with [b]--genres my_genres.json[/b] to provide them yourself. Try [b]--demo[/b] to see "
                "what this tab looks like."), id="taste-empty")
            return
        coverage = f"{t.coverage}% of your listening time has a known genre"
        with Horizontal(classes="columns"):
            yield Section("Genres · share of listening time", GenrePie(t.genres), id="genre-pie", subtitle=coverage)
            yield Section("Holy trinity", TrinityRadar(t.trinity), id="trinity",
                          subtitle=f"{t.trinity.icon} mostly {t.trinity.dominant}")
        moments = ""
        if t.happiest_hour is not None and t.gloomiest_hour is not None:
            moments = f"happiest at {t.happiest_hour:02d}:00 · gloomiest at {t.gloomiest_hour:02d}:00"
        yield Section("Mood · weekday × hour", MoodHeatmap(t.mood_heatmap, t.average_happiness), id="mood",
                      subtitle=moments)
        yield Section("Genres by hour of day", GenreHourChart(t.genres, t.genre_hours), id="genre-hours",
                      subtitle="share of each hour's listening time")
        yield Static(
            "Genres come from the artists' tags; mood (happiness) and the atzig/fotzig/mausig profile are "
            "estimated from those genres and from when you listen, not from the individual songs.",
            classes="footnote")


class WrappedApp(App[None]):
    """My Spotify Wrapped – terminal edition."""

    CSS_PATH = "wrapped.tcss"
    TITLE = "My Spotify Wrapped"
    HORIZONTAL_BREAKPOINTS = [(0, "-narrow"), (110, "-wide")]
    BINDINGS = [
        Binding("1", "show_tab('overview')", "Overview"),
        Binding("2", "show_tab('artists')", "Artists"),
        Binding("3", "show_tab('tracks')", "Tracks"),
        Binding("4", "show_tab('timeline')", "Timeline"),
        Binding("5", "show_tab('habits')", "Habits"),
        Binding("6", "show_tab('taste')", "Taste"),
        Binding("left_square_bracket", "cycle_view(-1)", "Prev year", key_display="["),
        Binding("right_square_bracket", "cycle_view(1)", "Next year", key_display="]"),
        Binding("t", "toggle_dark", "Light/Dark"),
        Binding("q", "quit", "Quit"),
    ]

    view_key: reactive[str] = reactive("all", init=False)

    def __init__(self, report: Report) -> None:
        super().__init__()
        self.report = report
        for theme in THEMES:
            self.register_theme(theme)
        self.theme = "wrapped-dark"
        self.view_keys = ["all", *map(str, report.years)]

    def compose(self) -> ComposeResult:
        with Horizontal(id="topbar"):
            yield Equalizer(id="equalizer")
            yield RainbowTitle("My Spotify Wrapped", id="brand")
            yield Label("", id="period")
            yield Select(
                [(self.report.views[k].label, k) for k in self.view_keys],
                value=self.report.default_view, allow_blank=False, id="view-select", compact=True,
            )
        with TabbedContent(initial="overview"):
            yield OverviewPane("Overview", id="overview")
            yield ArtistsPane("Artists", id="artists")
            yield TracksPane("Tracks", id="tracks")
            yield TimelinePane("Timeline", id="timeline")
            yield HabitsPane("Habits", id="habits")
            yield TastePane("Taste", id="taste")
        yield Footer()

    def on_mount(self) -> None:
        self.set_reactive(WrappedApp.view_key, self.report.default_view)
        self.watch_view_key(self.view_key)

    def watch_view_key(self, key: str) -> None:
        stats = self.report.view(key)
        for pane in self.query(ViewPane):
            pane.stats = stats
        self.query_one("#period", Label).update(
            f"{_date(stats.period_start)} – {_date(stats.period_end)} · times in {self.report.timezone}")
        self.query_one("#view-select", Select).value = key
        self.sub_title = stats.label

    def on_tabbed_content_tab_activated(self, event: TabbedContent.TabActivated) -> None:
        pane = event.tabbed_content.get_pane(event.tab)
        if isinstance(pane, ViewPane) and pane.is_mounted:
            pane.replay()

    def on_select_changed(self, event: Select.Changed) -> None:
        if event.select.id == "view-select" and isinstance(event.value, str):
            self.view_key = event.value

    def action_show_tab(self, tab: str) -> None:
        self.query_one(TabbedContent).active = tab

    def action_cycle_view(self, step: int) -> None:
        index = self.view_keys.index(self.view_key)
        self.view_key = self.view_keys[(index + step) % len(self.view_keys)]

    def action_toggle_dark(self) -> None:
        self.theme = "wrapped-light" if self.theme == "wrapped-dark" else "wrapped-dark"


def run_tui(report: Report) -> None:
    WrappedApp(report).run()
