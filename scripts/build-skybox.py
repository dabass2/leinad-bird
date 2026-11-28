"""Turn an equirectangular Milky Way panorama into six cube-map faces for the
/solar skybox (src/assets/solar/skybox/*.webp).

    python3 scripts/build-skybox.py path/to/panorama.jpg

The panorama is in galactic coordinates: the galactic centre in the middle,
galactic longitude increasing to the left, and south at the top (the
Magellanic Clouds sit right of centre, above the band). The scene's frame is
the ecliptic: planets orbit in the XZ plane, prograde about +Y (ecliptic
north), with ecliptic longitude 0 along +Z and 90 degrees along +X. Each face
pixel's direction is rotated from the ecliptic into galactic coordinates and
sampled from the panorama, so the Milky Way crosses the planets' orbits at
its real ~60 degree angle instead of lying flat along them.

Faces follow the WebGL cube-map layout pixi.js uploads (image rows top to
bottom). 512px faces match the source's ~5.6px per degree for a 2000px
panorama, so nothing is lost or padded.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

FACE_SIZE = 512
# Faint single-pixel stars are what lossy compression smears first. Measured
# on the Milky Way panorama: q90 keeps 90% of stars and 60% of fine detail
# (42 KB), q100 keeps 98% and 93% (135 KB, still under the 170 KB source
# JPG), lossless is 458 KB.
QUALITY = 100
OUT_DIR = Path(__file__).resolve().parent.parent / "src/assets/solar/skybox"

# J2000 ecliptic coordinates (longitude, latitude in degrees).
GALACTIC_CENTRE = (266.840, -5.536)
NORTH_GALACTIC_POLE = (180.023, 29.811)


def ecliptic_to_world(lon_deg, lat_deg):
    lon, lat = np.radians(lon_deg), np.radians(lat_deg)
    return np.array(
        [np.cos(lat) * np.sin(lon), np.sin(lat), np.cos(lat) * np.cos(lon)]
    )


def galactic_basis():
    """World-space axes of the galactic frame (x: centre, z: north pole)."""
    gx = ecliptic_to_world(*GALACTIC_CENTRE)
    gz = ecliptic_to_world(*NORTH_GALACTIC_POLE)
    gz -= gx * np.dot(gx, gz)  # the published values are rounded
    gz /= np.linalg.norm(gz)
    gy = np.cross(gz, gx)  # galactic longitude 90 degrees
    return gx, gy, gz


def face_directions(face, size):
    """World direction through each pixel centre of a WebGL cube-map face."""
    c = (np.arange(size) + 0.5) / size * 2 - 1
    sc, tc = np.meshgrid(c, c)  # sc runs along a row, tc down the rows
    one = np.ones_like(sc)
    x, y, z = {
        "right": (one, -tc, -sc),
        "left": (-one, -tc, sc),
        "top": (sc, one, tc),
        "bottom": (sc, -one, -tc),
        "front": (sc, -tc, one),
        "back": (-sc, -tc, -one),
    }[face]
    d = np.stack([x, y, z], axis=-1)
    return d / np.linalg.norm(d, axis=-1, keepdims=True)


def sample(pano, u, v):
    """Bilinear sample with longitude wrapping."""
    h, w, _ = pano.shape
    x = u * w - 0.5
    y = np.clip(v * h - 0.5, 0, h - 1)
    x0 = np.floor(x).astype(int)
    y0 = np.floor(y).astype(int)
    fx = (x - x0)[..., None]
    fy = (y - y0)[..., None]
    x0 %= w
    x1 = (x0 + 1) % w
    y1 = np.minimum(y0 + 1, h - 1)
    top = pano[y0, x0] * (1 - fx) + pano[y0, x1] * fx
    bottom = pano[y1, x0] * (1 - fx) + pano[y1, x1] * fx
    return top * (1 - fy) + bottom * fy


def main(src):
    pano = np.asarray(Image.open(src).convert("RGB"), dtype=np.float32)
    gx, gy, gz = galactic_basis()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for face in ("right", "left", "top", "bottom", "front", "back"):
        d = face_directions(face, FACE_SIZE)
        l = np.arctan2(d @ gy, d @ gx)  # galactic longitude
        b = np.arcsin(np.clip(d @ gz, -1, 1))  # galactic latitude
        u = (0.5 - l / (2 * np.pi)) % 1.0  # longitude increases leftward
        v = 0.5 + b / np.pi  # south at the top
        rgb = np.clip(sample(pano, u, v), 0, 255).astype(np.uint8)
        out = OUT_DIR / f"{face}.webp"
        Image.fromarray(rgb).save(out, "WEBP", quality=QUALITY, method=6)
        print(f"{out.relative_to(OUT_DIR.parent.parent.parent.parent)}: {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
