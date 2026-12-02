# Measured Materials viewer

**Live demo:** https://54tbz8s57k-coder.github.io/pbr-material-viewer/

![Viewer screenshot](screenshot.jpg)

Browse 49 measured PBR materials by Tice Ledbetter. The viewer uses Three.js r170
and the library's glTF materials with a procedural studio environment.

## Prepare the data

Run `python build_data.py` from this directory. On another machine, pass
`--source /path/to/measured-materials` to point the script at a local library
containing `README.md` and `materials/`. The script reads the verification
table and material records, copies the 49 self-contained glTFs, and creates
`data/manifest.json`. It runs entirely offline.

## Run or publish

Run `python -m http.server 8765` and open
`http://localhost:8765/#gold`. The browser needs WebGL 2 and access to
jsDelivr for the pinned Three.js modules.

For GitHub Pages, publish the repository root with the generated `data/`
directory and `.nojekyll` included. The static files are ready to serve
without a frontend build. Relative asset URLs support the
`/pbr-material-viewer/` project path. Material selections are shareable
through the URL hash, for example `#pure_water`.

## Interpreting the preview

- The parameter panel shows OpenPBR values from the source records. Swatches
  convert linear sRGB to display sRGB.
- The sphere has a 1 m radius. The transmissive glTFs supply a constant 2 m
  thickness, plus their own attenuation colour and distance. The torus knot
  and rounded cube use approximate thicknesses of 0.48 m and 1.6 m.
- The badge reports the library's fitting and held-out checks. The details
  panel includes source citations, material limitations, and glTF export
  limitations such as the loss of subsurface scattering.

## License

Credit the data to **Tice Ledbetter, Measured Materials** under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and cite the
underlying measurements listed for each material. The viewer code is MIT
licensed. See [LICENSE](./LICENSE).
