"""
Professional Data-Journalism Video Engine — Étude Marché IT Maroc 2026
Style: Financial Times / Bloomberg / Vox Data Dark Editorial
Data Source: 100% Real First-Party JobHunt OS Data (336 offers, 60 days, 500 IT companies, 63 HR posts)
Output: 1920x1080, 30 fps, 36.0s, H.264 MP4 + synthesized modern analytical soundtrack & data SFX.
"""

import math
import os
import subprocess
import sys
import wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import imageio_ffmpeg

# ---------------------------------------------------------------------------
# CONFIG & PALETTE (Dark Editorial Data-Journalism)
# ---------------------------------------------------------------------------
W, H = 1920, 1080
FPS = 30
DURATION = 36.0
TOTAL_FRAMES = int(DURATION * FPS)  # 1080 frames

BG_DARK    = (10, 15, 29)       # #0A0F1D
BG_CARD    = (17, 25, 43)       # #11192B
BG_CARD_HI = (24, 36, 61)       # #18243D
BORDER     = (38, 53, 84)       # #263554
GRID_LINE  = (26, 38, 62)       # #1A263E

TEXT_WHITE = (244, 247, 252)    # #F4F7FC
TEXT_MUTED = (148, 163, 184)    # #94A3B8
TEXT_DIM   = (100, 116, 139)    # #64748B

ACC_CYAN   = (56, 189, 248)     # #38BDF8 (Primary Data)
ACC_EMER   = (16, 185, 129)     # #10B981 (Growth / Positive / IA)
ACC_AMBER  = (245, 158, 11)     # #F59E0B (Highlight / Peak / Hidden Channel)
ACC_CORAL  = (244, 63, 94)      # #F43F5E (Alert / Gap / Key Peak)
ACC_INDIGO = (129, 140, 248)    # #818CF8 (Secondary)

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT_DIR, exist_ok=True)

# Fonts
F_SANS_BOLD = r"C:\Windows\Fonts\segoeuib.ttf"
F_SANS_REG  = r"C:\Windows\Fonts\segoeui.ttf"
F_SERIF_BLD = r"C:\Windows\Fonts\georgiab.ttf"
F_MONO_BOLD = r"C:\Windows\Fonts\consolab.ttf"

_FONTS = {}
def font(path, size):
    k = (path, int(size))
    if k not in _FONTS:
        _FONTS[k] = ImageFont.truetype(path, int(size))
    return _FONTS[k]

# ---------------------------------------------------------------------------
# EASING HELPERS
# ---------------------------------------------------------------------------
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
    """Smooth spline interpolation through (x, y) data points."""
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
# REAL VERIFIED DATA (from JobHunt OS / market_stats.json / CSV)
# ---------------------------------------------------------------------------
DAYS_DATA = [
    ("Lun", 33, 17, False),
    ("Mar", 27, 14, False),
    ("Mer", 23, 12, False),
    ("Jeu", 46, 24, True),
    ("Ven", 46, 24, True),
    ("Sam", 11,  6, False),
    ("Dim",  5,  3, False),
]

# Exact hour-by-hour 08h..20h from market_stats.json hourExact[8:21]
HOURS_LABELS = ["08h", "09h", "10h", "11h", "12h", "13h", "14h", "15h", "16h", "17h", "18h", "19h", "20h"]
HOURS_VALS   = [1, 5, 1, 5, 4, 4, 6, 3, 3, 8, 2, 9, 1]

STACKS_DATA = [
    ("IA / Data / ML",       44, 13, ACC_EMER),
    ("Java / JEE",           39, 12, ACC_CYAN),
    ("Full-Stack",           25,  7, ACC_CYAN),
    ("DevOps / CI-CD",       24,  7, ACC_AMBER),
    ("Cloud (AWS/Azure)",    23,  7, ACC_AMBER),
    ("Angular",              16,  5, ACC_INDIGO),
    ("React / React.js",     12,  4, ACC_INDIGO),
    ("C# / .NET",            12,  4, TEXT_MUTED),
    ("Spring / Spring Boot", 11,  3, TEXT_MUTED),
    ("TypeScript / JS",      11,  3, TEXT_MUTED),
]

CITIES_DONUT = [
    ("Casablanca / Settat", 55, ACC_CYAN),
    ("National / Remote",   21, ACC_INDIGO),
    ("Rabat / Salé / Kén.", 18, ACC_EMER),
    ("Fès, Tanger, autres",  6, ACC_AMBER),
]

SECTORS_500 = [
    ("Data, Cloud, Cyber & ERP", 164, 33, ACC_CYAN),
    ("Conseil & Ingénierie",     128, 26, ACC_INDIGO),
    ("ESN / SSII & Offshoring",   90, 18, ACC_EMER),
    ("Éditeurs, Tech & Digital",  79, 16, ACC_AMBER),
    ("Télécoms & Banque/FinTech", 39,  8, TEXT_MUTED),
]

TOP_COMPANIES = [
    ("Capgemini",        7, ACC_CYAN),
    ("Sofrecom Maroc",   6, ACC_CYAN),
    ("Devoteam",         6, ACC_CYAN),
    ("ALTEN Maroc",      6, ACC_CYAN),
    ("AFD.Tech",         6, ACC_INDIGO),
    ("Orange Business",  5, ACC_INDIGO),
    ("DXC - CDG",        5, ACC_EMER),
    ("CGI",              4, ACC_EMER),
]

