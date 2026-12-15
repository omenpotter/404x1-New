// Public documentation content for /Docs.
//
// Sources of truth (nothing here is a free-standing number):
//   Gaming RP          ./rewardCatalogue.js (generated from base44/shared/arena/rewardPolicy.ts and the reward gates)
//   Cosmetics          ./cosmeticCatalogue.js (checked against the approved catalogue and base44/shared/cosmetics.ts)
//   Games and modes    src/arena/guides/guideContent.js (checked against the game code), base44/shared/arena/rules.ts
//   Soundtrack         src/arena/soundtrackManifest.js
//   Tokens             src/lib/tokenSupply.js, src/lib/launchConfig.js, src/lib/networks.js, src/lib/xchart/config.js
//   Chat, tips, moderation and spending limits are restated from the backend functions; tests/docs/docsContent.test.js
//   reads those functions and fails if a documented figure no longer matches the code.
//
// Blocks: p | list | table | note | links | stats | code. Every block is plain data so the page, the search index and the
// tests all read the same thing.
import {
  REWARD_GAMES, CAMPAIGN_TIERS, CAMPAIGN_LEVEL_TOTAL, DAILY_CHALLENGE, ACHIEVEMENT_REWARDS, REWARD_RULES, REWARD_ACTIVATION,
  DOC_GAME_LABEL, fmtRp
} from './rewardCatalogue.js';
import { PERMANENT_COSMETICS, TIMED_PERKS } from './cosmeticCatalogue.js';
import { GUIDES } from '@/arena/guides/guideContent';
import { DUEL_PRESETS, MERGE_PRESETS, NOCROSS_SIZES } from '@/arena/catalog';
import { TURN_SECONDS } from '../../../base44/shared/arena/rules';
import { ALBUM, MANIFEST } from '@/arena/soundtrackManifest';
import { X1_SUPPLY_DISPLAY, X1_DECIMALS } from '@/lib/tokenSupply';
import { SOLANA_LAUNCH, REWARDS_DISCLOSURES } from '@/lib/launchConfig';
import { TOKEN_MINT } from '@/lib/xchart/config';

const p = (text) => ({ type: 'p', text });
const list = (items, ordered = false) => ({ type: 'list', items, ordered });
const table = (id, caption, columns, rows) => ({ type: 'table', id, caption, columns, rows });
const note = (tone, title, text) => ({ type: 'note', tone, title, text });
const links = (items) => ({ type: 'links', items });
const stats = (items) => ({ type: 'stats', items });
const code = (text, label) => ({ type: 'code', text, label });
const card = (id, heading, blocks) => ({ id, heading, blocks });
const num = (n) => Number(n).toLocaleString('en-US');
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

const RP_COLS = (extra = []) => [{ key: 'mode', label: 'Mode' }, { key: 'run', label: 'Run completion', num: true }, { key: 'record', label: 'Personal record', num: true }, ...extra];
const R = REWARD_RULES;
const HOLD = REWARD_ACTIVATION.payable
  ? note('live', 'Gaming RP is active', 'Approved amounts are being paid under the rules on this page.')
  : note('hold', `Status: ${REWARD_ACTIVATION.label}`, `${REWARD_ACTIVATION.detail} Financial qualification is ${REWARD_ACTIVATION.financialGate}. The amounts below are the owner-approved configuration; none of them is payable today, and playing now does not build up a balance that will be paid later.`);

// ------------------------------------------------------------------------------------------------------------------
// Getting started
// ------------------------------------------------------------------------------------------------------------------
const overview = {
  id: 'overview', group: 'Getting started', title: 'Platform overview', icon: '⚡',
  summary: 'What 404X1 is, the two networks it covers and where everything lives.',
  cards: [
    card('overview-what', 'What is 404X1?', [
      p('404X1 is the community home of 404 ERROR, an experimental meme token. It brings together a live on-chain token dashboard, a market terminal, a global crypto chat, private messages, 404 ARENA (four games with 19 modes), Reputation Points (RP) and a cosmetic store, all behind one wallet sign-in.'),
      p('The original token lives on the X1 network and is live. A separate Solana edition is in pre-launch. Your account, chat history, RP and Arena progress are the same whichever network you look at.')
    ]),
    card('overview-networks', 'Two networks, one community', [
      list([
        'X1 (Genesis Edition): live. Fixed supply, live market on xDEX, verified on chain.',
        'Solana (Solana Edition): pre-launch. A separate asset with its own proposed supply; nothing is tradeable until its mint is verified on chain.',
        'The two editions are independent tokens: separate mints, separate supply and separate markets. There is no bridge, conversion or price link between them.'
      ])
    ]),
    card('overview-features', 'What you can do', [
      list([
        'Follow the 404 market with figures read directly from the chain.',
        'Talk crypto in the global chat and in private messages.',
        'Play Snake, Merge, 404 Signature and No Cross, solo or online.',
        'Earn Reputation Points for taking part, tip other members and climb the leaderboard.',
        'Spend RP on permanent and timed cosmetics.'
      ])
    ]),
    card('overview-pages', 'Where things live', [
      table('overview-pages-table', 'Pages and what they are for', [{ key: 'page', label: 'Page' }, { key: 'use', label: 'What it is for' }], [
        { page: 'Home', use: 'Contract address, live X1 market summary and both editions', to: '/' },
        { page: 'Markets', use: 'X1 and Solana market terminals', to: '/Markets' },
        { page: 'Launch', use: 'Solana launch centre and verification status', to: '/Launch' },
        { page: '404 ARENA', use: 'The four games, leaderboards, achievements and settings', to: '/Arena' },
        { page: 'Arena rewards', use: 'Gaming RP catalogue and your own progress', to: '/Arena/Rewards' },
        { page: 'Soundtrack', use: 'The 404 ARENA album and track previews', to: '/Arena/Soundtrack' },
        { page: 'Chat', use: 'Global community chat', to: '/Chat' },
        { page: 'Messages', use: 'Private conversations', to: '/Messages' },
        { page: 'Leaderboard', use: 'Members ranked by Reputation Points', to: '/Leaderboard' },
        { page: 'Profile', use: 'Your account, linked wallets, RP history and timed perks', to: '/Profile' },
        { page: 'Inventory', use: 'Your permanent cosmetics: buy, equip and unequip', to: '/Inventory' },
        { page: 'About and Contact', use: 'Who builds 404X1 and how to reach the team', to: '/About' }
      ])
    ])
  ]
};

