---
name: fb-groups
description: "Monitoring grup Facebook (Apify CLI + AI filtering + raporty). Scrapuje posty, filtruje pod kątem Claude Code / AI automation, generuje raport z content ideas. Triggers: 'co nowego na FB', 'facebook groups', 'fb-groups', 'grupy facebook', 'fb scan'."
argument-hint: "[url|all] [limit] [topic]"
---

# FB-Groups — Facebook Groups Monitor

Scrapuje posty z grup Facebook przez Apify CLI, filtruje AI pod kątem Claude Code / AI automation relevance, generuje raport z gotowymi content ideas.

## Setup (jednorazowo)

1. Install Apify CLI: `npm install -g apify-cli`
2. Export token: `export APIFY_API_TOKEN="your_token"` (dodaj do `~/.zshrc`)
3. Login: `apify login --token $APIFY_API_TOKEN`
4. Skopiuj `groups.example.json` → `groups.json` i wypełnij swoimi grupami

## Użycie

```
/fb-groups                                              # wszystkie grupy z groups.json, 20 postów
/fb-groups 50                                           # wszystkie grupy, 50 postów
/fb-groups https://facebook.com/groups/123456           # ad-hoc grupa (nie zapisana w config)
/fb-groups "claude hooks"                               # filtr tematyczny
/fb-groups https://facebook.com/groups/123456 10 "MCP"  # combo: ad-hoc, 10 postów, temat
```

## Konfiguracja

- **Grupy:** `.claude/skills/fb-groups/groups.json` (edytuj żeby dodać/usunąć grupy)
- **Dedup DB:** `.claude/skills/fb-groups/seen.json` (zarządzany automatycznie)
- **Auth:** `apify login` (jednorazowo) lub env var `APIFY_API_TOKEN`
- **Actor:** `apify/facebook-groups-scraper` ($5.00/1K postów, maintained by Apify)
- **UWAGA:** Przy default 20 postów, jeden run kosztuje ~$0.10. Kontroluj `limit` żeby nie przepalić budżetu.

## Workflow

### KROK 1: Parse argumentów

Z `$ARGUMENTS` wyciągnij:
- `source` — URL grupy FB (zaczyna się od `http`) LUB "all" (default — wszystkie z groups.json)
- `limit` — int, nadpisuje `defaults.resultsLimit`. Default 20. Max 100.
- `topic` — opcjonalny string w cudzysłowie, dodatkowy filtr tematyczny (np. "hooks", "MCP")

Wykrywanie: jeśli argument zaczyna się od `http` → ad-hoc URL. Jeśli to liczba → limit. Jeśli string w cudzysłowie → topic.

### KROK 2: Load config

1. Przeczytaj `.claude/skills/fb-groups/groups.json`
2. Przeczytaj `.claude/skills/fb-groups/seen.json` — jeśli nie istnieje lub corrupt, stwórz pusty:
   ```json
   {"version":1,"last_run":null,"posts_seen":{},"stats":{"total_seen":0,"total_runs":0,"total_cost_usd":0}}
   ```
3. Sprawdź auth Apify CLI:
   ```bash
   apify info 2>/dev/null || apify login --token $APIFY_API_TOKEN
   ```
   Jeśli brak tokena → wyświetl: "Brak Apify auth. Uruchom: apify login --token TWÓJ_TOKEN"

4. Zbuduj listę grup:
   - Ad-hoc URL → jedna grupa: `{"url": "URL", "name": "Ad-hoc", "category": "adhoc"}`
   - "all" → wszystkie grupy z `groups.json`

### KROK 3: Fetch posts (Apify CLI)

Dla KAŻDEJ grupy (lub wszystkich naraz jeśli jedna komenda wystarczy) uruchom:

```bash
echo '{
  "startUrls": [{ "url": "GROUP_URL" }],
  "resultsLimit": 20,
  "viewOption": "CHRONOLOGICAL"
}' | apify call apify/facebook-groups-scraper --silent --output-dataset 2>&1
```

