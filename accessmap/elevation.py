"""Elevation from AWS Open Data Terrain Tiles (Mapzen/Tilezen "terrarium" PNGs).

``elevation_m = R * 256 + G + B / 256 - 32768``. Tiles are fetched once and cached
under ``data/raw/cache/terrain/`` (git-ignored). Sampling is bilinear at zoom 15
(about 4.8 m per pixel at the equator, less at higher latitudes); the underlying
data resolution is coarser in places (3DEP 1/3" in the US, EU-DEM ~25 m in Europe),
so grades are estimates.
"""

from __future__ import annotations

import io
import math
import time

import numpy as np

from accessmap import paths
from accessmap.sources.net import USER_AGENT

TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
ZOOM = 15
CACHE = paths.RAW / "cache" / "terrain"

SOURCE = {
    "name": "Terrain Tiles on AWS Open Data (Mapzen / Tilezen, terrarium encoding)",
    "url": "https://registry.opendata.aws/terrain-tiles/",
    "licence": "Mixed open sources; see https://github.com/tilezen/joerd/blob/master/docs/attribution.md",
    "attribution": (
        "United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. "
        "Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers."
    ),
    "zoom": ZOOM,
    "note": "Grades are estimates from a ~5-10 m elevation model; short-segment grades are smoothed by way.",
}


def decode_terrarium(rgb: np.ndarray) -> np.ndarray:
    """RGB uint8 array (..., 3) -> elevation in metres (float64).

    >>> float(decode_terrarium(np.array([[[128, 0, 0]]], dtype=np.uint8))[0, 0])
    0.0
    >>> float(decode_terrarium(np.array([[[128, 10, 128]]], dtype=np.uint8))[0, 0])
    10.5
    """
    rgb = rgb.astype(np.float64)
    return rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768


def lonlat_to_pixel(lon: float, lat: float, z: int = ZOOM) -> tuple[float, float]:
    """Global Web-Mercator pixel coordinates (256 px tiles)."""
    n = 2**z * 256
    x = (lon + 180.0) / 360.0 * n
    lr = math.radians(lat)
    y = (1.0 - math.asinh(math.tan(lr)) / math.pi) / 2.0 * n
    return x, y


def _fetch_tile_png(z: int, x: int, y: int) -> bytes | None:
    import requests

    p = CACHE / str(z) / str(x) / f"{y}.png"
    if p.exists():
        return p.read_bytes()
    url = TILE_URL.format(z=z, x=x, y=y)
    delay = 2.0
    for _ in range(5):
        try:
            r = requests.get(url, timeout=60, headers={"User-Agent": USER_AGENT})
        except requests.RequestException:
            time.sleep(delay)
            delay *= 2
            continue
        if r.status_code == 200:
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(r.content)
            time.sleep(0.05)
            return r.content
        if r.status_code in (403, 404):
            return None
        time.sleep(delay)
        delay *= 2
    return None


class DEM:
    """Bilinear elevation sampler over cached terrarium tiles."""

    def __init__(self, z: int = ZOOM) -> None:
        self.z = z
        self._tiles: dict[tuple[int, int], np.ndarray | None] = {}

    def _tile(self, tx: int, ty: int) -> np.ndarray | None:
        key = (tx, ty)
        if key not in self._tiles:
            from PIL import Image

            data = _fetch_tile_png(self.z, tx, ty)
            if data is None:
                self._tiles[key] = None
            else:
                img = np.asarray(Image.open(io.BytesIO(data)).convert("RGB"))
                self._tiles[key] = decode_terrarium(img)
        return self._tiles[key]

    def _px(self, px: int, py: int) -> float | None:
        t = self._tile(px // 256, py // 256)
        if t is None:
            return None
        return float(t[py % 256, px % 256])

    def sample(self, lon: float, lat: float) -> float | None:
        x, y = lonlat_to_pixel(lon, lat, self.z)
        # pixel centres are at +0.5
        x -= 0.5
        y -= 0.5
        x0, y0 = math.floor(x), math.floor(y)
        fx, fy = x - x0, y - y0
        vals = [
            self._px(x0, y0),
            self._px(x0 + 1, y0),
            self._px(x0, y0 + 1),
            self._px(x0 + 1, y0 + 1),
        ]
        if any(v is None for v in vals):
            return None
        v00, v10, v01, v11 = vals  # type: ignore[misc]
        top = v00 * (1 - fx) + v10 * fx
        bot = v01 * (1 - fx) + v11 * fx
        return top * (1 - fy) + bot * fy

    def prefetch(self, bbox: tuple[float, float, float, float], margin_px: int = 2) -> int:
        """Load every tile covering bbox (w, s, e, n). Returns tile count."""
        w, s, e, n = bbox
        x0, y0 = lonlat_to_pixel(w, n, self.z)
        x1, y1 = lonlat_to_pixel(e, s, self.z)
        tx0, tx1 = int((x0 - margin_px) // 256), int((x1 + margin_px) // 256)
        ty0, ty1 = int((y0 - margin_px) // 256), int((y1 + margin_px) // 256)
        count = 0
        for tx in range(tx0, tx1 + 1):
            for ty in range(ty0, ty1 + 1):
                self._tile(tx, ty)
                count += 1
        return count
