#!/usr/bin/env node

import { readFile } from 'node:fs/promises';

const DEFAULT_BASE_URL = 'https://xquik.com/api/v1';
const DEFAULT_DAYS = 1;
const DEFAULT_LIMIT = 60;

function printUsage() {
  process.stderr.write(`Usage: node scripts/xquik-x-radar.mjs [days] [tier|all] [topic]

Environment:
  XQUIK_API_KEY     Required. Xquik API key.
  XQUIK_BASE_URL    Optional. Default: ${DEFAULT_BASE_URL}

Examples:
  node scripts/xquik-x-radar.mjs
  node scripts/xquik-x-radar.mjs 3 tier1 "claude hooks"
`);
}

function parseArgs(args) {
  let days = DEFAULT_DAYS;
  let tier = 'all';
  const topicParts = [];

  for (const arg of args) {
    if (/^\d+$/.test(arg)) {
      days = Number(arg);
      continue;
    }
    if (arg === 'tier1' || arg === 'tier2' || arg === 'tier3' || arg === 'all') {
      tier = arg;
      continue;
    }
    topicParts.push(arg);
  }

  if (!Number.isInteger(days) || days < 1 || days > 14) {
    throw new Error('days must be an integer from 1 to 14');
  }

  return { days, tier, topic: topicParts.join(' ').trim() };
}

function sinceDate(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function pickTiers(config, tierArg) {
  const entries = Object.entries(config.tiers ?? {});
  if (tierArg === 'all') return entries;
  const prefix = `${tierArg.slice(4)}-`;
  return entries.filter(([key]) => key.startsWith(prefix));
}

function buildQuery(profiles, since, topic) {
  const handles = profiles
    .map((profile) => String(profile.handle ?? '').trim())
    .filter(Boolean)
    .map((handle) => `from:${handle}`);
  const core = handles.length === 1 ? handles[0] : `(${handles.join(' OR ')})`;
  return topic ? `${core} since:${since} "${topic}"` : `${core} since:${since}`;
}

function normalizeTweet(tweet, tierKey) {
  const author = tweet.author ?? {};
  return {
    type: 'tweet',
    id: String(tweet.id ?? ''),
    url: tweet.url ?? '',
    text: tweet.text ?? tweet.full_text ?? '',
    author: {
      userName: author.userName ?? author.username ?? author.screen_name ?? '',
      name: author.name ?? '',
      followers: author.followers ?? author.followers_count ?? null,
      isBlueVerified: author.isBlueVerified ?? author.verified ?? null,
    },
    likeCount: tweet.likeCount ?? tweet.like_count ?? 0,
    retweetCount: tweet.retweetCount ?? tweet.retweet_count ?? 0,
    replyCount: tweet.replyCount ?? tweet.reply_count ?? 0,
    viewCount: tweet.viewCount ?? tweet.view_count ?? 0,
    quoteCount: tweet.quoteCount ?? tweet.quote_count ?? 0,
    createdAt: tweet.createdAt ?? tweet.created_at ?? null,
    isReply: tweet.isReply ?? Boolean(tweet.in_reply_to_status_id),
    isQuote: tweet.isQuote ?? Boolean(tweet.quoted_status_id),
    isRetweet: tweet.isRetweet ?? Boolean(tweet.retweeted_status),
    isPinned: tweet.isPinned ?? false,
    lang: tweet.lang ?? null,
    source: 'xquik',
    tier: tierKey,
  };
}

async function loadConfig() {
  const raw = await readFile('.claude/skills/x-radar/profiles.json', 'utf8');
  return JSON.parse(raw);
}

async function fetchSearch({ apiKey, baseUrl, limit, query, tierKey }) {
  const url = new URL(`${baseUrl.replace(/\/$/, '')}/x/tweets/search`);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', String(limit));

  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'X-API-Key': apiKey,
    },
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Xquik search failed for ${tierKey}: ${response.status} ${body.slice(0, 180)}`);
  }

  const payload = await response.json();
  const tweets = Array.isArray(payload.tweets) ? payload.tweets : [];
  return {
    has_more: Boolean(payload.has_more),
    next_cursor: payload.next_cursor ?? '',
    query,
    tier: tierKey,
    tweets: tweets.map((tweet) => normalizeTweet(tweet, tierKey)),
  };
}

async function main() {
  const apiKey = process.env.XQUIK_API_KEY;
  if (!apiKey) {
    printUsage();
    throw new Error('Missing XQUIK_API_KEY');
  }

  const { days, tier, topic } = parseArgs(process.argv.slice(2));
  const config = await loadConfig();
  const selectedTiers = pickTiers(config, tier);
  if (selectedTiers.length === 0) {
    throw new Error(`No profiles matched tier "${tier}"`);
  }

  const since = sinceDate(days);
  const baseUrl = process.env.XQUIK_BASE_URL ?? DEFAULT_BASE_URL;
  const results = [];

  for (const [tierKey, tierConfig] of selectedTiers) {
    const limit = tierConfig.maxItems_weekday ?? DEFAULT_LIMIT;
    const query = buildQuery(tierConfig.profiles ?? [], since, topic);
    results.push(await fetchSearch({ apiKey, baseUrl, limit, query, tierKey }));
  }

  process.stdout.write(`${JSON.stringify({
    source: 'xquik',
    days,
    topic,
    tiers: results,
    tweets: results.flatMap((result) => result.tweets),
  }, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
