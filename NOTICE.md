# Third-party data, media and services

The source code in this repository is released under the MIT licence (see `LICENSE`). The items below are not
covered by that licence and remain under their owners' terms.

## Film and TV data — TMDB

Titles, descriptions, genres, images, trailers and episode names are imported at run time from
[The Movie Database (TMDB)](https://www.themoviedb.org) by the demo seed (`scripts/seed_demo.py`) through the
API's admin import. **This product uses the TMDB API but is not endorsed or certified by TMDB.**
No TMDB data or image is committed to this repository. The demo is non-commercial: TMDB's API terms require a
separate agreement for commercial use, which is also why payments only run in PayPal Sandbox mode.

## Videos and demo images — Blender open movies (CC BY)

- **Big Buck Bunny**, © 2008 Blender Foundation | peach.blender.org —
  [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Played from the public HLS test stream provided by
  [Mux](https://test-streams.mux.dev).
- **Tears of Steel**, © 2012 Blender Foundation | mango.blender.org —
  [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Played from the public HLS test stream provided by
  [Unified Streaming](https://demo.unified-streaming.com).
- `scripts/demo-assets/`: avatars, covers, page backgrounds and an 8-second clip cut from Big Buck Bunny for the
  demo users (sources listed in `scripts/demo-assets/README.md`).
- `docs/media/`: screenshots of the running demo. They show Blender Studio open movies (Big Buck Bunny, Sintel,
  Charge and others), whose images are served through TMDB.

## Services used by the demo

- **PayPal REST API — Sandbox only.** No real payment is possible: the API refuses any mode other than `sandbox`.
- **YouTube** — trailers are embedded with YouTube's player from the links TMDB provides.

## Libraries

Rust crates and npm packages keep their own licences; see `api/Cargo.lock`, `web/package-lock.json` and
`mobile/package-lock.json` for the exact versions.

## Brand

The Filasette name, logo and icons were created for this project (`scripts/brand/build_brand.py`) and are covered
by the MIT licence together with the code.
