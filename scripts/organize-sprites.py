"""Organize extracted rdata sprites into named folders and generate manifest.json."""
from __future__ import annotations

import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_COMMON = ROOT / "public" / "assets" / "extracted" / "common"
DST = ROOT / "public" / "assets" / "sprites"

# Exact mappings verified visually from commondesc.bin contact sheets
TOWER_SPRITES: dict[int, dict[str, list[int]]] = {
    0: {"turret": [74, 75, 76], "icon": [322, 323, 324]},       # Mine P1 (pad/mine)
    1: {"turret": [38, 39, 40], "icon": [286, 287, 288]},       # Minigun
    2: {"turret": [41, 42, 43], "icon": [289, 290, 291]},       # Vulcan
    3: {"turret": [44, 45, 46], "icon": [292, 293, 294]},       # Cannon
    4: {"turret": [47, 48, 49], "icon": [295, 296, 297]},       # Rocket launcher
    5: {"turret": [50, 51, 52], "icon": [298, 299, 300]},       # Net Cannon
    6: {"turret": [53, 54, 55], "icon": [301, 302, 303]},       # Tesla coil
    7: {"turret": [56, 57, 58], "icon": [304, 305, 306]},       # Money Tower
    8: {"turret": [59, 60, 61], "icon": [307, 308, 309]},       # Freezer
    9: {"turret": [62, 63, 64], "icon": [310, 311, 312]},       # Cryo-cannon
    10: {"turret": [65, 66, 67], "icon": [313, 314, 315]},      # Flamethrower
    11: {"turret": [68, 69, 70], "icon": [316, 317, 318]},      # Harpoon
    12: {"turret": [71, 72, 73], "icon": [319, 320, 321]},      # Booster
    13: {"turret": [77, 78, 79], "icon": [325, 326, 327]},      # Frost cannon
    14: {"turret": [80, 81, 82], "icon": [328, 329, 330]},      # Laser
    15: {"turret": [83, 84, 85], "icon": [331, 332, 333]},      # Napalm Cannon
    16: {"turret": [86, 87, 88], "icon": [334, 335, 336]},      # Thunderbolt
    17: {"turret": [89, 90, 91], "icon": [337, 338, 339]},       # Net Mine
}

# Authoritative mappings verified from templates.group.bin (CreepTemplate animWalk + a3) & rdata/commondesc.bin
MUTANT_SPRITES: dict[int, list[int]] = {
    0: [160, 161, 162, 163],                    # Creepy worm (animWalk=51)
    1: [112, 113, 114, 115, 116],               # Phantom (animWalk=36)
    2: [134, 135, 136, 137, 138],               # Evil Zombie (animWalk=46, a3=134)
    3: [148, 149, 150, 151, 152, 153, 154],     # Mummy (animWalk=49)
    4: [171, 172, 173, 174, 175],               # Skeleton (animWalk=53)
    5: [109, 110, 111],                         # Vampire Bat (animWalk=37)
    6: [130, 131, 132, 133],                    # Ghost (animWalk=41)
    7: [155, 156, 157, 158, 159],               # Panther (animWalk=50)
    8: [117, 118, 119, 120, 121],               # Gargoyle (animWalk=40)
    9: [190, 191, 192, 193, 194],               # Hell Zombie (animWalk=57)
    10: [126, 127, 128, 129],                   # Dracula (animWalk=39)
    11: [164, 165, 166, 167, 168, 169, 170],    # Frankenstein's monster (animWalk=52)
    12: [143, 144, 145, 146, 147],              # Mutant Queen (animWalk=48)
    13: [186, 187, 188, 189],                   # Kamikaze (animWalk=56)
    14: [105, 106, 107, 108],                   # Mantis (animWalk=35)
    15: [181, 182, 183, 184, 185],              # Big G. (animWalk=55)
    16: [176, 177, 178, 179, 180],              # Death (animWalk=54)
    17: [122, 123, 124, 125],                   # Dead witch (animWalk=38)
    18: [139, 140, 141, 142],                   # Frost Spider (animWalk=47)
    19: [348, 349, 350, 351],                   # Carrier Dragon (animWalk=42)
    20: [374, 375, 376, 377, 378],              # Alien Queen (animWalk=59)
    21: [363, 364, 365, 366],                   # Walk-oid (animWalk=58)
    22: [360, 361, 362],                        # Soar-oid (animWalk=43)
    23: [410, 411, 412, 413],                   # Zputnik (animWalk=44)
    24: [429, 430, 431, 432, 433],              # Zombie Santa (animWalk=60)
    25: [426, 427, 428],                        # Evil Elf (animWalk=61)
    26: [450, 451, 452],                        # Easter Eggie (animWalk=62)
    27: [447, 448, 449],                        # Robbit (animWalk=63)
    28: [181, 182, 183, 184, 185],              # Big G. (variant id=28, animWalk=55)
}

