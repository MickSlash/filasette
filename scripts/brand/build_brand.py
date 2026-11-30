#!/usr/bin/env python3
"""Builds every Filasette logo file from one definition.

The mark is a cinema ticket for row seven ("fila sette"): a big 7, the perforation and, on the stub,
three seats with the chosen one highlighted. The wordmark is drawn with plain geometric strokes, so
no font is needed anywhere. Every SVG is self-contained (an SVG used as <img> or favicon cannot load
other files). PNG and ICO files are rendered with ImageMagick 7 (`magick` on PATH).

    python scripts/brand/build_brand.py
"""
import pathlib
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
NAVY = "#0B1020"
AMBER = "#FFB547"
WHITE = "#F8FAFC"


def mark(prefix):
    """Ticket drawn around (0, 0), about 444 x 312 units once rotated."""
    dots = "".join(f'<circle cx="80" cy="{y}" r="6"/>' for y in range(-96, 97, 24))
    return f"""<defs>
    <linearGradient id="{prefix}-ticket" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFD166"/><stop offset="1" stop-color="#FF8C42"/>
    </linearGradient>
    <mask id="{prefix}-notches" maskUnits="userSpaceOnUse" x="-210" y="-130" width="420" height="260">
      <rect x="-200" y="-120" width="400" height="240" rx="30" fill="#fff"/>
      <circle cx="-200" cy="0" r="32" fill="#000"/><circle cx="200" cy="0" r="32" fill="#000"/>
    </mask>
  </defs>
  <g transform="rotate(-10)">
    <rect x="-200" y="-120" width="400" height="240" rx="30" fill="url(#{prefix}-ticket)" mask="url(#{prefix}-notches)"/>
    <g fill="{NAVY}" fill-opacity="0.45">{dots}</g>
    <path d="M -138 -64 H -14 L -82 82" fill="none" stroke="{NAVY}" stroke-width="42" stroke-miterlimit="10"/>
    <rect x="124" y="-66" width="34" height="30" rx="8" fill="{NAVY}" fill-opacity="0.3"/>
    <rect x="124" y="-15" width="34" height="30" rx="8" fill="{NAVY}"/>
    <rect x="124" y="36" width="34" height="30" rx="8" fill="{NAVY}" fill-opacity="0.3"/>
  </g>"""


def wordmark(prefix, fila=WHITE, sette=AMBER):
    """FILASETTE on a 374 x 64 box: strokes 12 units wide on a 64-unit cap height."""
    return f"""<defs><clipPath id="{prefix}-cap"><rect x="0" y="0" width="374" height="64"/></clipPath></defs>
  <g clip-path="url(#{prefix}-cap)" fill="none" stroke-width="12" stroke-linejoin="miter" stroke-linecap="butt">
    <g stroke="{fila}">
      <path d="M6 64 V6 H34 M6 32 H28"/>
      <path d="M50 0 V64"/>
      <path d="M72 0 V58 H100"/>
      <path d="M110 66 L127 -1 L144 66 M117 45 H137" stroke-linejoin="bevel"/>
    </g>
    <g stroke="{sette}">
      <path d="M198 6 H177 A13 13 0 0 0 177 32 H179 A13 13 0 0 1 179 58 H158"/>
      <path d="M242 6 H214 V58 H242 M214 32 H236"/>
      <path d="M252 6 H286 M269 6 V64"/>
      <path d="M296 6 H330 M313 6 V64"/>
      <path d="M374 6 H346 V58 H374 M346 32 H368"/>
    </g>
  </g>"""


def svg(view_box, body, label="Filasette"):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view_box}" role="img" aria-label="{label}">\n'
            f"  {body}\n</svg>\n")


def icon(prefix, rounded=True, scale=0.95):
    """Square 512 icon: dark gradient background and the ticket."""
    rx = ' rx="112"' if rounded else ""
    return svg("0 0 512 512", f"""<defs>
    <linearGradient id="{prefix}-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2A1650"/><stop offset="1" stop-color="{NAVY}"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512"{rx} fill="url(#{prefix}-bg)"/>
  <g transform="translate(256 262) scale({scale})">{mark(prefix + "-m")}</g>""")


def logo(prefix):
    """Horizontal logo: ticket (100 units high) and wordmark (60 units high)."""
    return svg("0 0 516 100", f"""<g transform="translate(71 50) scale(0.3205)">{mark(prefix + "-m")}</g>
  <g transform="translate(165 20) scale(0.9375)">{wordmark(prefix + "-w")}</g>""")


def render(svg_text, out, size, density=600):
    """SVG text → PNG (or ICO) of the given square/width size with ImageMagick."""
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".svg", delete=False, encoding="utf-8") as tmp:
        tmp.write(svg_text)
    try:
        subprocess.run(["magick", "-background", "none", "-density", str(density), tmp.name,
                        "-resize", size, str(out)], check=True)
    finally:
        pathlib.Path(tmp.name).unlink()


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def main():
    web_brand = ROOT / "web" / "public" / "brand"
    mobile_brand = ROOT / "mobile" / "assets" / "brand"

    write(web_brand / "filasette-mark.svg", svg("-222 -156 444 312", mark("fm")))
    write(web_brand / "filasette-wordmark.svg", svg("0 0 374 64", wordmark("fw")))
    write(web_brand / "filasette-logo.svg", logo("fl"))
    write(web_brand / "filasette-icon.svg", icon("fi"))
    write(mobile_brand / "filasette-logo.svg", logo("fl"))

    # Web app icons (manifest, Apple, favicon)
    icons = ROOT / "web" / "public" / "icons"
    render(icon("a"), icons / "icon-192.png", "192x192")
    render(icon("b"), icons / "icon-512.png", "512x512")
    render(icon("c", rounded=False, scale=0.72), icons / "icon-maskable-512.png", "512x512")
    render(icon("d", rounded=False, scale=0.8), icons / "apple-touch-icon.png", "180x180")
    for ico in (ROOT / "web" / "public" / "favicon.ico", ROOT / "web" / "app" / "assets" / "img" / "favicon.ico"):
        tmp = ico.with_suffix(".png")
        render(icon("e"), tmp, "256x256")
        subprocess.run(["magick", str(tmp), "-define", "icon:auto-resize=48,32,16", str(ico)], check=True)
        tmp.unlink()

    # Mobile: full-bleed iOS icon, Android adaptive foreground (safe zone), splash mark
    render(icon("f", rounded=False, scale=0.8), mobile_brand / "filasette-icon.png", "1024x1024")
    render(svg("-370 -370 740 740", mark("g")), mobile_brand / "filasette-icon-foreground.png", "1024x1024")
    render(svg("-300 -300 600 600", mark("h")), mobile_brand / "filasette-splash.png", "1024x1024")

    # README / social preview
    render(svg("-40 -40 596 180", f'<rect x="-40" y="-40" width="596" height="180" fill="{NAVY}"/>'
               f'<g>{logo("i").split(">", 1)[1].rsplit("</svg>", 1)[0]}</g>'),
           ROOT / "docs" / "brand" / "filasette-logo.png", "1200x")
    print("brand files written")


if __name__ == "__main__":
    main()
