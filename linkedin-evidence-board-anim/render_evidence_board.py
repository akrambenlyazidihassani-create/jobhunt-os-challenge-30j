"""
Netflix / Vox "Evidence Board" Documentary Animation Engine
Adapted for Akram Benlyazidi Hassani — LinkedIn Post: Recrutement Junior / Tech
Style Bible: F:\3D-Styles-Pack\documentary-evidence-board\GEMINI_NEON_SKILL.md
Shot Direction: shot-director (sealed moves, continuous camera life, frame 0 poster)

Output: 1920x1080, 30 fps, H.264 MP4 + synthesized documentary audio bed & foley SFX.
Every frame is a pure deterministic function of frame_idx (seeded PRNG).
"""

import math
import os
import subprocess
import sys
import wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
import imageio_ffmpeg

# ---------------------------------------------------------------------------
# CONFIG & COLOUR TOKENS (exact Style Bible palette)
# ---------------------------------------------------------------------------
W, H = 1920, 1080
FPS = 30
DURATION = 32.0
TOTAL_FRAMES = int(DURATION * FPS)  # 960 frames

BOARD_W, BOARD_H = 5760, 3240  # 3x 1080p master canvas (sharp at 2.5x zoom, fast compositing)

C_BOARD       = (31, 54, 52)     # #1f3634
C_BOARD_LIGHT = (44, 74, 71)     # #2c4a47
C_BOARD_DARK  = (20, 36, 34)     # #142422
C_MAP_LINE    = (95, 138, 134)   # #5f8a86
C_MAP_LABEL   = (143, 179, 174)  # #8fb3ae
C_PAPER       = (235, 228, 208)  # #ebe4d0
C_PAPER_LINE  = (214, 204, 178)  # #d6ccb2
C_PAPER_SHAD  = (201, 191, 165)  # #c9bfa5
C_INK         = (29, 27, 24)     # #1d1b18
C_RED         = (200, 32, 42)    # #c8202a
C_RED_DARK    = (120, 18, 24)
C_TAG_BG      = (14, 20, 19)     # #0e1413
C_TAG_TEXT    = (233, 230, 220)  # #e9e6dc
C_TITLE_WHITE = (242, 238, 227)  # #f2eee3
C_INTER_BG    = (13, 12, 11)     # #0d0c0b

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT_DIR, exist_ok=True)

# Fonts (Windows system fonts)
FONT_SERIF_BOLD = r"C:\Windows\Fonts\georgiab.ttf"
FONT_SERIF_REG  = r"C:\Windows\Fonts\georgia.ttf"
FONT_MONO_BOLD  = r"C:\Windows\Fonts\consolab.ttf"
FONT_MONO_REG   = r"C:\Windows\Fonts\courbd.ttf"
FONT_COND_BOLD  = r"C:\Windows\Fonts\ARIALNB.TTF"

_FONT_CACHE = {}
def get_font(path, size):
    key = (path, int(size))
    if key not in _FONT_CACHE:
        _FONT_CACHE[key] = ImageFont.truetype(path, int(size))
    return _FONT_CACHE[key]

# ---------------------------------------------------------------------------
# EASING & DETERMINISTIC RANDOM
# ---------------------------------------------------------------------------
def clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)

def ease_in_out_sine(t):
    t = clamp01(t)
    return -(math.cos(math.pi * t) - 1.0) / 2.0

def ease_out_cubic(t):
    t = clamp01(t)
    return 1.0 - (1.0 - t) ** 3

def ease_in_out_cubic(t):
    t = clamp01(t)
    return 4 * t * t * t if t < 0.5 else 1 - ((-2 * t + 2) ** 3) / 2

def ease_out_expo(t):
    t = clamp01(t)
    return 1.0 if t == 1.0 else 1.0 - (2.0 ** (-10.0 * t))

def lerp(a, b, t):
    return a + (b - a) * t

def hash01(seed):
    x = math.sin(seed * 127.1 + 311.7) * 43758.5453123
    return x - math.floor(x)

# ---------------------------------------------------------------------------
# BOARD EXHIBITS & MAP POINTS (fixed world positions on 5760x3240 canvas)
# Scale factor vs 7680x4320 is 0.75
# ---------------------------------------------------------------------------
MAP_POINTS = {
    "rabat":  (2620, 1520, "RABAT · EMSI"),
    "ocp":    (3140, 1650, "GROUPE OCP · PFE"),
    "casa":   (2420, 1790, "CASABLANCA"),
    "safi":   (2220, 2120, "SAFI"),
}

EXHIBITS = {
    "ex01": {
        "ex_num": "EX. 01",
        "type": "memo",
        "pos": (1460, 1080),
        "size": (1060, 680),
        "rot": -2.0,
        "header": "OFFRE D'EMPLOI — POSTE JUNIOR",
        "sub": "RECRUTEMENT TECH (MARCHÉ 2026)",
        "lines": [
            "> POSTE : DÉVELOPPEUR FULL-STACK JUNIOR",
            "> EXPÉRIENCE REQUISE : 3 ANS MINIMUM",
            "> STACK : 15 FRAMEWORKS EXIGÉS",
            "> RÉALITÉ : PARADOXE DU PREMIER POSTE",
        ],
        "pin_offset": (460, -295),
        "drop_t": 3.0,
        "type_start": 3.5,
        "circle_line": 1,
        "circle_t": 5.3,
        "underline_line": 2,
        "underline_t": 6.6,
        "stamp_text": "CONTRADICTOIRE",
        "stamp_t": 7.8,
    },
    "ex02": {
        "ex_num": "EX. 02",
        "type": "memo",
        "pos": (1540, 2180),
        "size": (1020, 560),
        "rot": 2.4,
        "header": "PIÈGE DU CV — LISTE DE BUZZWORDS",
        "sub": "TUTORIELS VS PRODUCTION",
        "lines": [
            "> CLONER UN TUTO REACT / ANGULAR",
            "> ZÉRO CODE REVIEW · ZÉRO CONTRAINTE",
            "> AUCUN UTILISATEUR RÉEL",
        ],
        "pin_offset": (430, -235),
        "drop_t": 9.4,
        "type_start": 9.8,
        "strike_line": 2,
        "strike_t": 12.1,
    },
    "ex03": {
        "ex_num": "EX. 03",
        "type": "memo",
        "pos": (4160, 1120),
        "size": (1100, 680),
        "rot": 1.8,
        "header": "GROUPE OCP — CAPITAL HUMAIN / IT",
        "sub": "STAGE PFE · FÉV. – JUIL. 2026 (6 MOIS)",
        "lines": [
            "> ATELIERS MÉTIER RH & IT",
            "> AGILE SCRUM · JIRA · REVUES DE CODE",
            "> JAVA 17 · SPRING BOOT · ANGULAR · DOCKER",
            "> CI/CD & SÉCURITÉ JWT EN PRODUCTION",
        ],
        "pin_offset": (-480, -290),
        "tag": "PFE 6 MOIS · GROUPE OCP",
        "tag_offset": (-140, -400),
        "tag_t": 17.0,
        "drop_t": 15.8,
        "type_start": 16.5,
        "underline_line": 1,
        "underline_t": 19.3,
    },
    "ex04": {
        "ex_num": "EX. 04",
        "type": "chart_photo",
        "pos": (4200, 2220),
        "size": (1040, 620),
        "rot": -2.2,
        "title": "DÉPLOIEMENT ONBOARDING · OCP",
        "metric": "200+",
        "metric_sub": "STAGIAIRES & COLLABORATEURS",
        "pin_offset": (-450, -260),
        "tag": "200+ UTILISATEURS · EN PRODUCTION",
        "tag_offset": (-40, 375),
        "tag_t": 22.8,
        "drop_t": 21.3,
        "chart_t": 22.0,
    },
    "ex05": {
        "ex_num": "EX. 05",
        "type": "memo",
        "pos": (2880, 2360),
        "size": (1020, 560),
        "rot": 0.9,
        "header": "DOSSIER CANDIDAT // INGÉNIEUR D'ÉTAT IT",
        "sub": "AKRAM BENLYAZIDI HASSANI · EMSI RABAT",
        "lines": [
            "> OPÉRATIONNEL DÈS LE JOUR 1",
            "> CHERCHE : ÉQUIPE EXIGEANTE",
            "> POSTE : INGÉNIEUR ÉTUDES & DÉV.",
        ],
        "pin_offset": (0, -245),
        "drop_t": 24.4,
        "type_start": 24.6,
        "underline_line": 0,
        "underline_t": 25.6,
    },
}

