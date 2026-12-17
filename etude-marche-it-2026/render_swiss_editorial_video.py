"""
Swiss International Editorial Data-Journalism Video Engine
Style: The Pudding / NYT Graphics / Josef Müller-Brockmann Print Monograph
Palette: Archival Bone Paper (#F4F0E6) + Deep Ink (#111315) + Swiss Vermilion (#D93829) + Cobalt (#1E40AF)
Data: 100% Audited Homogeneous Corpus (clean_analysis.json: N_raw=336 -> N_clean=321, 59 days: 13 Oct – 11 Dec 2026)
Output: 1920x1080, 30 fps, 38.0s, H.264 MP4 + minimalist editorial piano/metronome soundtrack.
"""

import json
import math
import os
import subprocess
import sys
import wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import imageio_ffmpeg

# ---------------------------------------------------------------------------
# CONFIG & SWISS EDITORIAL PALETTE (Zero Dark SaaS / Zero AI Slop)
# ---------------------------------------------------------------------------
W, H = 1920, 1080
FPS = 30
DURATION = 38.0
TOTAL_FRAMES = int(DURATION * FPS)  # 1140 frames

PAPER      = (244, 240, 230)  # #F4F0E6 archival warm bone paper
PAPER_ALT  = (235, 229, 215)  # #EBE5D7 subtle table/panel tint
RULE_LIGHT = (218, 211, 196)  # #DAD3C4 architectural hairline grid
RULE_MID   = (176, 169, 154)  # #B0A99A secondary axis rule
INK        = (17, 19, 21)     # #111315 deep charcoal ink
INK_MUTED  = (88, 93, 102)    # #585D66 editorial graphite
INK_LIGHT  = (132, 137, 145)  # #848991 metadata captions

VERMILION  = (217, 56, 41)    # #D93829 Swiss signal red (peaks, anomalies, focus)
COBALT     = (30, 64, 175)    # #1E40AF Blueprint cobalt (reference series)
TEAL_INK   = (15, 118, 110)   # #0F766E Subtle analytical tertiary

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(BASE_DIR, "out")
os.makedirs(OUT_DIR, exist_ok=True)

with open(os.path.join(BASE_DIR, "clean_analysis.json"), encoding="utf-8") as f:
    DATA = json.load(f)

F_SERIF_BLD = r"C:\Windows\Fonts\georgiab.ttf"
F_SERIF_IT  = r"C:\Windows\Fonts\georgiai.ttf"
F_SANS_BLD  = r"C:\Windows\Fonts\segoeuib.ttf"
F_SANS_REG  = r"C:\Windows\Fonts\segoeui.ttf"
F_MONO_BLD  = r"C:\Windows\Fonts\consolab.ttf"

_FONTS = {}
def font(path, size):
    k = (path, int(size))
    if k not in _FONTS:
        _FONTS[k] = ImageFont.truetype(path, int(size))
    return _FONTS[k]

def clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)

def ease_out_cubic(t):
    t = clamp01(t)
    return 1.0 - (1.0 - t) ** 3

def ease_out_expo(t):
    t = clamp01(t)
    return 1.0 if t == 1.0 else 1.0 - 2.0 ** (-10.0 * t)

def ease_in_out_cubic(t):
    t = clamp01(t)
    return 4 * t * t * t if t < 0.5 else 1 - ((-2 * t + 2) ** 3) / 2

def lerp(a, b, t):
    return a + (b - a) * t

def catmull_rom(pts, samples_per_seg=14):
    if len(pts) < 2:
        return pts
    ext = [pts[0]] + list(pts) + [pts[-1]]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for s in range(samples_per_seg):
            t = s / samples_per_seg
            t2, t3 = t * t, t * t * t
            x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
            y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
            out.append((x, y))
    out.append(pts[-1])
    return out