const account = {
  id: 'account', group: 'Getting started', title: 'Sign-in and account', icon: '🔑',
  summary: 'Wallet sign-in, usernames and linked wallets.',
  cards: [
    card('account-wallets', 'Supported wallets', [
      table('account-wallet-table', 'Wallets you can sign in with', [{ key: 'wallet', label: 'Wallet' }, { key: 'network', label: 'Network' }], [
        { wallet: 'X1 Wallet (recommended)', network: 'X1' },
        { wallet: 'Phantom', network: 'Solana' },
        { wallet: 'Backpack', network: 'Solana' },
        { wallet: 'Solflare', network: 'Solana' },
        { wallet: 'MetaMask', network: 'EVM' }
      ])
    ]),
    card('account-signin', 'How sign-in works', [
      list([
        'Choose your wallet and approve the connection.',
        'Sign the sign-in message the server issues. Signing is free: it sends no transaction, moves no funds and grants no spending permission.',
        'Each sign-in message is tied to this site and your address, expires after a short time and can be used only once.',
        'Your wallet address is your identity. No email address or password is involved.'
      ], true)
    ]),
    card('account-username', 'Choosing a username', [
      list([
        'You pick a username the first time you sign in. It is permanent and cannot be changed later.',
        '3 to 16 characters: letters, numbers and underscores.',
        'Names are unique regardless of capital letters, so "Neo" and "neo" are the same name.',
        'Names that read as staff, official accounts or system words are reserved, including look-alikes that swap letters for digits.'
      ])
    ]),
    card('account-linked', 'Linked wallets', [
      p('From your Profile you can link more wallets to the same account: Solana wallets, X1 Wallet or MetaMask. Each link is confirmed by signing a link message with the wallet being added, and a wallet can belong to only one account.'),
      links([{ label: 'Open Profile', to: '/Profile' }])
    ]),
    card('account-suspension', 'Suspended accounts', [
      p('A suspended account cannot post, react, tip, earn or spend RP. A muted account can read chat but cannot post until the mute ends.')
    ])
  ]
};

// ------------------------------------------------------------------------------------------------------------------
// Reputation Points
// ------------------------------------------------------------------------------------------------------------------
const rpOverview = {
  id: 'rp', group: 'Reputation Points', title: 'RP overview', icon: '💎',
  summary: 'What Reputation Points are, how they are earned and what they are used for.',
  cards: [
    card('rp-what', 'What are Reputation Points?', [
      p('Reputation Points (RP) are your standing on 404X1. They are an on-platform balance kept by the 404X1 server, not a token in your wallet. RP cannot be bought, sold or withdrawn and has no cash value.'),
      p('RP ranks you on the Leaderboard, unlocks the Trusted role at 10,000 RP and pays for cosmetics.')
    ]),
    card('rp-sources', 'Where RP comes from', [
      table('rp-sources-table', 'RP sources and their status', [{ key: 'source', label: 'Source' }, { key: 'status', label: 'Status' }, { key: 'more', label: 'Details' }], [
        { source: 'Chat activity', status: 'Live', more: 'Messages and reactions', hash: 'chat-rp' },
        { source: 'Tips and transfers', status: 'Live', more: 'RP sent by another member', hash: 'tips' },
        { source: 'Moderation', status: 'Live (staff)', more: 'Owner awards and staff penalties', hash: 'moderation-rp' },
        { source: 'Gaming', status: REWARD_ACTIVATION.payable ? 'Live' : `Configured, not active (${REWARD_ACTIVATION.financialGate})`, more: `${R.eventCount} approved reward events`, hash: 'gaming-rp' },
        { source: 'RP to RPX conversion', status: 'Not available', more: 'Planned; not operational', hash: 'networks' }
      ])
    ]),
    card('rp-uses', 'What RP is used for', [
      list([
        'Ranking on the Leaderboard.',
        'Reaching the Trusted role, which can post images in chat.',
        'Buying permanent cosmetics and timed appearance perks.',
        'Tipping other members.'
      ])
    ]),
    card('rp-history', 'Your RP history', [
      p('Your Profile shows your balance and the RP you have received and spent. Every change to a balance is made by the server and recorded, and a balance never goes below zero.'),
      links([{ label: 'Open Profile', to: '/Profile' }, { label: 'Leaderboard', to: '/Leaderboard' }])
    ])
  ]
};

const chatRp = {
  id: 'chat-rp', group: 'Reputation Points', title: 'Chat RP', icon: '💬',
  summary: 'RP earned by posting and reacting in the global chat.',
  cards: [
    card('chat-rp-table', 'Chat rewards', [
      table('chat-rp-amounts', 'RP earned in chat', [{ key: 'action', label: 'Action' }, { key: 'rp', label: 'RP', num: true }, { key: 'limit', label: 'Daily limit (UTC)' }], [
        { action: 'Send a message or a reply', rp: '+2', limit: '200 RP a day from messages' },
        { action: 'Send a message with an uploaded image (Trusted and above)', rp: '+3', limit: 'Counts toward the same 200 RP' },
        { action: 'React to another member’s message', rp: '+1', limit: '20 RP a day from reactions' },
        { action: 'Receive a reaction on your message', rp: '+1', limit: 'Counts toward the same 20 RP' }
      ])
    ]),
    card('chat-rp-rules', 'How chat RP is counted', [
      list([
        'Daily limits reset at 00:00 UTC. Once a limit is reached you can keep chatting and reacting; you simply stop earning from it until the next UTC day.',
        'Replies earn the same as messages. Only images uploaded through the chat earn the image amount; external image links are refused.',
        'You cannot react to your own message. Changing the emoji on a reaction earns nothing more.',
        'Removing a reaction takes back the 1 RP it earned you. It never takes anything from the author.',
        'Reactions repeated between the same two accounts stop earning after a small daily number, to prevent farming.',
        'Every role earns the same chat amounts.'
      ])
    ]),
    card('chat-rp-links', 'Go to chat', [links([{ label: 'Enter chat', to: '/Chat' }, { label: 'Chat rules', hash: 'chat-rules' }])])
  ]
};

const snakeRows = (g) => g.modes.map((m) => ({ mode: m.label, run: fmtRp(m.run), record: fmtRp(m.record), ...(m.win !== null ? { win: fmtRp(m.win) } : {}) }));
const gameRewardCard = (g) => card(`gaming-rp-${g.game}`, `${g.title}: ${g.modes.length} modes`, [
  table(`gaming-rp-table-${g.game}`, `${g.title} rewards by mode`, RP_COLS(g.game === 'duel' ? [{ key: 'win', label: 'Rated victory', num: true }] : []), snakeRows(g))
]);
const achievementGroups = ['arena', 'snake', 'merge', 'duel', 'nocross'];