# Red strings connecting world points: (start_xy, end_xy, start_t, dur_s, dashed)
STRINGS = [
    # Map route Rabat -> OCP
    ((2620, 1520), (3140, 1650), 16.1, 0.7, True),
    # EX01 pin -> EX02 pin
    ((1460 + 460, 1080 - 295), (1540 + 430, 2180 - 235), 9.3, 0.8, False),
    # EX01 pin -> Rabat map pin
    ((1460 + 460, 1080 - 295), (2620, 1520), 16.0, 0.6, False),
    # OCP map pin -> EX03 pin
    ((3140, 1650), (4160 - 480, 1120 - 290), 16.5, 0.6, False),
    # EX03 pin -> EX04 pin
    ((4160 - 480, 1120 - 290), (4200 - 450, 2220 - 260), 21.3, 0.7, False),
    # EX04 pin -> EX05 pin
    ((4200 - 450, 2220 - 260), (2880, 2360 - 245), 24.5, 0.7, False),
    # EX02 pin -> EX05 pin
    ((1540 + 430, 2180 - 235), (2880, 2360 - 245), 24.8, 0.7, False),
]

# ---------------------------------------------------------------------------
# PRE-RENDER STATIC BOARD (teal mottled felt + faded schematic tech map)
# ---------------------------------------------------------------------------
def build_static_board():
    print("Building 5760x3240 mottled teal evidence board & schematic map...")
    rng = np.random.default_rng(42)

    # Low-res cloudy mottle upscaled smoothly for organic felt look
    small_w, small_h = 360, 203
    noise1 = rng.normal(0.0, 1.0, (small_h, small_w)).astype(np.float32)
    noise_img = Image.fromarray(np.clip((noise1 * 0.25 + 0.5) * 255, 0, 255).astype(np.uint8))
    noise_img = noise_img.filter(ImageFilter.GaussianBlur(radius=9)).resize((BOARD_W, BOARD_H), Image.BICUBIC)
    mottle = np.asarray(noise_img, dtype=np.float32) / 255.0

    # Secondary medium grain mottle
    med_w, med_h = 720, 405
    noise2 = rng.normal(0.0, 1.0, (med_h, med_w)).astype(np.float32)
    noise2_img = Image.fromarray(np.clip((noise2 * 0.25 + 0.5) * 255, 0, 255).astype(np.uint8))
    noise2_img = noise2_img.filter(ImageFilter.GaussianBlur(radius=4)).resize((BOARD_W, BOARD_H), Image.BICUBIC)
    mottle2 = np.asarray(noise2_img, dtype=np.float32) / 255.0

    m = 0.65 * mottle + 0.35 * mottle2
    # Map m in [0,1] between C_BOARD_DARK, C_BOARD, C_BOARD_LIGHT
    board = np.zeros((BOARD_H, BOARD_W, 3), dtype=np.float32)
    for c in range(3):
        board[:, :, c] = C_BOARD_DARK[c] + m * (C_BOARD_LIGHT[c] - C_BOARD_DARK[c])

    # Subtle paper/felt micro-texture
    micro = rng.normal(0.0, 3.5, (BOARD_H, BOARD_W, 1)).astype(np.float32)
    board = np.clip(board + micro, 0, 255).astype(np.uint8)
    img = Image.fromarray(board, mode="RGB").convert("RGBA")

    # Map overlay layer (centred rectangle with soft edges, faded topographic roads & contours)
    map_layer = Image.new("RGBA", (BOARD_W, BOARD_H), (0, 0, 0, 0))
    md = ImageDraw.Draw(map_layer)

    # Subtle faded map paper patch in the center of the board (like refs/13)
    mx0, my0, mx1, my1 = 1520, 480, 4240, 2520
    md.rectangle([mx0, my0, mx1, my1], fill=(42, 72, 69, 95))

    # Topographic grid lines
    for gx in range(mx0, mx1, 180):
        md.line([(gx, my0), (gx, my1)], fill=(*C_MAP_LINE, 38), width=2)
    for gy in range(my0, my1, 180):
        md.line([(mx0, gy), (mx1, gy)], fill=(*C_MAP_LINE, 38), width=2)

    # Stylized Atlantic coastline & highway corridors (Morocco Rabat-Casa-Safi-OCP)
    coast = [
        (2580, 500), (2510, 820), (2490, 1180), (2550, 1460),
        (2440, 1680), (2330, 1860), (2180, 2060), (2060, 2320), (1990, 2500)
    ]
    md.line(coast, fill=(*C_MAP_LINE, 125), width=5)

    # Contour / road arteries
    roads = [
        [(2620, 1520), (2880, 1440), (3240, 1380), (3680, 1280), (4100, 1180)],
        [(2620, 1520), (2420, 1790), (2220, 2120), (2120, 2450)],
        [(2420, 1790), (2790, 1860), (3140, 1650), (3550, 1720), (3980, 1920)],
        [(3140, 1650), (3080, 2050), (2940, 2380)],
        [(2620, 1520), (2690, 1120), (2820, 740)],
        [(1800, 1350), (2240, 1470), (2620, 1520)],
    ]
    for r in roads:
        md.line(r, fill=(*C_MAP_LINE, 105), width=3)

    # Topographic ellipses (elevation rings)
    for cx, cy, rx, ry in [(3380, 1320, 280, 140), (3380, 1320, 180, 90), (3520, 1950, 320, 160), (2950, 1050, 240, 110)]:
        md.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], outline=(*C_MAP_LINE, 60), width=2)

    # Map place labels (condensed grotesque ALL CAPS, 45% opacity)
    f_map_lg = get_font(FONT_COND_BOLD, 44)
    f_map_sm = get_font(FONT_COND_BOLD, 30)
    map_texts = [
        (2645, 1465, "RABAT", f_map_lg),
        (2445, 1740, "CASABLANCA", f_map_lg),
        (3165, 1595, "GROUPE OCP", f_map_lg),
        (2245, 2080, "SAFI", f_map_sm),
        (2760, 1290, "TECHNOPOLIS", f_map_sm),
        (3440, 1780, "CORRIDOR IT · MAROC", f_map_sm),
        (1780, 1020, "OCÉAN ATLANTIQUE", f_map_sm),
    ]
    for tx, ty, txt, fnt in map_texts:
        md.text((tx, ty), txt, font=fnt, fill=(*C_MAP_LABEL, 118))

    # Soften map boundary slightly
    img = Image.alpha_composite(img, map_layer)
    return img.convert("RGB")

