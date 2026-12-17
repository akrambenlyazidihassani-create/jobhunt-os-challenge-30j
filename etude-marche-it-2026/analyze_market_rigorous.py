"""
Rigorous Data Analyst Pipeline — IT Job Market Study (Morocco)
Operates ONLY on the homogeneous job-postings corpus (deep_linkedin.json + deep_portals.json).
Does NOT mix heterogeneous directories (no 500-company static CSV, no separate HR posts).
Outputs verified, deduplicated, noise-filtered statistics & cross-tabulations to clean_analysis.json.
"""

import json
import os
import re
from collections import Counter, defaultdict
from datetime import datetime

BASE = r"c:\Users\Legion\Downloads\Challenge finding job\jobfinder"
OUT_DIR = r"c:\Users\Legion\Downloads\Challenge finding job\etude-marche-it-2026"
os.makedirs(OUT_DIR, exist_ok=True)

with open(os.path.join(BASE, "deep_linkedin.json"), encoding="utf-8") as f:
    li = json.load(f)
with open(os.path.join(BASE, "deep_portals.json"), encoding="utf-8") as f:
    po = json.load(f)
with open(os.path.join(BASE, "market_stats.json"), encoding="utf-8") as f:
    ms = json.load(f)

raw_all = li + po

# ---------------------------------------------------------------------------
# 1. DATA QUALITY AUDIT & CLEANING
# ---------------------------------------------------------------------------
noise_removed = []
dupes_removed = []
seen_keys = set()
clean = []

for rec in raw_all:
    src = (rec.get("source") or "Unknown").strip()
    title = (rec.get("title") or "").strip()
    comp = (rec.get("company") or "").strip()
    url = (rec.get("url") or "").strip()
    loc = (rec.get("location") or "").strip()
    blob = " ".join([
        title, comp, loc,
        str(rec.get("descriptionSnippet") or ""),
        str(rec.get("details") or ""),
        str(rec.get("raw") or ""),
    ])
    blob_l = blob.lower()

    # Noise filter: portal self-promotion / generic spontaneous application banners
    if "candidature spontanée" in title.lower() and comp.lower() in ("rekrute", "rekrute.com", ""):
        noise_removed.append((src, comp, title))
        continue

    # Deduplication by normalized (title, company) or url
    key = (re.sub(r"\W+", "", title.lower())[:50], re.sub(r"\W+", "", comp.lower())[:30])
    if key in seen_keys and key[0]:
        dupes_removed.append((src, comp, title))
        continue
    seen_keys.add(key)

    # Extract ISO date if present (LinkedIn postedDate or Dreamjob/ReKrute/MarocEmploi dates)
    iso_date = None
    pd = (rec.get("postedDate") or "").strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}", pd):
        iso_date = pd[:10]
    else:
        # Try DD/MM/YYYY in raw/details
        m = re.search(r"\b(\d{2})/(\d{2})/(202\d)\b", blob)
        if m:
            iso_date = f"{m.group(3)}-{m.group(2)}-{m.group(1)}"

    # Classify seniority
    t_l = title.lower()
    if any(k in t_l for k in ["senior", "lead", "architect", "principal", "staff", "confirmé/senior", "expert", "chef de projet", "manager", "head of"]):
        sen = "Senior / Lead (5+ ans)"
    elif any(k in t_l for k in ["junior", "débutant", "debutant", "stage", "stagiaire", "pfe", "intern", "graduate", "jeune diplômé", "jeune diplome", "0-2"]):
        sen = "Junior / Stage (0-2 ans)"
    elif any(k in t_l for k in ["confirmé", "confirme", "intermédiaire", "mid", "2-5", "3-5"]):
        sen = "Confirmé (2-5 ans)"
    else:
        sen = "Non spécifié"

    # Classify work mode
    if any(k in blob_l for k in ["remote", "télétravail", "teletravail", "à distance", "a distance", "full remote"]):
        wmode = "Remote"
    elif any(k in blob_l for k in ["hybride", "hybrid"]):
        wmode = "Hybride"
    elif any(k in blob_l for k in ["présentiel", "presentiel", "on-site", "sur site"]):
        wmode = "Présentiel"
    else:
        wmode = "Non précisé"

    # Classify city
    if any(k in blob_l for k in ["casablanca", "casa", "settat", "bouskoura", "mohammedia", "nouaceur"]):
        city = "Casablanca-Settat"
    elif any(k in blob_l for k in ["rabat", "salé", "sale", "témara", "temara", "kénitra", "kenitra", "technopolis", "skhirat"]):
        city = "Rabat-Salé-Kénitra"
    elif any(k in blob_l for k in ["tanger", "tétouan", "tetouan"]):
        city = "Tanger-Tétouan"
    elif any(k in blob_l for k in ["marrakech", "agadir", "benguerir"]):
        city = "Marrakech-Agadir"
    elif any(k in blob_l for k in ["fès", "fes", "meknès", "meknes", "oujda"]):
        city = "Fès-Meknès-Oujda"
    else:
        city = "Maroc / Non précisé"

    # Detect skills
    SKILL_PATTERNS = {
        "IA / Data / ML": r"\b(ia|ai|data|machine learning|deep learning|llm|nlp|genai|mlops|analytics|power bi|bi)\b",
        "Java / JEE": r"\b(java|jee|j2ee|jvm)\b",
        "Spring Boot": r"\b(spring|spring boot|springboot)\b",
        "DevOps / CI-CD": r"\b(devops|ci/cd|cicd|jenkins|gitlab ci|github actions|terraform|ansible)\b",
        "Cloud": r"\b(aws|azure|gcp|cloud)\b",
        "Full-Stack": r"\b(full[\s\-]?stack)\b",
        "Angular": r"\b(angular)\b",
        "React": r"\b(react|reactjs|react\.js|next\.js|nextjs)\b",
        "C# / .NET": r"\b(c#|\.net|dotnet|asp\.net)\b",
        "TypeScript / JS": r"\b(typescript|javascript|node\.js|nodejs)\b",
        "Docker / K8s": r"\b(docker|kubernetes|k8s)\b",
        "Python": r"\b(python|django|fastapi|flask)\b",
        "SQL / NoSQL": r"\b(sql|postgresql|postgres|mysql|oracle|mongodb)\b",
        "PHP / Symfony": r"\b(php|symfony|laravel)\b",
    }
    skills = [sk for sk, pat in SKILL_PATTERNS.items() if re.search(pat, blob_l)]

    clean.append({
        "source": src,
        "title": title,
        "company": comp,
        "date": iso_date,
        "seniority": sen,
        "workMode": wmode,
        "city": city,
        "skills": skills,
    })

