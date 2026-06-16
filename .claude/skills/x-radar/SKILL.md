---
name: x-radar
description: "Monitoring profili X/Twitter z ekosystemu Claude Code (3 tiery: Anthropic team / power users / influencers). Apify CLI + AI filtering + content ideas. Triggers: 'co nowego na X', 'twitter radar', 'x-radar', 'co mówią o Claude Code', 'twitter scan', 'x scan'."
argument-hint: "[days|tier|topic]"
---

# X-Radar - Twitter Monitor ekosystemu Claude Code

Scrapuje tweety z wybranych profili (Anthropic team + power userzy + influencerzy) przez Apify CLI, filtruje AI pod kątem Claude Code relevance, generuje raport z gotowymi content ideas.

## Setup (jednorazowo)

1. Install Apify CLI: `npm install -g apify-cli`
2. Export token: `export APIFY_API_TOKEN="your_token"` (dodaj do `~/.zshrc`)
3. Login: `apify login --token $APIFY_API_TOKEN`
4. Edytuj `.claude/skills/x-radar/profiles.json` — dodaj/usuń profile pod swoje potrzeby
5. Opcjonalnie: ustaw `XQUIK_API_KEY` i użyj `node scripts/xquik-x-radar.mjs` jako alternatywnego źródła Xquik

## Użycie

```
/x-radar                          # ostatnie 24h, wszystkie tiery
/x-radar 7                        # ostatnie 7 dni
/x-radar tier1                    # tylko Anthropic team (tier 1-anthropic)
/x-radar "hooks"                  # filtruj pod temat "hooks"
/x-radar 3 tier2 "sub-agents"    # combo: 3 dni, power users, temat
```

## Konfiguracja

- **Profile:** `.claude/skills/x-radar/profiles.json` (edytuj żeby dodać/usunąć profile)
- **Dedup DB:** `.claude/skills/x-radar/seen.json` (zarządzany automatycznie)
- **Auth:** `apify login` (jednorazowo) lub env var `APIFY_API_TOKEN`
- **Actor:** `kaitoeasyapi/twitter-x-data-tweet-scraper-pay-per-result-cheapest` ($0.25/1K tweets, działa na Free plan)
- **Optional Xquik source:** `XQUIK_API_KEY` + `node scripts/xquik-x-radar.mjs [days] [tier|all] [topic]`
- **UWAGA:** NIGDY nie używaj actorów `apidojo` (tweet-scraper, twitter-scraper-lite) — kasują $0.40/run nawet za demo data na Free plan.

## Workflow

### KROK 1: Parse argumentów

Z `$ARGUMENTS` wyciągnij:
- `days` — int, default 1. Poniedziałek scheduled: automatycznie 3 (łapie weekend). Max 14.
- `tier` — "tier1" / "tier2" / "tier3" / "all" (default "all")
- `topic` — opcjonalny string, dodatkowy filtr tematyczny (np. "hooks", "sub-agents")

### KROK 2: Load config

1. Przeczytaj `.claude/skills/x-radar/profiles.json`
2. Przeczytaj `.claude/skills/x-radar/seen.json` — jeśli nie istnieje lub corrupt, stwórz pusty:
   ```json
   {"version":1,"last_run":null,"tweets_seen":{},"stats":{"total_seen":0,"total_runs":0,"total_cost_usd":0}}
   ```
3. Sprawdź auth Apify CLI:
   ```bash
   apify info 2>/dev/null || apify login --token $APIFY_API_TOKEN
   ```
   Jeśli brak tokena → wyświetl: "Brak Apify auth. Uruchom: apify login --token TWÓJ_TOKEN"

### KROK 3: Build queries

Dla każdego aktywnego tieru zbuduj batch query z Twitter advanced search syntax:

```
from:user1 OR from:user2 OR from:user3 since:YYYY-MM-DD
```

- `since:` = dzisiejsza data minus `days` (format YYYY-MM-DD)
- Jeśli `tier` != "all" → zbuduj query tylko dla wybranego tieru
- Jeśli `topic` podany → dodaj do query: `(from:user1 OR from:user2) (hooks OR "claude hooks")`
- **maxItems:** Weź z profiles.json per tier. Poniedziałek = `maxItems_monday`, reszta = `maxItems_weekday`.

**Rezultat:** 1-3 queries (po jednym per aktywny tier)

### KROK 4: Fetch tweets (Apify CLI)

Dla KAŻDEGO query uruchom Apify CLI **SEKWENCYJNIE** (nie parallel):