BONUS_SPRITES: dict[int, int] = {
    0: 196,  # Gold
    1: 199,  # Life
    2: 195,  # Upgrade Kit
    3: 197,  # Dynamite
    4: 198,  # Freezing Cube
    5: 200,  # Christmas Present
}


def main() -> None:
    for sub in ("towers", "mutants", "bonuses", "fx"):
        (DST / sub).mkdir(parents=True, exist_ok=True)
    for stale in (DST / "mutants").glob("*.png"):
        stale.unlink()

    # Slot pad
    shutil.copyfile(SRC_COMMON / "r_037.png", DST / "slot.png")

    manifest: dict[str, object] = {
        "slot": "/assets/sprites/slot.png",
        "towers": {},
        "mutants": {},
        "bonuses": {},
        "flags": {
            "spawn": "/assets/sprites/fx/flag_red.png",
            "exit": "/assets/sprites/fx/flag_green.png",
        },
        "mineOrb": "/assets/sprites/fx/mine_orb.png",
    }

    shutil.copyfile(SRC_COMMON / "r_202.png", DST / "fx" / "flag_green.png")
    shutil.copyfile(SRC_COMMON / "r_206.png", DST / "fx" / "flag_red.png")
    shutil.copyfile(SRC_COMMON / "r_367.png", DST / "fx" / "mine_orb.png")

    towers_manifest: dict[str, dict[str, list[str]]] = {}
    for tid, groups in TOWER_SPRITES.items():
        t_urls: list[str] = []
        i_urls: list[str] = []
        for lv_idx, r_id in enumerate(groups["turret"]):
            fname = f"tower_{tid:02d}_turret_tier{lv_idx+1}.png"
            shutil.copyfile(SRC_COMMON / f"r_{r_id:03d}.png", DST / "towers" / fname)
            t_urls.append(f"/assets/sprites/towers/{fname}")
        for lv_idx, r_id in enumerate(groups["icon"]):
            fname = f"tower_{tid:02d}_icon_tier{lv_idx+1}.png"
            shutil.copyfile(SRC_COMMON / f"r_{r_id:03d}.png", DST / "towers" / fname)
            i_urls.append(f"/assets/sprites/towers/{fname}")
        towers_manifest[str(tid)] = {"turrets": t_urls, "icons": i_urls}
    manifest["towers"] = towers_manifest

    mutants_manifest: dict[str, list[str]] = {}
    for eid, frame_ids in MUTANT_SPRITES.items():
        urls: list[str] = []
        for f_idx, r_id in enumerate(frame_ids):
            fname = f"mutant_{eid:02d}_f{f_idx}.png"
            shutil.copyfile(SRC_COMMON / f"r_{r_id:03d}.png", DST / "mutants" / fname)
            urls.append(f"/assets/sprites/mutants/{fname}")
        mutants_manifest[str(eid)] = urls
    manifest["mutants"] = mutants_manifest

    bonuses_manifest: dict[str, str] = {}
    for bid, r_id in BONUS_SPRITES.items():
        fname = f"bonus_{bid}.png"
        shutil.copyfile(SRC_COMMON / f"r_{r_id:03d}.png", DST / "bonuses" / fname)
        bonuses_manifest[str(bid)] = f"/assets/sprites/bonuses/{fname}"
    manifest["bonuses"] = bonuses_manifest

    (DST / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(
        f"Organized sprites: 1 slot, {len(towers_manifest)} towers, "
        f"{len(mutants_manifest)} mutants, {len(bonuses_manifest)} bonuses."
    )


if __name__ == "__main__":
    main()
