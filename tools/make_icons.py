#!/usr/bin/env python3
"""Generate Edge Bookmark Manager PNG icons (16/48/128) with no 3rd-party deps.

Uses only the Python standard library to rasterize a simple gradient tile
with a white bookmark ribbon, then encodes a valid PNG file by hand.
"""

import math
import os
import struct
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "..", "icons")


def write_png(path, w, h, rgba):
    def chunk(typ, body):
        return (
            struct.pack(">I", len(body))
            + typ
            + body
            + struct.pack(">I", zlib.crc32(typ + body) & 0xFFFFFFFF)
        )

    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)  # 8-bit RGBA
    raw = bytearray()
    for y in range(h):
        raw.append(0)  # filter type 0 (none)
        raw += rgba[y * w * 4 : (y + 1) * w * 4]
    idat = zlib.compress(bytes(raw), 9)
    with open(path, "wb") as f:
        f.write(sig)
        f.write(chunk(b"IHDR", ihdr))
        f.write(chunk(b"IDAT", idat))
        f.write(chunk(b"IEND", b""))


def make_icon(size):
    img = bytearray(size * size * 4)  # transparent

    def setpx(x, y, r, g, b, a):
        i = (y * size + x) * 4
        img[i] = r
        img[i + 1] = g
        img[i + 2] = b
        img[i + 3] = a

    top = (0, 120, 212)  # Edge blue
    bot = (90, 170, 236)
    rad = size * 0.22
    rrad = int(rad)

    for y in range(size):
        t = y / (size - 1)
        rr = int(top[0] + (bot[0] - top[0]) * t)
        gg = int(top[1] + (bot[1] - top[1]) * t)
        bb = int(top[2] + (bot[2] - top[2]) * t)
        for x in range(size):
            a = 255
            if x < rrad and y < rrad and math.hypot(x - rad, y - rad) > rad:
                a = 0
            elif x > size - 1 - rrad and y < rrad and math.hypot(x - (size - 1 - rad), y - rad) > rad:
                a = 0
            elif x < rrad and y > size - 1 - rrad and math.hypot(x - rad, y - (size - 1 - rad)) > rad:
                a = 0
            elif (
                x > size - 1 - rrad
                and y > size - 1 - rrad
                and math.hypot(x - (size - 1 - rad), y - (size - 1 - rad)) > rad
            ):
                a = 0
            setpx(x, y, rr, gg, bb, a)

    # White bookmark ribbon (V-notch at bottom).
    bw = size * 0.5
    bh = size * 0.62
    x0 = (size - bw) / 2
    y0 = (size - bh) / 2
    x1 = x0 + bw
    y1 = y0 + bh
    notch = bh * 0.22
    x0i, x1i, y0i, y1i = int(round(x0)), int(round(x1)), int(round(y0)), int(round(y1))
    y_notch = int(round(y1 - notch))
    for y in range(y0i, y1i + 1):
        for x in range(x0i, x1i + 1):
            if x >= x0i and x <= x1i and y >= y0i and y <= y_notch:
                setpx(x, y, 255, 255, 255, 255)
            elif y > y_notch and y <= y1i:
                span = (y - y_notch) / (y1i - y_notch) if y1i > y_notch else 0
                xl = x0 + (bw / 2) * span
                xr = x1 - (bw / 2) * span
                if x >= xl and x <= xr:
                    setpx(x, y, 255, 255, 255, 255)
    return img


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for s in (16, 48, 128):
        img = make_icon(s)
        out = os.path.join(OUT_DIR, "icon%d.png" % s)
        write_png(out, s, s, img)
        print("wrote", out)


if __name__ == "__main__":
    main()
