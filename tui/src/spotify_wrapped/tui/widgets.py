"""Reusable widgets that render parts of :class:`~spotify_wrapped.statistics.WrappedStatistics`."""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence

from rich.text import Text
from textual.app import ComposeResult
from textual.color import Color
from textual.containers import Vertical
from textual.reactive import reactive
from textual.widget import Widget
from textual.widgets import DataTable, Label, Static

from spotify_wrapped_core.formatting import format_duration, format_number
from spotify_wrapped_core.genres import OTHER
from spotify_wrapped_core.statistics import Bucket, DayStat, GenreHour, GenreShare, HeatCell, Highlight, MoodCell, RankedItem, Trinity
from datetime import date

_HORIZONTAL_BLOCKS = " ▏▎▍▌▋▊▉█"
_VERTICAL_BLOCKS = " ▁▂▃▄▅▆▇█"
WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def horizontal_bar(value: float, maximum: float, width: int) -> str:
    """Render ``value`` as a bar of up to ``width`` cells using eighth blocks."""
    if maximum <= 0 or width <= 0:
        return ""
    eighths = round(max(value, 0) / maximum * width * 8)
    full, rest = divmod(eighths, 8)
    return "█" * full + (_HORIZONTAL_BLOCKS[rest] if rest else "")


GROW_SECONDS = 1.1


def animations_enabled(widget: Widget) -> bool:
    """False when the user turned animations off (``TEXTUAL_ANIMATIONS=none``)."""
    return widget.app.animation_level != "none"


def pane_accent(widget: Widget) -> str:
    """The theme variable of the accent color of the tab the widget is in."""
    for node in widget.ancestors_with_self:
        accent = getattr(node, "accent_variable", None)
        if isinstance(accent, str):
            return accent
    return "primary"


def staggered(progress: float, index: int, count: int, spread: float = 0.45) -> float:
    """Progress of item ``index`` of ``count`` in a left-to-right wave (0…1 each)."""
    start = spread * index / max(count - 1, 1)
    return min(max((progress * (1 + spread) - start), 0.0), 1.0)


class ThemedWidget(Widget):
    """A chart whose rendering depends on theme colors and that grows in when it appears.

    ``progress`` runs from 0 to 1 after mounting (and on :meth:`replay`); ``render``
    implementations scale what they draw with it.
    """

    progress: reactive[float] = reactive(1.0)

    def on_mount(self) -> None:
        self.watch(self.app, "theme", self._on_theme_change, init=False)
        self.replay()

    def replay(self) -> None:
        if animations_enabled(self):
            self.progress = 0.0
            self.animate("progress", 1.0, duration=GROW_SECONDS, easing="out_cubic")

    def _on_theme_change(self) -> None:
        self.refresh()

    def color(self, name: str = "primary") -> Color:
        return Color.parse(self.app.theme_variables[name])

    def accent(self) -> Color:
        return self.color(pane_accent(self))


class Section(Vertical):
    """A titled, bordered panel."""

    def __init__(self, title: str, *children: Widget, subtitle: str = "", **kwargs) -> None:
        super().__init__(*children, **kwargs)
        self.border_title = title
        self.border_subtitle = subtitle


class StatCard(Vertical):
    """A KPI tile: label, big value (counting up when shown) and an optional caption."""

    shown: reactive[float] = reactive(0.0, init=False)

    def __init__(self, label: str, value: float, caption: str = "",
                 format: Callable[[float], str] = lambda n: format_number(round(n)), **kwargs) -> None:
        super().__init__(**kwargs)
        self._label, self._value, self._caption, self._format = label, value, caption, format

    def compose(self) -> ComposeResult:
        yield Label(self._label, classes="stat-label")
        yield Label(self._format(self._value), classes="stat-value")
        if self._caption:
            yield Label(self._caption, classes="stat-caption")

    def on_mount(self) -> None:
        self.replay()

    def replay(self) -> None:
        if animations_enabled(self):
            self.shown = 0.0
            self.animate("shown", float(self._value), duration=1.3, easing="out_quart")

    def watch_shown(self, value: float) -> None:
        self.query_one(".stat-value", Label).update(self._format(value))


class HighlightCard(Vertical):
    def __init__(self, highlight: Highlight, **kwargs) -> None:
        super().__init__(**kwargs)
        self.highlight = highlight

    def compose(self) -> ComposeResult:
        h = self.highlight
        yield Label(f"{h.icon} {h.title.upper()}", classes="highlight-title")
        yield Label(h.value, classes="highlight-value")
        yield Static(h.detail, classes="highlight-detail")


