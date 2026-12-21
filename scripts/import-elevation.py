"""Run from repository root with numpy and rasterio. Pass a cache directory."""

from pathlib import Path
import hashlib
import sys
import urllib.request

import numpy as np
import rasterio

cache = Path(sys.argv[1])
cache.mkdir(exist_ok=True, parents=True)
# Same east/south projection and origin as route.ts. Sample every 75 m.
region = sys.argv[2] if len(sys.argv) > 2 else "beatty"
west, north, origin = {
    "beatty": (-116.7572303, 36.855918, 304),
    "breckenridge": (-106.0418552, 39.4712264, 304),
    "orlando": (-81.4078027, 28.291974, 608),
}[region]
# Include the western I-4 approach and the Turnpike south of St. Cloud.
east_origin = 320 if region == "orlando" else 160
x = np.arange(-east_origin, east_origin + 65) * 75
z = np.arange(-origin, 257 if region == "orlando" else 161) * 75
lon = west + x / (111195 * np.cos(np.radians(north)))
lat = north - z / 111195
grid = np.full((len(z), len(x)), np.nan)
for lat0 in np.unique(np.floor(lat).astype(int)):
    for lon0 in np.unique(np.floor(lon).astype(int)):
        tile = f"n{lat0+1}w{-lon0:03}"
        name = f"USGS_1_{tile}.tif"
        path = cache / name
        if not path.exists():
            urllib.request.urlretrieve(
                f"https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current/{tile}/{name}",
                path,
            )
        print(name, hashlib.sha256(path.read_bytes()).hexdigest())
        rows = (lat >= lat0) & (lat < lat0 + 1)
        cols = (lon >= lon0) & (lon < lon0 + 1)
        with rasterio.open(path) as src:
            data = src.read(1)
            u, v = (~src.transform) * (lon[None, cols], lat[rows, None])
            # Affine coordinates refer to the corner of each source pixel.
            u, v = u - 0.5, v - 0.5
            i, j = np.floor(u).astype(int), np.floor(v).astype(int)
            a, b = u - i, v - j
            grid[np.ix_(rows, cols)] = (1 - b) * (
                (1 - a) * data[j, i] + a * data[j, i + 1]
            ) + b * ((1 - a) * data[j + 1, i] + a * data[j + 1, i + 1])
assert 0 < grid.min() < grid.max() < 5000
print(grid.shape, grid.min(), grid.max(), grid[origin, east_origin])
np.rint(grid).astype("<u2").tofile(f"src/{region}-dem.bin")