const gamingRp = {
  id: 'gaming-rp', group: 'Reputation Points', title: 'Gaming RP', icon: '🎮',
  summary: `All ${R.eventCount} owner-approved 404 ARENA reward events, the caps and the rules.`,
  cards: [
    card('gaming-rp-status', 'Activation status', [
      HOLD,
      stats([
        { label: 'Reward events', value: String(R.eventCount) },
        { label: 'Daily cap', value: fmtRp(R.dailyCap) },
        { label: 'Weekly cap', value: fmtRp(R.weeklyCap) },
        { label: 'Cooldown', value: `${R.cooldownMinutes} min` }
      ])
    ]),
    card('gaming-rp-events', 'The reward events', [
      table('gaming-rp-event-counts', 'Reward events by type', [{ key: 'type', label: 'Event type' }, { key: 'count', label: 'Events', num: true }, { key: 'pays', label: 'Pays' }], [
        { type: 'Run completion', count: R.counts.run_complete, pays: 'Every eligible finished run (one per mode)' },
        { type: 'Personal record', count: R.counts.personal_record, pays: 'Every new personal best (one per mode)' },
        { type: 'Rated victory', count: R.counts.duel_win, pays: 'Every eligible rated online win (404 Signature)' },
        { type: 'Campaign first clear', count: R.counts.campaign_level, pays: 'Once per No Cross campaign level, ever' },
        { type: 'Daily challenge', count: R.counts.daily_challenge, pays: 'Once per UTC day' },
        { type: 'Achievement', count: R.counts.achievement, pays: 'Once per achievement, ever' }
      ])
    ]),
    ...REWARD_GAMES.map(gameRewardCard),
    card('gaming-rp-campaign', `No Cross campaign: ${CAMPAIGN_TIERS.length} difficulties, ${num(CAMPAIGN_LEVEL_TOTAL)} levels`, [
      p('Each canonical campaign level pays once, the first time you clear it. The amount depends on the difficulty.'),
      table('gaming-rp-campaign-table', 'No Cross campaign first-clear rewards', [{ key: 'tier', label: 'Difficulty' }, { key: 'board', label: 'Board' }, { key: 'levels', label: 'Levels', num: true }, { key: 'per', label: 'Per level', num: true }, { key: 'total', label: 'Whole tier', num: true }],
        CAMPAIGN_TIERS.map((t) => ({ tier: t.label, board: `${t.size}×${t.size}`, levels: t.levels, per: fmtRp(t.amount), total: fmtRp(t.tierTotal) }))),
      p(`Clearing every campaign level adds up to ${fmtRp(R.totals.campaign)} in first-clear rewards.`)
    ]),
    card('gaming-rp-daily', 'Daily challenge', [
      table('gaming-rp-daily-table', 'Daily challenge reward', [{ key: 'event', label: 'Event' }, { key: 'rp', label: 'RP', num: true }, { key: 'repeat', label: 'Repeats' }], [
        { event: 'First clear of the day’s No Cross puzzle', rp: fmtRp(DAILY_CHALLENGE.amount), repeat: 'Every UTC day' }
      ])
    ]),
    card('gaming-rp-achievements', `Achievements: ${ACHIEVEMENT_REWARDS.length} rewards`, [
      ...achievementGroups.map((g) => {
        const rows = ACHIEVEMENT_REWARDS.filter((a) => a.game === g);
        return table(`gaming-rp-ach-${g}`, `${DOC_GAME_LABEL[g]} achievements`, [{ key: 'name', label: 'Achievement' }, { key: 'req', label: 'Requirement' }, { key: 'tier', label: 'Tier' }, { key: 'rp', label: 'RP', num: true }],
          rows.map((a) => ({ name: a.name, req: a.description, tier: a.tier, rp: fmtRp(a.amount) })));
      }),
      p(`Unlocking all ${ACHIEVEMENT_REWARDS.length} achievements adds up to ${fmtRp(R.totals.achievements)}.`)
    ]),
    card('gaming-rp-caps', 'Daily and weekly caps', [
      list([
        `All ${R.eventCount} events share one collective cap of ${fmtRp(R.dailyCap)} per UTC day and ${fmtRp(R.weeklyCap)} per UTC week, across all four games.`,
        'The day resets at 00:00 UTC. The week runs Monday 00:00 UTC to Sunday 23:59 UTC.',
        'Your local time zone never changes when a day or week starts.',
        'A repeatable reward or the daily challenge that only partly fits is paid up to the cap; once the cap is reached it pays nothing more that day or week. A one-time reward that does not fit in full is deferred in full (see below).'
      ])
    ]),
    card('gaming-rp-cooldown', 'Cooldown', [
      p(`Repeatable rewards (run completion, personal record and rated victory) have a ${R.cooldownMinutes}-minute cooldown per game mode. You can keep playing during the cooldown; runs simply do not pay until it has passed.`),
      p('Achievements, campaign first clears and the daily challenge are never held back by the cooldown.')
    ]),
    card('gaming-rp-duration', 'Minimum eligible run time', [
      table('gaming-rp-duration-table', 'Minimum duration for a run or match to be eligible', [{ key: 'game', label: 'Game' }, { key: 'min', label: 'Minimum', num: true }], [
        { game: DOC_GAME_LABEL.snake, min: `${R.minRunSeconds.snake} seconds` },
        { game: DOC_GAME_LABEL.merge, min: `${R.minRunSeconds.merge} seconds` },
        { game: `${DOC_GAME_LABEL.duel} (rated match)`, min: `${R.minRunSeconds.duel} seconds` },
        { game: DOC_GAME_LABEL.nocross, min: `${R.minRunSeconds.nocross} seconds` }
      ]),
      p('The time is measured by the server, from when it starts your run to when it receives the result. Shorter runs and matches are not eligible for Gaming RP.')
    ]),
    card('gaming-rp-priority', 'Reward priority', [
      p('One finished run can earn several rewards at once, for example a run completion, a personal record, a campaign first clear and an achievement. They are always evaluated in this order, so one-time rewards are never crowded out by repeatable ones:'),
      list(R.priority, true)
    ]),
    card('gaming-rp-once', 'One-time and recurring rewards', [
      list([
        'Achievements pay once per player, ever.',
        'Campaign first clears pay once per canonical level, ever. Replaying a cleared level does not pay the first-clear reward again.',
        'The daily challenge is recurring: it pays for the first eligible clear of each UTC day’s puzzle.',
        'Run completion, personal records and rated victories are repeatable, subject to the cooldown and the caps.',
        `Together, all achievements and campaign first clears add up to ${fmtRp(R.totals.oneTime)} per player before the caps.`
      ])
    ]),
    card('gaming-rp-deferred', 'Deferred rewards', [
      p('If a one-time reward (an achievement or a campaign first clear) is earned when your daily or weekly cap is already full, it is not cut down and it is not lost. It is recorded in full as owed to you.'),
      p('A deferred reward is paid later, in full, into cap space that is free at that time. It is settled by an authorised operator, never automatically, and it can be paid only once. Deferred rewards do not expire.')
    ]),
    card('gaming-rp-verification', 'Server verification and duplicate prevention', [
      list([
        'Every reward is decided by the server from what it stored itself: the run it issued, the moves it replayed and the match it settled. Scores, times or flags sent by a browser are never trusted.',
        'Each reward has a unique identity, so it can be paid at most once however many times a result is submitted or retried.',
        'A run that fails verification or is flagged earns nothing.'
      ])
    ]),
    card('gaming-rp-farming', 'Fair play and anti-farming', [
      list([
        'Rated victories pay only for a server-settled win in a rated online match against a different human account. Bot, practice, local, unrated and self-play games never pay, and draws do not count as victories.',
        'Suspended accounts and accounts under a wallet-ownership review do not earn.',
        'Additional automated checks look for coordinated or repetitive farming. Their details are not published, so they cannot be worked around.'
      ])
    ]),
    card('gaming-rp-links', 'See your progress', [
      links([{ label: 'Arena rewards and your progress', to: '/Arena/Rewards' }, { label: 'Play in 404 ARENA', to: '/Arena' }])
    ])
  ]
};