# ---------------------------------------------------------------------------
# ASSET RENDERERS (Memos, Chart Card, Stamp, Wobble Circle, Underline, Pins)
# ---------------------------------------------------------------------------
_PAPER_CACHE = {}
def draw_paper_base(w, h, lined=True, ex_num="EX. 01"):
    """Off-white lined memo paper with subtle fibre darkening at edges (cached)."""
    key = (w, h, lined, ex_num)
    if key in _PAPER_CACHE:
        return _PAPER_CACHE[key].copy()
    rng = np.random.default_rng(abs(hash(ex_num)) % (2**31))
    arr = np.zeros((h, w, 3), dtype=np.float32)
    for c in range(3):
        arr[:, :, c] = C_PAPER[c]

    # Subtle edge darkening (aged paper)
    yy, xx = np.mgrid[0:h, 0:w]
    nx = (xx / w - 0.5) * 2.0
    ny = (yy / h - 0.5) * 2.0
    edge = np.clip((nx**2 + ny**2) * 0.5, 0.0, 1.0) ** 1.6
    for c in range(3):
        arr[:, :, c] = arr[:, :, c] * (1.0 - 0.12 * edge) + C_PAPER_SHAD[c] * (0.12 * edge)

    # Subtle paper fibre noise
    arr += rng.normal(0.0, 2.2, (h, w, 1))
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB").convert("RGBA")
    d = ImageDraw.Draw(img)

    if lined:
        for y in range(62, h - 24, 42):
            d.line([(20, y), (w - 20, y)], fill=(*C_PAPER_LINE, 185), width=2)

    # Exhibit number in bottom-right faint mono (House Touch #2)
    f_ex = get_font(FONT_MONO_BOLD, 22)
    d.text((w - 118, h - 38), ex_num, font=f_ex, fill=(*C_INK, 95))
    _PAPER_CACHE[key] = img
    return img.copy()

_STAMP_CACHE = {}
def get_stamp_base(text):
    if text in _STAMP_CACHE:
        return _STAMP_CACHE[text]
    st_w, st_h = 560, 128
    stamp = Image.new("RGBA", (st_w, st_h), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stamp)
    sd.rectangle([6, 6, st_w - 6, st_h - 6], outline=(*C_RED, 220), width=6)
    sd.rectangle([16, 16, st_w - 16, st_h - 16], outline=(*C_RED, 220), width=2)
    f_st = get_font(FONT_SERIF_BOLD, 50)
    tb = sd.textbbox((0, 0), text, font=f_st)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    sd.text(((st_w - tw) / 2, (st_h - th) / 2 - 4), text, font=f_st, fill=(*C_RED, 220))
    s_arr = np.asarray(stamp).copy()
    rng_st = np.random.default_rng(777)
    holes = rng_st.random((st_h, st_w)) < 0.14
    s_arr[holes, 3] = (s_arr[holes, 3] * 0.35).astype(np.uint8)
    stamp = Image.fromarray(s_arr, mode="RGBA").rotate(11.5, expand=True, resample=Image.BICUBIC)
    _STAMP_CACHE[text] = stamp
    return stamp

def render_memo_card(ex, t):
    """Render memo card with typed text, wobble circle, underline, strike, and stamp."""
    w, h = ex["size"]
    img = draw_paper_base(w, h, lined=True, ex_num=ex["ex_num"])
    d = ImageDraw.Draw(img)

    f_hdr = get_font(FONT_MONO_BOLD, 34)
    f_sub = get_font(FONT_MONO_BOLD, 25)
    f_body = get_font(FONT_MONO_BOLD, 30)

    # Header & subline always visible once card drops
    d.text((54, 48), ex["header"], font=f_hdr, fill=(*C_INK, 245))
    d.text((54, 96), ex["sub"], font=f_sub, fill=(*C_INK, 200))

    # Body lines type-on progressively at 28 chars/sec
    elapsed = max(0.0, t - ex["type_start"])
    chars_budget = int(elapsed * 32)
    line_y_positions = []
    y = 178
    for idx, line in enumerate(ex["lines"]):
        line_y_positions.append(y)
        if chars_budget > 0:
            shown = line[:chars_budget]
            chars_budget -= len(line) + 3
            d.text((54, y), shown, font=f_body, fill=(*C_INK, 240))
        y += 88

    # Red wobble circle (hand-drawn marker, overshoots 370 deg)
    if "circle_line" in ex and t >= ex["circle_t"]:
        prog = clamp01((t - ex["circle_t"]) / 0.45)
        ly = line_y_positions[ex["circle_line"]]
        line_txt = ex["lines"][ex["circle_line"]]
        bbox = d.textbbox((54, ly), line_txt, font=f_body)
        # Circle the key right half ("3 ANS MINIMUM")
        cx = (bbox[0] + bbox[2]) * 0.5 + 175
        cy = (bbox[1] + bbox[3]) * 0.5 + 2
        rx = 195
        ry = 34
        pts = []
        steps = int(60 * prog)
        for s in range(steps + 1):
            ang = (s / 60.0) * math.radians(375)
            wob = 1.0 + 0.045 * math.sin(ang * 3.7 + 1.2) + 0.025 * math.cos(ang * 5.3)
            px = cx + math.cos(ang) * rx * wob
            py = cy + math.sin(ang) * ry * wob
            pts.append((px, py))
        if len(pts) >= 2:
            d.line(pts, fill=(*C_RED, 232), width=6, joint="curve")

    # Red hand-drawn underline
    if "underline_line" in ex and t >= ex["underline_t"]:
        prog = ease_out_cubic((t - ex["underline_t"]) / 0.28)
        ly = line_y_positions[ex["underline_line"]]
        line_txt = ex["lines"][ex["underline_line"]]
        bbox = d.textbbox((54, ly), line_txt, font=f_body)
        x0, x1 = bbox[0] + 24, bbox[2] + 8
        cur_x1 = lerp(x0, x1, prog)
        pts = []
        for s in range(24):
            u = s / 23.0
            px = lerp(x0, cur_x1, u)
            py = bbox[3] + 8 + math.sin(u * 9.0) * 2.2
            pts.append((px, py))
        if len(pts) >= 2:
            d.line(pts, fill=(*C_RED, 235), width=6, joint="curve")

    # Red strike-through
    if "strike_line" in ex and t >= ex["strike_t"]:
        prog = ease_out_cubic((t - ex["strike_t"]) / 0.24)
        ly = line_y_positions[ex["strike_line"]]
        line_txt = ex["lines"][ex["strike_line"]]
        bbox = d.textbbox((54, ly), line_txt, font=f_body)
        x0, x1 = bbox[0] + 10, bbox[2] + 12
        cur_x1 = lerp(x0, x1, prog)
        ymid = (bbox[1] + bbox[3]) * 0.5
        d.line([(x0, ymid + 2), (cur_x1, ymid - 2)], fill=(*C_RED, 240), width=7)

    # Distressed red rubber stamp slam
    if "stamp_text" in ex and t >= ex["stamp_t"]:
        dt = t - ex["stamp_t"]
        if dt < 0.13:
            sc = lerp(1.58, 0.96, ease_out_cubic(dt / 0.13))
            alpha = int(220 * clamp01(dt / 0.08))
        elif dt < 0.23:
            sc = lerp(0.96, 1.0, (dt - 0.13) / 0.10)
            alpha = 220
        else:
            sc = 1.0
            alpha = 220

        stamp = get_stamp_base(ex["stamp_text"])
        if sc != 1.0:
            stamp = stamp.resize((int(stamp.width * sc), int(stamp.height * sc)), Image.BILINEAR)
        if alpha < 218:
            stamp = stamp.copy()
            a_ch = stamp.split()[3].point(lambda v: int(v * (alpha / 220.0)))
            stamp.putalpha(a_ch)
        px = int(w * 0.67 - stamp.width / 2)
        py = int(h * 0.80 - stamp.height / 2)
        img.paste(stamp, (px, py), stamp)

    return img