```bash
# Zapisz input do temp file (unika problemów z quoting)
cat > /tmp/x-radar-input.json << 'INPUTEOF'
{
  "searchTerms": ["QUERY_HERE"],
  "maxItems": 60,
  "sort": "Latest"
}
INPUTEOF

# Uruchom actor
apify actors call kaitoeasyapi/twitter-x-data-tweet-scraper-pay-per-result-cheapest \
  --input-file /tmp/x-radar-input.json 2>&1

# Wyciągnij dataset ID z ostatniego runu
DATASET_URL=$(apify runs ls --limit 1 --json 2>/dev/null | python3 -c "
import sys, json
runs = json.load(sys.stdin)
if runs and 'items' in runs and runs['items']:
    print(runs['items'][0]['defaultDatasetId'])
")

# Pobierz wyniki
apify datasets get-items "$DATASET_URL" --format json > /tmp/x-radar-results.json
```

**Alternatywny prosty sposób:** Po `apify actors call` wynik jest automatycznie wyświetlany w konsoli. Użyj dataset URL z outputu "Export results: ..." i pobierz:
```bash
apify datasets get-items DATASET_ID --format json > /tmp/x-radar-tierX.json
```

**Obsługa błędów:**
- Actor fail → retry 1x, skip tier on second fail
- Pusty dataset → zanotuj w raporcie, kontynuuj
- Auth expired → `apify login --token $APIFY_API_TOKEN`

**Alternatywne źródło Xquik (opcjonalne):**

```bash
export XQUIK_API_KEY="your_key_here"
node scripts/xquik-x-radar.mjs 3 tier1 "claude hooks" > /tmp/x-radar-xquik.json
```

Helper czyta `.claude/skills/x-radar/profiles.json`, buduje te same query `from:user OR from:user since:YYYY-MM-DD`, wywołuje `GET /api/v1/x/tweets/search`, i zwraca JSON:

```json
{
  "source": "xquik",
  "days": 3,
  "topic": "claude hooks",
  "tiers": [
    {
      "tier": "1-anthropic",
      "query": "(from:user1 OR from:user2) since:2026-06-13 \"claude hooks\"",
      "has_more": false,
      "next_cursor": "",
      "tweets": []
    }
  ],
  "tweets": []
}
```

Po użyciu Xquik kontynuuj od normalizacji w KROK 5. Pola tweetów są mapowane do tego samego kształtu co dane z głównego workflow, a `source: "xquik"` pozwala oznaczyć źródło w raporcie lub debug logu.

**Verified response fields (actor: kaitoeasyapi):**

```json
{
  "type": "tweet",
  "id": "TWEET_ID",
  "url": "https://x.com/handle/status/TWEET_ID",
  "text": "Tweet content...",
  "author": {
    "userName": "handle",
    "name": "Full Name",
    "followers": 334446,
    "isBlueVerified": true
  },
  "likeCount": 7058,
  "retweetCount": 305,
  "replyCount": 370,
  "viewCount": 665491,
  "quoteCount": 49,
  "createdAt": "Tue Mar 24 03:38:50 +0000 2026",
  "isReply": false,
  "isQuote": true,
  "isRetweet": null,
  "isPinned": false,
  "lang": "en"
}
```

**Clipping detector:** Jeśli `items.length == maxItems` → flaga `TRUNCATED` w raporcie + alert. Opcjonalnie split tier na 2 mniejsze queries.

### KROK 5: Tweet type normalization

Przed filtrowaniem, oznacz każdy tweet:

| Pole `isReply` / `isQuote` / `isRetweet` | Typ | Traktowanie |
|------------------------------------------|-----|-------------|
| Wszystko false/null | `original` | Pełny scoring |
| Text zawiera "🧵", "1/", "thread" | `thread` | Bonus +0.5 |
| `isReply: true` | `reply` | Score cap 3 (chyba że strict topic match) |
| `isQuote: true` | `quote` | Pełny scoring (cytowany content = wartość) |
| `isRetweet: true` | `repost` | **SKIP** (zero wartości, to czyjś content) |
| `isPinned: true` | `pinned` | SKIP jeśli `id` w `seen.json` (stary, wraca w wynikach) |

### KROK 6: Dedup

1. Załaduj `seen.json` → `tweets_seen` (dict: tweet_id → date)
2. Dla każdego tweeta (po type normalization, po usunięciu repostów):
   - Jeśli `id` jest w `tweets_seen` → SKIP
   - Jeśli nie → zachowaj do analizy
3. Loguj: "Fetched X tweets, Y after type filter, Z new after dedup"

### KROK 7: AI Filtering

**Pass 1 — Keyword routing:**