# ---------------------------------------------------------------------------
# PRE-RENDER STATIC DARK EDITORIAL BACKGROUND (fast!)
# ---------------------------------------------------------------------------
def build_background():
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    arr = np.zeros((H, W, 3), dtype=np.float32)
    for c in range(3):
        arr[:, :, c] = BG_DARK[c]

    # Subtle ambient cyan glow top-left + emerald glow bottom-right
    d1 = ((xx / W - 0.16) ** 2) * 1.6 + ((yy / H - 0.12) ** 2)
    d2 = ((xx / W - 0.86) ** 2) * 1.6 + ((yy / H - 0.88) ** 2)
    g1 = np.exp(-d1 * 4.5)
    g2 = np.exp(-d2 * 4.5)
    arr[:, :, 0] += g1 * 10 + g2 * 6
    arr[:, :, 1] += g1 * 28 + g2 * 24
    arr[:, :, 2] += g1 * 48 + g2 * 28

    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    d = ImageDraw.Draw(img)
    # Subtle architectural grid
    for gx in range(80, W, 80):
        d.line([(gx, 0), (gx, H)], fill=(19, 28, 48), width=1)
    for gy in range(80, H, 80):
        d.line([(0, gy), (W, gy)], fill=(19, 28, 48), width=1)
    return img

# ---------------------------------------------------------------------------
# SHARED UI CHROME (Top Editorial Bar + Bottom Progress Timeline)
# ---------------------------------------------------------------------------
def draw_chrome(d, t, chapter_num, chapter_title):
    # Top subtle header bar
    d.line([(72, 74), (W - 72, 74)], fill=BORDER, width=1)
    d.ellipse([72, 34, 84, 46], fill=ACC_CYAN)
    d.text((98, 28), "ÉTUDE MARCHÉ IT · MAROC 2026", font=font(F_MONO_BOLD, 20), fill=TEXT_MUTED)
    if chapter_title:
        ch = f"{chapter_num}  /  {chapter_title}"
        tb = d.textbbox((0, 0), ch, font=font(F_MONO_BOLD, 20))
        d.text((W - 72 - (tb[2] - tb[0]), 28), ch, font=font(F_MONO_BOLD, 20), fill=ACC_CYAN)

    # Bottom progress bar + source footer
    d.text((72, H - 46), "SOURCE : JOBHUNT OS · 336 OFFRES (60J) · 500 ENTREPRISES IT · 63 POSTS RH", font=font(F_MONO_BOLD, 16), fill=TEXT_DIM)
    sig = "AKRAM BENLYAZIDI HASSANI · INGÉNIEUR IT"
    sb = d.textbbox((0, 0), sig, font=font(F_MONO_BOLD, 16))
    d.text((W - 72 - (sb[2] - sb[0]), H - 46), sig, font=font(F_MONO_BOLD, 16), fill=TEXT_DIM)

    # Smooth timeline progress bar at very bottom
    prog = clamp01(t / DURATION)
    d.rectangle([0, H - 6, W, H], fill=(22, 32, 54))
    d.rectangle([0, H - 6, int(W * prog), H], fill=ACC_CYAN)

def draw_card(d, x0, y0, x1, y1, radius=18, fill=BG_CARD, outline=BORDER, width=2):
    d.rounded_rectangle([x0, y0, x1, y1], radius=radius, fill=fill, outline=outline, width=width)

# ---------------------------------------------------------------------------
# SCENE 1 (0.0–5.0s): COLD OPEN & LIVE KPI COUNTERS (Frame 0 Poster!)
# ---------------------------------------------------------------------------
def render_scene_1(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img, "RGBA")
    draw_chrome(d, t, "01", "VUE D'ENSEMBLE")

    # Background decorative animated data wave (always visible even on frame 0!)
    wave_pts = []
    for i in range(42):
        wx = lerp(72, W - 72, i / 41.0)
        wy = 860 - 70 * math.sin(i * 0.35 + t * 1.4) - 45 * math.cos(i * 0.18 - t * 0.8)
        wave_pts.append((wx, wy))
    d.line(wave_pts, fill=(*ACC_CYAN, 65), width=3)

    # Eyebrow badge
    d.rounded_rectangle([72, 128, 560, 174], radius=22, fill=(*ACC_CYAN, 30), outline=(*ACC_CYAN, 140), width=2)
    d.text((98, 138), "ANALYSE DATA-DRIVEN · 60 JOURS AU MAROC", font=font(F_MONO_BOLD, 20), fill=ACC_CYAN)

    # Big Editorial Headline (visible immediately on Frame 0 for LinkedIn thumbnail!)
    d.text((72, 204), "Marché de l'Emploi IT", font=font(F_SERIF_BLD, 86), fill=TEXT_WHITE)
    d.text((72, 304), "Les Vrais Chiffres pour les Ingénieurs.", font=font(F_SANS_BOLD, 56), fill=ACC_CYAN)

    # 3 Animated KPI Cards
    p_roll = ease_out_expo(min(1.0, (t + 0.35) / 1.8))  # Already ~65% rolled on frame 0 for thumbnail clarity
    kpis = [
        (int(round(336 * p_roll)), "OFFRES IT ANALYSÉES", "LinkedIn · Dreamjob · ReKrute · MarocEmploi", ACC_CYAN),
        (int(round(500 * p_roll)), "ENTREPRISES IT MAROC", "16 villes · 132 emails recrutement publics", ACC_EMER),
        (int(round(63 * p_roll)),  "POSTS RH LINKEDIN",   "25 adresses emails RH directes détectées", ACC_AMBER),
    ]
    cw = 560
    gap = 48
    for idx, (val, lbl, sub, col) in enumerate(kpis):
        x0 = 72 + idx * (cw + gap)
        y0 = 440
        y_off = int(lerp(28, 0, ease_out_cubic(min(1.0, (t + 0.2 - idx * 0.15) / 0.55))))
        draw_card(d, x0, y0 + y_off, x0 + cw, y0 + 290 + y_off, radius=20, fill=BG_CARD, outline=(*col, 130), width=2)
        # Top accent stripe
        d.rectangle([x0 + 24, y0 + y_off, x0 + 140, y0 + 6 + y_off], fill=col)
        d.text((x0 + 36, y0 + 36 + y_off), f"{val}", font=font(F_SANS_BOLD, 102), fill=col)
        d.text((x0 + 36, y0 + 168 + y_off), lbl, font=font(F_MONO_BOLD, 24), fill=TEXT_WHITE)
        d.text((x0 + 36, y0 + 214 + y_off), sub, font=font(F_SANS_REG, 20), fill=TEXT_MUTED)

    # Bottom hook teaser
    hook_a = int(255 * ease_out_cubic(max(0.0, (t - 0.8) / 0.6)))
    if hook_a > 5:
        d.text((72, 795), "Quand postuler ? Quelles stacks dominent ? Où sont les vrais postes ? Voici les données.", font=font(F_SANS_BOLD, 30), fill=(*TEXT_WHITE, hook_a))

    return img