def render_chart_photo_card(ex, t):
    """Archival monochrome data photo card (like refs/17) with cream border + white animated line chart."""
    w, h = ex["size"]
    border = int(w * 0.035)
    img = draw_paper_base(w, h, lined=False, ex_num=ex["ex_num"])
    d = ImageDraw.Draw(img)

    # Dark monochrome archival photo inset
    ix0, iy0, ix1, iy1 = border, border, w - border, h - border
    d.rectangle([ix0, iy0, ix1, iy1], fill=(18, 22, 21, 255))

    # Subtle architectural/dashboard schematic grid inside photo
    for gx in range(ix0 + 40, ix1 - 20, 68):
        d.line([(gx, iy0 + 30), (gx, iy1 - 30)], fill=(52, 62, 60, 90), width=1)
    for gy in range(iy0 + 40, iy1 - 20, 68):
        d.line([(ix0 + 30, gy), (ix1 - 30, gy)], fill=(52, 62, 60, 90), width=1)

    # Faint schematic UI wireframe panels in background
    d.rectangle([ix0 + 48, iy0 + 42, ix0 + 360, iy0 + 165], outline=(95, 108, 104, 110), width=2)
    d.text((ix0 + 66, iy0 + 58), ex["title"], font=get_font(FONT_MONO_BOLD, 20), fill=(180, 185, 178, 180))
    d.text((ix0 + 66, iy0 + 96), "SPRING BOOT · ANGULAR · DOCKER", font=get_font(FONT_MONO_BOLD, 17), fill=(130, 145, 140, 160))
    d.text((ix0 + 66, iy0 + 126), "STATUS : PRODUCTION ACTIVE", font=get_font(FONT_MONO_BOLD, 17), fill=(*C_TITLE_WHITE, 190))

    # Animated white hand-drawn growth line chart (refs/17 style)
    prog = ease_out_cubic((t - ex["chart_t"]) / 1.4) if t >= ex["chart_t"] else 0.0
    chart_pts = [
        (ix0 + 70,  iy1 - 85),
        (ix0 + 190, iy1 - 110),
        (ix0 + 310, iy1 - 145),
        (ix0 + 430, iy1 - 205),
        (ix0 + 560, iy1 - 265),
        (ix0 + 700, iy1 - 345),
        (ix1 - 95,  iy0 + 115),
    ]
    if prog > 0.01:
        total_segs = len(chart_pts) - 1
        f_idx = prog * total_segs
        full_segs = int(f_idx)
        rem = f_idx - full_segs
        drawn = chart_pts[:full_segs + 1]
        if full_segs < total_segs:
            p0, p1 = chart_pts[full_segs], chart_pts[full_segs + 1]
            drawn.append((lerp(p0[0], p1[0], rem), lerp(p0[1], p1[1], rem)))
        if len(drawn) >= 2:
            d.line(drawn, fill=(*C_TITLE_WHITE, 245), width=5, joint="curve")
        # Glowing endpoint dot
        ex_pt = drawn[-1]
        d.ellipse([ex_pt[0] - 8, ex_pt[1] - 8, ex_pt[0] + 8, ex_pt[1] + 8], fill=(*C_RED, 255))

    # Big counter on right
    count_val = int(round(200 * prog))
    f_big = get_font(FONT_SERIF_BOLD, 108)
    f_sub = get_font(FONT_MONO_BOLD, 22)
    if prog > 0.05:
        lbl = f"{count_val}+" if prog >= 0.95 else f"{count_val}"
        d.text((ix1 - 340, iy1 - 210), lbl, font=f_big, fill=(*C_TITLE_WHITE, 245))
        d.text((ix1 - 385, iy1 - 88), ex["metric_sub"], font=f_sub, fill=(*C_TAG_TEXT, 210))

    return img

def draw_name_tag(layer_draw, cx, cy, text, t, start_t, anchor_xy=None):
    """Black mono box with blinking underscore cursor + thin red leader line."""
    if t < start_t:
        return
    elapsed = t - start_t
    chars = min(len(text), int(elapsed * 26))
    shown = text[:chars]
    # Blinking cursor while typing + 0.5s after
    done_t = len(text) / 26.0
    show_cursor = (elapsed < done_t + 0.55) and (int(elapsed * 8) % 2 == 0)
    disp = shown + ("_" if show_cursor else "")

    f_tag = get_font(FONT_MONO_BOLD, 30)
    tb = layer_draw.textbbox((0, 0), text + "_", font=f_tag)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    pad_x, pad_y = 20, 12
    x0 = int(cx - (tw + pad_x * 2) / 2)
    y0 = int(cy - (th + pad_y * 2) / 2)
    x1 = x0 + tw + pad_x * 2
    y1 = y0 + th + pad_y * 2

    if anchor_xy is not None:
        layer_draw.line([anchor_xy, (cx, cy)], fill=(*C_RED, 220), width=3)
        ax, ay = anchor_xy
        layer_draw.ellipse([ax - 7, ay - 7, ax + 7, ay + 7], fill=(*C_RED, 255), outline=(*C_RED_DARK, 255), width=2)

    layer_draw.rectangle([x0, y0, x1, y1], fill=(*C_TAG_BG, 232))
    layer_draw.text((x0 + pad_x, y0 + pad_y - 2), disp, font=f_tag, fill=(*C_TAG_TEXT, 255))