class FocusCursorTable(DataTable):
    """A data table that only highlights its cursor row while it has keyboard focus."""

    def __init__(self, **kwargs) -> None:
        super().__init__(cursor_type="row", zebra_stripes=True, show_cursor=False, **kwargs)

    def on_focus(self) -> None:
        self.show_cursor = True

    def on_blur(self) -> None:
        self.show_cursor = False


class RankingTable(FocusCursorTable):
    """A ranking of artists, tracks or albums with an inline bar."""

    BAR_WIDTH = 18

    def __init__(self, items: Sequence[RankedItem], metric: str = "streams", **kwargs) -> None:
        super().__init__(**kwargs)
        self.items = list(items)
        self.metric = metric

    def on_mount(self) -> None:
        has_artist = any(i.artist for i in self.items)
        self.add_column("#", key="rank")
        self.add_column("Name", key="name")
        if has_artist:
            self.add_column("Artist", key="artist")
        self.add_column("Streams", key="streams")
        self.add_column("Time", key="time")
        self.add_column("", key="bar", width=self.BAR_WIDTH)
        self._has_artist = has_artist
        self._fill_rows(has_artist)
        self.watch(self.app, "theme", lambda _: self._fill_rows(has_artist), init=False)
        self.replay()

    progress: reactive[float] = reactive(1.0, init=False)

    def replay(self) -> None:
        if animations_enabled(self):
            self.progress = 0.0
            self.animate("progress", 1.0, duration=GROW_SECONDS, easing="out_cubic")

    def watch_progress(self) -> None:
        if self.is_mounted:
            self._fill_rows(self._has_artist)

    def _fill_rows(self, has_artist: bool) -> None:
        self.clear()
        primary = self.app.theme_variables[pane_accent(self)]
        values = [i.streams if self.metric == "streams" else i.minutes for i in self.items]
        maximum = max(values, default=0)
        for item, value in zip(self.items, values):
            row: list[str | Text] = [Text(str(item.rank), style="bold"), Text(item.name, style="bold")]
            if has_artist:
                row.append(Text(item.artist or "", style="dim"))
            row += [
                Text(format_number(item.streams), justify="right"),
                Text(format_duration(item.minutes), justify="right"),
                Text(horizontal_bar(value * staggered(self.progress, item.rank - 1, len(self.items)), maximum,
                                    self.BAR_WIDTH), style=primary),
            ]
            self.add_row(*row, key=f"{item.rank}")


class TopDaysTable(FocusCursorTable):
    """The days with the most streams."""

    def __init__(self, days: Sequence[DayStat], **kwargs) -> None:
        super().__init__(**kwargs)
        self.days = list(days)

    def on_mount(self) -> None:
        self.add_columns("#", "Day", "Streams", "Time", "Top artist")
        for rank, day in enumerate(self.days, start=1):
            self.add_row(
                Text(str(rank), style="bold"),
                Text(date.fromisoformat(day.date).strftime("%a, %d %b %Y"), style="bold"),
                Text(format_number(day.streams), justify="right"),
                Text(format_duration(day.minutes), justify="right"),
                Text(day.top_artist or "", style="dim"),
            )


class HorizontalBars(ThemedWidget):
    """Labelled horizontal bars, e.g. for weekdays."""

    DEFAULT_CSS = "HorizontalBars { height: auto; }"

    def __init__(self, buckets: Sequence[Bucket], highlight_max: bool = True, **kwargs) -> None:
        super().__init__(**kwargs)
        self.buckets = list(buckets)
        self.highlight_max = highlight_max

    def get_content_height(self, container, viewport, width: int) -> int:  # noqa: D401
        return len(self.buckets)

    def render(self) -> Text:
        label_width = max((len(b.label) for b in self.buckets), default=0)
        value_width = max((len(format_number(b.streams)) for b in self.buckets), default=0)
        bar_width = max(self.size.width - label_width - value_width - 4, 1)
        maximum = max((b.streams for b in self.buckets), default=0)
        primary = self.accent()
        muted = self.color("background").blend(primary, 0.55)
        text = Text()
        for i, b in enumerate(self.buckets):
            is_max = self.highlight_max and b.streams == maximum
            text.append(f"{b.label:<{label_width}} ", style="bold" if is_max else "")
            bar = horizontal_bar(b.streams * staggered(self.progress, i, len(self.buckets)), maximum, bar_width)
            text.append(f"{bar:<{bar_width}}", style=(primary if is_max else muted).rich_color.name)
            text.append(f" {format_number(b.streams):>{value_width}}\n", style="dim")
        text.rstrip()
        return text