# ---------------------------------------------------------------------------
# SCENE 2 (5.0–13.5s): TIMING DE RECRUTEMENT (Bars Jours + Spline 08h-20h)
# ---------------------------------------------------------------------------
def render_scene_2(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img, "RGBA")
    dt = t - 5.0
    draw_chrome(d, t, "02", "TIMING DE PUBLICATION")

    d.text((72, 102), "Le Mythe du Lundi Matin est Faux.", font=font(F_SERIF_BLD, 56), fill=TEXT_WHITE)
    d.text((72, 174), "48 % des offres tombent Jeudi & Vendredi — avec un pic massif entre 17h et 19h (Heure Maroc).", font=font(F_SANS_REG, 26), fill=TEXT_MUTED)

    # LEFT CARD: Days Bar Chart
    lx0, ly0, lx1, ly1 = 72, 236, 920, 965
    draw_card(d, lx0, ly0, lx1, ly1)
    d.text((lx0 + 36, ly0 + 28), "OFFRES PUBLIÉES PAR JOUR (n = 191)", font=font(F_MONO_BOLD, 22), fill=TEXT_WHITE)

    # Highlight badge
    if dt > 1.4:
        ba = int(255 * ease_out_cubic((dt - 1.4) / 0.4))
        d.rounded_rectangle([lx1 - 310, ly0 + 20, lx1 - 28, ly0 + 62], radius=12, fill=(*ACC_AMBER, int(45 * ba / 255)), outline=(*ACC_AMBER, ba), width=2)
        d.text((lx1 - 292, ly0 + 30), "JEU + VEN = 48 %", font=font(F_MONO_BOLD, 20), fill=(*ACC_AMBER, ba))

    base_y = ly1 - 95
    chart_h = 470
    max_day = 50
    # Horizontal gridlines
    for val in (10, 20, 30, 40, 50):
        gy = int(base_y - (val / max_day) * chart_h)
        d.line([(lx0 + 65, gy), (lx1 - 36, gy)], fill=GRID_LINE, width=1)
        d.text((lx0 + 24, gy - 10), str(val), font=font(F_MONO_BOLD, 16), fill=TEXT_DIM)

    bw = 74
    gap = 34
    start_x = lx0 + 92
    for idx, (day, cnt, pct, is_peak) in enumerate(DAYS_DATA):
        p = ease_out_cubic((dt - 0.25 - idx * 0.12) / 0.75)
        bh = int((cnt / max_day) * chart_h * p)
        bx0 = start_x + idx * (bw + gap)
        by0 = base_y - bh
        col = ACC_AMBER if is_peak else ACC_CYAN
        if bh > 4:
            d.rounded_rectangle([bx0, by0, bx0 + bw, base_y], radius=10, fill=(*col, 235 if is_peak else 175))
            # Value label above bar
            lbl = f"{pct}%"
            tb = d.textbbox((0, 0), lbl, font=font(F_MONO_BOLD, 22))
            d.text((bx0 + (bw - (tb[2] - tb[0])) / 2, by0 - 34), lbl, font=font(F_MONO_BOLD, 22), fill=col if is_peak else TEXT_WHITE)
        d.text((bx0 + 16, base_y + 18), day, font=font(F_SANS_BOLD, 22), fill=ACC_AMBER if is_peak else TEXT_MUTED)

    # RIGHT CARD: Smooth Spline Curve 08h -> 20h
    rx0, ry0, rx1, ry1 = 964, 236, W - 72, 965
    draw_card(d, rx0, ry0, rx1, ry1)
    d.text((rx0 + 36, ry0 + 28), "COURBE HORAIRE EXACTE (HEURE MAROC)", font=font(F_MONO_BOLD, 22), fill=TEXT_WHITE)

    # Shaded 17h-19h Golden Window
    gx0, gx1 = rx0 + 78, rx1 - 48
    gy_base = ry1 - 95
    g_h = 470
    max_hr = 10.0

    # Gridlines
    for val in (2, 4, 6, 8, 10):
        gy = int(gy_base - (val / max_hr) * g_h)
        d.line([(gx0, gy), (gx1, gy)], fill=GRID_LINE, width=1)
        d.text((rx0 + 30, gy - 10), str(val), font=font(F_MONO_BOLD, 16), fill=TEXT_DIM)

    # Highlight zone 17h (idx 9) to 19h (idx 11)
    n_pts = len(HOURS_VALS)
    x_17 = lerp(gx0, gx1, 9 / (n_pts - 1))
    x_19 = lerp(gx0, gx1, 11 / (n_pts - 1))
    if dt > 2.4:
        za = int(255 * ease_out_cubic((dt - 2.4) / 0.5))
        d.rectangle([x_17 - 16, ry0 + 100, x_19 + 16, gy_base], fill=(*ACC_CORAL, int(36 * za / 255)))
        d.line([(x_17 - 16, ry0 + 100), (x_17 - 16, gy_base)], fill=(*ACC_CORAL, int(140 * za / 255)), width=2)
        d.line([(x_19 + 16, ry0 + 100), (x_19 + 16, gy_base)], fill=(*ACC_CORAL, int(140 * za / 255)), width=2)
        d.rounded_rectangle([x_17 - 95, ry0 + 96, x_19 + 30, ry0 + 144], radius=10, fill=(*ACC_CORAL, int(230 * za / 255)))
        d.text((x_17 - 78, ry0 + 108), "PIC 17h–19h : 37 %", font=font(F_MONO_BOLD, 20), fill=TEXT_WHITE)

    # Compute spline points
    raw_pts = []
    for i, v in enumerate(HOURS_VALS):
        px = lerp(gx0, gx1, i / (n_pts - 1))
        py = gy_base - (v / max_hr) * g_h
        raw_pts.append((px, py))
        if i % 2 == 0 or i in (9, 11):
            d.text((px - 18, gy_base + 18), HOURS_LABELS[i], font=font(F_MONO_BOLD, 18), fill=ACC_CORAL if i in (9, 11) else TEXT_MUTED)

    spline = catmull_rom(raw_pts, samples_per_seg=12)
    curve_prog = ease_out_cubic((dt - 0.6) / 2.2)
    max_idx = max(2, int(len(spline) * curve_prog))
    shown_spline = spline[:max_idx]

    if len(shown_spline) >= 2:
        # Translucent area polygon under spline
        poly = [(shown_spline[0][0], gy_base)] + shown_spline + [(shown_spline[-1][0], gy_base)]
        d.polygon(poly, fill=(*ACC_CYAN, 42))
        # Glowing thick spline curve
        d.line(shown_spline, fill=(*ACC_CYAN, 95), width=11, joint="curve")
        d.line(shown_spline, fill=(*ACC_CYAN, 255), width=5, joint="curve")

    # Nodes on revealed data points
    for i, (px, py) in enumerate(raw_pts):
        if i / (n_pts - 1) <= curve_prog:
            is_pk = i in (9, 11)
            r = 9 if is_pk else 5
            col = ACC_CORAL if is_pk else ACC_CYAN
            d.ellipse([px - r, py - r, px + r, py + r], fill=col, outline=TEXT_WHITE, width=2)
            if is_pk:
                d.text((px - 14, py - 38), str(HOURS_VALS[i]), font=font(F_MONO_BOLD, 22), fill=ACC_CORAL)

    # Bottom insight strip
    if dt > 3.2:
        ia = int(255 * ease_out_cubic((dt - 3.2) / 0.5))
        d.text((rx0 + 36, ry1 - 48), "> Stratégie : postulez Jeu–Ven entre 17h30 et 20h = Top 5 des CV à 9h le lendemain.", font=font(F_SANS_BOLD, 20), fill=(*ACC_AMBER, ia))

    return img

