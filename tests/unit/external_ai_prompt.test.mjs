import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  EXTERNAL_AI_PROVIDERS,
  EXTERNAL_AI_TEMPLATES,
  MAX_PRESET_URL_LENGTH,
  buildCompactAiPrompt,
  buildExternalAiContextFromProperty,
  buildExternalAiUrl,
  buildFullAiPrompt,
} from '../../src/lib/domain/externalAiPrompt.ts';

const SAMPLE_PROPERTY = {
  id: 101,
  propertyId: 101,
  company: 'rakumachi',
  propertyType: 'invest_apartment',
  propertyName: '川崎市幸区 1棟RCマンション',
  pageUrl: 'https://example.com/item/101',
  priceMan: 8400,
  prefecture: '神奈川県',
  city: '川崎市幸区',
  address: '神奈川県川崎市幸区南加瀬2丁目',
  stationName: '新川崎',
  railwayLine: '横須賀線',
  walkMin: 11,
  stationPassengerVolume: 30000,
  structure: 'RC造',
  ageYears: 19,
  units: 10,
  landAreaM2: 215,
  buildingAreaM2: 320,
  grossYieldPct: 8.1,
  annualRentMan: 680,
  currentStatus: '公開中',
  daysOnMarket: 14,
  priceDropCount: 1,
  latestPriceDropMan: 300,
  isPublished: true,
  delistedAt: null,
  isAnomaly: false,
  anomalyReason: null,
  qualificationTier: 'near_pass',
  targetBidPriceMan: 7600,
  targetBidDiscountPct: -9.5,
  evaluation: {
    predictedPriceMan: 9100,
    p10PriceMan: 8200,
    p10DiscountPct: -2.4,
    dcfPriceMan: 8500,
    expectedNetYieldPct: 6.4,
    sekisanPriceMan: 7800,
    sekisanRatioPct: 93,
    landSekisanRatioPct: 60,
    annualCfMan: 145.5,
    dscr: 1.32,
    investmentRating: 'AA',
  },
  riskFlags: {
    isUnbuildable: false,
    isUrbanizationControlArea: false,
    isLeasehold: false,
    retainingWallRisk: 'stone_masonry',
    roadWidthEstM: 4.5,
    isPsychologicalDefect: false,
    isAsIsCondition: true,
    isSublease: false,
    renovationBudgetTier: 'tier_light',
  },
  triage: {
    status: 'unreviewed',
    passReason: null,
    targetBidPriceMan: null,
    reappearPriceMan: null,
    updatedAt: null,
  },
  briefStatus: 'not_started',
};

const SAMPLE_PROFILE = {
  id: 'default',
  name: '標準',
  isDefault: true,
  constraints: {
    prefectures: ['神奈川県'],
    propertyTypes: ['invest_apartment'],
    maxPriceMan: 10000,
    excludeUnbuildable: true,
    excludeLeasehold: true,
    excludeRetainingWall: false,
  },
  financing: {
    downPaymentRatio: 0.15,
    interestRate: 0.021,
    loanTermYears: 25,
  },
  criteria: {
    minNetYieldPct: 6.0,
    minAnnualCfMan: 100,
    minDscr: 1.2,
    discountRangePct: [-30, 5],
    nearPassBidGapPct: 10,
  },
};

test('exposes 4 preset-capable AI providers with expected URL endpoints', () => {
  const ids = EXTERNAL_AI_PROVIDERS.map((p) => p.id);
  assert.deepEqual(ids, ['chatgpt', 'perplexity', 'claude', 'grok']);

  const urls = Object.fromEntries(
    EXTERNAL_AI_PROVIDERS.map((p) => [p.id, buildExternalAiUrl(p.id, 'テスト相談')])
  );
  assert.equal(urls.chatgpt.startsWith('https://chatgpt.com/?q='), true);
  assert.equal(urls.perplexity.startsWith('https://www.perplexity.ai/search?q='), true);
  assert.equal(urls.claude.startsWith('https://claude.ai/new?q='), true);
  assert.equal(urls.grok.startsWith('https://grok.com/?q='), true);
  assert.equal(
    decodeURIComponent(urls.chatgpt.split('?q=')[1]),
    'テスト相談'
  );
});

