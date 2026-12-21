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
x = np.arange(-160, 225) * 75
z = np.arange(-304, 161) * 75
lon = -116.7572303 + x / (111195 * np.cos(np.radians(36.855918)))
lat = 36.855918 - z / 111195
grid = np.zeros((len(z), len(x)))
for north in (37, 38):
    tile = f"n{north}w117"
    name = f"USGS_1_{tile}.tif"
    path = cache / name
    if not path.exists():
        urllib.request.urlretrieve(
            f"https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current/{tile}/{name}", path)
    print(name, hashlib.sha256(path.read_bytes()).hexdigest())
    rows = (lat >= north - 1) & (lat < north)
    with rasterio.open(path) as src:
        data = src.read(1)
        u, v = (~src.transform) * (lon[None, :], lat[rows, None])
        # Affine coordinates refer to the corner of each source pixel.
        u, v = u - .5, v - .5
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        a, b = u - i, v - j
        grid[rows] = ((1-b)*((1-a)*data[j,i]+a*data[j,i+1])
                      + b*((1-a)*data[j+1,i]+a*data[j+1,i+1]))
assert 0 < grid.min() < grid.max() < 4000
print(grid.shape, grid.min(), grid.max(), grid[304,160])
np.rint(grid).astype('<u2').tofile('src/beatty-dem.bin')