# ---------------------------------------------------------------------------
# SCENE 3 (13.5–21.5s): BATAILLE DES STACKS TECHNIQUES (Animated Bar Race)
# ---------------------------------------------------------------------------
def render_scene_3(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img, "RGBA")
    dt = t - 13.5
    draw_chrome(d, t, "03", "STACKS & COMPÉTENCES")

    d.text((72, 102), "La Bataille des Stacks Techniques.", font=font(F_SERIF_BLD, 56), fill=TEXT_WHITE)
    d.text((72, 174), "IA / Data prend la tête, Java / Angular restent le socle entreprise, DevOps & Cloud deviennent standards.", font=font(F_SANS_REG, 26), fill=TEXT_MUTED)

    # Main Left Panel: Top 10 horizontal bars
    lx0, ly0, lx1, ly1 = 72, 236, 1270, 975
    draw_card(d, lx0, ly0, lx1, ly1)

    bar_x0 = lx0 + 295
    max_bw = 740
    row_h = 68
    top_y = ly0 + 34

    for idx, (name, cnt, pct, col) in enumerate(STACKS_DATA):
        p = ease_out_cubic((dt - 0.15 - idx * 0.11) / 0.85)
        y = top_y + idx * row_h
        # Label
        d.text((lx0 + 32, y + 10), name, font=font(F_SANS_BOLD, 24), fill=TEXT_WHITE if idx < 5 else TEXT_MUTED)
        # Track background
        d.rounded_rectangle([bar_x0, y + 8, bar_x0 + max_bw, y + 46], radius=8, fill=(22, 33, 56))
        # Animated filled bar
        bw = int((cnt / 46.0) * max_bw * p)
        if bw > 6:
            d.rounded_rectangle([bar_x0, y + 8, bar_x0 + bw, y + 46], radius=8, fill=(*col, 235))
        # Live rolling percentage + count
        cur_pct = int(round(pct * p))
        cur_cnt = int(round(cnt * p))
        if p > 0.05:
            d.text((bar_x0 + bw + 18, y + 10), f"{cur_pct}%  ({cur_cnt})", font=font(F_MONO_BOLD, 22), fill=col)

    # Right Panel: 3 Strategic Insight Cards
    rx0, rx1 = 1310, W - 72
    insights = [
        ("01 · IA / DATA #1", "44 offres (13 %)", "L'IA, la Data et le ML dépassent Java en volume brut sur 60 jours.", ACC_EMER, 1.0),
        ("02 · ANGULAR > REACT", "16 vs 12 offres", "En grands comptes au Maroc, Angular + Java/Spring Boot reste le duo roi.", ACC_CYAN, 2.0),
        ("03 · SOCLE DEVOPS", "DevOps 7% + Cloud 7%", "Docker, CI/CD et AWS/Azure sont plus demandés que React seul.", ACC_AMBER, 3.0),
    ]
    for i, (tag, metric, desc, col, st_t) in enumerate(insights):
        p = ease_out_cubic((dt - st_t) / 0.55)
        if p <= 0.01:
            continue
        cy0 = 236 + i * 255 + int(lerp(24, 0, p))
        cy1 = cy0 + 230
        a = int(255 * p)
        draw_card(d, rx0, cy0, rx1, cy1, fill=BG_CARD, outline=(*col, int(160 * p)), width=2)
        d.rectangle([rx0 + 24, cy0, rx0 + 130, cy0 + 5], fill=(*col, a))
        d.text((rx0 + 28, cy0 + 22), tag, font=font(F_MONO_BOLD, 20), fill=(*col, a))
        d.text((rx0 + 28, cy0 + 58), metric, font=font(F_SANS_BOLD, 38), fill=(*TEXT_WHITE, a))
        # Wrap short desc into 2 lines
        words = desc.split(" ")
        mid = len(words) // 2 + 1
        d.text((rx0 + 28, cy0 + 124), " ".join(words[:mid]), font=font(F_SANS_REG, 22), fill=(*TEXT_MUTED, a))
        d.text((rx0 + 28, cy0 + 156), " ".join(words[mid:]), font=font(F_SANS_REG, 22), fill=(*TEXT_MUTED, a))

    return img