const tips = {
  id: 'tips', group: 'Reputation Points', title: 'Tips and transfers', icon: '🤝',
  summary: 'Sending RP to another member.',
  cards: [
    card('tips-how', 'Tipping a member', [
      p('Use 💎 TIP on a chat message to send RP to its author. A tip moves RP from your balance to theirs; it never creates new RP.'),
      table('tips-limits', 'Tip and transfer limits', [{ key: 'rule', label: 'Rule' }, { key: 'limit', label: 'Limit' }], [
        { rule: 'Amount per tip', limit: '1 to 10 RP, whole numbers' },
        { rule: 'Tips to the same member', limit: '20 per UTC day' },
        { rule: 'Tips a member can receive', limit: '50 per UTC day, from everyone combined' },
        { rule: 'Tipping yourself', limit: 'Not allowed' }
      ])
    ]),
    card('tips-safety', 'What happens if a tip cannot complete', [
      list([
        'If a limit is reached or your balance is too low, nothing is sent and nothing is taken.',
        'If the recipient’s daily limit fills at the same moment, the tip is returned to you.',
        'If a tip is interrupted part-way, it is recorded and completes on your next request. It can never be applied twice.'
      ])
    ]),
    card('tips-trusted', 'Trusted promotion', [
      p('A member who holds 10,000 RP or more when a transfer lands is promoted to Trusted automatically.')
    ])
  ]
};

const moderationRp = {
  id: 'moderation-rp', group: 'Reputation Points', title: 'Moderation awards and penalties', icon: '🛡️',
  summary: 'How staff actions change RP.',
  cards: [
    card('moderation-penalties', 'Penalties', [
      table('moderation-penalty-table', 'RP effect of moderation actions', [{ key: 'action', label: 'Action' }, { key: 'rp', label: 'RP effect' }, { key: 'limits', label: 'Limits by role' }], [
        { action: 'Spam penalty', rp: '10 RP by default', limits: 'Moderator up to 10 RP; Admin up to 20 RP; Owner no fixed limit' },
        { action: 'Mute', rp: '10 RP', limits: 'Moderator up to 24 hours; Admin up to 168 hours (7 days); Owner up to 365 days' },
        { action: 'Message removal (moderation panel)', rp: '5 RP', limits: 'Moderator, Admin and Owner' },
        { action: 'Warning', rp: 'No RP', limits: 'Moderator, Admin and Owner' }
      ]),
      list([
        'A penalty never takes a balance below zero.',
        'Staff can act only on members ranked below them.',
        'A mute applied by a higher authority cannot be lifted by a lower one.',
        'Repeated violations can lead to longer mutes and suspension. Scams and phishing are a permanent ban on the first offence.'
      ])
    ]),
    card('moderation-awards', 'Awards and adjustments', [
      list([
        'Manual RP awards and adjustments can be made only by the platform owner. Moderators and admins cannot grant RP.',
        'A deduction must carry a written reason, and every award or adjustment is kept as an audit record.',
        'Each award has a unique operation identity, so a retried request can never apply it twice.',
        'Staff activity rewards for moderators and admins are a separate programme administered by the owner. They are not part of member earning.'
      ])
    ])
  ]
};

const rpLimits = {
  id: 'rp-limits', group: 'Reputation Points', title: 'Eligibility and limits', icon: '📏',
  summary: 'Who can earn, when counters reset and every limit in one place.',
  cards: [
    card('rp-limits-who', 'Who can earn RP', [
      list([
        'You need to be signed in with a username.',
        'Suspended accounts cannot earn, tip or spend. Muted accounts cannot post, so they cannot earn from messages.',
        'Gaming RP has extra conditions: see the Gaming RP rules.'
      ])
    ]),
    card('rp-limits-table', 'All limits', [
      table('rp-limits-all', 'RP limits', [{ key: 'area', label: 'Area' }, { key: 'limit', label: 'Limit' }, { key: 'reset', label: 'Resets' }], [
        { area: 'Chat messages', limit: '200 RP', reset: 'Daily, 00:00 UTC' },
        { area: 'Reactions given and received', limit: '20 RP', reset: 'Daily, 00:00 UTC' },
        { area: 'Tip size', limit: '1 to 10 RP per tip', reset: 'Per tip' },
        { area: 'Tips to one member', limit: '20 tips', reset: 'Daily, 00:00 UTC' },
        { area: 'Tips received', limit: '50 tips', reset: 'Daily, 00:00 UTC' },
        { area: 'Gaming RP (when active)', limit: `${fmtRp(R.dailyCap)} a day, ${fmtRp(R.weeklyCap)} a week`, reset: 'Daily 00:00 UTC; weekly Monday 00:00 UTC' },
        { area: 'Spending', limit: 'Your spendable RP', reset: 'Not applicable' }
      ])
    ]),
    card('rp-limits-spendable', 'Spendable RP', [
      p('Spendable RP is your balance minus any RP that is locked for a pending process. Purchases can use only spendable RP, a tip needs enough RP in your balance, and a balance can never go below zero.')
    ])
  ]
};

const rpSpending = {
  id: 'rp-spending', group: 'Reputation Points', title: 'RP spending and cosmetics', icon: '🛒',
  summary: 'What RP can buy and how purchases are protected.',
  cards: [
    card('rp-spending-what', 'What you can spend RP on', [
      table('rp-spending-table', 'Ways to spend RP', [{ key: 'item', label: 'Item' }, { key: 'price', label: 'Price', num: true }, { key: 'where', label: 'Where' }], [
        { item: `${PERMANENT_COSMETICS.length} permanent cosmetics`, price: `${fmtRp(Math.min(...PERMANENT_COSMETICS.map((c) => c.price_rp)))} to ${fmtRp(Math.max(...PERMANENT_COSMETICS.map((c) => c.price_rp)))}`, where: 'Inventory' },
        ...TIMED_PERKS.map((t) => ({ item: t.name, price: `${fmtRp(t.price_rp)} ${t.unit}`, where: 'Profile' }))
      ]),
      links([{ label: 'Cosmetics and inventory', hash: 'cosmetics' }, { label: 'Open Inventory', to: '/Inventory' }])
    ]),
    card('rp-spending-safety', 'How purchases work', [
      list([
        'The price is taken in one step together with what you bought, so you are never charged without receiving the item.',
        'A purchase that is retried, for example after a lost connection, is charged once.',
        'If you do not have enough spendable RP, nothing is charged.',
        'RP cannot be converted to tokens today. RP to RPX conversion is planned but not operational.'
      ])
    ])
  ]
};

// ------------------------------------------------------------------------------------------------------------------
// 404 ARENA
// ------------------------------------------------------------------------------------------------------------------
const MODE_TOTAL = REWARD_GAMES.reduce((n, g) => n + g.modes.length, 0);
const arena = {
  id: 'arena', group: '404 ARENA', title: 'Arena overview', icon: '🕹️',
  summary: `Four games, ${MODE_TOTAL} modes, one account.`,
  cards: [
    card('arena-games', `Four games, ${MODE_TOTAL} modes`, [
      table('arena-games-table', '404 ARENA games and modes', [{ key: 'game', label: 'Game' }, { key: 'modes', label: 'Modes' }, { key: 'count', label: 'Count', num: true }],
        REWARD_GAMES.map((g) => ({ game: g.title, modes: g.modes.map((m) => m.label).join(', '), count: g.modes.length, hash: g.game === 'duel' ? 'signature' : g.game }))),
      links([{ label: 'Open 404 ARENA', to: '/Arena' }])
    ]),
    card('arena-verified', 'Scores you can trust', [
      list([
        'Every run is issued by the server. When it ends, the server replays your moves and verifies the score before it reaches a leaderboard.',
        'Leaderboards can be filtered by game, mode and difficulty, and show your own best alongside the top players.',
        `There are ${ACHIEVEMENT_REWARDS.length} achievements across the Arena, decided by the server from your stored runs and matches.`
      ])
    ]),
    card('arena-help', 'Learning a game', [
      p('Every game has a HOW TO PLAY guide with worked examples and an interactive tutorial, both opened from the game screen. The guides on these pages follow the same rules as the games.')
    ]),
    card('arena-settings', 'Audio and settings', [
      p('The Arena settings panel has separate volume controls for master, music and sound effects, a mute-everything switch and a reduce-motion option. Settings are kept in your browser, not on your account.'),
      links([{ label: 'Soundtrack and music', hash: 'music' }])
    ]),
    card('arena-rewards', 'Rewards', [
      p(REWARD_ACTIVATION.payable ? 'Eligible runs earn Gaming RP under the published rules.' : 'Gaming RP is configured but not active. Playing earns scores, records and achievements; it does not pay RP today.'),
      links([{ label: 'Gaming RP', hash: 'gaming-rp' }])
    ])
  ]
};

