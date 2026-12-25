#!/usr/bin/env python3
"""Synchronise le catalogue de connaissances RévisFamille depuis les sources autorisées.

Sources (allowlist):
  - eduscol.education.gouv.fr, eduscol.education.fr  (programmes officiels)
  - www.education.gouv.fr                            (Bulletin officiel)
  - www.vivelessvt.com                               (cours SVT, sitemap /lycee/)

Sorties:
  - kb/sources/                fichiers PDF / HTML téléchargés (cache local)
  - kb/knowledge.json          catalogue structuré
  - kb/kb-data.js              module ES consommé par l'application
  - kb/sync-status.json        progression pour l'interface "1 clic"
  - kb/qcm-auto.js             QCM générés automatiquement depuis la base
  - kb/videos.json             index de vidéos YouTube francophones par chapitre
"""
from __future__ import annotations

import hashlib
import html
import json
import os
import re
import shutil
import subprocess
import sys
import time
import unicodedata
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse

import requests
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent.parent
KB = ROOT / "kb"
SOURCES = KB / "sources"
STATUS = KB / "sync-status.json"
VIDEOS = KB / "videos.json"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")
TIMEOUT = 30

EDUSCOL_INDEX = "https://eduscol.education.gouv.fr/4368/enseigner-au-lycee-generaltechnologique"
EDUSCOL_STL = "https://eduscol.education.gouv.fr/5859/programmes-et-ressources-en-serie-stl"
VIVE = "https://www.vivelessvt.com"

# Pages de cours vivelessvt les plus utiles pour la spécialité STL Biochimie-biologie-biotechnologies.
VIVE_KEYWORDS = (
    "les-enzymes", "metabolisme", "photosynthese", "replication-de-ladn",
    "modelisation-de-la-molecule-dadn", "lexpression-du-patrimoine-genetique",
    "transmission-variation", "mutations-genetiques", "variation-genetique",
    "genetique-et-evolution", "les-forces-evolutives", "microbiote",
    "agents-pathogenes", "maintien-de-lintegrite", "glycemie-et-diabete",
    "neurone-et-fibre", "une-boucle-de-regulation", "corps-humain-et-sante",
    "la-biodiversite", "diversification-genetique", "programme-de-specialite-svt-en-classe-de-terminale",
    "enseignement-scientifique-en-terminale", "le-bilan-thermique", "la-complexite-du-systeme-climatique",
)

# Programmes officiels 6e et 2nde (Bulletin officiel 2025 / 2026), téléchargés en cache
# et déclarés comme sources traçables. Les chapitres structurés sont décrits dans kb/catalogs/.
OFFICIAL_DOCS_LEVELS = [
    ("6e", "6e_Anglais_collège_BO2025.pdf", "Programme d'anglais pour les classes de collège (6e, BO n°22 2025)",
     "https://www.education.gouv.fr/sites/default/files/annexe-3-programme-d-anglais-pour-les-classes-de-coll-ge-440358.pdf"),
    ("6e", "6e_Espagnol_collège_BO2025.pdf", "Programme d'espagnol pour les classes de collège (6e, BO n°22 2025)",
     "https://www.education.gouv.fr/sites/default/files/annexe-9-programme-d-espagnol-pour-les-classes-de-coll-ge-440373.pdf"),
    ("6e", "6e_Allemand_collège_BO2025.pdf", "Programme d'allemand pour les classes de collège (6e, BO n°22 2025)",
     "https://www.education.gouv.fr/sites/default/files/annexe-1-programme-d-allemand-pour-les-classes-de-coll-ge-440355.pdf"),
    ("2nde", "2nde_Anglais_lycée_BO2025.pdf", "Programme d'anglais pour les classes de lycée GT (2nde, BO n°22 2025)",
     "https://www.education.gouv.fr/sites/default/files/annexe-4-programme-d-anglais-pour-les-classes-de-lyc-e-g-n-ral-et-technologique-440361.pdf"),
    ("2nde", "2nde_Espagnol_lycée_BO2025.pdf", "Programme d'espagnol pour les classes de lycée GT (2nde, BO n°22 2025)",
     "https://www.education.gouv.fr/sites/default/files/annexe-10-programme-d-espagnol-pour-les-classes-de-lyc-e-g-n-ral-et-technologique-440376.pdf"),
    ("2nde", "2nde_Mathématiques_BO2026.pdf", "Programme de mathématiques de la classe de seconde GT (BO n°14 2026)",
     "https://www.education.gouv.fr/sites/default/files/document/Annexe%20%E2%80%93%20Programme%20d%26%23039%3Benseignement%20de%20math%C3%A9matiques%20de%20la%20classe%20de%20seconde%20g%C3%A9n%C3%A9rale%20et%20technologique-515402.pdf"),
]