# ---------------------------------------------------------------------------
# SCENE 4 (21.5–27.5s): GÉOGRAPHIE, REMOTE & EFFET SABLIER (Donut + Sectors)
# ---------------------------------------------------------------------------
def render_scene_4(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img, "RGBA")
    dt = t - 21.5
    draw_chrome(d, t, "04", "GÉOGRAPHIE & SÉNIORITÉ")

    d.text((72, 102), "73 % sur l'Axe Casa–Rabat, 26 % en Remote.", font=font(F_SERIF_BLD, 54), fill=TEXT_WHITE)
    d.text((72, 174), "Et une polarisation en sablier : les offres Junior (28 %) égalent presque les offres Senior (27 %).", font=font(F_SANS_REG, 26), fill=TEXT_MUTED)

    # LEFT CARD: Animated Donut Chart (Cities) + Remote Pill
    lx0, ly0, lx1, ly1 = 72, 236, 940, 965
    draw_card(d, lx0, ly0, lx1, ly1)
    d.text((lx0 + 36, ly0 + 28), "RÉPARTITION GÉOGRAPHIQUE (336 OFFRES)", font=font(F_MONO_BOLD, 22), fill=TEXT_WHITE)

    cx, cy = lx0 + 275, ly0 + 345
    r_out, r_in = 195, 118
    sweep = ease_out_cubic((dt - 0.15) / 1.4) * 360.0
    ang = -90.0
    for lbl, pct, col in CITIES_DONUT:
        seg_deg = (pct / 100.0) * 360.0
        draw_deg = min(seg_deg, max(0.0, sweep - (ang + 90.0)))
        if draw_deg > 0.5:
            d.pieslice([cx - r_out, cy - r_out, cx + r_out, cy + r_out], ang, ang + draw_deg, fill=(*col, 235))
        ang += seg_deg
    # Cut inner donut hole
    d.ellipse([cx - r_in, cy - r_in, cx + r_in, cy + r_in], fill=BG_CARD)
    d.text((cx - 72, cy - 42), "73%", font=font(F_SANS_BOLD, 74), fill=TEXT_WHITE)
    d.text((cx - 78, cy + 42), "CASA + RABAT", font=font(F_MONO_BOLD, 18), fill=ACC_CYAN)

    # Legend on right of donut
    leg_x = lx0 + 515
    for i, (lbl, pct, col) in enumerate(CITIES_DONUT):
        ly = ly0 + 185 + i * 80
        d.rounded_rectangle([leg_x, ly + 8, leg_x + 22, ly + 30], radius=5, fill=col)
        d.text((leg_x + 36, ly), f"{pct}%", font=font(F_SANS_BOLD, 30), fill=TEXT_WHITE)
        d.text((leg_x + 36, ly + 36), lbl, font=font(F_SANS_REG, 19), fill=TEXT_MUTED)

    # Bottom Remote / Hybrid Strip
    d.rounded_rectangle([lx0 + 36, ly1 - 115, lx1 - 36, ly1 - 32], radius=14, fill=BG_CARD_HI, outline=(*ACC_EMER, 120), width=2)
    d.text((lx0 + 64, ly1 - 92), "MODES DE TRAVAIL :", font=font(F_MONO_BOLD, 20), fill=TEXT_MUTED)
    d.text((lx0 + 305, ly1 - 96), "26 % REMOTE (88)", font=font(F_SANS_BOLD, 26), fill=ACC_EMER)
    d.text((lx0 + 575, ly1 - 96), "8 % HYBRIDE (26)", font=font(F_SANS_BOLD, 26), fill=ACC_CYAN)

    # RIGHT TOP CARD: Effet Sablier Séniorité
    rx0, rx1 = 980, W - 72
    draw_card(d, rx0, 236, rx1, 560)
    d.text((rx0 + 36, 264), "EFFET SABLIER : SÉNIORITÉ (336 OFFRES)", font=font(F_MONO_BOLD, 22), fill=TEXT_WHITE)

    sen_rows = [
        ("Junior / Débutant (0–2 ans)", 94, 28, ACC_EMER),
        ("Senior / Lead / Archi (5+)",  90, 27, ACC_CORAL),
        ("Confirmé explicite (2–5)",     3,  1, ACC_AMBER),
        ("Non spécifié dans le titre", 149, 44, TEXT_DIM),
    ]
    for i, (lbl, cnt, pct, col) in enumerate(sen_rows):
        p = ease_out_cubic((dt - 0.3 - i * 0.14) / 0.7)
        y = 322 + i * 54
        d.text((rx0 + 36, y), lbl, font=font(F_SANS_BOLD, 21), fill=TEXT_WHITE if i < 2 else TEXT_MUTED)
        bx0 = rx0 + 365
        bw = int((pct / 46.0) * 340 * p)
        d.rounded_rectangle([bx0, y + 4, bx0 + 340, y + 32], radius=6, fill=(22, 33, 56))
        if bw > 4:
            d.rounded_rectangle([bx0, y + 4, bx0 + bw, y + 32], radius=6, fill=col)
        d.text((bx0 + 356, y), f"{pct}% ({cnt})", font=font(F_MONO_BOLD, 20), fill=col)

    # RIGHT BOTTOM CARD: Structure des 500 Entreprises IT
    draw_card(d, rx0, 594, rx1, 965)
    d.text((rx0 + 36, 622), "ÉCOSYSTÈME : 500 ENTREPRISES IT MAROC", font=font(F_MONO_BOLD, 22), fill=TEXT_WHITE)
    for i, (sec, cnt, pct, col) in enumerate(SECTORS_500):
        p = ease_out_cubic((dt - 0.8 - i * 0.12) / 0.7)
        y = 678 + i * 52
        d.text((rx0 + 36, y), sec, font=font(F_SANS_BOLD, 21), fill=TEXT_WHITE)
        bx0 = rx0 + 365
        bw = int((cnt / 170.0) * 340 * p)
        d.rounded_rectangle([bx0, y + 4, bx0 + 340, y + 30], radius=6, fill=(22, 33, 56))
        if bw > 4:
            d.rounded_rectangle([bx0, y + 4, bx0 + bw, y + 30], radius=6, fill=col)
        d.text((bx0 + 356, y), f"{cnt} ({pct}%)", font=font(F_MONO_BOLD, 20), fill=col)

    return img

