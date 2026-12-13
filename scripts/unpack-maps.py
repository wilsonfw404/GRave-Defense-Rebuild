"""Unpack Marmalade DTRZ (`maps.dz`) background images into public/assets/maps/."""
from __future__ import annotations

import lzma
import os
import struct
import sys
import zlib
from pathlib import Path

DEFAULT_SRC = Path(r"D:\fun\code\REA\_extracted\assets\maps.dz")
DEFAULT_DST = Path(__file__).resolve().parent.parent / "public" / "assets" / "maps"


def parse_cstr(data: bytes, offset: int) -> tuple[str, int]:
    end = data.index(b"\x00", offset)
    return data[offset:end].decode("ascii", errors="replace"), end + 1


def unpack_dtrz(src_path: Path, dst_dir: Path) -> int:
    data = src_path.read_bytes()
    magic, num_files, num_dirs = struct.unpack_from("<4sHH", data, 0)
    if magic != b"DTRZ":
        raise ValueError(f"Unexpected magic: {magic!r}")

    p = 8
    # First entry is empty string before the `num_files` filenames
    filenames: list[str] = []
    for _ in range(num_files + 1):
        s, p = parse_cstr(data, p)
        filenames.append(s)
    filenames = filenames[1:]  # 90 filenames

    # Directory strings (`pictures\maps`, etc.) - skip `num_dirs - 1` or until binary table
    dirs: list[str] = []
    for _ in range(num_dirs - 1):
        s, p = parse_cstr(data, p)
        dirs.append(s)

    # Entry table: `num_files` entries of 6 bytes `(dir_idx, name_idx, flags=0xffff)`
    entries: list[tuple[int, int, int]] = []
    for _ in range(num_files):
        d_idx, f_idx, unk = struct.unpack_from("<HHH", data, p)
        entries.append((d_idx, f_idx, unk))
        p += 6

    # Chunk header prefix: uint16 unk1, uint16 num_chunks
    _unk1, num_chunks = struct.unpack_from("<HH", data, p)
    p += 4

    dst_dir.mkdir(parents=True, exist_ok=True)
    extracted = 0

    for idx in range(min(num_chunks, len(filenames))):
        offset, comp_size, uncomp_size, flags = struct.unpack_from("<IIII", data, p)
        p += 16
        fname = os.path.basename(filenames[idx])
        payload = data[offset : offset + comp_size]

        out_bytes: bytes | None = None
        if flags == 0x0100 or comp_size == uncomp_size:
            out_bytes = payload
        else:
            # Try zlib, raw deflate, or LZMA-Alone
            for fn in (
                lambda b: zlib.decompress(b),
                lambda b: zlib.decompress(b, -zlib.MAX_WBITS),
                lambda b: lzma.decompress(b, format=lzma.FORMAT_ALONE),
                lambda b: lzma.decompress(b),
            ):
                try:
                    candidate = fn(payload)
                    if len(candidate) == uncomp_size or len(candidate) > 0:
                        out_bytes = candidate
                        break
                except Exception:
                    pass

        if out_bytes is None:
            print(f"[warn] Could not decode {fname} (flags=0x{flags:x}, comp={comp_size}, uncomp={uncomp_size})")
            continue

        (dst_dir / fname).write_bytes(out_bytes)
        extracted += 1

    return extracted


if __name__ == "__main__":
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SRC
    dst = Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_DST
    count = unpack_dtrz(src, dst)
    print(f"Extracted {count} map backgrounds to {dst}")