test('supports all 4 consultation templates with distinct instructions and custom note', () => {
  const ctx = buildExternalAiContextFromProperty(SAMPLE_PROPERTY, SAMPLE_PROFILE, true);
  assert.equal(EXTERNAL_AI_TEMPLATES.length, 4);

  const prompts = EXTERNAL_AI_TEMPLATES.map((tpl) =>
    buildFullAiPrompt(ctx, tpl.id, '出口戦略を特に詳しく')
  );
  assert.equal(new Set(prompts).size, 4);
  for (const p of prompts) {
    assert.match(p, /川崎市幸区 1棟RCマンション/);
    assert.match(p, /出口戦略を特に詳しく/);
  }
  assert.match(prompts[0], /買い／指値なら買い／見送り/);
  assert.match(prompts[1], /ハザードマップ/);
  assert.match(prompts[2], /買付交渉アドバイザー/);
  assert.match(prompts[3], /元銀行融資審査担当者/);
});

test('enforces strict role separation by omitting owner-only fields for public/member context', () => {
  const publicCtx = buildExternalAiContextFromProperty(SAMPLE_PROPERTY, SAMPLE_PROFILE, false);
  const full = buildFullAiPrompt(publicCtx, 'overall');
  const compact = buildCompactAiPrompt(publicCtx, 'overall');

  for (const text of [full, compact]) {
    assert.doesNotMatch(text, /目標指値/);
    assert.doesNotMatch(text, /DSCR/);
    assert.doesNotMatch(text, /税引後年間CF/);
    assert.doesNotMatch(text, /融資前提/);
    assert.doesNotMatch(text, /擁壁/);
    assert.match(text, /川崎市幸区 1棟RCマンション/);
  }
});

test('truncates long multi-byte Japanese prompts safely within MAX_PRESET_URL_LENGTH', () => {
  const longText = '不動産投資の収益性とハザードリスクを詳細に検証してください。🏢'.repeat(60);
  const url = buildExternalAiUrl('chatgpt', longText);
  assert.equal(url.length <= MAX_PRESET_URL_LENGTH, true);
  const decoded = decodeURIComponent(url.split('?q=')[1]);
  assert.equal(decoded.endsWith('…'), true);
});

test('both /second-opinion and /triage detail view integrate ExternalAiConsultPanel', () => {
  const root = process.cwd();
  const secondOpinionSrc = fs.readFileSync(
    path.join(root, 'src/app/(investor)/second-opinion/page.tsx'),
    'utf-8'
  );
  const triageSrc = fs.readFileSync(
    path.join(root, 'src/app/(investor)/triage/page.tsx'),
    'utf-8'
  );
  assert.match(secondOpinionSrc, /ExternalAiConsultPanel/);
  assert.match(triageSrc, /ExternalAiConsultPanel/);
});

test('places property URL near the front in both full and compact prompts and stays concise', () => {
  const ctx = buildExternalAiContextFromProperty(SAMPLE_PROPERTY, SAMPLE_PROFILE, true);
  const full = buildFullAiPrompt(ctx, 'overall');
  const compact = buildCompactAiPrompt(ctx, 'overall');

  assert.equal(full.split('\n')[1], 'URL: https://example.com/item/101');
  assert.equal(compact.split('\n')[1], 'URL: https://example.com/item/101');
  assert.equal(full.length < 450, true, `Expected concise full prompt (<450 chars), got ${full.length}`);

  const panelSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/investor/ExternalAiConsultPanel.tsx'),
    'utf-8'
  );
  assert.match(panelSrc, /キャプチャ画像コピー/);
  assert.match(panelSrc, /ClipboardItem/);
});

test('ExternalAiConsultPanel uses container query grid and stacked 2-row launcher buttons to avoid overlap', () => {
  const panelSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/investor/ExternalAiConsultPanel.tsx'),
    'utf-8'
  );
  assert.match(panelSrc, /@container/);
  assert.match(panelSrc, /grid-cols-1 @xs:grid-cols-2/);
  assert.match(panelSrc, /flex flex-col justify-center gap-1/);
  assert.match(panelSrc, /inline-flex items-center flex-wrap gap-1\.5 min-w-0/);
});