# ---------------------------------------------------------------------------
# SCENE 5 (27.5–32.5s): TOP RECRUTEURS & LE CANAL CACHÉ
# ---------------------------------------------------------------------------
def render_scene_5(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img, "RGBA")
    dt = t - 27.5
    draw_chrome(d, t, "05", "RECRUTEURS & CANAL CACHÉ")

    d.text((72, 102), "Qui Recrute — et le Canal Caché Hors ATS.", font=font(F_SERIF_BLD, 54), fill=TEXT_WHITE)
    d.text((72, 174), "Les grands cabinets & ESN dominent le volume, mais les emails directs offrent zéro file d'attente.", font=font(F_SANS_REG, 26), fill=TEXT_MUTED)

    # LEFT CARD: Top 8 Active Recruiters
    lx0, ly0, lx1, ly1 = 72, 236, 1020, 965
    draw_card(d, lx0, ly0, lx1, ly1)
    d.text((lx0 + 36, ly0 + 28), "TOP RECRUTEURS ACTIFS (60 JOURS)", font=font(F_MONO_BOLD, 22), fill=TEXT_WHITE)

    for i, (comp, cnt, col) in enumerate(TOP_COMPANIES):
        p = ease_out_cubic((dt - 0.12 - i * 0.1) / 0.65)
        y = ly0 + 95 + i * 74
        d.text((lx0 + 36, y + 8), f"#{i+1}", font=font(F_MONO_BOLD, 22), fill=TEXT_DIM)
        d.text((lx0 + 92, y + 6), comp, font=font(F_SANS_BOLD, 26), fill=TEXT_WHITE)
        bx0 = lx0 + 375
        bw = int((cnt / 7.5) * 440 * p)
        d.rounded_rectangle([bx0, y + 6, bx0 + 440, y + 44], radius=8, fill=(22, 33, 56))
        if bw > 6:
            d.rounded_rectangle([bx0, y + 6, bx0 + bw, y + 44], radius=8, fill=col)
        d.text((bx0 + 458, y + 8), f"{cnt} offres", font=font(F_MONO_BOLD, 22), fill=col)

    # RIGHT CARD: Le Canal Caché (Direct HR Emails)
    rx0, ry0, rx1, ry1 = 1060, 236, W - 72, 965
    draw_card(d, rx0, ry0, rx1, ry1, fill=BG_CARD, outline=(*ACC_AMBER, 165), width=2)
    d.rectangle([rx0 + 36, ry0, rx0 + 220, ry0 + 6], fill=ACC_AMBER)
    d.text((rx0 + 36, ry0 + 32), "LE CANAL CACHÉ (HORS ATS)", font=font(F_MONO_BOLD, 24), fill=ACC_AMBER)

    p1 = ease_out_expo((dt - 0.4) / 1.2)
    p2 = ease_out_expo((dt - 0.9) / 1.2)

    # Block 1: 132 public emails
    d.rounded_rectangle([rx0 + 36, ry0 + 100, rx1 - 36, ry0 + 360], radius=16, fill=BG_CARD_HI)
    d.text((rx0 + 68, ry0 + 124), f"{int(round(132 * p1))}", font=font(F_SANS_BOLD, 108), fill=ACC_AMBER)
    d.text((rx0 + 310, ry0 + 146), "EMAILS PUBLICS", font=font(F_SANS_BOLD, 32), fill=TEXT_WHITE)
    d.text((rx0 + 310, ry0 + 190), "sur 500 entreprises IT", font=font(F_SANS_REG, 24), fill=TEXT_MUTED)
    d.text((rx0 + 310, ry0 + 226), "soit 26,4 % en accès direct", font=font(F_MONO_BOLD, 20), fill=ACC_EMER)

    # Block 2: 25 direct HR emails in 63 posts
    d.rounded_rectangle([rx0 + 36, ry0 + 392, rx1 - 36, ry0 + 652], radius=16, fill=BG_CARD_HI)
    d.text((rx0 + 68, ry0 + 416), f"{int(round(25 * p2))}", font=font(F_SANS_BOLD, 108), fill=ACC_EMER)
    d.text((rx0 + 260, ry0 + 438), "EMAILS RH DIRECTS", font=font(F_SANS_BOLD, 32), fill=TEXT_WHITE)
    d.text((rx0 + 260, ry0 + 482), "dans 63 posts LinkedIn récents", font=font(F_SANS_REG, 24), fill=TEXT_MUTED)
    d.text((rx0 + 260, ry0 + 518), "40 % des posts RH donnent un mail", font=font(F_MONO_BOLD, 20), fill=ACC_CYAN)

    return img