def draw_pin(draw, x, y, scale=1.0):
    r = int(10 * scale)
    draw.ellipse([x - r + 2, y - r + 4, x + r + 2, y + r + 4], fill=(0, 0, 0, 140))
    draw.ellipse([x - r, y - r, x + r, y + r], fill=(*C_RED, 255), outline=(*C_RED_DARK, 255), width=2)
    draw.ellipse([x - r // 2, y - r // 2, x - r // 5, y - r // 5], fill=(255, 190, 190, 200))

def draw_sagging_string(draw, p0, p1, prog, dashed=False):
    if prog <= 0.0:
        return
    x0, y0 = p0
    x1, y1 = p1
    dist = math.hypot(x1 - x0, y1 - y0)
    sag = dist * 0.018
    mx, my = (x0 + x1) * 0.5, (y0 + y1) * 0.5 + sag

    steps = max(16, int(dist / 22))
    max_s = max(1, int(steps * clamp01(prog)))
    pts = []
    for i in range(max_s + 1):
        u = i / steps
        inv = 1.0 - u
        px = inv * inv * x0 + 2 * inv * u * mx + u * u * x1
        py = inv * inv * y0 + 2 * inv * u * my + u * u * y1
        pts.append((px, py))

    if len(pts) < 2:
        return

    if dashed:
        for i in range(0, len(pts) - 1, 2):
            draw.line([pts[i], pts[i + 1]], fill=(*C_RED, 225), width=5)
    else:
        # Shadow
        sh_pts = [(p[0] + 3, p[1] + 7) for p in pts]
        draw.line(sh_pts, fill=(0, 0, 0, 95), width=5, joint="curve")
        draw.line(pts, fill=(*C_RED, 220), width=4, joint="curve")

# ---------------------------------------------------------------------------
# CAMERA CHOREOGRAPHY (sealed moves, continuous subtle push-in, whip-pans)
# Returns (cx, cy, zoom, rot_deg, is_whip, whip_dx, whip_dy)
# ---------------------------------------------------------------------------
def get_camera(t):
    # Keyframed segments: (t0, t1, cam0, cam1, ease_fn, is_whip)
    # cam = (cx, cy, zoom, rot_deg)
    # Full board view: cx=2880, cy=1620, zoom=1.0 (shows 5760x3240 scaled to 1920x1080 -> world_w=5760/zoom)
    # At zoom=3.0, viewport is 1920x1080 world pixels (1:1 crisp!).
    # Memo width is ~1060px -> at zoom=3.3, viewport width = 5760/3.3 = 1745px -> memo fills ~61% of frame width!
    segs = [
        # 0.0–3.2: YEAR_CARD over center map, gentle push-in
        (0.0,  3.2,  (2880, 1620, 1.85,  0.0),  (2880, 1600, 2.02,  0.3),  ease_in_out_sine,  False),
        # 3.2–3.8: Whip-pan to EX. 01 (Offre Junior 3 ans)
        (3.2,  3.8,  (2880, 1600, 2.02,  0.3),  (1460, 1080, 3.35, -1.2),  ease_in_out_cubic, True),
        # 3.8–9.2: Slow push-in on EX. 01 (circle, underline, stamp!)
        (3.8,  9.2,  (1460, 1080, 3.35, -1.2),  (1485, 1100, 3.62, -0.6),  ease_in_out_sine,  False),
        # 9.2–10.1: Glide down string to EX. 02 (Piège CV Buzzwords)
        (9.2,  10.1, (1485, 1100, 3.62, -0.6),  (1540, 2180, 3.45,  1.2),  ease_in_out_cubic, False),
        # 10.1–13.5: Slow push-in on EX. 02 (strike-through)
        (10.1, 13.5, (1540, 2180, 3.45,  1.2),  (1560, 2165, 3.68,  0.7),  ease_in_out_sine,  False),
        # 13.5–16.0: STAT_CARD overlay (board camera moves to map behind it)
        (13.5, 16.0, (2620, 1520, 2.60,  0.0),  (3140, 1650, 2.75,  0.2),  ease_in_out_sine,  False),
        # 16.0–16.6: Whip-pan from map across to EX. 03 (OCP PFE)
        (16.0, 16.6, (3140, 1650, 2.75,  0.2),  (4120, 1090, 3.25,  1.0),  ease_in_out_cubic, True),
        # 16.6–21.2: Slow push-in on EX. 03 (OCP PFE + tag + underline)
        (16.6, 21.2, (4120, 1090, 3.25,  1.0),  (4155, 1110, 3.52,  0.5),  ease_in_out_sine,  False),
        # 21.2–22.0: Glide down string to EX. 04 (200+ users chart)
        (21.2, 22.0, (4155, 1110, 3.52,  0.5),  (4200, 2245, 3.30, -1.0),  ease_in_out_cubic, False),
        # 22.0–24.8: Slow push-in on EX. 04
        (22.0, 24.8, (4200, 2245, 3.30, -1.0),  (4180, 2230, 3.52, -0.5),  ease_in_out_sine,  False),
        # 24.8–27.8: NETWORK_REVEAL pull-out to full board (decelerating!)
        (24.8, 27.8, (4180, 2230, 3.52, -0.5),  (2880, 1680, 1.18,  0.0),  ease_out_cubic,    False),
        # 27.8–32.0: Gentle settle during THESIS + TITLE_GLITCH
        (27.8, 32.0, (2880, 1680, 1.18,  0.0),  (2880, 1680, 1.12,  0.0),  ease_in_out_sine,  False),
    ]
    for t0, t1, c0, c1, efn, is_whip in segs:
        if t0 <= t <= t1:
            u = efn((t - t0) / max(1e-6, (t1 - t0)))
            cx = lerp(c0[0], c1[0], u)
            cy = lerp(c0[1], c1[1], u)
            zm = lerp(c0[2], c1[2], u)
            rt = lerp(c0[3], c1[3], u)
            dx = (c1[0] - c0[0]) if is_whip else 0.0
            dy = (c1[1] - c0[1]) if is_whip else 0.0
            # Stamp camera shake on EX.01 stamp slam (t=7.80..7.93)
            if 7.80 <= t <= 7.93:
                shake = (1.0 - (t - 7.80) / 0.13) * 18.0
                cx += math.sin(t * 210.0) * shake
                cy += math.cos(t * 260.0) * shake
            return cx, cy, zm, rt, is_whip, dx, dy
    return 2880, 1680, 1.12, 0.0, False, 0.0, 0.0

# ---------------------------------------------------------------------------
# COMPOSITE FULL BOARD AT TIME t (fast region-aware or cached)
# ---------------------------------------------------------------------------
_SHADOW_CACHE = {}
def get_card_shadow(size, rot):
    key = (size, rot)
    if key not in _SHADOW_CACHE:
        w, h = size
        base = Image.new("RGBA", (w + 36, h + 36), (0, 0, 0, 0))
        d = ImageDraw.Draw(base)
        d.rectangle([18, 18, w + 18, h + 18], fill=(0, 0, 0, 125))
        base = base.rotate(-rot, expand=True, resample=Image.BILINEAR)
        base = base.filter(ImageFilter.GaussianBlur(radius=10))
        _SHADOW_CACHE[key] = base
    return _SHADOW_CACHE[key]

def composite_board_frame(static_board, t, cx, cy, zoom, rot_deg):
    """Fast region-cropped compositing with direct paste & cached shadows."""
    view_w = BOARD_W / zoom
    view_h = BOARD_H / zoom
    pad = 1.12 if abs(rot_deg) > 0.02 else 1.02
    crop_w = min(BOARD_W, int(view_w * pad))
    crop_h = min(BOARD_H, int(view_h * pad))
    x0 = int(max(0, min(BOARD_W - crop_w, cx - crop_w / 2)))
    y0 = int(max(0, min(BOARD_H - crop_h, cy - crop_h / 2)))
    x1 = x0 + crop_w
    y1 = y0 + crop_h

    canvas = static_board.crop((x0, y0, x1, y1))
    od = ImageDraw.Draw(canvas, "RGBA")

    # 1. Red strings (behind cards/pins)
    for p0, p1, st_t, dur, dashed in STRINGS:
        if t >= st_t:
            prog = ease_in_out_sine((t - st_t) / dur)
            lp0 = (p0[0] - x0, p0[1] - y0)
            lp1 = (p1[0] - x0, p1[1] - y0)
            draw_sagging_string(od, lp0, lp1, prog, dashed=dashed)

    # 2. Map pins
    if t >= 15.9:
        rx, ry, _ = MAP_POINTS["rabat"]
        draw_pin(od, rx - x0, ry - y0, scale=1.15)
    if t >= 16.4:
        ox, oy, _ = MAP_POINTS["ocp"]
        draw_pin(od, ox - x0, oy - y0, scale=1.15)
    if t >= 27.2:
        p_prog = ease_out_cubic((t - 27.2) / 0.18)
        draw_pin(od, 2880 - x0, 1620 - y0, scale=lerp(1.9, 1.35, p_prog))

    # 3. Exhibits (cards with drop-in animation, rotation, cached drop shadow)
    for ex_id, ex in EXHIBITS.items():
        if t < ex["drop_t"]:
            continue
        ex_x, ex_y = ex["pos"]
        ew, eh = ex["size"]
        if (ex_x + ew < x0) or (ex_x - ew > x1) or (ex_y + eh < y0) or (ex_y - eh > y1):
            continue

        dt = t - ex["drop_t"]
        drop_prog = ease_out_cubic(dt / 0.33)
        scale = lerp(1.12, 1.0, drop_prog)
        dy_drop = lerp(-36.0, 0.0, drop_prog)
        alpha_mult = clamp01(dt / 0.16)

        if ex["type"] == "memo":
            card = render_memo_card(ex, t)
        else:
            card = render_chart_photo_card(ex, t)

        if scale != 1.0:
            card = card.resize((int(ew * scale), int(eh * scale)), Image.BILINEAR)
        card_rot = card.rotate(-ex["rot"], expand=True, resample=Image.BILINEAR)

        if alpha_mult < 0.99:
            a_ch = card_rot.split()[3].point(lambda v: int(v * alpha_mult))
            card_rot.putalpha(a_ch)

        px = int(ex_x - x0 - card_rot.width / 2)
        py = int(ex_y - y0 - card_rot.height / 2 + dy_drop)

        # Cached drop shadow
        sh_off = int(lerp(24, 12, drop_prog))
        shadow = get_card_shadow(ex["size"], ex["rot"])
        sx = int(ex_x - x0 - shadow.width / 2 + sh_off)
        sy = int(ex_y - y0 - shadow.height / 2 + dy_drop + sh_off + 4)
        canvas.paste(shadow, (sx, sy), shadow)
        canvas.paste(card_rot, (px, py), card_rot)

        # Pin dot on card
        pin_x = ex_x + ex["pin_offset"][0] - x0
        pin_y = ex_y + ex["pin_offset"][1] - y0
        draw_pin(od, pin_x, pin_y, scale=1.0)

    # 4. Name tags (top layer)
    for ex_id, ex in EXHIBITS.items():
        if "tag" in ex and t >= ex["tag_t"]:
            tx = ex["pos"][0] + ex["tag_offset"][0] - x0
            ty = ex["pos"][1] + ex["tag_offset"][1] - y0
            ax = ex["pos"][0] + ex["pin_offset"][0] - x0
            ay = ex["pos"][1] + ex["pin_offset"][1] - y0
            draw_name_tag(od, tx, ty, ex["tag"], t, ex["tag_t"], anchor_xy=(ax, ay))

    if abs(rot_deg) > 0.02:
        canvas = canvas.rotate(rot_deg, resample=Image.BILINEAR, expand=False)

    local_cx = cx - x0
    local_cy = cy - y0
    vx0 = int(local_cx - view_w / 2)
    vy0 = int(local_cy - view_h / 2)
    vx1 = int(local_cx + view_w / 2)
    vy1 = int(local_cy + view_h / 2)
    return canvas.crop((vx0, vy0, vx1, vy1)).resize((W, H), Image.BILINEAR)

# ---------------------------------------------------------------------------
# OVERLAYS: YEAR_CARD, STAT_CARD, THESIS, TITLE_GLITCH
# ---------------------------------------------------------------------------
def draw_year_card(frame, t):
    """Cold open 0.0-3.2s: dimmed board, warm flash, mono top line, rolling serif 2026."""
    arr = np.asarray(frame, dtype=np.float32) * 0.42
    # Warm flash decaying over 12 frames (0.4s)
    if t < 0.45:
        flash = (1.0 - t / 0.45) ** 2 * 65.0
        arr[:, :, 0] += flash * 1.15
        arr[:, :, 1] += flash * 1.05
        arr[:, :, 2] += flash * 0.85
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).convert("RGBA")
    d = ImageDraw.Draw(img)

    # Mono top line
    f_mono = get_font(FONT_MONO_BOLD, 34)
    top_txt = "RECRUTEMENT TECH · JUNIOR"
    tb = d.textbbox((0, 0), top_txt, font=f_mono)
    d.text(((W - (tb[2] - tb[0])) / 2, H * 0.34), top_txt, font=f_mono, fill=(*C_TITLE_WHITE, 235))

    # Odometer rolling year (2023 -> 2026 over first 0.7s)
    roll_p = ease_out_cubic(t / 0.75)
    last_digit = int(lerp(3, 6.01, roll_p))
    year_str = f"202{min(6, last_digit)}"
    f_year = get_font(FONT_SERIF_BOLD, 168)
    yb = d.textbbox((0, 0), year_str, font=f_year)
    yw, yh = yb[2] - yb[0], yb[3] - yb[1]
    yx = (W - yw) / 2
    yy = H * 0.42

    # Thin horizontal rules extending left and right through middle (refs/01)
    rule_y = yy + yh * 0.58
    rule_ext = int(260 * ease_out_cubic(t / 0.6))
    d.line([(yx - rule_ext - 28, rule_y), (yx - 28, rule_y)], fill=(*C_TITLE_WHITE, 165), width=2)
    d.line([(yx + yw + 28, rule_y), (yx + yw + 28 + rule_ext, rule_y)], fill=(*C_TITLE_WHITE, 165), width=2)

    d.text((yx, yy), year_str, font=f_year, fill=(*C_TITLE_WHITE, 250))

    # Subtle bottom hook line (keeps frame 0 self-explanatory on LinkedIn!)
    f_sub = get_font(FONT_MONO_BOLD, 24)
    sub_txt = "DOSSIER #01 — LE MYTHE DES 3 ANS D'EXPÉRIENCE"
    sb = d.textbbox((0, 0), sub_txt, font=f_sub)
    sub_alpha = int(210 * ease_out_cubic(max(0.0, (t - 0.5) / 0.6)))
    if sub_alpha > 5:
        d.text(((W - (sb[2] - sb[0])) / 2, H * 0.66), sub_txt, font=f_sub, fill=(*C_TAG_TEXT, sub_alpha))

    # Smooth crossfade out in last 0.35s
    if t > 2.85:
        fade = clamp01((t - 2.85) / 0.35)
        return Image.blend(img.convert("RGB"), frame, fade)
    return img.convert("RGB")

def draw_stat_card(t):
    """Double-bordered dark intertitle (13.5-16.0s) matching refs/06 & refs/23."""
    img = Image.new("RGB", (W, H), C_INTER_BG)
    d = ImageDraw.Draw(img)

    # Double thin cream border + 4 red corner dots
    m1, m2 = 135, 149
    d.rectangle([m1, m1, W - m1, H - m1], outline=C_PAPER_SHAD, width=2)
    d.rectangle([m2, m2, W - m2, H - m2], outline=(140, 134, 120), width=1)
    for rx, ry in [(m2 + 12, m2 + 12), (W - m2 - 12, m2 + 12), (m2 + 12, H - m2 - 12), (W - m2 - 12, H - m2 - 12)]:
        d.ellipse([rx - 10, ry - 10, rx + 10, ry + 10], fill=C_RED)

    dt = t - 13.5
    f_big = get_font(FONT_SERIF_BOLD, 112)
    f_mono = get_font(FONT_MONO_BOLD, 30)
    f_body = get_font(FONT_SERIF_BOLD, 56)

    # Headline
    h_txt = "6 Mois de PFE."
    hb = d.textbbox((0, 0), h_txt, font=f_big)
    d.text(((W - (hb[2] - hb[0])) / 2, H * 0.29), h_txt, font=f_big, fill=C_PAPER)

    # Short red rule
    rw = int(340 * ease_out_cubic(dt / 0.45))
    d.line([(W / 2 - rw / 2, H * 0.46), (W / 2 + rw / 2, H * 0.46)], fill=C_RED, width=5)

    # Mono subline
    m_txt = "VS 3 ANS D'EXPÉRIENCE SUR LE PAPIER"
    mb = d.textbbox((0, 0), m_txt, font=f_mono)
    d.text(((W - (mb[2] - mb[0])) / 2, H * 0.51), m_txt, font=f_mono, fill=C_TAG_TEXT)

    # Body serif
    b_txt = "Ce qu'on apprend vraiment chez un grand groupe."
    bb = d.textbbox((0, 0), b_txt, font=f_body)
    d.text(((W - (bb[2] - bb[0])) / 2, H * 0.60), b_txt, font=f_body, fill=C_PAPER)

    # Vertical film scratch line drifting (refs/06)
    sx = int(W * (0.22 + 0.55 * hash01(int(t * 15))))
    d.line([(sx, 0), (sx + 2, H)], fill=(85, 80, 72), width=1)
    return img

def draw_thesis(frame, t):
    """27.8-29.8s: Dimmed board (30%), struck-through mono line, serif conclusion + red full stop."""
    arr = np.asarray(frame, dtype=np.float32) * 0.30
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).convert("RGBA")
    d = ImageDraw.Draw(img)
    dt = t - 27.8

    # Debunked mono line
    f_mono = get_font(FONT_MONO_BOLD, 42)
    old_txt = "3 ANS D'EXPÉRIENCE SUR LE PAPIER."
    ob = d.textbbox((0, 0), old_txt, font=f_mono)
    ox = (W - (ob[2] - ob[0])) / 2
    oy = H * 0.37
    d.text((ox, oy), old_txt, font=f_mono, fill=(*C_TITLE_WHITE, 235))

    # Red strike-through over 0.25s
    st_p = ease_out_cubic((dt - 0.15) / 0.28)
    if st_p > 0.0:
        sx0 = ox - 18
        sx1 = lerp(sx0, ox + (ob[2] - ob[0]) + 18, st_p)
        sy = oy + (ob[3] - ob[1]) * 0.52
        d.line([(sx0, sy), (sx1, sy)], fill=(*C_RED, 245), width=8)

    # Big serif conclusion wiping in + red full stop
    f_big = get_font(FONT_SERIF_BOLD, 108)
    new_txt = "CE QUI COMPTE : L'IMPACT"
    nb = d.textbbox((0, 0), new_txt + ".", font=f_big)
    nx = (W - (nb[2] - nb[0])) / 2
    ny = H * 0.48

    words = new_txt.split(" ")
    shown_n = int(clamp01((dt - 0.45) / 0.75) * len(words)) + 1
    shown_str = " ".join(words[:min(len(words), shown_n)])
    if dt >= 0.42:
        d.text((nx, ny), shown_str, font=f_big, fill=(*C_TITLE_WHITE, 250))

    # Red full stop as the final beat
    if dt >= 1.25:
        wb = d.textbbox((nx, ny), new_txt, font=f_big)
        d.text((wb[2] + 4, ny), ".", font=f_big, fill=(*C_RED, 255))

    return img.convert("RGB")

