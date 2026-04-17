# CLAUDE.md

Claude Code configuration for `claude-apify-radars` — dwa skille do monitoringu Facebook groups i X/Twitter przez Apify CLI.

## Quick start

Skille działają po spełnieniu tych warunków:

1. **Apify CLI zainstalowane** — `npm install -g apify-cli`
2. **`APIFY_API_TOKEN` dostępny** jako env var (albo w `.env` i source'owane przed uruchomieniem)
3. **Apify auth** — `apify login --token $APIFY_API_TOKEN` (raz)
4. **Config files wypełnione:**
   - `.claude/skills/fb-groups/groups.json` (skopiuj z `groups.example.json` i wypełnij)
   - `.claude/skills/x-radar/profiles.json` (już zawiera przykładową kurację z ekosystemu Claude Code)

## Skills

| Komenda | Cel |
|---------|-----|
| `/fb-groups [url\|all] [limit] [topic]` | Monitoring grup FB — Apify CLI + AI filtering + raport |
| `/x-radar [days\|tier\|topic]` | Monitoring profili X/Twitter — Apify CLI + AI filtering + raport |

Szczegóły: `.claude/skills/fb-groups/SKILL.md` i `.claude/skills/x-radar/SKILL.md`.

## Output location

Oba skille zapisują raporty do:
```
content/research/YYYY-MM-DD_fb-groups.md
content/research/YYYY-MM-DD_x-radar.md
```

Katalog `content/research/` jest tworzony automatycznie przy pierwszym runie.

## Dedup & state

- `seen.json` (per skill) — lokalna baza widzianych postów/tweetów
- Nigdy commitowana (in `.gitignore`)
- Atomic write przez tempfile + rename
- Garbage collection co 30 runów (usuwa wpisy >30 dni)

## Budget tracking

Każdy skill śledzi koszt kumulatywnie w `seen.json` → `stats.total_cost_usd`:
- fb-groups warning threshold: $20
- x-radar bez hard cap (tanio — $0.25/1K tweets), alert zależny od promptu

## Customization

### Keywords

Oba skille mają dwie listy w config:
- `strict_topics` — precyzyjny match, przechodzi do semantic scoring
- `adjacent_topics` — szeroki match, przechodzi z dodatkowymi warunkami (np. high engagement)

Edytuj pod swoje zainteresowania.

### Scoring rubric

W każdym SKILL.md jest tabela 1-5. Modyfikuj sekcje `Semantic scoring` i `Modyfikatory` żeby skill priorytetyzował inaczej.

### Report language

Domyślnie raporty są **po polsku** (przetwarzanie PL-ESENSEI tweetów EN). Jeśli chcesz output w innym języku — edytuj KROK 7/8 (Intelligence briefing) w SKILL.md i zmień instrukcje językowe.

## Dates & locale

- Dzisiejsza data z system promptu (Claude Code wie)
- Polish text: Unicode characters (ą ć ę ł ń ó ś ź ż) — nie escape sequences

## Secrets

`.env` jest w `.gitignore`. Użyj `.env.example` jako template. NIGDY nie commituj prawdziwego tokena.

## File naming

- Reports: `content/research/YYYY-MM-DD_{skill}.md`
- State: `.claude/skills/{skill}/seen.json` (nie commitowana)

## Git

- `.gitignore` pokrywa: `seen.json`, `.env`, `content/research/` (jeśli chcesz commitować raporty — usuń tę linię)
- Domyślnie NIE commitujesz raportów (osobiste, local)