# ---------------------------------------------------------------------------
# SCENE 6 (32.5–36.0s): VERDICT & CTA LINKEDIN VIRAL
# ---------------------------------------------------------------------------
def render_scene_6(bg, t):
    img = bg.copy()
    d = ImageDraw.Draw(img, "RGBA")
    dt = t - 32.5
    draw_chrome(d, t, "06", "SYNTHÈSE & ACTION")

    d.text((72, 120), "3 Règles d'Or pour Décrocher un Poste IT en 2026", font=font(F_SERIF_BLD, 56), fill=TEXT_WHITE)

    rules = [
        ("01", "CIBLEZ JEU–VEN · 17h30–20h", "48 % des offres tombent en fin de semaine avec un pic à 19h.", ACC_CYAN),
        ("02", "COUPLEZ DEV + CLOUD / IA", "Java/Angular/React + Docker/CI-CD + IA/Data = profil introuvable.", ACC_EMER),
        ("03", "PASSEZ PAR LE CANAL DIRECT", "Complétez les portails par les emails RH directs des posts LinkedIn.", ACC_AMBER),
    ]
    for i, (num, title, sub, col) in enumerate(rules):
        p = ease_out_cubic((dt - i * 0.22) / 0.5)
        if p <= 0.01:
            continue
        y0 = 235 + i * 145 + int(lerp(20, 0, p))
        a = int(255 * p)
        draw_card(d, 72, y0, W - 72, y0 + 120, radius=16, fill=BG_CARD, outline=(*col, int(140 * p)), width=2)
        d.text((112, y0 + 26), num, font=font(F_MONO_BOLD, 50), fill=(*col, a))
        d.text((215, y0 + 22), title, font=font(F_SANS_BOLD, 32), fill=(*TEXT_WHITE, a))
        d.text((215, y0 + 68), sub, font=font(F_SANS_REG, 24), fill=(*TEXT_MUTED, a))

    # Viral CTA Banner
    p_cta = ease_out_cubic((dt - 0.75) / 0.55)
    if p_cta > 0.01:
        a = int(255 * p_cta)
        d.rounded_rectangle([72, 710, W - 72, 925], radius=22, fill=(*ACC_CYAN, int(30 * p_cta)), outline=(*ACC_CYAN, a), width=3)
        cta1 = "VOUS VOULEZ L'ÉTUDE COMPLÈTE + LA LISTE DES 500 ENTREPRISES ?"
        tb1 = d.textbbox((0, 0), cta1, font=font(F_SANS_BOLD, 34))
        d.text(((W - (tb1[2] - tb1[0])) / 2, 748), cta1, font=font(F_SANS_BOLD, 34), fill=(*TEXT_WHITE, a))

        cta2 = "COMMENTEZ « ÉTUDE » SOUS CE POST"
        tb2 = d.textbbox((0, 0), cta2, font=font(F_MONO_BOLD, 48))
        d.text(((W - (tb2[2] - tb2[0])) / 2, 818), cta2, font=font(F_MONO_BOLD, 48), fill=(*ACC_AMBER, a))

    # Gentle fade out in final 0.4s
    if t > DURATION - 0.4:
        fade = 1.0 - clamp01((t - (DURATION - 0.4)) / 0.4)
        arr = (np.asarray(img, dtype=np.float32) * fade).astype(np.uint8)
        return Image.fromarray(arr)
    return img