def draw_title_glitch(frame, t):
    """29.8-32.0s: 5-frame digital glitch resolving to red serif CTA title + fade to black."""
    dt = t - 29.8
    arr = np.asarray(frame, dtype=np.float32) * 0.20
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).convert("RGBA")
    d = ImageDraw.Draw(img)

    f_title = get_font(FONT_SERIF_BOLD, 88)
    f_sub = get_font(FONT_MONO_BOLD, 30)
    f_cred = get_font(FONT_MONO_BOLD, 22)

    title_txt = "VOTRE AVIS, RH & TECH LEADS ?"
    sub_txt = "QU'EST-CE QUI FAIT LA DIFFÉRENCE SUR UN CV JUNIOR ?"
    cred_txt = "AKRAM BENLYAZIDI HASSANI  ·  INGÉNIEUR IT  ·  RABAT"

    tb = d.textbbox((0, 0), title_txt, font=f_title)
    d.text(((W - (tb[2] - tb[0])) / 2, H * 0.39), title_txt, font=f_title, fill=(*C_RED, 255))

    sb = d.textbbox((0, 0), sub_txt, font=f_sub)
    d.text(((W - (sb[2] - sb[0])) / 2, H * 0.53), sub_txt, font=f_sub, fill=(*C_TITLE_WHITE, 240))

    cb = d.textbbox((0, 0), cred_txt, font=f_cred)
    d.text(((W - (cb[2] - cb[0])) / 2, H * 0.63), cred_txt, font=f_cred, fill=(*C_MAP_LABEL, 210))

    out_arr = np.asarray(img.convert("RGB"), dtype=np.float32)

    # 5-frame digital glitch burst (dt < 0.18s)
    if dt < 0.18:
        rng = np.random.default_rng(int(t * 1000))
        shift = int(14 * (1.0 - dt / 0.18))
        if shift > 0:
            r = np.roll(out_arr[:, :, 0], shift, axis=1)
            b = np.roll(out_arr[:, :, 2], -shift, axis=1)
            out_arr[:, :, 0] = r
            out_arr[:, :, 2] = b
        for _ in range(8):
            sy = rng.integers(0, H - 40)
            sh = rng.integers(12, 42)
            sx = rng.integers(-45, 45)
            out_arr[sy:sy + sh] = np.roll(out_arr[sy:sy + sh], sx, axis=1)

    # Fade to black in final 0.45s
    if t > DURATION - 0.45:
        fade = 1.0 - clamp01((t - (DURATION - 0.45)) / 0.45)
        out_arr *= fade

    return Image.fromarray(np.clip(out_arr, 0, 255).astype(np.uint8))