OFFICIAL_DOCS = [
    ("eduscol", "Term_STL_BBB_programme.pdf", "Programme officiel de biochimie-biologie-biotechnologies de terminale STL",
     "https://eduscol.education.gouv.fr/sites/default/files/document/spe260annexe21159165pdf-82701.pdf", "stl-S"),
    ("eduscol", "Term_STL_BBB_programme_commente.pdf", "Programme commenté — épreuve certificative terminale STL BBB",
     "https://eduscol.education.gouv.fr/sites/default/files/document/ra21lyceettstlbbbprogramme-commente-epreuve-certificativepdf-69573.pdf", "stl-S"),
    ("eduscol", "Prem_STL_BiochimieBiologie_programme.pdf", "Programme officiel de biochimie-biologie de première STL",
     "https://eduscol.education.gouv.fr/sites/default/files/document/spe645annexe11063584pdf-82689.pdf", "stl-P1"),
    ("eduscol", "Prem_STL_Biotechnologies_programme.pdf", "Programme officiel de biotechnologies de première STL",
     "https://eduscol.education.gouv.fr/sites/default/files/document/spe645annexe222-11063862pdf-82692.pdf", "stl-P1"),
    ("eduscol", "Term_STL_SPCL_programme.pdf", "Programme officiel de sciences physiques et chimiques en laboratoire de terminale STL",
     "https://eduscol.education.gouv.fr/sites/default/files/document/spe260annexe31159167pdf-82704.pdf", "stl-T"),
    ("eduscol", "Term_STL_PCM_programme.pdf", "Programme officiel de physique-chimie et mathématiques de terminale STL",
     "https://eduscol.education.gouv.fr/sites/default/files/document/spe260annexe11159163pdf-82707.pdf", "chimie"),
    ("eduscol", "Term_STL_BBB_sujet_specimen_1.pdf", "Sujet specimen 1 — TAQ polymérase (épreuve spécialité)",
     "https://eduscol.education.gouv.fr/sites/default/files/document/ra22lyceettstlbbbsujet-specimen-1-91707.pdf", "stl-S"),
    ("eduscol", "Term_STL_BBB_sujet_specimen_2.pdf", "Sujet specimen 2 — Vaccin oral contre le paludisme",
     "https://eduscol.education.gouv.fr/sites/default/files/document/ra22lyceettstlbbbsujet-specimen-2-91710.pdf", "stl-S"),
    ("eduscol", "eduscol_glossaire_verbes_action.pdf", "Glossaire des verbes d'action (méthodologie Bac STL)",
     "https://eduscol.education.gouv.fr/sites/default/files/document/ra19lyceetstl1retlebiochimieglossaireverbesaction1148415pdf-82581.pdf", "stl-L"),
    ("vivelessvt", "vivelessvt_Programme_spec_SVT_Terminale.pdf", "Programme de spécialité SVT terminale (Vive les SVT)",
     "https://www.vivelessvt.com/wp-content/uploads/2016/01/programme-sp%C3%A9cialit%C3%A9-SVT-terminale.pdf", "svt-web"),
]

status = {"state": "idle", "step": "", "progress": 0, "stats": {}, "startedAt": "", "finishedAt": "", "error": ""}