# ---------------------------------------------------------------------------
# PROCEDURAL MODERN ANALYTICAL SOUNDTRACK & DATA FOLEY SFX
# ---------------------------------------------------------------------------
def build_audio(wav_path):
    print("Synthesizing modern Bloomberg/Vox analytical soundtrack & data SFX...")
    sr = 48000
    n = int(DURATION * sr)
    t = np.linspace(0, DURATION, n, endpoint=False, dtype=np.float32)
    rng = np.random.default_rng(2026)

    # Modern clean 112 BPM subtle electronic/editorial pulse (Dm9 -> Bbmaj7 -> Fmaj7 -> Csus4)
    bpm = 112.0
    beat = 60.0 / bpm
    chords = [
        (146.83, 174.61, 220.00, 261.63),  # Dm7
        (116.54, 146.83, 174.61, 220.00),  # Bbmaj7
        (174.61, 220.00, 261.63, 329.63),  # Fmaj7
        (130.81, 174.61, 196.00, 261.63),  # Csus4
    ]
    mix = np.zeros(n, dtype=np.float32)

    # Warm pad chords (4 beats per chord)
    chord_dur = beat * 4
    num_chords = int(math.ceil(DURATION / chord_dur))
    for ci in range(num_chords):
        c0 = ci * chord_dur
        i0 = int(c0 * sr)
        i1 = min(n, int((c0 + chord_dur) * sr))
        lt = np.linspace(0, (i1 - i0) / sr, i1 - i0, endpoint=False, dtype=np.float32)
        env = np.sin(np.pi * lt / chord_dur) ** 0.45
        freqs = chords[ci % len(chords)]
        pad = sum(np.sin(2 * np.pi * f * lt) for f in freqs) * 0.045 * env
        bass = np.sin(2 * np.pi * (freqs[0] * 0.5) * lt) * 0.11 * env
        mix[i0:i1] += pad + bass

    # Crisp analytical marimba/pluck pulse every 1/2 beat
    pluck_len = int(0.14 * sr)
    pt = np.linspace(0, 0.14, pluck_len, dtype=np.float32)
    step_s = beat * 0.5
    for idx, st in enumerate(np.arange(0.0, DURATION - 0.5, step_s)):
        freqs = chords[int(st / chord_dur) % len(chords)]
        f = freqs[idx % len(freqs)] * 2.0
        pl = (np.sin(2 * np.pi * f * pt) + 0.3 * np.sin(2 * np.pi * f * 2 * pt)) * np.exp(-pt * 24) * 0.042
        i0 = int(st * sr)
        i1 = min(n, i0 + pluck_len)
        mix[i0:i1] += pl[:i1 - i0]

    # Soft scene transition whooshes (5.0, 13.5, 21.5, 27.5, 32.5)
    w_len = int(0.35 * sr)
    wt = np.linspace(0, 0.35, w_len, dtype=np.float32)
    wn = rng.normal(0, 1, w_len).astype(np.float32)
    k = np.ones(24, dtype=np.float32) / 24.0
    whoosh = np.convolve(wn, k, mode="same") * (np.sin(np.pi * wt / 0.35) ** 2) * 0.16
    for ts in (5.0, 13.5, 21.5, 27.5, 32.5):
        i0 = int(max(0, ts - 0.12) * sr)
        i1 = min(n, i0 + w_len)
        mix[i0:i1] += whoosh[:i1 - i0]

    # Crisp data chime pings on key insights
    ch_len = int(0.28 * sr)
    ct = np.linspace(0, 0.28, ch_len, dtype=np.float32)
    chime = (np.sin(2 * np.pi * 880 * ct) + 0.4 * np.sin(2 * np.pi * 1318.5 * ct)) * np.exp(-ct * 12) * 0.09
    for ts in (0.1, 6.4, 7.5, 14.5, 22.8, 28.2, 33.25):
        i0 = int(ts * sr)
        i1 = min(n, i0 + ch_len)
        mix[i0:i1] += chime[:i1 - i0]

    # Fade in & out
    mix *= np.clip(t / 0.5, 0.0, 1.0) * np.clip((DURATION - t) / 0.7, 0.0, 1.0)
    peak = np.max(np.abs(mix)) + 1e-6
    mix = mix / max(1.0, peak / 0.82)
    pcm = (np.clip(mix, -1.0, 1.0) * 32767).astype(np.int16)
    stereo = np.stack([pcm, pcm], axis=1).reshape(-1)
    with wave.open(wav_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(stereo.tobytes())

# ---------------------------------------------------------------------------
# MAIN RENDER LOOP (with smooth 0.3s crossfades between scenes!)
# ---------------------------------------------------------------------------
def render_at_time(bg, t):
    if t < 5.0:
        return render_scene_1(bg, t)
    elif t < 13.5:
        return render_scene_2(bg, t)
    elif t < 21.5:
        return render_scene_3(bg, t)
    elif t < 27.5:
        return render_scene_4(bg, t)
    elif t < 32.5:
        return render_scene_5(bg, t)
    else:
        return render_scene_6(bg, t)

def main():
    bg = build_background()
    wav_path = os.path.join(OUT_DIR, "audio_market_study.wav")
    mp4_path = os.path.join(OUT_DIR, "etude_marche_it_maroc_2026.mp4")
    sheet_path = os.path.join(OUT_DIR, "contact_sheet_market_study.jpg")

    build_audio(wav_path)

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe, "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo",
        "-s", f"{W}x{H}", "-pix_fmt", "rgb24", "-r", str(FPS),
        "-i", "-",
        "-i", wav_path,
        "-c:v", "libx264", "-preset", "medium", "-crf", "19",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        "-c:a", "aac", "-b:a", "192k",
        "-shortest",
        mp4_path,
    ]

    print(f"Rendering {TOTAL_FRAMES} frames ({DURATION}s @ {FPS}fps) -> {mp4_path}")
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    cuts = [5.0, 13.5, 21.5, 27.5, 32.5]
    xfade = 0.25

    thumbs = []
    sample_times = [0.0, 2.5, 6.0, 8.5, 11.5, 14.5, 17.5, 20.0, 22.5, 24.5, 26.5, 28.5, 30.5, 33.0, 34.5, 35.4]
    sample_frames = {int(round(st * FPS)): st for st in sample_times}

    for f in range(TOTAL_FRAMES):
        t = f / FPS
        frame = render_at_time(bg, t)

        # Smooth crossfade across scene cuts
        for cut_t in cuts:
            if cut_t <= t < cut_t + xfade:
                prev_f = render_at_time(bg, cut_t - 0.01)
                alpha = ease_in_out_cubic((t - cut_t) / xfade)
                frame = Image.blend(prev_f, frame, alpha)
                break

        proc.stdin.write(frame.tobytes())

        if f in sample_frames:
            th = frame.resize((480, 270), Image.BICUBIC)
            td = ImageDraw.Draw(th)
            td.rectangle([6, 6, 108, 34], fill=(0, 0, 0))
            td.text((12, 10), f"{t:04.1f}s", font=font(F_MONO_BOLD, 18), fill=(255, 255, 255))
            thumbs.append(th)

        if f % 120 == 0:
            print(f"  Frame {f}/{TOTAL_FRAMES} ({t:.1f}s)")

    proc.stdin.close()
    ret = proc.wait()
    if ret != 0:
        print(f"FFmpeg failed with code {ret}", file=sys.stderr)
        sys.exit(ret)

    cols, rows = 4, 4
    sheet = Image.new("RGB", (cols * 480, rows * 270), (10, 15, 29))
    for i, th in enumerate(thumbs[:cols * rows]):
        r, c = divmod(i, cols)
        sheet.paste(th, (c * 480, r * 270))
    sheet.save(sheet_path, quality=92)
    print(f"DONE! Video: {mp4_path}\nContact sheet: {sheet_path}")

if __name__ == "__main__":
    main()