# ---------------------------------------------------------------------------
# POST-PROCESSING: Desk Lamp Pool + Shadow Band + Vignette + Film Grain + Flicker
# ---------------------------------------------------------------------------
# Precompute radial vignette, low-res lighting grid, and grain bank for speed
_LY, _LX = np.mgrid[0:H // 4, 0:W // 4].astype(np.float32)
_LNX = (_LX / (W // 4) - 0.5) * 2.0
_LNY = (_LY / (H // 4) - 0.5) * 2.0
_LVIG = 1.0 - 0.54 * np.clip((_LNX**2 + _LNY**2) * 0.58, 0.0, 1.0) ** 1.45
_LDIAG = (_LX / (W // 4)) * 0.7 + (_LY / (H // 4)) * 0.3

_GRAIN_BANK = []
_grng = np.random.default_rng(10000)
for _ in range(12):
    g = _grng.normal(0.0, 5.0, (H // 2, W // 2, 1)).astype(np.float32)
    _GRAIN_BANK.append(np.repeat(np.repeat(g, 2, axis=0), 2, axis=1))

def apply_film_treatment(img, frame_idx, t, is_whip=False, whip_dx=0.0):
    arr = np.asarray(img, dtype=np.float32)

    # Directional motion blur on whip-pans
    if is_whip:
        step = 10 if whip_dx >= 0 else -10
        acc = arr.copy()
        for k in (1, 2):
            acc += np.roll(arr, step * k, axis=1)
            acc += np.roll(arr, -step * k, axis=1)
        arr = acc / 5.0

    # Drifting warm desk lamp pool + shadow band computed at 1/4 res & upscaled (16x faster!)
    lx = 0.5 + 0.14 * math.sin(t * 0.42)
    ly = 0.48 + 0.10 * math.cos(t * 0.35)
    dist2 = ((_LX / (W // 4) - lx) ** 2) * 1.4 + ((_LY / (H // 4) - ly) ** 2)
    lamp = 1.0 + 0.24 * np.exp(-dist2 * 3.8)

    t_sh = min(t, 27.2)
    band_pos = ((t_sh / 8.0) % 1.0) * 2.4 - 0.7
    shadow_band = 1.0 - 0.13 * np.exp(-((_LDIAG - band_pos) ** 2) * 26.0)

    flicker = 1.0 + (hash01(frame_idx * 1.37) - 0.5) * 0.036
    light_sm = (_LVIG * lamp * shadow_band * flicker).astype(np.float32)
    light_full = np.repeat(np.repeat(light_sm, 4, axis=0), 4, axis=1)[:, :, None]
    arr *= light_full

    # Subtle edge chromatic aberration (1px R/B shift)
    arr[:, 1:, 0] = arr[:, :-1, 0] * 0.35 + arr[:, 1:, 0] * 0.65
    arr[:, :-1, 2] = arr[:, 1:, 2] * 0.35 + arr[:, :-1, 2] * 0.65

    # Fine animated film grain from precomputed bank
    arr += _GRAIN_BANK[frame_idx % len(_GRAIN_BANK)]

    return np.clip(arr, 0, 255).astype(np.uint8)

# ---------------------------------------------------------------------------
# PROCEDURAL DOCUMENTARY SOUNDTRACK & FOLEY SFX (48kHz stereo WAV)
# ---------------------------------------------------------------------------
def build_audio(wav_path):
    print("Synthesizing documentary tension drone + foley SFX...")
    sr = 48000
    n = int(DURATION * sr)
    t = np.linspace(0, DURATION, n, endpoint=False, dtype=np.float32)
    rng = np.random.default_rng(2026)

    # 1. Deep documentary drone (D1=36.7Hz + A1=55Hz + subtle D2=73.4Hz pulse)
    pulse = 0.5 + 0.5 * np.sin(2 * np.pi * 1.15 * t)
    drone = (
        0.16 * np.sin(2 * np.pi * 55.0 * t)
        + 0.10 * np.sin(2 * np.pi * 110.0 * t + 0.3) * (0.4 + 0.6 * pulse)
        + 0.05 * np.sin(2 * np.pi * 164.8 * t) * (0.3 + 0.7 * np.sin(2 * np.pi * 0.18 * t))
    )
    # Rise on NETWORK_REVEAL (24.8-27.8), silence beat before TITLE_GLITCH (29.55-29.8)
    env = np.ones_like(t)
    env *= np.clip(t / 1.2, 0.0, 1.0)
    rev_mask = (t >= 24.8) & (t < 29.5)
    env[rev_mask] *= 1.0 + 0.55 * ((t[rev_mask] - 24.8) / 4.7)
    sil_mask = (t >= 29.52) & (t < 29.80)
    env[sil_mask] *= 0.08
    fade_out = np.clip((DURATION - t) / 0.8, 0.0, 1.0)
    env *= fade_out
    mix = drone * env

    # Helper to add localized SFX
    def add_sfx(start_s, sig):
        i0 = int(start_s * sr)
        i1 = min(n, i0 + len(sig))
        if i0 < n and i1 > i0:
            mix[i0:i1] += sig[:i1 - i0]

    # Ticking documentary pulse (subtle, every 0.5s until 29.5s)
    tick_len = int(0.025 * sr)
    tt = np.linspace(0, 0.025, tick_len, dtype=np.float32)
    tick = np.sin(2 * np.pi * 1900 * tt) * np.exp(-tt * 220) * 0.045
    for sec in np.arange(0.5, 29.5, 0.5):
        add_sfx(sec, tick)

    # Low impact boom (YEAR_CARD, STAT_CARD, TITLE_GLITCH)
    boom_len = int(1.1 * sr)
    bt = np.linspace(0, 1.1, boom_len, dtype=np.float32)
    boom = np.sin(2 * np.pi * (85 * np.exp(-bt * 2.2) + 32) * bt) * np.exp(-bt * 3.8) * 0.42
    add_sfx(0.02, boom * 0.85)
    add_sfx(13.5, boom * 0.75)
    add_sfx(29.8, boom * 1.0)

    # Whip-pan whooshes (filtered noise swell)
    w_len = int(0.42 * sr)
    wt = np.linspace(0, 0.42, w_len, dtype=np.float32)
    whoosh_noise = rng.normal(0, 1, w_len).astype(np.float32)
    # Simple moving-average lowpass for warm air whoosh
    k = np.ones(28, dtype=np.float32) / 28.0
    whoosh = np.convolve(whoosh_noise, k, mode="same") * np.sin(np.pi * wt / 0.42) ** 2 * 0.28
    add_sfx(3.25, whoosh)
    add_sfx(16.05, whoosh)

    # Heavy stamp thud (t=7.8)
    st_len = int(0.28 * sr)
    st = np.linspace(0, 0.28, st_len, dtype=np.float32)
    thud = (np.sin(2 * np.pi * 95 * np.exp(-st * 12) * st) * 0.55 + rng.normal(0, 0.18, st_len) * np.exp(-st * 35)) * np.exp(-st * 14)
    add_sfx(7.80, thud)

    # Marker squeak / scratch on underlines, circle, strikes
    mk_len = int(0.22 * sr)
    mt = np.linspace(0, 0.22, mk_len, dtype=np.float32)
    marker = (rng.normal(0, 0.08, mk_len) + 0.05 * np.sin(2 * np.pi * (2400 + 500 * mt) * mt)) * np.sin(np.pi * mt / 0.22)
    for mt_s in [5.3, 6.6, 12.1, 19.3, 27.95]:
        add_sfx(mt_s, marker)

    # Typewriter clicks during memo typing
    tw_len = int(0.015 * sr)
    twt = np.linspace(0, 0.015, tw_len, dtype=np.float32)
    click = rng.normal(0, 0.09, tw_len).astype(np.float32) * np.exp(-twt * 320)
    for start_t, dur_t in [(3.5, 2.2), (9.8, 1.8), (16.5, 2.4), (24.6, 1.4)]:
        for c_t in np.arange(start_t, start_t + dur_t, 0.065):
            add_sfx(c_t, click)

    # Closing pin tap (t=27.2)
    add_sfx(27.2, tick * 2.2)

    # Digital glitch burst (t=29.8)
    gl_len = int(0.16 * sr)
    glitch = rng.normal(0, 0.22, gl_len).astype(np.float32) * np.exp(-np.linspace(0, 1, gl_len) * 5.0)
    add_sfx(29.8, glitch)

    # Normalize gently to ~-14 LUFS feel without clipping
    peak = np.max(np.abs(mix)) + 1e-6
    mix = mix / max(1.0, peak / 0.85)
    pcm = (np.clip(mix, -1.0, 1.0) * 32767).astype(np.int16)

    # Write stereo WAV
    stereo = np.stack([pcm, pcm], axis=1).reshape(-1)
    with wave.open(wav_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(stereo.tobytes())

# ---------------------------------------------------------------------------
# MAIN RENDER LOOP (pipes raw RGB24 directly to FFmpeg + exports contact sheet)
# ---------------------------------------------------------------------------
def main():
    static_board = build_static_board()
    wav_path = os.path.join(OUT_DIR, "audio.wav")
    mp4_path = os.path.join(OUT_DIR, "linkedin_junior_evidence_board.mp4")
    sheet_path = os.path.join(OUT_DIR, "contact_sheet.jpg")

    build_audio(wav_path)

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe, "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo",
        "-s", f"{W}x{H}", "-pix_fmt", "rgb24", "-r", str(FPS),
        "-i", "-",
        "-i", wav_path,
        "-c:v", "libx264", "-preset", "medium", "-crf", "17",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        "-c:a", "aac", "-b:a", "192k",
        "-shortest",
        mp4_path,
    ]

    print(f"Rendering {TOTAL_FRAMES} frames ({DURATION}s @ {FPS}fps) -> {mp4_path}")
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    # Collect contact sheet thumbnails (1 frame every 2 seconds = 16 thumbs in 4x4 grid)
    thumbs = []
    sample_frames = set(range(0, TOTAL_FRAMES, FPS * 2))

    for f in range(TOTAL_FRAMES):
        t = f / FPS
        cx, cy, zm, rt, is_whip, wdx, wdy = get_camera(t)

        if 13.5 <= t < 16.0:
            frame = draw_stat_card(t)
        else:
            frame = composite_board_frame(static_board, t, cx, cy, zm, rt)
            if t < 3.2:
                frame = draw_year_card(frame, t)
            elif 27.8 <= t < 29.8:
                frame = draw_thesis(frame, t)
            elif t >= 29.8:
                frame = draw_title_glitch(frame, t)

        final_rgb = apply_film_treatment(frame, f, t, is_whip=is_whip, whip_dx=wdx)
        proc.stdin.write(final_rgb.tobytes())

        if f in sample_frames:
            th = Image.fromarray(final_rgb).resize((480, 270), Image.BICUBIC)
            td = ImageDraw.Draw(th)
            td.rectangle([6, 6, 108, 34], fill=(0, 0, 0))
            td.text((12, 10), f"{t:04.1f}s", font=get_font(FONT_MONO_BOLD, 18), fill=(255, 255, 255))
            thumbs.append(th)

        if f % 90 == 0:
            print(f"  Frame {f}/{TOTAL_FRAMES} ({t:.1f}s)")

    proc.stdin.close()
    ret = proc.wait()
    if ret != 0:
        print(f"FFmpeg failed with code {ret}", file=sys.stderr)
        sys.exit(ret)

    # Save 4x4 contact sheet for Visual QA
    cols, rows = 4, 4
    sheet = Image.new("RGB", (cols * 480, rows * 270), (15, 15, 15))
    for i, th in enumerate(thumbs[:cols * rows]):
        r, c = divmod(i, cols)
        sheet.paste(th, (c * 480, r * 270))
    sheet.save(sheet_path, quality=92)
    print(f"DONE! Video: {mp4_path}\nContact sheet: {sheet_path}")

if __name__ == "__main__":
    main()