def save_status(state="running", step="", progress=0, stats=None, error=""):
    status.update({
        "state": state, "step": step, "progress": progress,
        "stats": stats or status.get("stats", {}), "error": error,
        "updatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    })
    STATUS.write_text(json.dumps(status, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[{status['progress']:3d}%] {step}", flush=True)


def allowed(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return host in (
        "eduscol.education.gouv.fr", "eduscol.education.fr",
        "www.education.gouv.fr", "education.gouv.fr",
        "www.vivelessvt.com", "vivelessvt.com",
    )


def clean(s: str) -> str:
    s = html.unescape(s)
    s = s.replace("\u00a0", " ").replace("\u2009", " ").replace("\u202f", " ")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\s*\n\s*", "\n", s)
    # répare les césures de mots sur les retours à la ligne des PDF
    s = re.sub(r"(\w)-\n(\w)", r"\1\2", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def slug(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:60] or "item"


def fetch(url: str, dest: Path | None = None, binary=False):
    if not allowed(url):
        raise ValueError("Source non autorisée: " + url)
    if dest and dest.exists() and dest.stat().st_size > 0:
        return dest.read_bytes() if binary else dest.read_text(encoding="utf-8", errors="ignore")
    r = requests.get(url, headers={"User-Agent": UA}, timeout=TIMEOUT)
    r.raise_for_status()
    if dest:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(r.content)
    return r.content if binary else r.text


def pdf_text(path: Path) -> str:
    cache = path.with_suffix(".txt")
    if cache.exists() and cache.stat().st_mtime >= path.stat().st_mtime:
        return cache.read_text(encoding="utf-8")
    reader = PdfReader(str(path))
    text = "\n".join((p.extract_text() or "") for p in reader.pages)
    cache.write_text(text, encoding="utf-8")
    return text


class ArticleParser(HTMLParser):
    """Extrait titre, sous-titres, paragraphes et liens PDF d'une page de cours."""
    SKIP = {"script", "style", "nav", "footer", "aside", "form", "svg", "noscript"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.in_title = False
        self.in_head = False
        self.in_p = False
        self.title = ""
        self.headings = []
        self.paragraphs = []
        self.pdf_links = set()
        self.buf = []

    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if tag in self.SKIP:
            self.depth += 1
            return
        if self.depth:
            return
        if tag == "title":
            self.in_title = True
            self.buf = []
        elif tag in ("h1", "h2", "h3", "h4"):
            self.in_head = True
            self.headings.append({"level": int(tag[1]), "text": ""})
        elif tag in ("p", "li"):
            self.in_p = True
            self.buf = []
        elif tag == "a" and d.get("href"):
            href = urljoin(VIVE, d["href"])
            if href.lower().endswith(".pdf") and allowed(href):
                self.pdf_links.add(href)

    def handle_endtag(self, tag):
        if tag in self.SKIP:
            self.depth = max(0, self.depth - 1)
            return
        if self.depth:
            return
        if tag == "title" and self.in_title:
            self.title = clean("".join(self.buf))
            self.in_title = False
        elif tag in ("h1", "h2", "h3", "h4") and self.in_head:
            if self.headings:
                self.headings[-1]["text"] = clean("".join(self.buf))
            self.in_head = False
        elif tag in ("p", "li") and self.in_p:
            txt = clean("".join(self.buf))
            if len(txt) >= 35:
                self.paragraphs.append(txt)
            self.in_p = False

    def handle_data(self, data):
        if self.depth:
            return
        if self.in_title or self.in_head or self.in_p:
            self.buf.append(data)


def parse_official_bbb(text: str, doc_url: str, doc_title: str, track: str):
    """Découpe le programme officiel STL Terminale BBB en modules S/T/L et fiches de concepts."""
    text = re.sub(r"© Ministère de l'Éducation nationale et de la Jeunesse\s*>?\s*www\.education\.gouv\.fr", "", text)
    lines = [l.strip() for l in text.splitlines()]
    # Repère les sous-modules "S1.1 ..." ou modules "S1 – ..."
    pattern = re.compile(r"^([STL]\d+(?:\.\d+)?)\s*[–\-:.]?\s*(.{4,140})$")
    sections = []
    for i, line in enumerate(lines):
        m = pattern.match(line)
        if m:
            code, title = m.group(1), clean(m.group(2))
            if code.startswith("S1 ") or "programme de la classe terminale" in title.lower():
                continue
            if title and title[0].islower():
                continue
            sections.append({"code": code, "title": title, "start": i})
    # limiter à la première occurrence de chaque code
    seen = set()
    uniq = []
    for s in sections:
        if s["code"] in seen:
            continue
        seen.add(s["code"])
        uniq.append(s)

    chapters, fiches = [], []
    for idx, sec in enumerate(uniq):
        end = uniq[idx + 1]["start"] if idx + 1 < len(uniq) else len(lines)
        body = "\n".join(lines[sec["start"] + 1:end])
        # concepts : puces "- ..." de la colonne "Concepts", avec reprise des lignes coupées
        body_lines = body.splitlines()
        raw_bullets = []
        for j, line in enumerate(body_lines):
            m = re.match(r"^\s*-\s*(.+)$", line)
            if not m:
                continue
            item = clean(m.group(1))
            k = j + 1
            while k < len(body_lines) and len(raw_bullets) < 200:
                nxt = clean(body_lines[k])
                if not nxt or nxt.startswith("-") or nxt.startswith("©") or len(nxt) > 62:
                    break
                # une ligne de continuation est courte, sans verbe conjugué long, et prolonge la puce
                if re.search(r"\b(Analyse|Mise en|Calcul|Identifier|Déterminer|Écrire|Expliquer|Comparer|Schématisation|Illustration)\b", nxt):
                    break
                joinable = item.endswith(("-", "/", ",", "et", "de", "du", "des", "la", "le", "d’", "d'", "à", "au", "aux", "sur", "par", "dans"))
                if not (joinable or (len(item) < 30 and nxt[0].islower())):
                    break
                if item.endswith("-"):
                    item = item + nxt
                elif item.endswith(("d’", "d'")):
                    item = item + nxt
                else:
                    item = item + " " + nxt
                k += 1
            raw_bullets.append(clean(item))
        concepts = []
        for b in raw_bullets:
            b = re.sub(r"\s*\.?\s*$", "", b).strip()
            if len(b) < 3 or len(b) > 130:
                continue
            if any(x in b.lower() for x in ("http", "©", "bo spécial")):
                continue
            if concepts and concepts[-1].endswith(("/", ",", "et", "de", "du", "la", "le", "d’", "d'")) and len(concepts[-1]) < 45:
                concepts[-1] = (concepts[-1] + " " + b).strip()
            elif b not in concepts:
                concepts.append(b)
        concepts = list(dict.fromkeys(concepts))[:14]
        if not concepts:
            continue
        subject = "chimie" if sec["code"].startswith(("T5", "S1")) and any("enthalpie" in c.lower() or "oxydo" in c.lower() for c in concepts) else "svt"
        ch_id = f"stl-{sec['code'].lower()}"
        code_track = "stl-S" if sec["code"].startswith("S") else "stl-T" if sec["code"].startswith("T") else "stl-L"
        chapters.append({
            "id": ch_id, "subject": subject, "track": code_track,
            "title": f"{sec['code']} — {sec['title']}",
            "subtitle": "Programme officiel Terminale STL · " + ("Concepts scientifiques" if sec["code"].startswith("S") else "Technologies et laboratoire" if sec["code"].startswith("T") else "Démarche au laboratoire"),
            "source": doc_url,
        })
        # Regroupe les concepts en fiches de 3 à 5 points pour une révision digeste
        for k in range(0, len(concepts), 4):
            group = concepts[k:k + 4]
            f_id = f"k-{sec['code'].lower()}-{k // 4 + 1}"
            fiches.append({
                "id": f_id, "chapterId": ch_id,
                "title": f"{sec['code']}.{k // 4 + 1} · {group[0]}",
                "summary": " · ".join(group[:3]),
                "points": group,
                "source": doc_url,
                "sourceTitle": doc_title,
                "origin": "eduscol",
            })
    return chapters, fiches


def parse_official_generic(text: str, doc_url: str, doc_title: str, track: str, prefix: str):
    """Extrait les notions d'un programme PDF aux tableaux (Première STL / SPCL / PCM)."""
    text = re.sub(r"© Ministère de l'Éducation nationale et de la Jeunesse\s*>?\s*www\.education\.gouv\.fr", "", text)
    lines = [clean(l) for l in text.splitlines()]
    headings = []
    for i, line in enumerate(lines):
        m = re.match(r"^(?:Modules?\s+thématiques?\s*)?(\d{1,2})\s*[–\-]\s*(.{5,120})$", line)
        if m and m.group(2)[0].isupper() and not re.match(r"^\d+\s*-\s*$", line):
            headings.append({"code": m.group(1).zfill(2), "title": m.group(2), "start": i})
    if not headings:
        headings = [{"code": "00", "title": doc_title[:90], "start": 0}]
    # Les en-têtes de modules sont répétés en haut de chaque page : on regroupe par code.
    grouped = {}
    for idx, h in enumerate(headings):
        end = headings[idx + 1]["start"] if idx + 1 < len(headings) else len(lines)
        g = grouped.setdefault(h["code"], {"title": h["title"], "bodies": []})
        g["bodies"].append("\n".join(lines[h["start"] + 1:end]))
    chapters, fiches = [], []
    for code, g in sorted(grouped.items()):
        body = "\n".join(g["bodies"])
        bullets = [clean(b).rstrip(".") for b in re.findall(r"(?m)^\s*-\s*([^\n]{3,110})", body)]
        concepts = [b for b in dict.fromkeys(bullets) if len(b) >= 4 and not b.startswith(("http", "©"))][:20]
        if not concepts:
            continue
        ch_id = f"{prefix}-{code}"
        chapters.append({
            "id": ch_id, "subject": "chimie" if "physique" in doc_title.lower() or "chimiques" in doc_title.lower() else "svt",
            "track": track,
            "title": f"M{code} — {g['title']}",
            "subtitle": doc_title,
            "source": doc_url,
        })
        for k in range(0, len(concepts), 4):
            group = concepts[k:k + 4]
            fiches.append({
                "id": f"k-{prefix}-{code}-{k // 4 + 1}",
                "chapterId": ch_id,
                "title": f"{g['title'][:48]} · {group[0][:55]}",
                "summary": " · ".join(group[:3]),
                "points": group,
                "source": doc_url,
                "sourceTitle": doc_title,
                "origin": "eduscol",
            })
    return chapters, fiches


def parse_vivelessvt(html_text: str, url: str):
    p = ArticleParser()
    p.feed(html_text)
    title = re.sub(r"\s*\|\s*Vive les SVT.*$", "", p.title).strip()
    if not title:
        title = url.rstrip("/").split("/")[-1].replace("-", " ").title()
    ch_id = "web-" + slug(url.rstrip("/").split("/")[-1])
    # Ne garder que les paragraphes de cours (élimine les blocs de navigation)
    paras = [x for x in p.paragraphs if not re.search(r"(Partager|Share|s'abonner|newsletter|Cookie|télécharger la fiche)", x, re.I)]
    notions = []
    for para in paras:
        for m in re.finditer(r"Notions?\s+fondamentales?\s*:\s*([^\n]+)", para, re.I):
            notions += [x.strip() for x in m.group(1).split(",") if len(x.strip()) > 3]
    chapter = {
        "id": ch_id, "subject": "svt", "track": "svt-web",
        "title": title[:110],
        "subtitle": "Cours Vive les SVT",
        "source": url,
    }
    fiches = []
    # Fiche « Notions fondamentales » si présente
    if notions:
        notions = list(dict.fromkeys(notions))[:12]
        fiches.append({
            "id": f"k-{ch_id}-notions", "chapterId": ch_id,
            "title": "Notions fondamentales",
            "summary": " · ".join(notions[:5]),
            "points": notions,
            "source": url, "sourceTitle": title, "origin": "vivelessvt",
        })
    # Découpe du cours en fiches thématiques (~3 paragraphes)
    chunk = []
    for para in paras:
        if len(" ".join(chunk)) + len(para) > 1300 and chunk:
            fiches.append({
                "id": f"k-{ch_id}-{len(fiches) + 1}", "chapterId": ch_id,
                "title": (chunk[0][:80] + ("…" if len(chunk[0]) > 80 else "")),
                "summary": chunk[0][:190],
                "points": [x[:600] for x in chunk],
                "source": url, "sourceTitle": title, "origin": "vivelessvt",
            })
            chunk = []
        chunk.append(para)
    if chunk:
        fiches.append({
            "id": f"k-{ch_id}-{len(fiches) + 1}", "chapterId": ch_id,
            "title": "Compléments du cours",
            "summary": chunk[0][:190],
            "points": [x[:600] for x in chunk],
            "source": url, "sourceTitle": title, "origin": "vivelessvt",
        })
    return chapter, fiches, sorted(p.pdf_links)


def load_level_catalogs():
    """Charge les catalogues structurés 6e / 2nde alignés sur les programmes officiels du BO.

    Chaque chapitre porte level, subject, subjectLabel, track, origin et sourceUrl
    afin que l'application puisse filtrer la bibliothèque par profil d'élève.
    """
    chapters, fiches, registry = [], [], []
    cat_dir = KB / "catalogs"
    for level in ("6e", "2nde"):
        path = cat_dir / f"{level}.json"
        if not path.exists():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        for subject, spec in data.get("subjects", {}).items():
            source = spec.get("source") or data.get("officialUrl")
            ref = spec.get("reference") or data.get("label", "")
            subj_label = spec.get("label", subject)
            for idx, row in enumerate(spec.get("chapters", []), 1):
                if not isinstance(row, list) or len(row) < 2:
                    continue
                title, points = clean(row[0]), [clean(p) for p in row[1:] if clean(p)]
                if not title or not points:
                    continue
                ch_id = f"{level}-{subject}-{idx:02d}"
                chapters.append({
                    "id": ch_id, "level": level, "subject": subject,
                    "subjectLabel": subj_label, "track": f"{level}-{subject}",
                    "title": title, "subtitle": ref,
                    "source": source, "sourceUrl": source,
                    "origin": "bo-officiel",
                })
                fiches.append({
                    "id": f"k-{ch_id}", "chapterId": ch_id,
                    "title": title, "summary": points[0][:190],
                    "points": points, "source": source, "sourceTitle": ref,
                    "origin": "bo-officiel", "level": level, "subject": subject,
                })
        registry.append({
            "title": f"Catalogue officiel {data.get('label', level)} — {len(data.get('subjects', {}))} disciplines",
            "url": data.get("officialUrl", ""),
            "local": str(path.relative_to(ROOT)).replace("\\", "/"),
            "group": level, "origin": "bo-officiel", "track": level, "type": "catalog",
        })
    return chapters, fiches, registry


def build_flashcards(fiches, chapters):
    """Génère des cartes mémoire exploitables : définitions 'X : Y', notions fondamentales et résumés de fiche."""
    cmap = {c["id"]: c for c in chapters}
    cards = []
    seen = set()

    def add(ch, fiche, q, a):
        q, a = q.strip(), a.strip()
        if len(q) < 8 or len(a) < 8:
            return
        key = (ch["id"], q.lower())
        if key in seen:
            return
        seen.add(key)
        cards.append({
            "id": "fc-" + hashlib.sha1(f"{ch['id']}|{q}".encode("utf-8")).hexdigest()[:10],
            "chapterId": ch["id"], "ficheId": fiche["id"],
            "question": q, "answer": a[:900], "source": fiche.get("source", ch.get("source", "")),
        })

    # Uniquement des définitions réelles « Terme : définition substantielle ».
    # Les listes de mots-clés des programmes officiels restent dans les fiches, pas dans les cartes mémoire.
    for f in fiches:
        ch = cmap.get(f["chapterId"])
        if not ch:
            continue
        for pt in f["points"]:
            pt = pt.strip()
            if re.match(r"^[^:]{4,70}\s*:\s*.{25,}", pt):
                q, a = re.split(r"\s*:\s*", pt, maxsplit=1)
                add(ch, f, f"Définissez : {q}", a)
        # Les notes personnelles contenant « Définition : … » ou « Question : … » donnent aussi une carte
        if f["origin"] == "personnel" and len(f["points"]) >= 2:
            add(ch, f, f"Rappelez la fiche « {f['title']} »", " ; ".join(f["points"])[:700])
    return cards


def build_auto_questions(fiches, chapters, cards):
    """Génère de façon déterministe des QCM sourcés depuis la base (notions ↔ modules officiels, notes personnelles)."""
    cmap = {c["id"]: c for c in chapters}
    track_of = {c["id"]: c.get("track", "") for c in chapters}
    out, seen = [], set()

    def norm(s):
        return re.sub(r"\s+", " ", str(s or "")).strip()

    def clean_academic(s):
        """Exclut le bruit des pages web (tweets, commentaires, liens, consignes)."""
        s = norm(s)
        if not s or re.search(r"https?://|www\.|pic\.twitter|[@#]|©|\btwitter\b|\bfacebook\b", s, re.I):
            return ""
        return s.rstrip(" *·")

    def rotate(options, key):
        shift = int(hashlib.sha1(key.encode("utf-8")).hexdigest()[:2], 16) % 4
        return options[shift:] + options[:shift]

    def add(qid, chapter_id, fiche_id, prompt, options, answer, explanation, difficulty="moyen"):
        if chapter_id not in cmap:
            return
        options = [norm(o) for o in options]
        prompt = norm(prompt)
        if len(options) != 4 or len(set(options)) != 4 or any(not o or len(o) > 320 for o in options):
            return
        if len(prompt) < 12 or (chapter_id, prompt.lower()) in seen:
            return
        seen.add((chapter_id, prompt.lower()))
        out.append({
            "id": qid, "chapterId": chapter_id, "ficheId": fiche_id,
            "difficulty": difficulty, "prompt": prompt, "options": options,
            "answer": answer, "explanation": norm(explanation),
            "auto": True, "origin": "kb-auto",
        })

    # Notions extraites des fiches des modules officiels S1-S4, T1-T10, L1-L4
    modules = [c for c in chapters if re.match(r"^stl-[stl]\d+\.\d+$", c["id"])]
    notions_by_ch = {}
    for c in modules:
        found = []
        for f in [x for x in fiches if x["chapterId"] == c["id"]]:
            title = clean_academic(re.sub(r"^[STLTP]\d+(?:\.\d+)?\s*[·.—–-]?\s*", "", f["title"]))
            title = re.sub(r"^\d+\s*[·.—–-]?\s*", "", title)
            if 6 <= len(title) <= 85:
                found.append((title, f["id"]))
            for pt in f["points"]:
                pt = clean_academic(pt)
                if 8 <= len(pt) <= 70 and not re.search(r"[.?!;:]", pt):
                    found.append((pt, f["id"]))
        notions_by_ch[c["id"]] = list(dict.fromkeys(found))[:6]

    for c in modules:
        notions = notions_by_ch.get(c["id"]) or []
        if not notions:
            continue
        same_track = [x for x in modules if x["id"] != c["id"] and track_of.get(x["id"]) == track_of.get(c["id"])]
        if len(same_track) < 3:
            same_track = [x for x in modules if x["id"] != c["id"]]
        if len(same_track) < 3:
            continue
        dis_ch = sorted(same_track, key=lambda x: (abs(len(x["title"]) - len(c["title"])), x["id"]))[:3]

        # 1. Notion -> module officiel
        notion, fiche_id = notions[0]
        opts = rotate([c["title"]] + [x["title"] for x in dis_ch], c["id"] + "|mod")
        add("auto-mod-" + hashlib.sha1(c["id"].encode("utf-8")).hexdigest()[:10],
            c["id"], fiche_id,
            f"À quel module du programme Terminale STL appartient la notion « {notion} » ?",
            opts, opts.index(c["title"]),
            f"« {notion} » relève du module {c['title']} — Source : {c.get('source', '')}", "facile")

        # 2. Module officiel -> notion associée
        others = []
        for x in dis_ch:
            ns = notions_by_ch.get(x["id"]) or []
            if ns:
                others.append(ns[0][0])
        if len(others) == 3:
            opts = rotate([notion] + others, c["id"] + "|rev")
            add("auto-rev-" + hashlib.sha1(c["id"].encode("utf-8")).hexdigest()[:10],
                c["id"], fiche_id,
                f"Quelle notion relève du module « {c['title']} » ?",
                opts, opts.index(notion),
                f"Le module {c['title']} couvre notamment « {notion} » — Source : {c.get('source', '')}", "facile")

    # 3. Notes personnelles de l'élève -> QCM automatiques dès la prochaine synchro
    personal = [f for f in fiches if f.get("origin") == "personnel"]
    perso_pool = []
    for f in personal:
        for pt in f["points"]:
            pt = norm(pt)
            if 35 <= len(pt) <= 240 and not re.search(r"https?://|www\.|[@#]", pt):
                perso_pool.append((pt, f["chapterId"], f["id"]))
    for pt, ch_id, f_id in perso_pool:
        ch = cmap.get(ch_id, {})
        dis = [t for t, c_id, _ in perso_pool if c_id != ch_id and abs(len(t) - len(pt)) <= max(100, len(pt) * 0.8)]
        if len(set(dis)) < 3:
            dis = [c["title"] for c in chapters if c["id"] != ch_id and c.get("track") == ch.get("track")]
        dis = list(dict.fromkeys(dis))[:3]
        if len(dis) < 3:
            continue
        opts = rotate([pt] + dis, f_id + "|" + pt[:40])
        qid = "auto-perso-" + hashlib.sha1(f"{f_id}|{pt[:50]}".encode("utf-8")).hexdigest()[:10]
        add(qid, ch_id, f_id,
            f"D’après ma note « {ch.get('title', 'Ma base')[:70]} », quelle affirmation est exacte ?",
            opts, opts.index(pt), f"Note personnelle : {pt}")
    return out


def _yt_search(query: str, limit: int = 3):
    """Récupère des vidéos pédagogiques francophones publiques (métadonnées uniquement)."""
    res = requests.get(
        "https://www.youtube.com/results",
        params={"search_query": query, "hl": "fr"},
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
                 "Accept-Language": "fr-FR,fr;q=0.9"},
        timeout=TIMEOUT,
    )
    res.raise_for_status()
    m = re.search(r"var ytInitialData = (\{.*?\});</script>", res.text, re.S)
    if not m:
        return []
    found = []
    def walk(o):
        if isinstance(o, dict):
            if "videoRenderer" in o:
                v = o["videoRenderer"]
                title = "".join(r.get("text", "") for r in v.get("title", {}).get("runs", []))
                channel = "".join(r.get("text", "") for r in v.get("ownerText", {}).get("runs", []))
                vid = v.get("videoId")
                if vid and title:
                    found.append({"id": vid, "title": title[:140], "channel": channel[:80],
                                  "duration": v.get("lengthText", {}).get("simpleText", "")})
            for x in o.values():
                walk(x)
        elif isinstance(o, list):
            for x in o:
                walk(x)
    walk(json.loads(m.group(1)))
    return found[:limit]


def refresh_videos(chapters, force: bool = False):
    """Indexe les vidéos YouTube par chapitre (cache 14 jours, extensible à la demande)."""
    cache = {}
    if VIDEOS.exists():
        try:
            cache = json.loads(VIDEOS.read_text(encoding="utf-8"))
        except Exception:
            cache = {}
    index = cache.get("chapters", {})
    ts = cache.get("generatedAt")
    stale = force or not ts
    if not stale:
        try:
            stale = (datetime.now(timezone.utc) - datetime.fromisoformat(ts)).days >= 14
        except Exception:
            stale = True
    targets = [c for c in chapters if re.match(r"^stl-[stl]\d+\.\d+$", c["id"])]
    targets += [c for c in chapters if c["id"].startswith("web-") and 12 <= len(c["title"]) <= 90][:12]
    # Une vidéo indexée par discipline pour 6e et 2nde (recherche ciblée pour les autres chapitres).
    for level in ("6e", "2nde"):
        by_subject = {}
        for c in chapters:
            if c.get("level") == level:
                by_subject.setdefault(c.get("subject", ""), []).append(c)
        for subject in sorted(by_subject):
            targets.append(by_subject[subject][0])
    known = {c["id"] for c in targets}
    extra_titles = {
        "stl-svt": "Compléments SVT — génétique, biodiversité, immunité et métabolisme",
        "stl-ch": "Chimie pour la STL — pH, cinétique et équilibres",
        "stl-p1": "Prérequis Première STL — biochimie et physiologie",
    }
    for eid, title in extra_titles.items():
        if eid not in known:
            targets.append({"id": eid, "title": title})
            known.add(eid)
    data_js = ROOT / "data.js"
    if data_js.exists():
        for m in re.finditer(r"id:\s*'([^']+)'[^}]*?title:\s*'([^']+)'", data_js.read_text(encoding="utf-8"), re.S):
            if m.group(1) not in known:
                targets.append({"id": m.group(1), "title": m.group(2)})
                known.add(m.group(1))
    for c in targets:
        if not stale and len(index.get(c["id"], [])) >= 2:
            continue
        title = re.sub(r"^[STLTP]\d+(?:\.\d+)?\s*[·.—–-]?\s*", "", c["title"])
        level = c.get("level") or ("6e" if c["id"].startswith("6e-") else "2nde" if c["id"].startswith("2nde-") else "terminale-stl")
        level_label = {"6e": "6e collège", "2nde": "seconde lycée", "terminale-stl": "Terminale STL SVT"}.get(level, "Terminale STL SVT")
        subject = c.get("subjectLabel") or ""
        query = re.sub(r"\s+", " ", f"{title} {subject} cours {level_label}").strip()
        try:
            vids = _yt_search(query)
            if vids:
                index[c["id"]] = [{"query": query, **v} for v in vids]
        except Exception as exc:
            print(f"WARN youtube {c['id']}: {exc}", flush=True)
    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "searchUrl": "https://www.youtube.com/results?search_query=",
        "chapters": index,
    }
    VIDEOS.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    (KB / "videos-data.js").write_text(
        "// Index de vidéos YouTube francophones généré par kb/sync.py. Ne pas éditer à la main.\n"
        + "export const VIDEO_INDEX = " + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8")
    return len(index)


def main():
    t0 = time.time()
    STATUS.parent.mkdir(parents=True, exist_ok=True)
    (SOURCES / "eduscol").mkdir(parents=True, exist_ok=True)
    (SOURCES / "vivelessvt").mkdir(parents=True, exist_ok=True)
    (SOURCES / "6e").mkdir(parents=True, exist_ok=True)
    (SOURCES / "2nde").mkdir(parents=True, exist_ok=True)
    save_status("running", "Préparation du catalogue", 3, {"sources": 0, "chapters": 0, "fiches": 0, "cards": 0})
    stats = {"sources": 0, "chapters": 0, "fiches": 0, "cards": 0, "downloadedFiles": 0}
    registry = []
    chapters, fiches, pdf_links = [], [], set()

    # 1. Documents officiels (PDF)
    total = len(OFFICIAL_DOCS)
    for i, (group, name, title, url, track) in enumerate(OFFICIAL_DOCS, 1):
        save_status("running", f"Téléchargement officiel {i}/{total} : {title[:62]}", 3 + int(32 * i / total), stats)
        path = SOURCES / group / name
        try:
            fetch(url, path, binary=True)
            stats["downloadedFiles"] += 1
            txt = pdf_text(path)
            prefix = "p1bb" if "Prem_STL_Biochimie" in name else "p1bt" if "Prem_STL_Biotechnologies" in name else "spcl" if "SPCL" in name else "pcm" if "PCM" in name else slug(name)[:12]
            if name == "Term_STL_BBB_programme.pdf":
                ch, fi = parse_official_bbb(txt, url, title, track)
            elif "programme" in name.lower() and ("Prem_" in name or "SPCL" in name or "PCM" in name):
                ch, fi = parse_official_generic(txt, url, title, track, prefix)
            else:
                ch, fi = [], []
            chapters += ch
            fiches += fi
            registry.append({"title": title, "url": url, "local": str(path.relative_to(ROOT)).replace("\\", "/"),
                             "group": group, "origin": "eduscol", "track": track, "type": "pdf"})
            stats["sources"] += 1
        except Exception as exc:
            print(f"WARN official {name}: {exc}", flush=True)

    # 1b. Programmes officiels 6e / 2nde (cache local + traçabilité BO)
    for i, (level, name, title, url) in enumerate(OFFICIAL_DOCS_LEVELS, 1):
        save_status("running", f"Programme officiel {level} {i}/{len(OFFICIAL_DOCS_LEVELS)} : {title[:58]}", 33 + int(5 * i / len(OFFICIAL_DOCS_LEVELS)), stats)
        path = SOURCES / level / name
        try:
            fetch(url, path, binary=True)
            stats["downloadedFiles"] += 1
            registry.append({"title": title, "url": url, "local": str(path.relative_to(ROOT)).replace("\\", "/"),
                             "group": level, "origin": "bo-officiel", "track": level, "type": "pdf"})
            stats["sources"] += 1
        except Exception as exc:
            print(f"WARN official {level}/{name}: {exc}", flush=True)

    # 1c. Catalogue structuré 6e / 2nde aligné sur les programmes officiels
    lv_chapters, lv_fiches, lv_registry = load_level_catalogs()
    chapters += lv_chapters
    fiches += lv_fiches
    registry += lv_registry
    stats["sources"] += len(lv_registry)

    # 2. Sitemap vivelessvt -> cours du lycée
    save_status("running", "Lecture du catalogue Vive les SVT", 38, stats)
    try:
        sm = fetch("https://www.vivelessvt.com/post-sitemap.xml")
        all_urls = re.findall(r"<loc>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</loc>", sm)
        course_urls = [u for u in all_urls if "/lycee/" in u and "/attachment/" not in u
                       and any(k in u for k in VIVE_KEYWORDS)]
        course_urls = list(dict.fromkeys(course_urls))[:26]
    except Exception as exc:
        print(f"WARN sitemap: {exc}", flush=True)
        course_urls = []

    for i, url in enumerate(course_urls, 1):
        save_status("running", f"Cours SVT {i}/{len(course_urls)} : {url.rstrip('/').split('/')[-1][:52]}", 38 + int(42 * i / max(1, len(course_urls))), stats)
        cache = SOURCES / "vivelessvt" / ("page-" + slug(url.rstrip("/").split("/")[-1]) + ".html")
        try:
            raw = fetch(url, cache)
            ch, fi, links = parse_vivelessvt(raw, url)
            if fi:
                chapters.append(ch)
                fiches += fi
                stats["sources"] += 1
                registry.append({"title": ch["title"], "url": url, "local": str(cache.relative_to(ROOT)).replace("\\", "/"),
                                 "group": "vivelessvt", "origin": "vivelessvt", "track": "svt-web", "type": "html"})
            pdf_links.update(links)
        except Exception as exc:
            print(f"WARN course {url}: {exc}", flush=True)

    # 3. Fiches / PDF liés depuis les pages de cours (limité pour rester rapide)
    extra_pdfs = [u for u in pdf_links if u.lower().endswith(".pdf") and allowed(u)][:14]
    for i, url in enumerate(extra_pdfs, 1):
        save_status("running", f"Fiche PDF SVT {i}/{len(extra_pdfs)}", 80 + int(8 * i / max(1, len(extra_pdfs))), stats)
        name = "fiche-" + slug(url.rstrip("/").split("/")[-1]) + ".pdf"
        path = SOURCES / "vivelessvt" / name
        try:
            fetch(url, path, binary=True)
            stats["downloadedFiles"] += 1
            txt = pdf_text(path)
            lines = [clean(l) for l in txt.splitlines() if len(clean(l)) > 30]
            if not lines:
                continue
            title = lines[0][:100]
            ch_id = "pdf-" + slug(name[:-4])
            chapters.append({"id": ch_id, "subject": "svt", "track": "svt-web", "title": title,
                             "subtitle": "Document Vive les SVT", "source": url})
            for k in range(0, min(len(lines), 15), 3):
                group = lines[k:k + 3]
                fiches.append({"id": f"k-{ch_id}-{k // 3 + 1}", "chapterId": ch_id,
                               "title": group[0][:80], "summary": group[0][:190],
                               "points": [x[:600] for x in group], "source": url,
                               "sourceTitle": title, "origin": "vivelessvt-pdf"})
            registry.append({"title": title, "url": url, "local": str(path.relative_to(ROOT)).replace("\\", "/"),
                             "group": "vivelessvt", "origin": "vivelessvt", "track": "svt-web", "type": "pdf"})
            stats["sources"] += 1
        except Exception as exc:
            print(f"WARN pdf {url}: {exc}", flush=True)

    # 4. Personnalisation de la élève (notes / URL ajoutées dans l'app)
    personal_path = KB / "personal.json"
    if personal_path.exists():
        try:
            personal = json.loads(personal_path.read_text(encoding="utf-8"))
            for item in personal.get("notes", []):
                ch_id = "perso-" + slug(item.get("title", "note"))
                chapters.append({"id": ch_id, "subject": item.get("subject", "svt"), "track": "personnel",
                                 "title": item.get("title", "Note personnelle"), "subtitle": "Ma base personnelle",
                                 "source": item.get("source", "")})
                pts = [x.strip() for x in str(item.get("content", "")).splitlines() if x.strip()]
                fiches.append({"id": f"k-{ch_id}-1", "chapterId": ch_id, "title": item.get("title", "Note")[:80],
                               "summary": pts[0][:190] if pts else "", "points": pts[:16],
                               "source": item.get("source", ""), "sourceTitle": item.get("title", "Note"),
                               "origin": "personnel"})
            stats["sources"] += len(personal.get("notes", []))
        except Exception as exc:
            print(f"WARN personal: {exc}", flush=True)

    # Déduplication et nettoyage + métadonnées par niveau (6e / 2nde / Terminale STL)
    for c in chapters:
        c.setdefault("level", "6e" if c["id"].startswith("6e-") else "2nde" if c["id"].startswith("2nde-") else "terminale-stl")
        c.setdefault("sourceUrl", c.get("source", ""))
        c.setdefault("origin", "bo-officiel" if c["level"] in ("6e", "2nde") else "eduscol")
    chapters = list({c["id"]: c for c in chapters}.values())
    level_of = {c["id"]: c["level"] for c in chapters}
    fiches = [f for f in fiches if f["chapterId"] in level_of]
    for f in fiches:
        f.setdefault("level", level_of[f["chapterId"]])
    fiches = list({f["id"]: f for f in fiches}.values())
    cards = build_flashcards(fiches, chapters)
    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sources": registry,
        "chapters": chapters,
        "fiches": fiches,
        "cards": cards,
        "stats": stats,
    }
    (KB / "knowledge.json").write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")

    save_status("running", "Génération des QCM depuis la base", 92, stats)
    # Générateur unique (kb/qcm-gen.mjs) : respecte kb/qcm-config.json (quantité configurable).
    auto_questions = None
    node = shutil.which("node")
    if node:
        try:
            res = subprocess.run([node, str(KB / "qcm-gen-cli.mjs")], cwd=ROOT,
                                 capture_output=True, text=True, timeout=180, check=True)
            auto_questions = json.loads((KB / "qcm-auto.json").read_text(encoding="utf-8"))
            print(res.stdout.strip(), flush=True)
        except Exception as exc:
            print(f"WARN qcm-gen-cli: {exc}", flush=True)
    if auto_questions is None:
        auto_questions = build_auto_questions(fiches, chapters, cards)
        (KB / "qcm-auto.json").write_text(json.dumps(auto_questions, ensure_ascii=False, indent=1), encoding="utf-8")
        auto_js = "// Généré par kb/sync.py depuis les fiches et définitions de la base. Ne pas éditer à la main.\n"
        auto_js += "export const AUTO_QUESTIONS = " + json.dumps(auto_questions, ensure_ascii=False, separators=(",", ":")) + ";\n"
        (KB / "qcm-auto.js").write_text(auto_js, encoding="utf-8")
    stats["chapters"] = len(chapters)
    stats["fiches"] = len(fiches)
    stats["cards"] = len(cards)
    stats["autoQuestions"] = len(auto_questions)
    payload["stats"] = stats
    (KB / "knowledge.json").write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    js = "// Généré par kb/sync.py depuis les sources autorisées (BO / éduscol + Vive les SVT). Ne pas éditer à la main.\n"
    js += "export const KNOWLEDGE_BASE = " + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (KB / "kb-data.js").write_text(js, encoding="utf-8")

    save_status("running", "Indexation des vidéos de révision", 96, stats)
    stats["videoChapters"] = refresh_videos(chapters, force="--refresh-videos" in sys.argv)

    save_status("done", "Knowledge base à jour", 100, stats)
    print(f"DONE in {time.time() - t0:.1f}s — {stats}", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        save_status("error", "Échec de la synchronisation", status["progress"], status["stats"], str(exc))
        raise