Jeśli wiele grup — możesz je podać w jednym `startUrls` array:
```bash
echo '{
  "startUrls": [
    { "url": "https://www.facebook.com/groups/GROUP1" },
    { "url": "https://www.facebook.com/groups/GROUP2" }
  ],
  "resultsLimit": 20,
  "viewOption": "CHRONOLOGICAL"
}' | apify call apify/facebook-groups-scraper --silent --output-dataset 2>&1
```

**Pobieranie wyników** — output z `--output-dataset` drukuje JSON bezpośrednio. Jeśli trzeba:
```bash
DATASET_ID=$(apify runs ls --limit 1 --json 2>/dev/null | python3 -c "
import sys, json
runs = json.load(sys.stdin)
if runs and 'items' in runs and runs['items']:
    print(runs['items'][0]['defaultDatasetId'])
")
apify datasets get-items "$DATASET_ID" --format json > /tmp/fb-groups-results.json
```

**Obsługa błędów:**
- Actor fail → retry 1x, skip on second fail
- Pusty dataset → zanotuj w raporcie, kontynuuj
- Auth expired → `apify login --token $APIFY_API_TOKEN`

**Verified response fields (actor: apify/facebook-groups-scraper):**

```json
{
  "facebookUrl": "https://www.facebook.com/groups/GROUP_ID",
  "url": "https://www.facebook.com/groups/GROUP_ID/permalink/POST_ID/",
  "time": "2026-04-11T10:04:12.000Z",
  "user": {
    "id": "USER_ID",
    "name": "Author Name"
  },
  "text": "Post content...",
  "link": "https://example.com/",
  "likesCount": 3,
  "sharesCount": 1,
  "commentsCount": 7,
  "topComments": [
    {
      "commentId": "COMMENT_ID",
      "text": "Comment text",
      "profileName": "Commenter Name",
      "date": "2026-04-11T17:29:38.000Z"
    }
  ],
  "attachments": [
    {
      "thumbnail": "https://...",
      "__typename": "Photo",
      "ocrText": "May be an image of text..."
    }
  ],
  "groupTitle": "Group Name",
  "legacyId": "LEGACY_ID",
  "id": "POST_UNIQUE_ID"
}
```

### KROK 4: Normalizacja postów

Mapuj pola actora → ujednolicona struktura:

| Actor field | Normalized | Uwagi |
|------------|-----------|-------|
| `url` | `post_url` (dedup key) | Unikalny identyfikator posta |
| `legacyId` | `post_id` | Krótki ID |
| `text` | `text` | Treść posta |
| `user.name` | `author` | Autor |
| `groupTitle` | `group` | Nazwa grupy źródłowej |
| `time` | `date` | ISO timestamp |
| `likesCount` | `likes` | Engagement |
| `commentsCount` | `comments_count` | Engagement |
| `sharesCount` | `shares` | Engagement |
| `topComments` | `top_comments` | Weź max 3 najciekawsze |
| `link` | `shared_link` | Linkowany URL (jeśli post to share) |
| `attachments[].ocrText` | `image_text` | OCR z obrazków — wartościowe dla filtrowania |

**Klasyfikacja postów:**
- Post z `text` dłuższym niż 50 znaków → `content` (pełny scoring)
- Post z samym linkiem i krótkim tekstem (<50 znaków, brak substancji) → `link-only` (cap score na 2)
- Post z `ocrText` zawierającym treść → dołącz `ocrText` do `text` przy filtrowaniu (obrazki z tekstem mają wartość)

### KROK 5: Dedup

1. Załaduj `seen.json` → `posts_seen` (dict: post_url → date)
2. Dla każdego posta:
   - Jeśli `post_url` jest w `posts_seen` → SKIP
   - Jeśli nie → zachowaj do analizy
3. Loguj: "Fetched X posts, Y new after dedup"

### KROK 6: AI Filtering

**Pass 1 — Keyword routing:**