Słowniki w `profiles.json` (edytuj pod swoje zainteresowania):
- `strict_topics`: tematy na których ci zależy (high precision match)
- `adjacent_topics`: tematy powiązane (kontekst)

Reguły:
- **strict match** → przechodzi do semantic scoring (wszystkie tiery)
- **adjacent-only match** → przechodzi TYLKO dla Tier 1/2 LUB engagement > 500 likes
- **Tier 1 tweety** → ZAWSZE przechodzą do semantic scoring (brak keyword pre-filter, ale BEZ auto-pass — muszą przejść scoring)
- **Brak match + Tier 2/3 + engagement < 500** → SKIP (score 1)

**Pass 2 — Semantic scoring (rubric):**

| Score | Definicja | Przykład |
|-------|-----------|---------|
| 5 | Nowa funkcja/release, MCP, lub workflow z bezpośrednim zastosowaniem | "We just shipped hooks in Claude Code" |
| 4 | Praktyczny tip, setup guide, tutorial, config, porównanie narzędzi z konkretem | "Here's my CLAUDE.md that saves me 2h/day" |
| 3 | Opinia/dyskusja o narzędziach z umiarkowaną wartością contentową | "Claude Code vs Cursor - my take after 3 months" |
| 2 | Adjacent tools, tło rynkowe, ogólne AI coding bez specifics | "AI coding tools are changing how I work" |
| 1 | Luźna wzmianka, personal, hiring, eventy niezwiązane | "Great weather today, back to coding" |

**Modyfikatory:**
- Tier 1 (Anthropic) → +1 (cap 5)
- `thread` type → +0.5
- User `topic` match → +0.5

**Threshold:**
- Score >= 4 → sekcja **MUST READ** (pełny opis + content potential)
- Score 3 → sekcja **WORTH KNOWING** (skrócony)
- Score 2 → sekcja **TŁO** (bullet point)
- Score 1 → SKIP

### KROK 8: Intelligence briefing

Dla każdego tweeta z score >= 3, wygeneruj **po polsku**:

1. **PL** — sensowne streszczenie tweeta po polsku (nie dosłowne tłumaczenie, a esencja)
2. **Dlaczego warto?** — 1-2 zdania: czemu ten temat jest istotny, co zmienia w ekosystemie
3. **Jak wykorzystać?** — konkretnie w Twoim kontekście:
   - Czy to wpływa na workflow / skille / pipeline?
   - Czy warto coś zmienić w CLAUDE.md / hookach / konfiguracji?
   - Czy to temat na warsztat / film / newsletter?
   - Czy warto to przetestować w swoim setupie?

**Na końcu raportu** dodaj sekcję **CO Z TYM ZROBIĆ?** — 3-5 konkretnych akcji wynikających z dzisiejszego przeglądu. Nie "napisz post o X" ale:
- "Przetestuj verbose mode — może usprawnić debugowanie skilli"
- "Dodaj nowy hook do CLAUDE.md na podstawie tipu od @username"
- "Temat na warsztat: jak małe zespoły shipują produkty AI"

### KROK 9: Generate report

**Format raportu** (`content/research/YYYY-MM-DD_x-radar.md`):

```markdown
# X-Radar - [DATA]

**Profile:** [N] | **Okres:** [D]d | **Nowe tweety:** [N] | **Koszt Apify:** $[X.XXX]
**Filtr AI:** [N]/[M] tweetów przeszło ([%] relevance rate)

## MUST READ (Score 4-5)

### @[handle] — [oryginał EN skrócony]
**PL:** [streszczenie po polsku — esencja, nie dosłowne tłumaczenie]
**Engagement:** [likes] likes | [views] views
**Dlaczego warto:** [1-2 zdania — czemu to jest istotne, co zmienia]
**Jak wykorzystać:** [konkretnie w kontekście — workflow, skille, config, warsztat, test]
→ [URL]

## WORTH KNOWING (Score 3)

### @[handle] — [oryginał EN skrócony]
**PL:** [streszczenie PL]
**Dlaczego warto:** [1 zdanie]
→ [URL]

## TŁO (Score 2)

- @[handle]: [streszczenie PL 1 zdanie] ([likes] likes) → [URL]

## TEMATY DNIA

| Temat | Tweety | Top autor | Trend |
|-------|--------|-----------|-------|
| [temat] | [N] | @[handle] | NOWY/↑/→/↓ |

## CO Z TYM ZROBIĆ?

[3-5 konkretnych akcji wynikających z dzisiejszego przeglądu]
1. [Akcja — co przetestować / zmienić / sprawdzić / dodać]
2. [...]

## STATS

- Run time: [Xs]
- Queries: [N] (tier1: [N items], tier2: [N], tier3: [N])
- Truncated: [TAK/NIE] (jeśli TAK: które tiery)
- Tweet types: [N] original, [N] thread, [N] reply, [N] quote, [N] repost(skipped)
- After dedup: [N]/[M]
- After AI filter: [N] ([%] relevance)
- Cost this run: $[X.XXX] (at $0.25/1K tweets)
- Budget total: $[X.XX]
```