const DIFF5 = 'Beginner, Easy, Normal, Hard and Expert';
const achTable = (game, label) => table(`${game}-achievements`, `${label} achievements`, [{ key: 'name', label: 'Achievement' }, { key: 'req', label: 'Requirement' }, { key: 'tier', label: 'Tier' }],
  ACHIEVEMENT_REWARDS.filter((a) => a.game === game).map((a) => ({ name: a.name, req: a.description, tier: a.tier })));

function gameSection(id, game, title, icon, route, summary, difficulty, extraCards = []) {
  const g = GUIDES[game];
  const modeCards = Object.entries(g.modes).map(([mode, m]) => card(`${id}-mode-${mode}`, `Mode: ${cap(String(m.title).toLowerCase())}`, [p(m.summary), list(m.rules)]));
  return {
    id, group: '404 ARENA', title, icon,
    summary,
    cards: [
      card(`${id}-intro`, 'How it works', [p(g.intro), p(g.common.growth)]),
      ...modeCards,
      card(`${id}-controls`, 'Controls', [list(g.common.controls)]),
      card(`${id}-scoring`, 'Scoring', [list(g.common.scoring)]),
      card(`${id}-difficulty`, 'Difficulty', difficulty),
      card(`${id}-end`, 'How it ends', [list(g.common.end)]),
      ...extraCards,
      card(`${id}-achievements`, 'Achievements', [achTable(game, title)]),
      card(`${id}-tips`, 'Tips', [list(g.advanced), links([{ label: `Play ${title}`, to: route }])])
    ]
  };
}

const snake = gameSection('snake', 'snake', '404 SNAKE', '🐍', '/Arena/Snake', 'Four modes of the classic snake game, with combos and server-verified scores.', [
  p(`Five difficulties: ${DIFF5}. Higher difficulties start faster. On Hard and Expert the snake grows by two segments per food and Maze barriers sit closer together.`)
]);
const merge = gameSection('merge', 'merge', '404 MERGE', '🔢', '/Arena/Merge', 'Slide and merge number tiles toward a target, on five board sizes.', [
  table('merge-boards', 'Merge boards and targets', [{ key: 'mode', label: 'Mode' }, { key: 'board', label: 'Board' }, { key: 'target', label: 'Target tile' }],
    Object.entries(MERGE_PRESETS).map(([id, b]) => ({ mode: cap(id), board: `${b.size}×${b.size}`, target: b.target ? num(b.target) : 'None (play for the highest tile)' }))),
  p(`The mode sets the board size and target. You also pick one of five difficulty settings (${DIFF5}) before a run; personal records are kept for each one separately.`)
]);
const signature = gameSection('signature', 'duel', '404 SIGNATURE', '⭕', '/Arena/Duel', 'Two-player strategy: Classic alignment and Sequence 404 scoring, against the computer or online.', [
  table('signature-boards', '404 Signature boards', [{ key: 'mode', label: 'Mode' }, { key: 'board', label: 'Board' }, { key: 'goal', label: 'Goal' }, { key: 'turn', label: 'Online turn', num: true }],
    Object.entries(DUEL_PRESETS).map(([id, b]) => ({ mode: cap(id.replace('sequence_', 'Sequence ')), board: `${b.size}×${b.size}`, goal: b.variant === 'sequence' ? `Most runs of ${b.win}+` : `${b.win} in a row`, turn: `${TURN_SECONDS[id]} s` }))),
  p(`Playing against the computer, choose one of five levels: ${DIFF5}. Online opponents are real players.`)
], [
  card('signature-online', 'Ways to play', [list(GUIDES.duel.common.online), links([{ label: 'Online multiplayer', hash: 'multiplayer' }])])
]);
signature.cards[0].blocks.unshift(p('404 SIGNATURE appears as “404” in the Arena menu. It has two families of modes: Classic alignment (Classic, Advanced, Master) and Sequence 404 scoring (Sequence Mini, Classic, Master and Legendary).'));
const nocross = gameSection('nocross', 'nocross', '404 NO CROSS', '🧩', '/Arena/NoCross', 'Connect matching numbers without crossing paths: a 700-level campaign, a daily puzzle and endless play.', [
  table('nocross-tiers', 'No Cross difficulties', [{ key: 'tier', label: 'Difficulty' }, { key: 'board', label: 'Board' }, { key: 'levels', label: 'Campaign levels', num: true }],
    Object.entries(NOCROSS_SIZES).map(([tier, size]) => ({ tier: cap(tier), board: `${size}×${size}`, levels: CAMPAIGN_TIERS.find((t) => t.tier === tier)?.levels ?? 0 }))),
  p(`The campaign has ${num(CAMPAIGN_LEVEL_TOTAL)} canonical levels: 100 in each of the ${CAMPAIGN_TIERS.length} difficulties. Endless lets you pick any of the same sizes.`)
], [
  card('nocross-campaign', 'Campaign progression', [
    list([
      `${num(CAMPAIGN_LEVEL_TOTAL)} canonical levels, ${CAMPAIGN_TIERS.length} difficulties of 100 levels each. Every level has exactly one solution.`,
      'Every difficulty is open from the start. Your completed levels are remembered per difficulty, and the game opens at your first unfinished level.',
      'HINT gives help on the current board. Hints are recorded by the server, so a level solved with a hint does not count for the Unaided achievement.',
      'The daily puzzle is the same 7×7 board for everyone and changes at 00:00 UTC.'
    ])
  ])
]);

const multiplayer = {
  id: 'multiplayer', group: '404 ARENA', title: 'Online multiplayer', icon: '🌐',
  summary: '404 Signature online: quick, ranked and private matches.',
  cards: [
    card('multiplayer-modes', 'Match types', [list(GUIDES.duel.common.online)]),
    card('multiplayer-rating', 'Rating', [
      p(GUIDES.duel.common.growth),
      p('Only rated matches against a different human account can count for Gaming RP rated victories.')
    ]),
    card('multiplayer-clock', 'Turn clock', [
      table('multiplayer-turns', 'Seconds per turn in online matches', [{ key: 'mode', label: 'Mode' }, { key: 'turn', label: 'Per turn', num: true }],
        Object.keys(DUEL_PRESETS).map((id) => ({ mode: cap(id.replace('sequence_', 'Sequence ')), turn: `${TURN_SECONDS[id]} s` }))),
      p('The first move of a match gets an extra 15 seconds. The server keeps the clock: if your turn runs out, your opponent wins.')
    ]),
    card('multiplayer-results', 'Results', [list(GUIDES.duel.common.end), links([{ label: 'Play 404 Signature', to: '/Arena/Duel' }])])
  ]
};