Słowniki w `groups.json` (edytuj pod swoje zainteresowania):
- `strict_topics`: tematy na których ci zależy (high precision match)
- `adjacent_topics`: tematy powiązane (kontekst)

Reguły:
- **strict match** → przechodzi do semantic scoring
- **adjacent-only match** → przechodzi jeśli engagement > 50 likes LUB grupa `core`
- **Grupy `core`** → ZAWSZE przechodzą do semantic scoring (brak keyword pre-filter)
- **Brak match + niska aktywność** → SKIP (score 1)

**Pass 2 — Semantic scoring (rubric):**

| Score | Definicja | Przykład |
|-------|-----------|---------|
| 5 | Nowa feature/workflow, breakthrough z krokami, release info | "Wersja 2.1.101 — nowy feature X, fix Y" |
| 4 | Praktyczny tip, tutorial, config, porównanie narzędzi z konkretem | "Mój setup — oszczędzam 3h dziennie, oto konfiguracja" |
| 3 | Dyskusja o narzędziach/workflows z umiarkowaną wartością | "Tool A vs Tool B — moje doświadczenie po 2 miesiącach" |
| 2 | Ogólna dyskusja, reshare newsa bez insightu, pytanie bez odpowiedzi | "Ktoś próbował? Co sądzicie?" |
| 1 | Off-topic, memy, self-promo bez substancji, zlecenia, spam | "Szukam kogoś do współpracy..." |

**Modyfikatory:**
- Grupa `core` → +1 (cap 5)
- Post zawiera kod/config/snippets → +0.5
- Post ma 3+ wartościowych komentarzy → +0.5
- User `topic` match → +0.5
- `ocrText` z wartościową treścią (changelogi, schemat) → +0.5

**Threshold:**
- Score >= 4 → sekcja **MUST READ** (pełny opis + content potential)
- Score 3 → sekcja **WORTH KNOWING** (skrócony)
- Score 2 → sekcja **TŁO** (bullet point)
- Score 1 → SKIP

### KROK 7: Intelligence briefing

Dla każdego posta z score >= 3, wygeneruj **po polsku**:

1. **PL** — sensowne streszczenie posta (esencja, nie dosłowne tłumaczenie)
2. **Dlaczego warto?** — 1-2 zdania: czemu temat jest istotny
3. **Jak wykorzystać?** — konkretnie w Twoim kontekście:
   - Czy to wpływa na workflow / skille / pipeline?
   - Czy warto coś zmienić w CLAUDE.md / hookach / konfiguracji?
   - Czy to temat na warsztat / film / newsletter / post?
   - Czy warto to przetestować?
   - **Czy jest okazja do community engagement?** (skomentować, podzielić się doświadczeniem)

**Komentarze:** Jeśli `topComments` zawierają wartościowe odpowiedzi (tipy, rozwiązania, linki), włącz 1-2 najlepsze w raport.

**Na końcu raportu** dodaj sekcję **CO Z TYM ZROBIĆ?** — 3-5 konkretnych akcji.

### KROK 8: Generuj raport

**Format raportu** (`content/research/YYYY-MM-DD_fb-groups.md`):

