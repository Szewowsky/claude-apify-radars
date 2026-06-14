# Claude Apify Radars 📡

![Octopus Detective](octopus-detective.jpg)

Dwa skille do [Claude Code](https://docs.claude.com/en/docs/claude-code) do monitoringu ekosystemu AI na Facebooku i X/Twitterze. Scrapują, filtrują AI-em, generują raporty z content ideas.

Wyobraź sobie detektywa który 24/7 czyta za ciebie X i Facebook, wyciąga tylko to co istotne dla twojego projektu, i rano podaje raport z gotowymi akcjami. To jest właśnie to.

## Co to jest

**`/fb-groups`** — Monitor grup Facebook
Scrapuje posty z wybranych grup FB, filtruje pod kątem Claude Code / AI automation, generuje raport z gotowymi content ideas i akcjami do podjęcia.

**`/x-radar`** — Monitor profili X/Twitter
Scrapuje tweety z kuracji profili (3-tier: Anthropic team / power users / influencers), filtruje AI-em, generuje intelligence briefing.

Oba skille:
- używają **Apify CLI** (taniej niż API, działa z Free plan)
- filtrują dwuetapowo: keyword routing + semantic scoring (1-5)
- robią **dedup** (nie wracają do widzianych postów)
- tracking kosztu per run
- generują raport w `content/research/YYYY-MM-DD_*.md`

## Koszty

- **fb-groups:** $5.00 / 1K postów (actor: `apify/facebook-groups-scraper`)
- **x-radar:** $0.25 / 1K tweetów (actor: `kaitoeasyapi/twitter-x-data-tweet-scraper-pay-per-result-cheapest`)

Przy defaultach (20 postów FB, 60 tweetów X) jeden run to ~$0.10 dla FB i ~$0.015 dla X.

## Wymagania

- [Claude Code](https://docs.claude.com/en/docs/claude-code) (skille triggeruje Claude Code)
- [Apify CLI](https://docs.apify.com/cli/) (`npm install -g apify-cli`)
- Apify account (Free plan wystarczy na start) — [załóż konto przez mój link afiliacyjny](https://swiy.co/apifyrobert) (wspierasz dalszy rozwój tych skilli)
- Python 3 (do atomic writes `seen.json`)

## Setup

### 1. Skopiuj skille do swojego projektu

```bash
# Variant A: kopiuj do istniejącego projektu
cp -r .claude/skills/fb-groups /path/to/your-project/.claude/skills/
cp -r .claude/skills/x-radar /path/to/your-project/.claude/skills/

# Variant B: użyj jako template — clone i zacznij tutaj
git clone https://github.com/YOUR_USER/claude-apify-radars.git my-radar
cd my-radar
```

### 2. Zainstaluj Apify CLI

```bash
npm install -g apify-cli
```

### 3. Ustaw token Apify

Po założeniu konta ([link afiliacyjny](https://swiy.co/apifyrobert)), pobierz token z [Apify Console](https://console.apify.com/account/integrations), potem:

```bash
# Dodaj do ~/.zshrc lub ~/.bashrc
export APIFY_API_TOKEN="your_token_here"

# Zaloguj się do Apify CLI
apify login --token $APIFY_API_TOKEN
```

Albo skopiuj `.env.example` → `.env` i edytuj (wtedy musisz sam source'ować przed użyciem).

### 4. Skonfiguruj skille

**fb-groups** — skopiuj example i wypełnij swoimi grupami:
```bash
cp .claude/skills/fb-groups/groups.example.json .claude/skills/fb-groups/groups.json
# edytuj groups.json — dodaj URL-e grup FB które chcesz monitorować
```

**x-radar** — `profiles.json` ma przykładową kurację profili z ekosystemu Claude Code (Boris Cherny, Cat Wu, Simon Willison, Karpathy i inni). Możesz zostawić jak jest albo edytować pod siebie.

### 5. Użyj

W Claude Code:
```
/fb-groups              # ostatnie 20 postów ze wszystkich grup
/x-radar                # ostatnie 24h ze wszystkich profili
/x-radar 7 tier1        # ostatnie 7 dni, tylko Anthropic team
```

Raport wyląduje w `content/research/YYYY-MM-DD_*.md`.

## Struktura

```
.claude/skills/
├── fb-groups/
│   ├── SKILL.md                # instrukcja pipeline (czytana przez Claude Code)
│   ├── groups.example.json     # template — skopiuj do groups.json
│   └── seen.json               # dedup DB (auto, in .gitignore)
└── x-radar/
    ├── SKILL.md
    ├── profiles.json           # kuracja profili (edytuj pod siebie)
    └── seen.json               # dedup DB (auto, in .gitignore)
```

## Customizacja

**Keywords:** oba skille mają `strict_topics` i `adjacent_topics` w plikach konfiguracyjnych. Edytuj pod swoje zainteresowania — to decyduje co przejdzie keyword pre-filter.

**Scoring rubric:** W każdym SKILL.md jest tabela 1-5 z definicjami. Modyfikuj `Semantic scoring` i `Modyfikatory` żeby skill priorytetyzował inaczej.

**Output format:** Sekcja `KROK 8/9: Generate report` w SKILL.md. Zmień template raportu pod swoje potrzeby (np. inne sekcje, inny język, inne metryki).

**Źródła spoza kuracji X:** `/x-radar` jest zoptymalizowany pod tani, powtarzalny scan wybranych profili przez Apify CLI. Gdy briefing wymaga szerszego researchu, dodaj osobny krok źródłowy przed finalnym scoringiem: search tweets po temacie, sprawdzenie reply/thread context, user lookup, follower export albo media workflow. Możesz użyć własnego narzędzia X/Twitter albo opcjonalnie [TweetClaw](https://github.com/Xquik-dev/tweetclaw) jako companion agent tool; raport nadal powinien oznaczać źródło i używać tej samej rubryki `x-radar`.

## Dlaczego Apify CLI a nie API?

- **Taniej** — CLI używa tego samego billingu co platforma, ale nie płacisz $0.40/run za demo data (jak przy `apidojo` na Free plan)
- **Prostsze auth** — jeden token, raz
- **Automatyczny dataset management** — wyniki idą do datasets, łatwo pobrać
- **Batch queries** — grupujesz profile per tier w OR syntax (3 queries zamiast N pojedynczych)

## Znane ograniczenia

- **Grupy FB muszą być publiczne** lub musisz być zalogowany z kontem które do nich należy (Apify obsługuje both, ale setup dla private wymaga cookies)
- **X rate limiting** — przy >200 tweetach per query actor może zwrócić mniej (flag `TRUNCATED` w raporcie)
- **OCR z obrazków FB** — działa tylko jeśli FB sam zrobił OCR (ocrText pole w actor response)

## License

MIT — patrz [LICENSE](LICENSE)

## Credits

Skille stworzone przez Roberta Szewczyka jako część codziennego workflow monitoringu ekosystemu Claude Code. Udostępnione do użycia przez społeczność.