# ---------------------------------------------------------------------------
# PRE-RENDER ARCHIVAL PAPER BACKGROUND WITH SUBTLE SWISS GRID
# ---------------------------------------------------------------------------
def build_paper_bg():
    rng = np.random.default_rng(1958)  # Josef Müller-Brockmann era seed
    arr = np.zeros((H, W, 3), dtype=np.float32)
    for c in range(3):
        arr[:, :, c] = PAPER[c]
    # Very fine organic print paper fibre grain
    grain = rng.normal(0.0, 1.9, (H, W, 1)).astype(np.float32)
    arr = np.clip(arr + grain, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGB")
    d = ImageDraw.Draw(img)

    # Subtle 12-column Swiss editorial margin guides (faint)
    margin = 84
    col_w = (W - 2 * margin) / 12.0
    for c in range(13):
        x = int(margin + c * col_w)
        d.line([(x, 86), (x, H - 64)], fill=(232, 226, 212), width=1)
    return img

# ---------------------------------------------------------------------------
# SWISS EDITORIAL HEADER & FOOTER CHROME
# ---------------------------------------------------------------------------
def draw_swiss_chrome(d, t, fig_num, section_label):
    m = 84
    # Top bold ink rule + metadata
    d.line([(m, 76), (W - m, 76)], fill=INK, width=2)
    d.rectangle([m, 34, m + 14, 58], fill=VERMILION)
    d.text((m + 26, 36), "MONOGRAPHIE DATA · MARCHÉ DE L'EMPLOI IT AU MAROC", font=font(F_MONO_BLD, 19), fill=INK)

    right_lbl = f"{fig_num}  —  {section_label}   |   13 OCT. – 11 DÉC. 2026 (59 JOURS)"
    rb = d.textbbox((0, 0), right_lbl, font=font(F_MONO_BLD, 18))
    d.text((W - m - (rb[2] - rb[0]), 37), right_lbl, font=font(F_MONO_BLD, 18), fill=INK_MUTED)

    # Bottom hairline footer + hairline vermilion progress rule (explicit 4 sources on EVERY scene!)
    d.line([(m, H - 64), (W - m, H - 64)], fill=RULE_MID, width=1)
    d.text((m, H - 46), "SOURCES : LINKEDIN · DREAMJOB.MA · MAROCEMPLOI · REKRUTE  |  N = 321 OFFRES NETTES (13 OCT. – 11 DÉC. 2026)", font=font(F_MONO_BLD, 15), fill=INK_MUTED)
    sig = "AKRAM BENLYAZIDI HASSANI · DATA ANALYSIS"
    sb = d.textbbox((0, 0), sig, font=font(F_MONO_BLD, 15))
    d.text((W - m - (sb[2] - sb[0]), H - 46), sig, font=font(F_MONO_BLD, 15), fill=INK_LIGHT)

    prog = clamp01(t / DURATION)
    d.rectangle([m, H - 66, m + int((W - 2 * m) * prog), H - 62], fill=VERMILION)

# ---------------------------------------------------------------------------
# SCENE 1 (0.0–5.5s): COVER MONOGRAPH & DATA CLEANING FUNNEL (N_raw 336 -> 321)
# ---------------------------------------------------------------------------
def render_scene_1(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img, "RGBA")
    draw_swiss_chrome(d, t, "FIG. 01", "PROTOCOLE & AUDIT DU CORPUS")
    m = 84

    # Asymmetric Editorial Title Block (Left 7 cols)
    d.text((m, 114), "Marché IT Maroc :", font=font(F_SERIF_BLD, 82), fill=INK)
    d.text((m, 206), "Ce que disent vraiment", font=font(F_SERIF_BLD, 82), fill=INK)
    d.text((m, 298), "321 offres auditées.", font=font(F_SERIF_BLD, 82), fill=VERMILION)

    # Editorial subtitle & exact time span
    d.line([(m, 412), (m + 960, 412)], fill=INK, width=2)
    d.text((m, 434), "FENÊTRE D'OBSERVATION EXACTE : 13 OCTOBRE — 11 DÉCEMBRE 2026 (59 JOURS)", font=font(F_MONO_BLD, 22), fill=INK)
    d.text((m, 474), "Uniquement des offres IT actives (LinkedIn, Dreamjob.ma, MarocEmploi, ReKrute).", font=font(F_SANS_REG, 24), fill=INK_MUTED)
    d.text((m, 508), "Aucun annuaire externe mélangé. Doublons, bannières et biais de scraping isolés.", font=font(F_SANS_REG, 24), fill=INK_MUTED)

    # Right column (cols 8..12): Audit Funnel Box (sharp architectural print border)
    fx0, fy0, fx1, fy1 = 1140, 122, W - m, 558
    d.rectangle([fx0, fy0, fx1, fy1], fill=PAPER_ALT, outline=INK, width=2)
    d.text((fx0 + 28, fy0 + 22), "AUDIT DE QUALITÉ DU CORPUS", font=font(F_MONO_BLD, 20), fill=INK)
    d.line([(fx0 + 28, fy0 + 56), (fx1 - 28, fy0 + 56)], fill=RULE_MID, width=1)

    p_f = ease_out_expo(min(1.0, (t + 0.4) / 1.4))
    funnel_rows = [
        ("Collecte brute (4 portails)", int(round(336 * p_f)), INK, "100,0 %"),
        ("− Doublons inter/intra-portails", -int(round(14 * p_f)), VERMILION, "−4,2 %"),
        ("− Bruit (bannière spontanée)", -int(round(1 * p_f)), VERMILION, "−0,3 %"),
        ("= CORPUS NET ANALYSÉ (N)", int(round(321 * p_f)), COBALT, "95,5 %"),
    ]
    for i, (lbl, val, col, pct) in enumerate(funnel_rows):
        ry = fy0 + 82 + i * 86
        if i == 3:
            d.line([(fx0 + 28, ry - 14), (fx1 - 28, ry - 14)], fill=INK, width=2)
        d.text((fx0 + 28, ry + 10), lbl, font=font(F_SANS_BLD if i == 3 else F_SANS_REG, 22), fill=col if i == 3 else INK)
        v_str = f"{val:+d}" if val < 0 else f"{val}"
        d.text((fx1 - 220, ry), v_str, font=font(F_SERIF_BLD, 42 if i == 3 else 36), fill=col)
        d.text((fx1 - 115, ry + 14), pct, font=font(F_MONO_BLD, 18), fill=INK_MUTED)

    # Bottom Section: 100% Stacked Proportional Ribbon of the 4 Sources
    ry0 = 615
    d.text((m, ry0), "COMPOSITION DE L'ÉCHANTILLON PAR PORTAIL (N = 321)", font=font(F_MONO_BLD, 20), fill=INK)
    ribbon_x0, ribbon_x1 = m, W - m
    ribbon_w = ribbon_x1 - ribbon_x0
    ribbon_y0, ribbon_y1 = ry0 + 42, ry0 + 132

    sources = [
        ("LinkedIn",    132, 41.1, INK),
        ("Dreamjob.ma",  93, 29.0, COBALT),
        ("MarocEmploi",  50, 15.6, TEAL_INK),
        ("ReKrute",      46, 14.3, VERMILION),
    ]
    p_rib = ease_out_cubic(min(1.0, (t + 0.1) / 1.5))
    cur_x = ribbon_x0
    for name, cnt, pct, col in sources:
        sw = int((pct / 100.0) * ribbon_w * p_rib)
        if sw > 2:
            d.rectangle([cur_x, ribbon_y0, cur_x + sw - 3, ribbon_y1], fill=col)
            if sw > 130:
                d.text((cur_x + 16, ribbon_y0 + 18), f"{name}", font=font(F_SANS_BLD, 22), fill=PAPER)
                d.text((cur_x + 16, ribbon_y0 + 50), f"{cnt} ({pct:.1f}%)", font=font(F_MONO_BLD, 18), fill=PAPER)
        cur_x += sw

    # Sub-sample transparency strip below ribbon
    d.line([(m, 810), (W - m, 810)], fill=RULE_MID, width=1)
    notes = [
        ("n_jour = 191", "offres datées (59,5 %)"),
        ("n_heure = 52", "offres horodatées Maroc (16,2 %)"),
        ("47,1 % < 7 jours", "fort taux de rotation hebdomadaire"),
    ]
    for idx, (k, desc) in enumerate(notes):
        nx = m + idx * 590
        d.text((nx, 832), k, font=font(F_SERIF_BLD, 34), fill=INK if idx != 1 else VERMILION)
        d.text((nx, 878), desc, font=font(F_SANS_REG, 21), fill=INK_MUTED)

    return img

# ---------------------------------------------------------------------------
# SCENE 2 (5.5–13.5s): DYNAMIQUE TEMPORELLE (Lollipop vs Mean + Spline 08h-20h)
# ---------------------------------------------------------------------------
def render_scene_2(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img, "RGBA")
    dt = t - 5.5
    draw_swiss_chrome(d, t, "FIG. 02", "DYNAMIQUE TEMPORELLE & VÉLOCITÉ")
    m = 84

    d.text((m, 98), "Jeudi–Vendredi concentrent 48,2 % des publications.", font=font(F_SERIF_BLD, 50), fill=INK)
    d.text((m, 162), "Soit +66 % au-dessus de la moyenne Lundi–Mercredi (27,7/j). Le flux horaire culmine entre 17h et 19h.", font=font(F_SANS_REG, 24), fill=INK_MUTED)
    d.line([(m, 206), (W - m, 206)], fill=INK, width=2)

    # LEFT PANEL: Lollipop / Stem Chart + Dashed Mon-Wed Mean Reference Line
    lx0, ly0, lx1, ly1 = m, 232, 920, 960
    d.text((lx0, ly0), "DISTRIBUTION JOURNALIÈRE  (n = 191 OFFRES DATÉES)", font=font(F_MONO_BLD, 20), fill=INK)

    base_y = ly1 - 92
    ch_h = 500
    max_v = 52.0
    for val in (10, 20, 30, 40, 50):
        gy = int(base_y - (val / max_v) * ch_h)
        d.line([(lx0 + 48, gy), (lx1 - 12, gy)], fill=RULE_LIGHT, width=1)
        d.text((lx0, gy - 10), str(val), font=font(F_MONO_BLD, 16), fill=INK_LIGHT)
    d.line([(lx0 + 48, base_y), (lx1 - 12, base_y)], fill=INK, width=2)

    # Dashed Reference Line: Mon-Wed Mean = 27.7 (label placed cleanly on right above Sam/Dim!)
    mean_y = int(base_y - (27.7 / max_v) * ch_h)
    if dt > 0.6:
        for dx in range(lx0 + 52, lx1 - 20, 18):
            d.line([(dx, mean_y), (min(dx + 10, lx1 - 20), mean_y)], fill=COBALT, width=2)
        d.text((lx1 - 285, mean_y - 28), "MOY. LUN–MER : 27,7 / J", font=font(F_MONO_BLD, 16), fill=COBALT)

    days = [("Lun", 33, False), ("Mar", 27, False), ("Mer", 23, False), ("Jeu", 46, True), ("Ven", 46, True), ("Sam", 11, False), ("Dim", 5, False)]
    for i, (day, val, is_pk) in enumerate(days):
        p = ease_out_cubic((dt - 0.15 - i * 0.11) / 0.7)
        cx = int(lx0 + 104 + i * 112)
        cy = int(base_y - (val / max_v) * ch_h * p)
        col = VERMILION if is_pk else INK
        d.line([(cx, base_y), (cx, cy)], fill=col, width=5 if is_pk else 3)
        r = 13 if is_pk else 9
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=col, outline=PAPER, width=2)
        if p > 0.4:
            v_txt = str(val)
            tb = d.textbbox((0, 0), v_txt, font=font(F_MONO_BLD, 22))
            d.text((cx - (tb[2] - tb[0]) / 2, cy - 42), v_txt, font=font(F_MONO_BLD, 22), fill=col)
        d.text((cx - 18, base_y + 18), day, font=font(F_SANS_BLD if is_pk else F_SANS_REG, 22), fill=col)

    # Editorial callout box on Thu-Fri
    if dt > 1.8:
        a = int(255 * ease_out_cubic((dt - 1.8) / 0.4))
        d.rectangle([lx0 + 380, ly0 + 48, lx1 - 12, ly0 + 114], fill=(*PAPER_ALT, a), outline=(*VERMILION, a), width=2)
        d.text((lx0 + 398, ly0 + 60), "+66 % JEU–VEN (92 / 191)", font=font(F_MONO_BLD, 20), fill=(*VERMILION, a))
        d.text((lx0 + 398, ly0 + 86), "48,2 % du volume hebdomadaire", font=font(F_SANS_REG, 17), fill=(*INK_MUTED, a))

    # Vertical column separator
    d.line([(960, 232), (960, 960)], fill=RULE_MID, width=1)

    # RIGHT PANEL: Editorial Spline Curve 08h-20h (n = 52)
    rx0, ry0, rx1, ry1 = 1004, 232, W - m, 960
    d.text((rx0, ry0), "COURBE HORAIRE EXACTE  (n = 52 · HEURE MAROC)", font=font(F_MONO_BLD, 20), fill=INK)

    gx0, gx1 = rx0 + 48, rx1 - 24
    gy_base = ry1 - 92
    for val in (2, 4, 6, 8, 10):
        gy = int(gy_base - (val / 10.0) * ch_h)
        d.line([(gx0, gy), (gx1, gy)], fill=RULE_LIGHT, width=1)
        d.text((rx0, gy - 10), str(val), font=font(F_MONO_BLD, 16), fill=INK_LIGHT)
    d.line([(gx0, gy_base), (gx1, gy_base)], fill=INK, width=2)

    hrs = ["08h", "09h", "10h", "11h", "12h", "13h", "14h", "15h", "16h", "17h", "18h", "19h", "20h"]
    hvals = DATA["hourExact_ms"][8:21]
    n_pts = len(hvals)

    # Shaded Vermilion Golden Window 17h..19h
    x17 = lerp(gx0, gx1, 9 / (n_pts - 1))
    x19 = lerp(gx0, gx1, 11 / (n_pts - 1))
    if dt > 2.2:
        za = int(255 * ease_out_cubic((dt - 2.2) / 0.5))
        d.rectangle([x17 - 14, ry0 + 62, x19 + 14, gy_base], fill=(*VERMILION, int(28 * za / 255)))
        d.line([(x17 - 14, ry0 + 62), (x17 - 14, gy_base)], fill=(*VERMILION, int(180 * za / 255)), width=2)
        d.line([(x19 + 14, ry0 + 62), (x19 + 14, gy_base)], fill=(*VERMILION, int(180 * za / 255)), width=2)
        d.rectangle([x17 - 110, ry0 + 58, x19 + 22, ry0 + 102], fill=(*VERMILION, za))
        d.text((x17 - 94, ry0 + 70), "PIC 17h–19h : 36,5 %", font=font(F_MONO_BLD, 18), fill=PAPER)

    raw_pts = []
    for i, v in enumerate(hvals):
        px = lerp(gx0, gx1, i / (n_pts - 1))
        py = gy_base - (v / 10.0) * ch_h
        raw_pts.append((px, py))
        if i % 2 == 0 or i in (9, 11):
            d.text((px - 16, gy_base + 18), hrs[i], font=font(F_MONO_BLD, 17), fill=VERMILION if i in (9, 11) else INK_MUTED)

    spline = catmull_rom(raw_pts, samples_per_seg=12)
    c_prog = ease_out_cubic((dt - 0.5) / 2.2)
    shown = spline[:max(2, int(len(spline) * c_prog))]
    if len(shown) >= 2:
        poly = [(shown[0][0], gy_base)] + shown + [(shown[-1][0], gy_base)]
        d.polygon(poly, fill=(*COBALT, 30))
        d.line(shown, fill=COBALT, width=4, joint="curve")

    for i, (px, py) in enumerate(raw_pts):
        if i / (n_pts - 1) <= c_prog:
            is_pk = i in (9, 11)
            r = 8 if is_pk else 5
            col = VERMILION if is_pk else COBALT
            d.ellipse([px - r, py - r, px + r, py + r], fill=col, outline=PAPER, width=2)
            if is_pk:
                d.text((px - 12, py - 34), str(hvals[i]), font=font(F_MONO_BLD, 20), fill=VERMILION)

    # Explicit methodological footnote
    d.text((rx0, ry1 - 36), "Note : sous-échantillon horodaté n = 52 (16,2 % de N) — tendance directionnelle forte.", font=font(F_SERIF_IT, 18), fill=INK_MUTED)
    return img