const music = {
  id: 'music', group: '404 ARENA', title: 'Soundtrack and music', icon: '🎵',
  summary: `${ALBUM.title} and the global music controls.`,
  cards: [
    card('music-toggle', 'Global music switch', [
      list([
        'The speaker button in the header turns background music on or off for the whole site. It starts OFF.',
        'Your choice is remembered in this browser and follows you to other open tabs.',
        'One audio engine plays every track, so site music and Arena music never overlap, and OFF silences all of it.',
        'If your browser holds back sound until you interact with the page, music starts after your first click or key press.',
        'Game sound effects have their own volume in the Arena settings panel.'
      ])
    ]),
    card('music-album', 'The album', [
      p(`${ALBUM.title}: ${ALBUM.tracks} original tracks by ${ALBUM.artist}. Every mode always plays the same track.`),
      table('music-tracks', 'Tracks and where they play', [{ key: 'n', label: '#', num: true }, { key: 'title', label: 'Track' }, { key: 'usage', label: 'Plays in' }],
        MANIFEST.map((t) => ({ n: t.number, title: t.title, usage: t.usage }))),
      links([{ label: 'Open the soundtrack', to: '/Arena/Soundtrack' }])
    ])
  ]
};

// ------------------------------------------------------------------------------------------------------------------
// Cosmetics
// ------------------------------------------------------------------------------------------------------------------
const SLOT = { frame: 'Profile frame', color: 'Username colour' };
const cosmetics = {
  id: 'cosmetics', group: 'Cosmetics', title: 'Cosmetics and inventory', icon: '✨',
  summary: `${PERMANENT_COSMETICS.length} permanent cosmetics, timed perks and how equipping works.`,
  cards: [
    card('cosmetics-catalogue', `${PERMANENT_COSMETICS.length} permanent cosmetics`, [
      table('cosmetics-table', 'Permanent cosmetics and RP prices', [{ key: 'name', label: 'Item' }, { key: 'slot', label: 'Slot' }, { key: 'tier', label: 'Rarity' }, { key: 'price', label: 'Price', num: true }],
        PERMANENT_COSMETICS.map((c) => ({ name: c.name, slot: SLOT[c.category], tier: cap(c.tier), price: fmtRp(c.price_rp) }))),
      p('Prices are shown in the Inventory before you buy. If the store is ever closed for review, the Inventory says so and nothing is charged.')
    ]),
    card('cosmetics-buy', 'Buying', [
      list([
        'Sign in, open the Inventory and choose an item.',
        'You need enough spendable RP for the full price. Items you already own cannot be bought again.',
        'A new purchase is equipped straight away in its slot.',
        'Permanent cosmetics never expire and are not tied to a network: they stay on your account whichever wallet or network you use.'
      ]),
      links([{ label: 'Open Inventory', to: '/Inventory' }])
    ]),
    card('cosmetics-equip', 'Equipping and unequipping', [
      list([
        'There are two slots: one profile frame and one username colour.',
        'Equip any item you own into its slot, or clear a slot to show no cosmetic there. Unequipping keeps the item in your inventory.',
        'Your frame and colour show on your chat messages and profile.'
      ])
    ]),
    card('cosmetics-timed', 'Timed perks', [
      table('cosmetics-timed-table', 'Timed perks on the Profile page', [{ key: 'perk', label: 'Perk' }, { key: 'price', label: 'Price', num: true }, { key: 'effect', label: 'What you get' }],
        TIMED_PERKS.map((t) => ({ perk: t.name, price: `${fmtRp(t.price_rp)} ${t.unit}`, effect: t.effect }))),
      p('While a timed perk is active it shows instead of the permanent cosmetic in the same slot. When it ends, your equipped permanent cosmetic comes back on its own. Buying a timed perk never removes anything you own.'),
      links([{ label: 'Open Profile', to: '/Profile' }])
    ]),
    card('cosmetics-limits', 'Spending limits', [
      list([
        'Purchases use spendable RP only: your balance minus any locked RP.',
        'Each purchase is charged once, even if it is retried.',
        'Timed perks can be bought for 1 to 52 weeks at a time.'
      ])
    ])
  ]
};

// ------------------------------------------------------------------------------------------------------------------
// Community
// ------------------------------------------------------------------------------------------------------------------
const roles = {
  id: 'roles', group: 'Community', title: 'Roles and permissions', icon: '🏆',
  summary: 'The five roles and what each one can do.',
  cards: [
    card('roles-member', 'Member (grey)', [p('The default role. Chat, react, reply, tip, send private messages, play every game and buy cosmetics.')]),
    card('roles-trusted', 'Trusted (cyan): 10,000+ RP', [p('Everything a member can do, plus uploading images to chat. Members are promoted automatically once they hold 10,000 RP when a transfer lands, and the owner can also assign the role.')]),
    card('roles-moderator', 'Moderator (orange): assigned', [list(['Remove messages, pin and unpin messages and issue warnings.', 'Mute for up to 24 hours and issue spam penalties of up to 10 RP.', 'Can act only on members and Trusted members.'])]),
    card('roles-admin', 'Admin (red): assigned', [list(['Everything a moderator can do.', 'Mute for up to 168 hours (7 days) and issue spam penalties of up to 20 RP.', 'Can view the Arena reward status and use the emergency pause.'])]),
    card('roles-owner', 'Owner (purple): platform superuser', [list(['Assigns and changes roles. Only the owner can change roles.', 'The only role that can award or adjust RP.', 'Mutes for up to 365 days, with no fixed penalty limit.', 'Controls the Arena reward configuration and is the only role that can resume rewards after a pause.'])]),
    card('roles-financial', 'Reward and financial controls', [
      table('roles-financial-table', 'Who can use the Arena reward controls', [{ key: 'action', label: 'Action' }, { key: 'members', label: 'Member to Moderator' }, { key: 'admin', label: 'Admin' }, { key: 'owner', label: 'Owner' }], [
        { action: 'View reward status', members: 'No', admin: 'Yes', owner: 'Yes' },
        { action: 'Emergency pause', members: 'No', admin: 'Yes', owner: 'Yes' },
        { action: 'Resume after a pause', members: 'No', admin: 'No', owner: 'Yes' },
        { action: 'Change reward configuration', members: 'No', admin: 'No', owner: 'Yes' },
        { action: 'Award or adjust RP', members: 'No', admin: 'No', owner: 'Yes' }
      ]),
      p('Turning gaming payouts on is not possible from any admin screen. It requires financial qualification and a separate owner-approved release.')
    ])
  ]
};