# ---------------------------------------------------------------------------
# 2. EXACT DATE WINDOW & STATISTICAL DISTRIBUTIONS
# ---------------------------------------------------------------------------
dates = sorted([r["date"] for r in clean if r["date"]])
min_date = dates[0] if dates else "N/A"
max_date = dates[-1] if dates else "N/A"
span_days = (datetime.strptime(max_date, "%Y-%m-%d") - datetime.strptime(min_date, "%Y-%m-%d")).days if len(dates) >= 2 else 0

N_raw = len(raw_all)
N_clean = len(clean)

# Cross-tab: Source x Seniority
src_sen = defaultdict(Counter)
src_wmode = defaultdict(Counter)
for r in clean:
    src_sen[r["source"]][r["seniority"]] += 1
    src_wmode[r["source"]][r["workMode"]] += 1

# Cross-tab: Junior vs Senior skill shares
jun_recs = [r for r in clean if r["seniority"] == "Junior / Stage (0-2 ans)"]
sen_recs = [r for r in clean if r["seniority"] == "Senior / Lead (5+ ans)"]
jun_sk = Counter(sk for r in jun_recs for sk in r["skills"])
sen_sk = Counter(sk for r in sen_recs for sk in r["skills"])
all_sk = Counter(sk for r in clean for sk in r["skills"])

skill_gap = []
for sk, cnt in all_sk.most_common(12):
    j_pct = round(100.0 * jun_sk[sk] / max(1, len(jun_recs)), 1)
    s_pct = round(100.0 * sen_sk[sk] / max(1, len(sen_recs)), 1)
    skill_gap.append({
        "skill": sk,
        "total": cnt,
        "total_pct": round(100.0 * cnt / N_clean, 1),
        "junior_pct": j_pct,
        "senior_pct": s_pct,
        "delta_s_minus_j": round(s_pct - j_pct, 1),
    })

# Skill Co-occurrence pairs
pair_counts = Counter()
for r in clean:
    sks = sorted(set(r["skills"]))
    for i in range(len(sks)):
        for j in range(i + 1, len(sks)):
            pair_counts[(sks[i], sks[j])] += 1

# Clean Top Employers (excluding blank or portal self-ads)
comp_counts = Counter()
for r in clean:
    c = r["company"].strip()
    if not c or c.lower() in ("rekrute", "dreamjob.ma", "marocemploi", "non précisé", "anonyme", "confidentiel"):
        continue
    # Normalize ALTEN MAROC / ALTEN
    if c.upper().startswith("ALTEN"):
        c = "ALTEN Maroc"
    elif c.upper().startswith("DXC"):
        c = "DXC Technology / CDG"
    comp_counts[c] += 1

out = {
    "generatedAt": ms.get("generatedAt"),
    "audit": {
        "N_raw": N_raw,
        "noise_removed": len(noise_removed),
        "noise_examples": [x[2][:50] for x in noise_removed[:3]],
        "dupes_removed": len(dupes_removed),
        "N_clean": N_clean,
        "min_date": min_date,
        "max_date": max_date,
        "span_days": span_days,
        "n_dated_corpus": len(dates),
        "n_dated_market_stats": ms.get("datedCount"),
        "n_hourly_market_stats": ms.get("hourlyCount"),
    },
    "sources": dict(Counter(r["source"] for r in clean).most_common()),
    "cities": dict(Counter(r["city"] for r in clean).most_common()),
    "seniority": dict(Counter(r["seniority"] for r in clean).most_common()),
    "workModes": dict(Counter(r["workMode"] for r in clean).most_common()),
    "source_x_seniority": {k: dict(v) for k, v in src_sen.items()},
    "source_x_workMode": {k: dict(v) for k, v in src_wmode.items()},
    "skill_gap": skill_gap,
    "top_cooccurrences": [{"pair": f"{a} + {b}", "count": c} for (a, b), c in pair_counts.most_common(8)],
    "top_employers_clean": comp_counts.most_common(12),
    "dayCounts_ms": ms.get("dayCounts"),
    "hourExact_ms": ms.get("hourExact"),
    "hourBuckets_ms": ms.get("hourBuckets"),
    "recency_ms": ms.get("recency"),
}

out_path = os.path.join(OUT_DIR, "clean_analysis.json")
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=2)

print(json.dumps(out, ensure_ascii=False, indent=2))
