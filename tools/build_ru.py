#!/usr/bin/env python3
"""Merge the John Herry Repo tweaks (424) into this source, translated to Russian.

Run from the repository root: python3 tools/build_ru.py
Env: LIMIT=3 limits how many tweaks are taken (for a quick check).
"""
import hashlib
import json
import os
import re
import time
import urllib.parse
import urllib.request

JH = "https://raw.githubusercontent.com/minhdepzai11200-hash/John-Herry-Repo/main/"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "Mozilla/5.0"}
BATCH = 40
LIMIT = int(os.environ.get("LIMIT", "0") or 0)

_cache = {}


def get(url, tries=3):
    last = None
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            return urllib.request.urlopen(req, timeout=60).read()
        except Exception as e:  # noqa
            last = e
            time.sleep(2)
    raise last


def _part(x):
    if isinstance(x, str):
        return x
    if isinstance(x, list):
        return _part(x[0]) if x else ""
    if isinstance(x, dict):
        return str(x.get("translatedText") or x.get("text") or "")
    return "" if x is None else str(x)


def tr(texts):
    out = [None] * len(texts)
    todo = []
    seen = {}
    for i, t in enumerate(texts):
        if t is None or not str(t).strip():
            out[i] = t
            continue
        s = str(t)
        if s in _cache:
            out[i] = _cache[s]
            continue
        if s in seen:
            seen[s].append(i)
            continue
        seen[s] = [i]
        todo.append(s)
    for k in range(0, len(todo), BATCH):
        chunk = todo[k:k + BATCH]
        q = "&".join("q=" + urllib.parse.quote(x.replace("\n", " ")[:1200]) for x in chunk)
        url = "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=ru&%s" % q
        res = None
        try:
            data = json.loads(get(url).decode("utf-8"))
            if isinstance(data, str):
                data = [data]
            if isinstance(data, list) and len(data) == len(chunk):
                res = [_part(x) for x in data]
        except Exception:
            res = None
        if res is None or len(res) != len(chunk):
            res = []
            for x in chunk:
                try:
                    u = ("https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=ru&q=%s"
                         % urllib.parse.quote(x.replace("\n", " ")[:1200]))
                    d = json.loads(get(u).decode("utf-8"))
                    if isinstance(d, list) and d and isinstance(d[0], list):
                        d = d[0]
                    res.append(_part(d).strip())
                except Exception:
                    res.append(x)
        for s, r in zip(chunk, res):
            r = (r or "").strip() or s
            _cache[s] = r
        time.sleep(0.05)
    for s, idx in seen.items():
        val = _cache.get(s, s)
        for i in idx:
            out[i] = val
    return out


def split_name(name):
    lines = [x.strip() for x in str(name).split("\n") if x.strip()]
    if len(lines) > 1:
        en = lines[1].split("·")[0].strip()
        if en:
            return en
    return lines[0] if lines else ""


def split_desc(desc):
    s = str(desc or "")
    m = re.search(r"🇬🇧\s*EN[:：]\s*(.+)", s)
    if m:
        return m.group(1).strip()
    lines = [x.strip() for x in s.split("\n") if x.strip()]
    if lines:
        first = lines[0]
        return first.split("—", 1)[-1].strip() if "—" in first else first
    return ""


def main():
    repo_path = os.path.join(ROOT, "repo.json")
    with open(repo_path, encoding="utf-8") as f:
        repo = json.load(f)
    our = repo.get("packages", [])
    our_ids = {p["id"] for p in our}

    jh = json.loads(get(JH + "repo.json").decode("utf-8"))
    pkgs = [p for p in jh.get("packages", []) if p.get("id") not in our_ids]
    if LIMIT:
        pkgs = pkgs[:LIMIT]
    print("to add:", len(pkgs), flush=True)

    sections = sorted({p.get("section", "") for p in pkgs if p.get("section")})
    sec_map = dict(zip(sections, tr(sections)))

    docs = []
    strings = []
    for p in pkgs:
        raw = json.loads(get(JH + urllib.parse.quote(p["file"])).decode("utf-8"))
        docs.append((p, raw))
        strings.append(split_name(p.get("name", "")))
        strings.append(split_desc(p.get("description", "")))
        for it in raw.get("prefs", []) or []:
            if isinstance(it, dict):
                if it.get("title"):
                    strings.append(it["title"])
                for o in it.get("options", []) or []:
                    if isinstance(o, str):
                        strings.append(o)

    print("strings:", len(strings), flush=True)
    ru = tr(strings)
    print("translated", flush=True)

    entries = []
    idx = 0
    for p, raw in docs:
        name_ru = ru[idx]; idx += 1
        desc_ru = ru[idx]; idx += 1
        new_raw = dict(raw)
        new_raw["name"] = name_ru
        new_raw["description"] = desc_ru
        new_raw["section"] = sec_map.get(p.get("section", ""), p.get("section", ""))
        prefs = []
        for it in raw.get("prefs", []) or []:
            if not isinstance(it, dict):
                prefs.append(it)
                continue
            it = dict(it)
            if it.get("title"):
                it["title"] = ru[idx]; idx += 1
            if it.get("options"):
                opts = []
                for o in it["options"]:
                    if isinstance(o, str):
                        opts.append(ru[idx]); idx += 1
                    else:
                        opts.append(o)
                it["options"] = opts
            prefs.append(it)
        new_raw["prefs"] = prefs

        fname = os.path.basename(p["file"])
        os.makedirs(os.path.join(ROOT, "packages"), exist_ok=True)
        out_path = os.path.join(ROOT, "packages", fname)
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(new_raw, f, ensure_ascii=False, indent=1)
        sha = hashlib.sha256(open(out_path, "rb").read()).hexdigest()

        icon_out = None
        icon = p.get("icon")
        if icon:
            icon_name = os.path.basename(icon)
            try:
                data = get(JH + urllib.parse.quote(icon))
                os.makedirs(os.path.join(ROOT, "icons"), exist_ok=True)
                with open(os.path.join(ROOT, "icons", icon_name), "wb") as f:
                    f.write(data)
                icon_out = "icons/" + icon_name
            except Exception:
                icon_out = None

        e = {
            "id": p["id"],
            "name": name_ru,
            "version": p.get("version", ""),
            "author": p.get("author", ""),
            "description": desc_ru,
            "section": sec_map.get(p.get("section", ""), p.get("section", "")),
            "file": "packages/" + fname,
            "sha256": sha,
        }
        if icon_out:
            e["icon"] = icon_out
        if raw.get("app"):
            e["app"] = raw["app"]
        entries.append(e)

    repo["packages"] = our + entries
    with open(repo_path, "w", encoding="utf-8") as f:
        json.dump(repo, f, ensure_ascii=False, indent=1)
    print("merged, total packages:", len(repo["packages"]), flush=True)


if __name__ == "__main__":
    main()