const chat = {
  id: 'chat', group: 'Community', title: 'Chat and messages', icon: '📡',
  summary: 'Features of the global chat and private messages.',
  cards: [
    card('chat-features', 'Chat features', [
      list([
        'Reply to any message with ↩ REPLY.',
        'React with an emoji.',
        'Tip RP to the author with 💎 TIP.',
        'Start a private conversation with 💬 DM.',
        'Search the message history with 🔍 SEARCH.',
        'Delete your own messages, and report a message to the moderators.',
        'Pinned messages are shown at the top. Pins are set by moderators.'
      ])
    ]),
    card('chat-limits', 'Message limits', [
      list([
        'Up to 5,000 characters per message.',
        'Images are uploaded through the chat (Trusted and above), up to 5 MB, image files only. Links to external images are refused.',
        'Daily RP limits apply to messages and reactions, so flooding the chat earns nothing extra.'
      ])
    ]),
    card('chat-dm', 'Private messages', [
      p('The Messages page keeps your private conversations, with typing indicators and read receipts. Conversations are stored on the server and visible only to the people in them.'),
      links([{ label: 'Open Messages', to: '/Messages' }, { label: 'Enter chat', to: '/Chat' }])
    ])
  ]
};

const chatRules = {
  id: 'chat-rules', group: 'Community', title: 'Chat rules', icon: '📜',
  summary: 'Keep it civil and keep it crypto.',
  cards: [
    card('rules-welcome', 'Welcome', [p('404x1 chat is a free, open space for the global crypto community. Talk about any chain, any token, any protocol. Share alpha, discuss markets, ask questions, debate ideas.'), p('One requirement: keep it civil and keep it crypto. Break the rules and you get muted. Keep breaking them and you get banned.')]),
    card('rules-allowed', '✓ What is allowed', [list(['Any cryptocurrency topic: Bitcoin, Ethereum, Solana, X1, DeFi, NFTs, L2s, wallets, trading, tokenomics, on-chain data.', 'Market discussion: price talk, chart analysis, macro crypto trends, exchange news, on-chain metrics.', 'Project discussion: new launches, protocol updates, token analysis (be clear it is your own view).', 'Questions and learning: no question is too basic.', 'Memes and culture: crypto memes and reaction gifs are welcome; keep them clean and on-theme.'])]),
    card('rules-1', 'Rule 1: Stay on topic', [p('This is a crypto chat. All conversations must relate to cryptocurrency, blockchain and web3.'), list(['No general news or current events, unless it directly affects crypto.', 'No sports, entertainment or lifestyle content.'])]),
    card('rules-2', 'Rule 2: No politics', [p('Political discussion is strictly prohibited. No exceptions.'), list(['No political parties or politicians.', 'No elections or voting.', 'No government policy debates.', 'No political ideologies.', 'No political memes or propaganda.']), p('Crypto regulation can be discussed factually, but not as a political debate.')]),
    card('rules-3', 'Rule 3: No religion', [p('Religious discussion has no place in a crypto chat.'), list(['No religious debate.', 'No proselytising.', 'No religious commentary on other members.', 'No religious imagery or symbols used to provoke.'])]),
    card('rules-4', 'Rule 4: No spam', [list(['No message flooding: do not send the same message several times.', 'No excessive caps or symbols. TYPING LIKE THIS is treated as spam.', 'No copy-paste walls: summarise or use DMs.', 'No bot-like behaviour: automated posting is banned immediately.', 'No emoji spam: a few emojis are fine, rows of 20 are not.'])]),
    card('rules-5', 'Rule 5: No scams or financial manipulation', [p('Zero tolerance: the first offence is a permanent ban.'), list(['No phishing links or fake sites.', 'No fake giveaways.', 'No guaranteed-return claims ("100x guaranteed", "risk-free profit").', 'No coordinated pump and dump.', 'No raw contract address drops without the token name, chain and context.', 'No unsolicited DM solicitation ("DM me for alpha").'])]),
    card('rules-6', 'Rule 6: No NSFW content', [p('This is a public community with members of all ages.'), list(['No sexual or pornographic content.', 'No graphic violence.', 'No shock content.'])]),
    card('rules-7', 'Rule 7: Respect everyone', [p('Debate is fine. Aggression, hate and harassment are not.'), list(['No hate speech or slurs.', 'No personal attacks: disagree with the idea, not the person.', 'No harassment or threatening language.', 'No doxxing: never share real names, locations or personal information.', 'No impersonation of developers, moderators or other members.'])]),
    card('rules-8', 'Rule 8: No unsolicited self-promotion', [p('Sharing knowledge is encouraged. Advertising is not.'), list(['No repeated shilling of unrelated projects.', 'No advertising paid groups or channels without moderator approval.', 'No begging for tokens, loans, airdrops or tips.'])]),
    card('rules-9', 'Rule 9: Language', [list(['English in the main chat, so moderators can keep the community safe. Use DMs for other languages.', 'No excessive profanity. Casual language is fine; directing profanity at members is not.'])]),
    card('rules-10', 'Rule 10: Moderation', [list(['Moderator decisions are final in chat. If you disagree, DM a moderator; do not argue in public chat.', 'Report bad behaviour with the report button or by DM to a moderator. Do not engage or retaliate.', 'Moderators are volunteers: treat them with respect.'])]),
    card('rules-disclaimer', 'Disclaimer', [p('Nothing posted in this chat is financial advice. All discussion is for information and entertainment only. Always do your own research before any investment decision. 404x1 and its moderators are not responsible for trading decisions made on the basis of chat content.')])
  ]
};

// ------------------------------------------------------------------------------------------------------------------
// Tokens and networks
// ------------------------------------------------------------------------------------------------------------------
const x1Token = {
  id: 'x1-token', group: 'Tokens and networks', title: '404 on X1', icon: '📊',
  summary: `The original 404 token: ${X1_SUPPLY_DISPLAY} fixed supply on X1.`,
  cards: [
    card('x1-contract', 'Token contract address', [
      code(TOKEN_MINT, 'X1 mint address'),
      p(`Fixed supply: ${X1_SUPPLY_DISPLAY} tokens. Mint authority and freeze authority are both revoked, so no more can ever be minted. Only supply, liquidity and the market.`)
    ]),
    card('x1-supply', 'Supply information', [
      table('x1-supply-table', '404 on X1', [{ key: 'k', label: 'Property' }, { key: 'v', label: 'Value' }], [
        { k: 'Token name', v: '404' },
        { k: 'Total supply', v: `${X1_SUPPLY_DISPLAY} (fixed)` },
        { k: 'Mint authority', v: 'Revoked' },
        { k: 'Decimals', v: String(X1_DECIMALS) },
        { k: 'Chain', v: 'X1 SVM (Solana Virtual Machine)' },
        { k: 'Standard', v: 'Token-2022' }
      ])
    ]),
    card('x1-trading', 'Trading', [list(['Trade on xDEX, the primary DEX on X1 SVM.', 'Bridge assets from Solana to X1 with the official X1 bridge. This bridges network assets; it does not convert 404 between editions.', 'The price is quoted in XNT (wrapped X1 native token).'])]),
    card('x1-pools', 'Token pools summary', [
      list([
        `💎 Initial liquidity: 100 XNT paired against the full ${X1_SUPPLY_DISPLAY} supply (fair launch base).`,
        '🛒 Market purchases: 54.35 XNT → 15,003 404; 22.45 XNT → 23,123 404; 10 XNT → 4,999 404; 19.46 XNT → 2,269+ XEN. Subtotal: 116.57 XNT.',
        '🔗 Paired liquidity equivalents: rXNT, PXNT, USDC.X, PEPE and XEN pools, about 22–22.5 XNT per pool × 5 = 88.6 XNT.',
        '🔒 Grand total: about 305 XNT committed. All liquidity is locked or burned; no withdrawals are possible.'
      ])
    ]),
    card('x1-creator', '👤 Creator transparency: 4.04%', [p('Creator allocation: 4.04% of total supply, acquired openly and transparently through the public pool. No private allocation, no early access and no insider wallets.')]),
    card('x1-fairness', '⚖️ Fairness model', [list(['No private allocation.', 'No early access.', 'No insider wallets.', 'No presale.', 'No whitelist.', 'No free mint.']), p('Liquidity was added directly to the DEX. Price discovery is left entirely to the market.')]),
    card('x1-risk', '☠️ Risk and philosophy', [p('If you bought, you bought from the pool. If you didn’t, nothing was taken from you.'), p('404 is a minimal, experimental meme token. There is no destination. There is no direction. Only supply, liquidity and the market. If you are looking for certainty, you are on the wrong page.')]),
    card('x1-faq', '❓ FAQ (404 style)', [list(['Is there a roadmap? ❌ Error 404: Roadmap Not Found.', 'Can more tokens be minted? ❌ Error 404: Supply Expansion Not Found.', 'Is success guaranteed? ❌ Error 404: Guarantees Not Found.', 'Is there utility? ❌ Error 404: Utility Not Found.'])]),
    card('x1-links', '🔗 Links', [links([
      { label: 'Twitter', href: 'https://x.com/rkbehelvi' },
      { label: 'Telegram', href: 'https://t.me/+jpYK0gMfA5o1MGFk' },
      { label: 'Trade on xDEX', href: `https://app.xdex.xyz/swap?fromTokenAddress=${TOKEN_MINT}` },
      { label: 'Bridge (Solana ↔ X1)', href: 'https://app.bridge.x1.xyz/' },
      { label: 'X1 Explorer', href: 'https://explorer.mainnet.x1.xyz/' },
      { label: 'Markets', to: '/Markets' }
    ])])
  ]
};