# ---------------------------------------------------------------------------
# SCENE 3 (13.5–21.5s): CLEVELAND DOT PLOT + CO-OCCURRENCE NETWORK (N = 321)
# ---------------------------------------------------------------------------
def render_scene_3(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img, "RGBA")
    dt = t - 13.5
    draw_swiss_chrome(d, t, "FIG. 03", "DEMANDE TECHNIQUE & CO-OCCURRENCES")
    m = 84

    d.text((m, 98), "Les compétences ne se vendent pas seules, mais par paires.", font=font(F_SERIF_BLD, 50), fill=INK)
    d.text((m, 162), "IA/Data (13,7 %) passe #1 devant Java/JEE (11,8 %), mais Java + Spring + Angular dominent les co-occurrences.", font=font(F_SANS_REG, 24), fill=INK_MUTED)
    d.line([(m, 206), (W - m, 206)], fill=INK, width=2)

    # LEFT: Cleveland Dot Plot (Top 10 skills on N=321)
    lx0, ly0, lx1, ly1 = m, 232, 1020, 960
    d.text((lx0, ly0), "FRÉQUENCE DES COMPÉTENCES  (% SUR N = 321)", font=font(F_MONO_BLD, 20), fill=INK)

    skills = DATA["skill_gap"][:10]
    tx0, tx1 = lx0 + 245, lx1 - 120
    # Vertical gridlines 5%, 10%, 15%
    for pct_g in (0, 5, 10, 15):
        gx = int(lerp(tx0, tx1, pct_g / 15.0))
        d.line([(gx, ly0 + 44), (gx, ly1 - 48)], fill=RULE_LIGHT if pct_g > 0 else INK, width=1 if pct_g > 0 else 2)
        d.text((gx - 12, ly1 - 38), f"{pct_g}%", font=font(F_MONO_BLD, 16), fill=INK_LIGHT)

    for i, item in enumerate(skills):
        p = ease_out_cubic((dt - 0.12 - i * 0.1) / 0.75)
        y = ly0 + 68 + i * 64
        col = VERMILION if i < 2 else (COBALT if i < 6 else INK_MUTED)
        d.text((lx0, y - 12), item["skill"], font=font(F_SANS_BLD if i < 5 else F_SANS_REG, 22), fill=INK)
        dx = int(lerp(tx0, tx1, (item["total_pct"] / 15.0) * p))
        d.line([(tx0, y), (dx, y)], fill=col, width=3)
        d.ellipse([dx - 9, y - 9, dx + 9, y + 9], fill=col, outline=PAPER, width=2)
        if p > 0.3:
            d.text((dx + 18, y - 12), f"{item['total_pct']:.1f}% ({item['total']})", font=font(F_MONO_BLD, 19), fill=col)

    d.line([(1060, 232), (1060, 960)], fill=RULE_MID, width=1)

    # RIGHT: Co-Occurrence Network Graph + Ranked Pairs Table
    rx0, ry0, rx1, ry1 = 1100, 232, W - m, 960
    d.text((rx0, ry0), "GRAPHE DES CO-OCCURRENCES (DANS LA MÊME OFFRE)", font=font(F_MONO_BLD, 20), fill=INK)

    # Circular network of 6 core stack hubs
    ncx, ncy, nr = (rx0 + rx1) // 2, ry0 + 255, 175
    nodes = [
        ("Java / JEE",     -90, VERMILION),
        ("Spring Boot",    -30, COBALT),
        ("Angular",         30, COBALT),
        ("Full-Stack",      90, INK),
        ("React",          150, INK_MUTED),
        ("IA / Data",      210, VERMILION),
    ]
    npos = {}
    for name, deg, col in nodes:
        rad = math.radians(deg)
        npos[name] = (ncx + math.cos(rad) * nr, ncy + math.sin(rad) * nr, col)

    edges = [
        ("Java / JEE", "Spring Boot", 10, VERMILION),
        ("Java / JEE", "Angular",     10, VERMILION),
        ("Java / JEE", "Full-Stack",  10, COBALT),
        ("Angular",    "Full-Stack",  10, COBALT),
        ("Java / JEE", "IA / Data",    9, VERMILION),
        ("Full-Stack", "React",        9, INK_MUTED),
    ]
    ep = ease_out_cubic((dt - 0.8) / 1.4)
    for a, b, w_cnt, col in edges:
        pa, pb = npos[a], npos[b]
        ex = lerp(pa[0], pb[0], ep)
        ey = lerp(pa[1], pb[1], ep)
        d.line([(pa[0], pa[1]), (ex, ey)], fill=(*col, 175), width=max(2, w_cnt // 2))

    for name, deg, col in nodes:
        nx, ny, _ = npos[name]
        d.ellipse([nx - 14, ny - 14, nx + 14, ny + 14], fill=col, outline=PAPER, width=3)
        # Generous non-overlapping label placement per node angle
        tb = d.textbbox((0, 0), name, font=font(F_MONO_BLD, 18))
        tw, th = tb[2] - tb[0], tb[3] - tb[1]
        if deg == -90:
            lx, ly = nx - tw / 2, ny - 44
        elif deg == 90:
            lx, ly = nx - tw / 2, ny + 24
        elif deg in (-30, 30):
            lx, ly = nx + 24, ny - th / 2 - 2
        else:
            lx, ly = nx - tw - 24, ny - th / 2 - 2
        d.rectangle([lx - 5, ly - 3, lx + tw + 5, ly + th + 3], fill=PAPER)
        d.text((lx, ly), name, font=font(F_MONO_BLD, 18), fill=col)

    # Bottom Co-Occurrence Table
    ty0 = ry0 + 485
    d.line([(rx0, ty0), (rx1, ty0)], fill=INK, width=2)
    d.text((rx0, ty0 + 12), "TOP PAIRES CO-OCCURRENTES", font=font(F_MONO_BLD, 18), fill=INK)
    d.text((rx1 - 140, ty0 + 12), "CO-OCC.", font=font(F_MONO_BLD, 18), fill=INK_MUTED)
    pairs = [
        ("Java / JEE + Spring Boot / Angular", "10 offres", VERMILION),
        ("IA / Data / ML + Java / JEE",        "9 offres",  VERMILION),
        ("Full-Stack + React",                 "9 offres",  COBALT),
        ("Cloud + DevOps / CI-CD",             "8 offres",  COBALT),
    ]
    for i, (pr, ct, col) in enumerate(pairs):
        p = ease_out_cubic((dt - 1.6 - i * 0.2) / 0.5)
        if p <= 0.05:
            continue
        py = ty0 + 52 + i * 44
        d.line([(rx0, py + 34), (rx1, py + 34)], fill=RULE_LIGHT, width=1)
        d.text((rx0, py), pr, font=font(F_SANS_BLD, 20), fill=INK)
        d.text((rx1 - 140, py), ct, font=font(F_MONO_BLD, 20), fill=col)

    return img

# ---------------------------------------------------------------------------
# SCENE 4 (21.5–28.5s): 2D HEATMAP MATRIX (SOURCE x SÉNIORITÉ) + BIAS AUDIT
# ---------------------------------------------------------------------------
def render_scene_4(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img, "RGBA")
    dt = t - 21.5
    draw_swiss_chrome(d, t, "FIG. 04", "BIAIS DE PLATEFORME & AUDIT")
    m = 84

    d.text((m, 98), "L'effet « marché fermé aux juniors » est un biais LinkedIn.", font=font(F_SERIF_BLD, 48), fill=INK)
    d.text((m, 162), "Matrice 2D Source × Séniorité (N = 321) : 40,2 % de titres Senior sur LinkedIn vs 88,2 % non verrouillés sur Dreamjob.", font=font(F_SANS_REG, 24), fill=INK_MUTED)
    d.line([(m, 206), (W - m, 206)], fill=INK, width=2)

    # LEFT: True 2D Heatmap Matrix (4 Portals x 3 Seniority Columns)
    mx0, my0 = m, 244
    col_headers = ["SENIOR / LEAD\n(5+ ans)", "JUNIOR / STAGE\n(0–2 ans)", "NON SPÉCIFIÉ\n(dans le titre)"]
    rows_hm = [
        ("LinkedIn (n=132)",    [(40.2, 53, True),  (4.5, 6, False),  (52.3, 69, False)]),
        ("ReKrute (n=46)",      [(34.8, 16, True),  (13.0, 6, False), (52.2, 24, False)]),
        ("Dreamjob.ma (n=93)",  [(4.3,  4,  False), (7.5, 7, False),  (88.2, 82, False)]),
        ("MarocEmploi (n=50)",  [(6.0,  3,  False), (0.0, 0, False),  (94.0, 47, False)]),
    ]

    lbl_w = 270
    cell_w, cell_h = 250, 128
    # Column headers
    for c, hdr in enumerate(col_headers):
        cx = mx0 + lbl_w + c * cell_w
        lines = hdr.split("\n")
        d.text((cx + 16, my0), lines[0], font=font(F_MONO_BLD, 19), fill=INK)
        d.text((cx + 16, my0 + 24), lines[1], font=font(F_SANS_REG, 17), fill=INK_MUTED)

    for r_idx, (r_lbl, cells) in enumerate(rows_hm):
        ry = my0 + 72 + r_idx * (cell_h + 12)
        d.text((mx0, ry + 48), r_lbl, font=font(F_SANS_BLD, 23), fill=INK)
        for c_idx, (pct, cnt, is_alert) in enumerate(cells):
            p = ease_out_cubic((dt - 0.15 - (r_idx * 3 + c_idx) * 0.08) / 0.55)
            cx = mx0 + lbl_w + c_idx * cell_w
            # Heatmap fill intensity scaled to pct
            intensity = (pct / 100.0) * p
            base_col = VERMILION if c_idx == 0 else (TEAL_INK if c_idx == 1 else COBALT)
            # Blend PAPER -> base_col
            fill_rgb = tuple(int(lerp(PAPER_ALT[k], base_col[k], min(0.88, intensity * 0.95))) for k in range(3))
            txt_col = PAPER if intensity > 0.42 else INK
            d.rectangle([cx + 6, ry, cx + cell_w - 6, ry + cell_h], fill=fill_rgb, outline=RULE_MID, width=1)
            if p > 0.2:
                d.text((cx + 24, ry + 24), f"{pct * p:.1f}%", font=font(F_SERIF_BLD, 40), fill=txt_col)
                d.text((cx + 24, ry + 78), f"{cnt} offres", font=font(F_MONO_BLD, 18), fill=txt_col)

    # RIGHT PANEL: Data Analyst Rigor — Explicit Bias Audit Box
    bx0, by0, bx1, by1 = 1140, 244, W - m, 938
    d.rectangle([bx0, by0, bx1, by1], fill=PAPER_ALT, outline=INK, width=2)
    d.rectangle([bx0, by0, bx1, by0 + 54], fill=INK)
    d.text((bx0 + 24, by0 + 16), "AUDIT MÉTHODOLOGIQUE — BIAIS DÉTECTÉS", font=font(F_MONO_BLD, 19), fill=PAPER)

    audit_items = [
        ("01 · BIAIS LINKEDIN", "40,2 % des offres LinkedIn affichent Senior/Lead dans le titre, contre 4,3 % sur Dreamjob.ma. Ne juger le marché que via LinkedIn fausse le diagnostic junior.", VERMILION, 1.0),
        ("02 · TITRES NON VERROUILLÉS", "69,2 % du corpus (222/321) ne mentionnent aucun niveau dans l'intitulé : la sélection se fait sur la stack et les preuves de production.", COBALT, 2.0),
        ("03 · BIAIS DE GABARIT REMOTE", "ReKrute matche « télétravail » sur 46/46 fiches (100 %) à cause du texte de gabarit. Un taux Remote brut sans audit serait statistiquement invalide.", VERMILION, 3.0),
    ]
    for i, (hdr, body, col, st_t) in enumerate(audit_items):
        p = ease_out_cubic((dt - st_t) / 0.5)
        if p <= 0.02:
            continue
        ay = by0 + 82 + i * 195
        a = int(255 * p)
        d.rectangle([bx0 + 24, ay, bx0 + 30, ay + 150], fill=(*col, a))
        d.text((bx0 + 46, ay), hdr, font=font(F_MONO_BLD, 20), fill=(*col, a))
        # Wrap text cleanly at ~44 chars
        words = body.split(" ")
        lines, cur = [], ""
        for w in words:
            if len(cur) + len(w) + 1 > 46:
                lines.append(cur)
                cur = w
            else:
                cur = (cur + " " + w).strip()
        if cur:
            lines.append(cur)
        for li_idx, ln in enumerate(lines[:4]):
            d.text((bx0 + 46, ay + 34 + li_idx * 30), ln, font=font(F_SANS_REG, 21), fill=(*INK, a))

    return img

# ---------------------------------------------------------------------------
# SCENE 5 (28.5–34.0s): GEO PARETO CURVE & TRUE CONSOLIDATED TOP EMPLOYERS
# ---------------------------------------------------------------------------
def render_scene_5(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img, "RGBA")
    dt = t - 28.5
    draw_swiss_chrome(d, t, "FIG. 05", "CONCENTRATION & EMPLOYEURS CONSOLIDÉS")
    m = 84

    d.text((m, 98), "74,2 % sur l'axe Casa–Rabat · ALTEN Maroc #1 consolidé.", font=font(F_SERIF_BLD, 50), fill=INK)
    d.text((m, 162), "Après fusion des entités (ALTEN, DXC) et exclusion des agrégateurs anonymes, voici les vrais recruteurs actifs.", font=font(F_SANS_REG, 24), fill=INK_MUTED)
    d.line([(m, 206), (W - m, 206)], fill=INK, width=2)

    # LEFT: Geographic Pareto Chart (Bars + Cumulative % Curve)
    lx0, ly0, lx1, ly1 = m, 236, 940, 955
    d.text((lx0, ly0), "PARETO GÉOGRAPHIQUE  (N = 321 · BARRES + CUMUL %)", font=font(F_MONO_BLD, 19), fill=INK)

    geos = [
        ("Casablanca", 180, 56.1, 56.1, VERMILION),
        ("Maroc (gén.)", 68, 21.2, 77.3, COBALT),
        ("Rabat-Salé",   58, 18.1, 95.3, VERMILION),
        ("Tanger",        6,  1.9, 97.2, INK_MUTED),
        ("Fès-Meknès",    5,  1.6, 98.8, INK_MUTED),
        ("Marrakech",     4,  1.2, 100.0, INK_MUTED),
    ]
    base_y = ly1 - 95
    ch_h = 490
    for pct_l in (25, 50, 75, 100):
        gy = int(base_y - (pct_l / 100.0) * ch_h)
        d.line([(lx0 + 48, gy), (lx1 - 48, gy)], fill=RULE_LIGHT, width=1)
        d.text((lx1 - 44, gy - 10), f"{pct_l}%", font=font(F_MONO_BLD, 15), fill=COBALT)
    d.line([(lx0 + 48, base_y), (lx1 - 48, base_y)], fill=INK, width=2)

    cum_pts = []
    bw = 82
    for i, (city, cnt, pct, cum, col) in enumerate(geos):
        p = ease_out_cubic((dt - 0.1 - i * 0.1) / 0.7)
        bx0 = lx0 + 72 + i * 124
        bh = int((pct / 100.0) * ch_h * p)
        if bh > 2:
            d.rectangle([bx0, base_y - bh, bx0 + bw, base_y], fill=col)
            if i == 0 and bh > 60:
                # Place Casablanca % cleanly INSIDE top of bar so Pareto dot never overlaps it!
                d.text((bx0 + 12, base_y - bh + 22), f"{pct:.1f}%", font=font(F_MONO_BLD, 18), fill=PAPER)
            else:
                d.text((bx0 + 10, base_y - bh - 28), f"{pct:.1f}%", font=font(F_MONO_BLD, 18), fill=col)
        d.text((bx0 - 6, base_y + 16), city, font=font(F_SANS_BLD if i in (0, 2) else F_SANS_REG, 18), fill=INK)
        cum_pts.append((bx0 + bw / 2, base_y - (cum / 100.0) * ch_h))

    # Pareto cumulative line
    cp = ease_out_cubic((dt - 0.6) / 1.4)
    if cp > 0.05:
        n_seg = len(cum_pts) - 1
        f_idx = cp * n_seg
        full = int(f_idx)
        rem = f_idx - full
        pts_d = cum_pts[:full + 1]
        if full < n_seg:
            pts_d.append((lerp(cum_pts[full][0], cum_pts[full + 1][0], rem), lerp(cum_pts[full][1], cum_pts[full + 1][1], rem)))
        if len(pts_d) >= 2:
            d.line(pts_d, fill=INK, width=3)
        for px, py in cum_pts[:full + 1]:
            d.ellipse([px - 6, py - 6, px + 6, py + 6], fill=PAPER, outline=INK, width=3)

    d.line([(980, 236), (980, 955)], fill=RULE_MID, width=1)

    # RIGHT: True Consolidated Top 8 Employers
    rx0, ry0, rx1, ry1 = 1020, 236, W - m, 955
    d.text((rx0, ry0), "TOP 8 EMPLOYEURS CONSOLIDÉS (HORS AGRÉGATEURS)", font=font(F_MONO_BLD, 19), fill=INK)

    employers = [
        ("ALTEN Maroc (fusionné)", 12, VERMILION),
        ("DXC Technology / CDG",    8, VERMILION),
        ("Capgemini",               7, COBALT),
        ("Sofrecom Maroc",          6, COBALT),
        ("Devoteam",                6, COBALT),
        ("AFD.Tech",                6, COBALT),
        ("Orange Business",         5, INK_MUTED),
        ("CGI",                     4, INK_MUTED),
    ]
    for i, (emp, cnt, col) in enumerate(employers):
        p = ease_out_cubic((dt - 0.15 - i * 0.1) / 0.65)
        y = ry0 + 62 + i * 74
        d.text((rx0, y + 6), f"0{i+1}", font=font(F_MONO_BLD, 20), fill=INK_LIGHT)
        d.text((rx0 + 48, y + 4), emp, font=font(F_SANS_BLD, 24), fill=INK)
        bx0 = rx0 + 380
        bw = int((cnt / 13.0) * 340 * p)
        d.rectangle([bx0, y + 8, bx0 + 340, y + 36], fill=PAPER_ALT)
        if bw > 3:
            d.rectangle([bx0, y + 8, bx0 + bw, y + 36], fill=col)
        d.text((bx0 + 356, y + 6), f"{cnt} offres", font=font(F_MONO_BLD, 20), fill=col)

    d.text((rx0, ry1 - 44), "Note : bannières « Candidature spontanée ReKrute » et doublons ALTEN/DXC corrigés.", font=font(F_SERIF_IT, 18), fill=INK_MUTED)
    return img

# ---------------------------------------------------------------------------
# SCENE 6 (34.0–38.0s): EDITORIAL CONCLUSIONS & CTA
# ---------------------------------------------------------------------------
def render_scene_6(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img, "RGBA")
    dt = t - 34.0
    draw_swiss_chrome(d, t, "FIG. 06", "SYNTHÈSE ANALYTIQUE")
    m = 84

    d.text((m, 118), "3 Conclusions Vérifiées par les Données", font=font(F_SERIF_BLD, 58), fill=INK)
    d.line([(m, 198), (W - m, 198)], fill=INK, width=2)

    items = [
        ("01", "TIMING DE PUBLICATION", "48,2 % des offres datées (n=191) tombent Jeudi & Vendredi (+66 % vs Lun–Mer), avec un pic 17h–19h.", VERMILION),
        ("02", "STRATÉGIE MULTI-PORTAILS", "LinkedIn affiche 40,2 % de titres Senior. Dreamjob.ma (88,2 % non verrouillés) et ReKrute ouvrent le jeu.", COBALT),
        ("03", "COMPÉTENCES PAR PAIRES", "Le marché recrute des duos industrialisés : Java + Spring/Angular (10), Java + IA/Data (9), Cloud + DevOps (8).", INK),
    ]
    for i, (num, title, desc, col) in enumerate(items):
        p = ease_out_cubic((dt - i * 0.2) / 0.5)
        if p <= 0.02:
            continue
        y = 236 + i * 145
        a = int(255 * p)
        d.text((m, y), num, font=font(F_SERIF_BLD, 58), fill=(*col, a))
        d.text((m + 108, y + 6), title, font=font(F_MONO_BLD, 24), fill=(*col, a))
        d.text((m + 108, y + 42), desc, font=font(F_SANS_REG, 24), fill=(*INK, a))
        d.line([(m, y + 114), (W - m, y + 114)], fill=(*RULE_MID, a), width=1)

    # Clean Editorial CTA Block
    p_cta = ease_out_cubic((dt - 0.75) / 0.5)
    if p_cta > 0.02:
        a = int(255 * p_cta)
        d.rectangle([m, 710, W - m, 910], fill=(*INK, a))
        d.rectangle([m, 710, m + 16, 910], fill=(*VERMILION, a))
        t1 = "RAPPORT COMPLET + MÉTHODOLOGIE & TABLEAUX CROISÉS"
        d.text((m + 52, 746), t1, font=font(F_MONO_BLD, 24), fill=(*PAPER_ALT, a))
        t2 = "Commentez « DATA » sous ce post pour le recevoir."
        d.text((m + 52, 796), t2, font=font(F_SERIF_BLD, 48), fill=(*PAPER, a))

    if t > DURATION - 0.45:
        fade = 1.0 - clamp01((t - (DURATION - 0.45)) / 0.45)
        # Fade gently to warm archival paper (not harsh black!)
        arr = np.asarray(img, dtype=np.float32)
        bg_c = np.array(PAPER, dtype=np.float32)
        arr = arr * fade + bg_c * (1.0 - fade)
        return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    return img

# ---------------------------------------------------------------------------
# MINIMALIST EDITORIAL CHAMBER / FELT PIANO SOUNDTRACK (Zero cheesy EDM)
# ---------------------------------------------------------------------------
def build_editorial_audio(wav_path):
    print("Synthesizing minimalist editorial felt-piano & metronome soundtrack...")
    sr = 48000
    n = int(DURATION * sr)
    t = np.linspace(0, DURATION, n, endpoint=False, dtype=np.float32)
    rng = np.random.default_rng(1958)

    mix = np.zeros(n, dtype=np.float32)
    # Minimalist acoustic felt-piano progression (C major7 -> Am9 -> Fmaj7 -> G6) at 96 BPM
    beat = 60.0 / 96.0
    chords = [
        [261.63, 329.63, 392.00, 493.88],  # Cmaj7
        [220.00, 261.63, 329.63, 493.88],  # Am9
        [174.61, 220.00, 261.63, 329.63],  # Fmaj7
        [196.00, 246.94, 293.66, 329.63],  # G6
    ]
    bar = beat * 4
    note_len = int(bar * 1.15 * sr)
    nt = np.linspace(0, bar * 1.15, note_len, dtype=np.float32)

    for bi in range(int(math.ceil(DURATION / bar))):
        ch = chords[bi % len(chords)]
        # Gentle arpeggiated felt piano (warm fundamental + soft 2nd harmonic)
        for ni, freq in enumerate(ch):
            start_s = bi * bar + ni * (beat * 0.5)
            i0 = int(start_s * sr)
            if i0 >= n:
                break
            i1 = min(n, i0 + note_len)
            lt = nt[:i1 - i0]
            sig = (np.sin(2 * np.pi * freq * lt) + 0.18 * np.sin(2 * np.pi * freq * 2 * lt)) * np.exp(-lt * 1.65) * (1.0 - np.exp(-lt * 45.0)) * 0.09
            mix[i0:i1] += sig

    # Subtle architectural woodblock/metronome tick on every beat
    tk_len = int(0.02 * sr)
    tkt = np.linspace(0, 0.02, tk_len, dtype=np.float32)
    tick = np.sin(2 * np.pi * 1250 * tkt) * np.exp(-tkt * 260) * 0.028
    for bt_s in np.arange(0.0, DURATION - 0.5, beat):
        i0 = int(bt_s * sr)
        i1 = min(n, i0 + tk_len)
        mix[i0:i1] += tick[:i1 - i0]

    # Soft page-turn brush on chapter cuts
    pg_len = int(0.24 * sr)
    pgt = np.linspace(0, 0.24, pg_len, dtype=np.float32)
    pg_n = rng.normal(0, 1, pg_len).astype(np.float32)
    k = np.ones(18, dtype=np.float32) / 18.0
    page = np.convolve(pg_n, k, mode="same") * (np.sin(np.pi * pgt / 0.24) ** 2) * 0.09
    for cut_s in (5.5, 13.5, 21.5, 28.5, 34.0):
        i0 = int(max(0, cut_s - 0.08) * sr)
        i1 = min(n, i0 + pg_len)
        mix[i0:i1] += page[:i1 - i0]

    mix *= np.clip(t / 0.5, 0.0, 1.0) * np.clip((DURATION - t) / 0.7, 0.0, 1.0)
    peak = np.max(np.abs(mix)) + 1e-6
    mix = mix / max(1.0, peak / 0.80)
    pcm = (np.clip(mix, -1.0, 1.0) * 32767).astype(np.int16)
    stereo = np.stack([pcm, pcm], axis=1).reshape(-1)
    with wave.open(wav_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(stereo.tobytes())

# ---------------------------------------------------------------------------
# MAIN RENDER LOOP
# ---------------------------------------------------------------------------
def render_at(bg, t):
    if t < 5.5:
        return render_scene_1(bg, t)
    elif t < 13.5:
        return render_scene_2(bg, t)
    elif t < 21.5:
        return render_scene_3(bg, t)
    elif t < 28.5:
        return render_scene_4(bg, t)
    elif t < 34.0:
        return render_scene_5(bg, t)
    else:
        return render_scene_6(bg, t)

def main():
    bg = build_paper_bg()
    wav_path = os.path.join(OUT_DIR, "audio_swiss_editorial.wav")
    mp4_path = os.path.join(OUT_DIR, "etude_marche_it_swiss_editorial.mp4")
    sheet_path = os.path.join(OUT_DIR, "contact_sheet_swiss_editorial.jpg")

    build_editorial_audio(wav_path)

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe, "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo",
        "-s", f"{W}x{H}", "-pix_fmt", "rgb24", "-r", str(FPS),
        "-i", "-",
        "-i", wav_path,
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        "-c:a", "aac", "-b:a", "192k",
        "-shortest",
        mp4_path,
    ]

    print(f"Rendering {TOTAL_FRAMES} frames ({DURATION}s @ {FPS}fps) -> {mp4_path}")
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    cuts = [5.5, 13.5, 21.5, 28.5, 34.0]
    xfade = 0.25
    sample_times = [0.0, 2.8, 6.5, 9.5, 12.2, 14.8, 17.5, 20.2, 22.8, 25.0, 27.2, 29.8, 32.5, 35.0, 36.4, 37.2]
    sample_frames = {int(round(st * FPS)): st for st in sample_times}
    thumbs = []

    for f in range(TOTAL_FRAMES):
        t = f / FPS
        frame = render_at(bg, t)
        for cut_t in cuts:
            if cut_t <= t < cut_t + xfade:
                prev_f = render_at(bg, cut_t - 0.01)
                frame = Image.blend(prev_f, frame, ease_in_out_cubic((t - cut_t) / xfade))
                break

        proc.stdin.write(frame.tobytes())

        if f in sample_frames:
            th = frame.resize((480, 270), Image.BICUBIC)
            td = ImageDraw.Draw(th)
            td.rectangle([6, 6, 108, 34], fill=INK)
            td.text((12, 10), f"{t:04.1f}s", font=font(F_MONO_BLD, 18), fill=PAPER)
            thumbs.append(th)

        if f % 150 == 0:
            print(f"  Frame {f}/{TOTAL_FRAMES} ({t:.1f}s)")

    proc.stdin.close()
    ret = proc.wait()
    if ret != 0:
        print(f"FFmpeg failed: {ret}", file=sys.stderr)
        sys.exit(ret)

    cols, rows = 4, 4
    sheet = Image.new("RGB", (cols * 480, rows * 270), PAPER)
    for i, th in enumerate(thumbs[:cols * rows]):
        r, c = divmod(i, cols)
        sheet.paste(th, (c * 480, r * 270))
    sheet.save(sheet_path, quality=92)
    print(f"DONE! Video: {mp4_path}\nContact sheet: {sheet_path}")

if __name__ == "__main__":
    main()