### KROK 10: Save (atomic)

1. **Zapisz raport** → `content/research/YYYY-MM-DD_x-radar.md` (automatycznie, bez pytania)

2. **Update seen.json (atomic write):**
   ```bash
   python3 -c "
   import json, os, tempfile
   path = '.claude/skills/x-radar/seen.json'
   with open(path) as f:
       data = json.load(f)
   # ... update data ...
   fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path))
   with os.fdopen(fd, 'w') as f:
       json.dump(data, f, indent=2)
   os.replace(tmp, path)
   "
   ```
   - Dodaj WSZYSTKIE nowe tweet IDs (nawet odfiltrowane — żeby nie wracały)
   - Update stats: `total_seen += N`, `total_runs += 1`, `total_cost_usd += X`
   - Update `last_run` timestamp
   - **Garbage collection:** Co 30 runów → usuń wpisy starsze niż 30 dni

3. **Kalkulacja kosztu:** `fetched_tweets / 1000 × 0.25`

### KROK 11: Output

```
X-RADAR [DATA]
[N] profili | [D]d | [N] nowych tweetów | $[X.XXX]

MUST READ:

@[handle] — [streszczenie PL]
Dlaczego warto: [1-2 zdania]
Jak wykorzystać: [konkret w kontekście projektu]
→ [URL]

[...kolejne tweety...]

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

## Scheduled Task (opcjonalnie)

Przykład konfiguracji dla scheduled agents (`/schedule` lub własny cron):

| Pole | Wartość |
|------|---------|
| Name | `x-radar-daily` |
| Repository | `[your-github-repo]` (CLOUD) / `[your-local-path]` (LOCAL) |
| Frequency | Weekdays |
| Time | 06:30 |

### Przykładowy prompt

```
GUARDRAIL CZASOWY: Sprawdź aktualną godzinę. Jeśli jest po 12:00 — zakończ.

KROK 1: Określ lookback
- Poniedziałek → days=3 (łapie weekend)
- Inny dzień roboczy → days=1

KROK 2: Uruchom /x-radar z parametrem days=[lookback]
- Pełny pipeline (fetch → type norm → dedup → filter → raport)
- Zapisz raport do content/research/YYYY-MM-DD_x-radar.md

KROK 3: Budget check
- Przeczytaj seen.json → stats.total_cost_usd
- Jeśli > $80 → ostrzeżenie w wiadomości

KROK 4: Powiadomienie (opcjonalnie — Telegram, email, etc.)
# Przykład Telegram:
# TELEGRAM_BOT_TOKEN=[your_token]  # z ~/.claude/channels/telegram/.env
# CHAT_ID=[your_chat_id]
# curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/sendMessage" \
#   -d "chat_id=$CHAT_ID&text=MESSAGE"

KROK 5: Git commit (tylko CLOUD)
git add content/research/YYYY-MM-DD_x-radar.md .claude/skills/x-radar/seen.json
git commit -m "content: x-radar daily [DATA]"
git push
```

---

## Kluczowe zasady

1. **Apify CLI** — `apify actors call` + `datasets get-items` (nie curl)
2. **Actor:** `kaitoeasyapi/twitter-x-data-tweet-scraper-pay-per-result-cheapest` — działa na Free plan
3. **Batch queries** — grupuj profile per tier w OR syntax (3 queries zamiast N pojedynczych)
4. **Tweet type normalization** — RT = skip, reply = cap 3, thread = bonus
5. **Strict vs adjacent keywords** — strict przechodzi zawsze, adjacent tylko dla Tier 1/2 lub high engagement
6. **Tier 1 = semantic scoring** (NIE auto-pass) z bonusem +1
7. **Scoring rubric** — jawne kryteria 1-5
8. **Intelligence briefing** — po polsku, "dlaczego warto" + "jak wykorzystać w projekcie"
9. **Atomic write seen.json** — tempfile + rename, lock file na concurrent access
10. **Clipping detector** — alert gdy items == maxItems
11. **Budget tracking** — $0.25/1K tweets
12. **Dedup obowiązkowy** — nigdy ten sam tweet dwa razy
13. **Garbage collection** — co 30 runów czyść wpisy starsze niż 30 dni