const solana = {
  id: 'solana', group: 'Tokens and networks', title: 'Solana edition', icon: '🟣',
  summary: 'The proposed Solana launch. Pre-launch until verified on chain.',
  cards: [
    card('solana-status', 'Status: pre-launch', [
      note('hold', 'Not launched', 'The Solana edition has not launched. Every figure in this section is a proposed configuration, not an on-chain fact.'),
      p('The official Solana mint will be published on the Launch page only after it has been verified on chain. Any Solana mint posted anywhere else is not official.')
    ]),
    card('solana-config', 'Proposed configuration', [
      table('solana-config-table', 'Solana edition, proposed', [{ key: 'k', label: 'Property' }, { key: 'v', label: 'Proposed value' }], [
        { k: 'Token', v: `${SOLANA_LAUNCH.name} (${SOLANA_LAUNCH.symbol})` },
        { k: 'Supply', v: `${num(SOLANA_LAUNCH.proposedSupply)} (proposed)` },
        { k: 'Launch venue', v: SOLANA_LAUNCH.venue },
        { k: 'Status', v: 'Pre-launch' }
      ])
    ]),
    card('solana-rewards', 'Holder rewards (proposed, not operational)', [
      p(`The proposal is for Pump.fun creator rewards on the Solana edition to go to holders of more than $${SOLANA_LAUNCH.creatorRewards.eligibilityUsd} worth of 404. This is not operational: it starts only after the Solana launch, under the Pump.fun rules in force at that time.`),
      list(REWARDS_DISCLOSURES)
    ]),
    card('solana-links', 'Follow the launch', [links([{ label: 'Launch centre', to: '/Launch' }, { label: 'Markets', to: '/Markets' }])])
  ]
};

const networks = {
  id: 'networks', group: 'Tokens and networks', title: 'Multichain status', icon: '🔗',
  summary: 'What is live on each network and what is only proposed.',
  cards: [
    card('networks-table', 'Live versus proposed', [
      table('networks-status', 'Network status at a glance', [{ key: 'item', label: 'Item' }, { key: 'x1', label: 'X1' }, { key: 'sol', label: 'Solana' }], [
        { item: '404 token', x1: 'Live', sol: 'Pre-launch' },
        { item: 'Supply', x1: `${X1_SUPPLY_DISPLAY}, fixed`, sol: `${num(SOLANA_LAUNCH.proposedSupply)}, proposed` },
        { item: 'Market data', x1: 'Live, from on-chain swaps', sol: 'Shown once the mint is verified' },
        { item: 'Trading venue', x1: 'xDEX', sol: `${SOLANA_LAUNCH.venue} (proposed)` },
        { item: 'Holder rewards', x1: 'None', sol: 'Proposed, not operational' },
        { item: 'Account, chat, RP and Arena', x1: 'Shared', sol: 'Shared' }
      ])
    ]),
    card('networks-independent', 'Two independent assets', [
      list([
        'The X1 and Solana editions are separate tokens with separate mints, supplies and markets.',
        'There is no bridge, conversion or price link between them, and their supplies are never added together.',
        'Holding 404 on X1 does not qualify you for anything on Solana, and the reverse.'
      ])
    ]),
    card('networks-rpx', 'RP and RPX', [
      p('RPX is a planned token. Converting RP to RPX is not available: conversions are switched off and will open only after their own qualification and launch. Until then RP stays an on-platform balance with no token value.')
    ])
  ]
};

export const DOCS_SECTIONS = Object.freeze([
  overview, account,
  rpOverview, chatRp, gamingRp, tips, moderationRp, rpLimits, rpSpending,
  arena, snake, merge, signature, nocross, multiplayer, music,
  cosmetics,
  roles, chat, chatRules,
  x1Token, solana, networks
]);

export const DOCS_GROUPS = Object.freeze([...new Set(DOCS_SECTIONS.map((s) => s.group))]);

/** Plain text of one block, for search. Table rows are flattened cell by cell. */
export function blockText(b) {
  switch (b.type) {
    case 'p': return b.text;
    case 'list': return b.items.join(' ');
    case 'table': return [b.caption, ...b.rows.map((r) => b.columns.map((c) => r[c.key]).join(' '))].join(' ');
    case 'note': return `${b.title} ${b.text}`;
    case 'links': return b.items.map((l) => l.label).join(' ');
    case 'stats': return b.items.map((s) => `${s.label} ${s.value}`).join(' ');
    case 'code': return `${b.label || ''} ${b.text}`;
    default: return '';
  }
}

/** Where each card lives, so a link to a card opens the right section. */
export const CARD_SECTION = Object.freeze(Object.fromEntries(DOCS_SECTIONS.flatMap((s) => s.cards.map((c) => [c.id, s.id]))));

/**
 * Search index: one entry per card, plus one entry per table row so a single reward or cosmetic can be found directly.
 * Built once; the page filters it.
 */
export const SEARCH_INDEX = Object.freeze(DOCS_SECTIONS.flatMap((s) => s.cards.flatMap((c) => {
  const entries = [{ section: s.id, sectionTitle: s.title, card: c.id, heading: c.heading, text: c.blocks.map(blockText).join(' ') }];
  for (const b of c.blocks) {
    if (b.type !== 'table') continue;
    for (const r of b.rows) {
      entries.push({ section: s.id, sectionTitle: s.title, card: c.id, heading: b.caption, text: b.columns.map((col) => `${col.label}: ${r[col.key]}`).join(' · '), row: true });
    }
  }
  return entries;
})));