```markdown
# FB-Groups - [DATA]

**Grupy:** [N] | **Nowe posty:** [N] | **Koszt Apify:** $[X.XX]
**Filtr AI:** [N]/[M] postów przeszło ([%] relevance rate)

## MUST READ (Score 4-5)

### [Grupa] — [streszczenie PL]
**Autor:** [imię]
**PL:** [esencja po polsku]
**Engagement:** [likes] likes | [comments] komentarzy | [shares] udostępnień
**Dlaczego warto:** [1-2 zdania]
**Jak wykorzystać:** [konkret — workflow, test, content, community]
**Top komentarz:** "[tekst komentarza]" — [autor]
→ [URL]

## WORTH KNOWING (Score 3)

### [Grupa] — [streszczenie PL]
**Autor:** [imię]
**PL:** [streszczenie]
**Dlaczego warto:** [1 zdanie]
→ [URL]

## TŁO (Score 2)

- [Grupa]: [streszczenie 1 zdanie] ([likes] likes) → [URL]

## TEMATY

| Temat | Posty | Top grupa | Trend |
|-------|-------|-----------|-------|
| [temat] | [N] | [grupa] | NOWY/↑/→/↓ |

## CO Z TYM ZROBIĆ?

1. [Konkretna akcja]
2. [...]
3. [...]

## STATS

- Run time: [Xs]
- Groups scraped: [N] ([nazwy])
- Posts fetched: [N], after dedup: [N]
- After AI filter: [N] ([%] relevance)
- Cost this run: $[X.XX] (at $5.00/1K posts)
- Budget total: $[X.XX]
```

### KROK 9: Save (atomic)

1. **Zapisz raport** → `content/research/YYYY-MM-DD_fb-groups.md` (automatycznie, bez pytania)

2. **Update seen.json (atomic write):**
   ```bash
   python3 -c "
   import json, os, tempfile
   path = '.claude/skills/fb-groups/seen.json'
   with open(path) as f:
       data = json.load(f)
   # ... update data ...
   fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path))
   with os.fdopen(fd, 'w') as f:
       json.dump(data, f, indent=2)
   os.replace(tmp, path)
   "
   ```
   - Dodaj WSZYSTKIE nowe post URLs (nawet odfiltrowane — żeby nie wracały)
   - Update stats: `total_seen += N`, `total_runs += 1`, `total_cost_usd += X`
   - Update `last_run` timestamp
   - **Garbage collection:** Co 30 runów → usuń wpisy starsze niż 30 dni

3. **Kalkulacja kosztu:** `fetched_posts / 1000 × 5.00`

4. **Budget warning:** Jeśli `total_cost_usd > 20` → wyświetl ostrzeżenie

### KROK 10: Output

```
FB-GROUPS [DATA]
[N] grup | [N] nowych postów | $[X.XX]

MUST READ:

[Grupa] — [streszczenie PL]
Autor: [imię]
Dlaczego warto: [1-2 zdania]
Jak wykorzystać: [konkret]
→ [URL]

[...kolejne posty...]

TEMATY: [temat1] ([N]), [temat2] ([N])

CO Z TYM ZROBIĆ:
1. [Konkretna akcja]
2. [Konkretna akcja]
3. [Konkretna akcja]

Co dalej?

[1] Pogłęb temat
[2] Pełny raport (zapisany w content/research/)
[3] Tylko przejrzę
```

---

## Kluczowe zasady

1. **Apify CLI** — `echo JSON | apify call ACTOR --silent --output-dataset` (nie curl, nie API)
2. **Actor:** `apify/facebook-groups-scraper` — maintained by Apify, $5/1K postów
3. **startUrls format** — array obiektów: `[{"url": "..."}]` (nie plain strings!)
4. **viewOption** — "CHRONOLOGICAL" (domyślnie), opcje: "CHRONOLOGICAL", "NEW_ACTIVITY"
5. **Strict vs adjacent keywords** — strict przechodzi zawsze, adjacent tylko z core grupą lub 50+ likes
6. **Core grupy = semantic scoring** (NIE auto-pass) z bonusem +1
7. **OCR text** — dołączaj ocrText z attachments do analizy (obrazki z changelogami, schematami)
8. **link-only cap** — posty z samym linkiem bez substancji max score 2
9. **Scoring rubric** — jawne kryteria 1-5
10. **Intelligence briefing** — po polsku, "dlaczego warto" + "jak wykorzystać" + community engagement
11. **Atomic write seen.json** — tempfile + rename
12. **Budget tracking** — $5.00/1K posts, warning at $20
13. **Dedup obowiązkowy** — nigdy ten sam post dwa razy
14. **Garbage collection** — co 30 runów czyść wpisy starsze niż 30 dni