class ColumnChart(ThemedWidget):
    """A vertical bar chart (e.g. streams per hour) drawn with eighth blocks."""

    DEFAULT_CSS = "ColumnChart { height: 12; }"

    def __init__(self, buckets: Sequence[Bucket], label_every: int = 3,
                 short_label: Callable[[Bucket], str] | None = None, gap: bool = True, **kwargs) -> None:
        super().__init__(**kwargs)
        self.buckets = list(buckets)
        self.gap = gap
        self.label_every = label_every
        self.short_label: Callable[[Bucket], str] = short_label or (lambda b: str(b.key))

    def render(self) -> Text:
        count = len(self.buckets)
        if not count:
            return Text("No data")
        width = max(self.size.width, count)
        chart_height = max(self.size.height - 1, 1)
        # Columns are stretched proportionally so the chart always fills the full width.
        starts = [i * width // count for i in range(count + 1)]
        maximum = max(b.streams for b in self.buckets) or 1
        full = [b.streams / maximum * chart_height * 8 for b in self.buckets]
        peak = max(range(count), key=lambda i: full[i])
        heights = [round(h * staggered(self.progress, i, count)) for i, h in enumerate(full)]
        primary = self.accent()
        faded = self.color("background").blend(primary, 0.55)

        text = Text()
        for row in range(chart_height, 0, -1):
            for i, h in enumerate(heights):
                span = starts[i + 1] - starts[i]
                bar_width = span - 1 if self.gap and span > 1 else span
                level = min(max(h - (row - 1) * 8, 0), 8)
                color = (primary if i == peak else faded).rich_color.name
                text.append(_VERTICAL_BLOCKS[level] * bar_width, style=color)
                text.append(" " * (span - bar_width))
            text.append("\n")
        axis = [" "] * width
        for i in range(0, count, self.label_every):
            for offset, char in enumerate(self.short_label(self.buckets[i])):
                if starts[i] + offset < width:
                    axis[starts[i] + offset] = char
        text.append("".join(axis), style="dim")
        return text


class Heatmap(ThemedWidget):
    """Weekday × hour heatmap of streams."""

    DEFAULT_CSS = "Heatmap { height: 9; }"

    def __init__(self, cells: Sequence[HeatCell], **kwargs) -> None:
        super().__init__(**kwargs)
        self.cells = list(cells)

    def render(self) -> Text:
        cell_width = max(min((self.size.width - 5) // 24, 4), 1)
        maximum = max((c.streams for c in self.cells), default=0) or 1
        grid = {(c.weekday, c.hour): c.streams for c in self.cells}
        base = self.color("surface")
        hot = self.accent()
        text = Text()
        header = "".join(f"{h:<{cell_width * 3}}" for h in range(0, 24, 3))
        text.append("     " + header[: cell_width * 24] + "\n", style="dim")
        for day in range(7):
            text.append(f"{WEEKDAY_SHORT[day]}  ", style="dim")
            for hour in range(24):
                value = grid.get((day, hour), 0) * staggered(self.progress, hour, 24, spread=0.8)
                shade = base.blend(hot, 0.12 + 0.88 * (value / maximum) ** 0.8) if value else base
                text.append(" " * cell_width, style=f"on {shade.rich_color.name}")
            text.append("\n")
        text.append("     less ", style="dim")
        for step in range(6):
            text.append("  ", style=f"on {base.blend(hot, 0.12 + 0.88 * step / 5).rich_color.name}")
        text.append(" more", style="dim")
        return text


# --------------------------------------------------------------------------- #
# Taste widgets: genres, trinity, mood
# --------------------------------------------------------------------------- #

# Categorical palette in a fixed order (validated for color vision deficiencies);
# the color follows the genre's slot, "Other" is always neutral gray.
GENRE_COLORS_DARK = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#0ca30c", "#9085e9"]
GENRE_COLORS_LIGHT = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6"]
OTHER_COLOR = "#898781"
SAD_COLOR = {"dark": "#3987e5", "light": "#2a78d6"}
HAPPY_COLOR = {"dark": "#d95926", "light": "#eb6834"}


def genre_colors(genres: Sequence[GenreShare], dark: bool) -> dict[str, str]:
    palette = GENRE_COLORS_DARK if dark else GENRE_COLORS_LIGHT
    colors: dict[str, str] = {}
    for g in genres:
        colors[g.genre] = OTHER_COLOR if g.genre == OTHER else palette[len(colors) % len(palette)]
    return colors


def _pixels(width: int, rows: int, pixel: Callable[[int, int], Color | None], background: Color) -> Text:
    """Render a ``width × 2·rows`` pixel grid with upper half blocks (fg = upper, bg = lower pixel)."""
    text = Text()
    for row in range(rows):
        for x in range(width):
            top, bottom = pixel(x, 2 * row), pixel(x, 2 * row + 1)
            if top is None and bottom is None:
                text.append(" ")
            else:
                fg = (top or background).rich_color.name
                bg = (bottom or background).rich_color.name
                text.append("▀", style=f"{fg} on {bg}")
        if row < rows - 1:
            text.append("\n")
    return text


class GenrePie(ThemedWidget):
    """A pie chart of the genre shares, with a legend on the right."""

    DEFAULT_CSS = "GenrePie { height: 14; }"

    def __init__(self, genres: Sequence[GenreShare], **kwargs) -> None:
        super().__init__(**kwargs)
        self.genres = list(genres)

    def render(self) -> Text:
        colors = {k: Color.parse(v) for k, v in genre_colors(self.genres, self.app.current_theme.dark).items()}
        rows = max(self.size.height, 4)
        name_width = max((len(g.genre) for g in self.genres), default=0)
        legend_width = name_width + 10
        diameter = min(rows * 2, max(self.size.width - legend_width, 8))
        radius = diameter / 2
        background = self.color("surface")
        bounds: list[tuple[float, Color]] = []
        acc = 0.0
        total = sum(g.share for g in self.genres) or 1
        for g in self.genres:
            acc += g.share / total
            bounds.append((acc, colors[g.genre]))

        def pixel(x: int, y: int) -> Color | None:
            dx, dy = x + 0.5 - radius, y + 0.5 - radius
            if dx * dx + dy * dy > radius * radius:
                return None
            fraction = (math.atan2(dx, -dy) / (2 * math.pi)) % 1.0  # clockwise from 12 o'clock
            if fraction > self.progress:  # sweeps in clockwise
                return None
            return next((c for end, c in bounds if fraction <= end), bounds[-1][1])

        pie = _pixels(diameter, rows, pixel, background).split()
        legend = [Text()] * rows
        start = max((rows - len(self.genres)) // 2, 0)
        for i, g in enumerate(self.genres[:rows]):
            line = Text()
            line.append("■ ", style=colors[g.genre].rich_color.name)
            line.append(f"{g.genre:<{name_width}}", style="bold" if i == 0 else "")
            line.append(f"{g.share:>5.1f}%", style="dim")
            legend[start + i] = line
        out = Text(no_wrap=True, overflow="crop")
        for row in range(rows):
            out.append_text(pie[row] if row < len(pie) else Text(" " * diameter))
            out.append("  ")
            out.append_text(legend[row])
            if row < rows - 1:
                out.append("\n")
        return out


class TrinityRadar(ThemedWidget):
    """A three-axis radar chart for atzig (top), fotzig (bottom right) and mausig (bottom left)."""

    DEFAULT_CSS = "TrinityRadar { height: 14; }"
    AXES = ("atzig", "fotzig", "mausig")

    def __init__(self, trinity: Trinity, **kwargs) -> None:
        super().__init__(**kwargs)
        self.trinity = trinity

    def render(self) -> Text:
        t = self.trinity
        rows = max(self.size.height - 2, 4)
        width = max(self.size.width, 10)
        radius = min(rows * 2 * 0.62, width / 2 - 1)
        cx, cy = width / 2, rows * 2 * 0.6
        angles = [-math.pi / 2, math.pi / 6, 5 * math.pi / 6]
        values = [getattr(t, a) / 100 * self.progress for a in self.AXES]

        def corners(scale: Sequence[float]) -> list[tuple[float, float]]:
            return [(cx + radius * s * math.cos(a), cy + radius * s * math.sin(a)) for s, a in zip(scale, angles)]

        def inside(px: float, py: float, tri: list[tuple[float, float]]) -> bool:
            signs = []
            for (x1, y1), (x2, y2) in zip(tri, tri[1:] + tri[:1]):
                signs.append((x2 - x1) * (py - y1) - (y2 - y1) * (px - x1))
            return all(s >= 0 for s in signs) or all(s <= 0 for s in signs)

        def near_edge(px: float, py: float, tri: list[tuple[float, float]]) -> bool:
            for (x1, y1), (x2, y2) in zip(tri, tri[1:] + tri[:1]):
                length = math.hypot(x2 - x1, y2 - y1) or 1
                u = max(0.0, min(1.0, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / length**2))
                if math.hypot(px - x1 - u * (x2 - x1), py - y1 - u * (y2 - y1)) < 0.6:
                    return True
            return False

        outer, middle, shape = corners([1, 1, 1]), corners([0.5, 0.5, 0.5]), corners(values)
        spokes = [[(cx, cy), p, p] for p in outer]
        primary = self.accent()
        background = self.color("surface")
        fill = background.blend(primary, 0.45)
        grid = background.blend(self.color("foreground"), 0.25)

        def pixel(x: int, y: int) -> Color | None:
            px, py = x + 0.5, y + 0.5
            if near_edge(px, py, shape):
                return primary
            if inside(px, py, shape):
                return fill
            if near_edge(px, py, outer) or near_edge(px, py, middle) or any(near_edge(px, py, s) for s in spokes):
                return grid
            return None

        canvas = _pixels(width, rows, pixel, background)
        top = Text(f"🍻 Atzig {t.atzig:.0f}", style="bold" if t.dominant == "atzig" else "")
        top.align("center", width)
        left = Text(f"🐭 Mausig {t.mausig:.0f}", style="bold" if t.dominant == "mausig" else "")
        right = Text(f"Fotzig {t.fotzig:.0f} 💅", style="bold" if t.dominant == "fotzig" else "")
        bottom = Text()
        bottom.append_text(left)
        bottom.append(" " * max(width - left.cell_len - right.cell_len, 1))
        bottom.append_text(right)
        return Text("\n").join([top, canvas, bottom])


class MoodHeatmap(ThemedWidget):
    """Weekday × hour heatmap of the happiness, diverging around the listener's own average."""

    DEFAULT_CSS = "MoodHeatmap { height: 9; }"

    def __init__(self, cells: Sequence[MoodCell], average: float, **kwargs) -> None:
        super().__init__(**kwargs)
        self.cells = list(cells)
        self.average = average

    def shade(self, happiness: float | None, spread: float) -> Color:
        neutral = self.color("panel")
        if happiness is None:
            return self.color("surface")
        mode = "dark" if self.app.current_theme.dark else "light"
        delta = max(-1.0, min(1.0, (happiness - self.average) / spread)) * self.progress
        pole = Color.parse(HAPPY_COLOR[mode] if delta > 0 else SAD_COLOR[mode])
        return neutral.blend(pole, abs(delta) ** 0.8)

    def render(self) -> Text:
        cell_width = max(min((self.size.width - 5) // 24, 4), 1)
        values = [c.happiness for c in self.cells if c.happiness is not None]
        spread = max((abs(v - self.average) for v in values), default=1.0) or 1.0
        grid = {(c.weekday, c.hour): c.happiness for c in self.cells}
        text = Text()
        header = "".join(f"{h:<{cell_width * 3}}" for h in range(0, 24, 3))
        text.append("     " + header[: cell_width * 24] + "\n", style="dim")
        for day in range(7):
            text.append(f"{WEEKDAY_SHORT[day]}  ", style="dim")
            for hour in range(24):
                text.append(" " * cell_width, style=f"on {self.shade(grid.get((day, hour)), spread).rich_color.name}")
            text.append("\n")
        text.append("     sadder ", style="dim")
        for step in (-1, -0.6, -0.25, 0, 0.25, 0.6, 1):
            text.append("  ", style=f"on {self.shade(self.average + step * spread, spread).rich_color.name}")
        text.append(" happier", style="dim")
        text.append(f"   (vs. your average of {self.average:.0f}/100)", style="dim")
        return text


class GenreHourChart(ThemedWidget):
    """100 % stacked columns: the genre mix of every hour of the day."""

    DEFAULT_CSS = "GenreHourChart { height: 16; }"

    def __init__(self, genres: Sequence[GenreShare], cells: Sequence[GenreHour], **kwargs) -> None:
        super().__init__(**kwargs)
        self.genres = list(genres)
        self.cells = list(cells)

    def render(self) -> Text:
        colors = {k: Color.parse(v) for k, v in genre_colors(self.genres, self.app.current_theme.dark).items()}
        order = [g.genre for g in self.genres]
        share = {(c.hour, c.genre): c.share for c in self.cells}
        legend_lines = 2
        chart_height = max(self.size.height - 1 - legend_lines, 2)
        width = max(self.size.width, 24)
        starts = [i * width // 24 for i in range(25)]
        background = self.color("surface")
        # For each hour: the genre occupying each eighth of the column, bottom to top.
        columns: list[list[Color | None]] = []
        for hour in range(24):
            total = sum(share.get((hour, g), 0) for g in order)
            eighths: list[Color | None] = []
            if total > 0:
                acc, filled = 0.0, 0
                for g in order:
                    acc += share.get((hour, g), 0) / total
                    upto = round(acc * chart_height * 8)
                    eighths += [colors[g]] * (upto - filled)
                    filled = upto
            columns.append(eighths + [None] * (chart_height * 8 - len(eighths)))

        text = Text()
        for row in range(chart_height - 1, -1, -1):
            for hour in range(24):
                span = starts[hour + 1] - starts[hour]
                bar = span - 1 if span > 1 else span
                limit = round(chart_height * 8 * staggered(self.progress, hour, 24))
                column = columns[hour][:limit] + [None] * (chart_height * 8 - limit)
                part = column[row * 8: row * 8 + 8]
                lower, upper = part[0], part[-1]
                if lower is None:
                    text.append(" " * bar)
                elif lower == upper:
                    text.append("█" * bar, style=lower.rich_color.name)
                else:
                    level = next(i for i, c in enumerate(part) if c != lower)
                    bg = (upper or background).rich_color.name
                    text.append(_VERTICAL_BLOCKS[level] * bar, style=f"{lower.rich_color.name} on {bg}")
                text.append(" " * (span - bar))
            text.append("\n")
        axis = [" "] * width
        for hour in range(0, 24, 3):
            for offset, char in enumerate(f"{hour:02d}"):
                if starts[hour] + offset < width:
                    axis[starts[hour] + offset] = char
        text.append("".join(axis) + "\n", style="dim")
        # Legend entries are never split across lines.
        lines, line = [], Text()
        for g in order:
            entry = Text()
            entry.append("■ ", style=colors[g].rich_color.name)
            entry.append(f"{g}   ")
            if line.cell_len and line.cell_len + entry.cell_len > width:
                lines.append(line)
                line = Text()
            line.append_text(entry)
        lines.append(line)
        text.append_text(Text("\n").join(lines[:legend_lines]))
        return text



# --------------------------------------------------------------------------- #
# Top bar decoration
# --------------------------------------------------------------------------- #

RAINBOW = ["#1ED760", "#4CC9F0", "#5B9BFF", "#B49BFC", "#F573A0", "#FF8A4C", "#FFC864"]
RAINBOW_LIGHT = ["#0E8A3E", "#0A7EA4", "#2A78D6", "#6B45D9", "#C2185B", "#D35400", "#B26A00"]


def rainbow(widget: Widget) -> list[str]:
    return RAINBOW if widget.app.current_theme.dark else RAINBOW_LIGHT


class Equalizer(Static):
    """A small bouncing equalizer (static when animations are off)."""

    BARS = 6
    DEFAULT_CSS = "Equalizer { width: 8; height: 1; }"

    def on_mount(self) -> None:
        self._tick = 0
        self._draw()
        if animations_enabled(self):
            self.set_interval(0.14, self._draw)

    def _draw(self) -> None:
        self._tick += 1
        text = Text()
        for i in range(self.BARS):
            level = 1 + int(7 * abs(math.sin(self._tick * (0.35 + 0.13 * i) + i)))
            colors = rainbow(self)
            text.append(_VERTICAL_BLOCKS[level], style=colors[(i + self._tick // 6) % len(colors)])
        self.update(text)


class RainbowTitle(Static):
    """The app title in a slowly moving rainbow gradient."""

    DEFAULT_CSS = "RainbowTitle { width: auto; height: 1; text-style: bold; }"

    def __init__(self, title: str, **kwargs) -> None:
        super().__init__(**kwargs)
        self.title_text = title
        self._phase = 0.0

    def on_mount(self) -> None:
        self._draw()
        if animations_enabled(self):
            self.set_interval(0.1, self._step)

    def _step(self) -> None:
        self._phase += 0.06
        self._draw()

    def _draw(self) -> None:
        colors = [Color.parse(c) for c in rainbow(self)]
        text = Text()
        n = len(self.title_text)
        for i, char in enumerate(self.title_text):
            position = (i / max(n, 1) * 1.5 + self._phase) % len(colors)
            a, b = colors[int(position) % len(colors)], colors[(int(position) + 1) % len(colors)]
            text.append(char, style=f"bold {a.blend(b, position % 1).hex}")
        self.update(text)
