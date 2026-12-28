'use client';

import { useState } from 'react';
import { Check, Copy, Database, RotateCcw, Upload } from 'lucide-react';
import {
  COMPANY_LABELS,
  PROPERTY_TYPE_LABELS,
  type CompanyCode,
  type PropertiesApiMeta,
  type PropertyRecord,
  type PropertyTypeCode,
} from '@/types/realestate';

interface RepoIntegrationViewProps {
  meta: PropertiesApiMeta | null;
  importedCount: number | null;
  onImportProperties: (records: PropertyRecord[]) => void;
  onClearImported: () => void;
}

const SNIPPETS = {
  terraform: `# terraform/cloud_run_web_service.tf（そのまま配置して terraform apply するだけ）
# 全量ファイルは integration/realestate_crawler/cloud_run_web_service.tf に出力済み

variable "allowed_google_emails" {
  type    = list(string)
  default = [] # terraform.tfvars で ["owner@example.com"] のように指定
}

data "google_project" "current" {
  project_id = var.project_id
}

resource "google_project_service" "iap_api" {
  service            = "iap.googleapis.com"
  disable_on_destroy = false
}

# PR #2190 の最小権限 SA (viewer_invoker) に estimation_api_key のみ読取権限を付与
resource "google_secret_manager_secret_iam_member" "viewer_invoker_estimation_api_key" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.estimation_api_key_secret.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:\${google_service_account.viewer_invoker.email}"
}

resource "google_cloud_run_v2_service" "viewer_web_service" {
  provider    = google-beta
  name        = "realestate-web-\${var.environment}"
  location    = var.region
  ingress     = "INGRESS_TRAFFIC_ALL"
  iap_enabled = true # Cloud Run ネイティブ IAP（OAuth Client ID 作成・画面手入力ゼロ）

  depends_on = [
    google_project_service.iap_api,
    google_cloud_run_v2_service.estimation_api_service,
    google_cloud_run_v2_service_iam_member.estimation_api_viewer_invoker,
    google_secret_manager_secret_version.estimation_api_key_version,
    google_secret_manager_secret_iam_member.viewer_invoker_estimation_api_key,
  ]

  template {
    service_account = google_service_account.viewer_invoker.email
    scaling {
      min_instance_count = 0
      max_instance_count = 2
    }
    containers {
      image = "\${var.region}-docker.pkg.dev/\${var.project_id}/\${google_artifact_registry_repository.crawler_repo.name}/web:latest"
      ports { container_port = 3000 }

      # 既存 realestate-api と Secret Manager から自動注入（コピペ不要）
      env {
        name  = "REALESTATE_API_BASE_URL"
        value = google_cloud_run_v2_service.estimation_api_service.uri
      }
      env {
        name = "REALESTATE_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.estimation_api_key_secret.secret_id
            version = "latest"
          }
        }
      }
      env {
        name  = "IAP_ENABLED"
        value = "true"
      }
      env {
        name  = "IAP_AUDIENCE"
        value = "/projects/\${data.google_project.current.number}/locations/\${var.region}/services/realestate-web-\${var.environment}"
      }
      env {
        name  = "ALLOWED_GOOGLE_EMAILS"
        value = join(",", var.allowed_google_emails)
      }
    }
  }
}

resource "google_iap_web_cloud_run_service_iam_member" "allowed_viewers" {
  provider               = google-beta
  for_each               = toset(var.allowed_google_emails)
  project                = var.project_id
  location               = var.region
  cloud_run_service_name = google_cloud_run_v2_service.viewer_web_service.name
  role                   = "roles/iap.httpsResourceAccessor"
  member                 = "user:\${each.value}"
}`,

  flaskBlueprint: `# src/crawler/routes/viewer_api_routes.py
# 全量コード（MunicipalPotential / StationPotential バッチ結合込み）は
# integration/realestate_crawler/viewer_api_routes.py に生成済み
import hmac, os
from datetime import datetime, timezone
from flask import Blueprint, jsonify, request
from package.models.evaluation import MunicipalPotential, PropertyEvaluation, StationPotential

viewer_api_bp = Blueprint("viewer_api", __name__, url_prefix="/api/viewer")

def _verify_request_access():
    expected = os.environ.get("ESTIMATION_API_KEY", "").strip()
    provided = request.headers.get("X-API-KEY", "").strip()
    if not expected or not provided or not hmac.compare_digest(provided, expected):
        return None, (jsonify({"error": "Unauthorized"}), 401)
    email = request.headers.get("X-Viewer-User-Email", "").strip().lower()
    allowed = {e.strip().lower() for e in os.environ.get("ALLOWED_GOOGLE_EMAILS", "").split(",") if "@" in e}
    if allowed and email not in allowed:
        return None, (jsonify({"error": "Forbidden"}), 403)
    return email or "api-client", None

@viewer_api_bp.route("/properties", methods=["GET"])
def list_evaluated_properties():
    email, err = _verify_request_access()
    if err:
        return err
    # SiteRegistry + MunicipalPotential + StationPotential を N+1 なしで結合返却
    return jsonify({"items": [...], "syncedAt": datetime.now(timezone.utc).isoformat(), "viewer": email})`,

  mainPy: `# src/crawler/main.py に 2 行追加するだけ
from routes.viewer_api_routes import viewer_api_bp

app.register_blueprint(viewer_api_bp)`,

  dockerfile: `# src/web/Dockerfile（integration/realestate_crawler/Dockerfile.web に生成済み）
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=3000 NEXT_TELEMETRY_DISABLED=1
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=builder /app/package.json /app/next.config.ts /app/server.ts ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
USER nextjs
EXPOSE 3000
CMD ["node", "server.ts", "--host", "0.0.0.0", "--port", "3000"]`,

  envVars: `# 1. 既存リポジトリ (AnaharaYasuo/realestate_crawler) へ配置
cp integration/realestate_crawler/viewer_api_routes.py  src/crawler/routes/viewer_api_routes.py
cp integration/realestate_crawler/cloud_run_web_service.tf  terraform/cloud_run_web_service.tf
cp integration/realestate_crawler/Dockerfile.web  src/web/Dockerfile

# 2. src/crawler/main.py に Blueprint 登録の 2 行を追加して realestate-api を再デプロイ
#    → この時点で物件一覧タブも自動で Cloud SQL 本番データへ切り替わります

# 3. 本番 Cloud Run (IAP 保護付き) へこの Next.js アプリをデプロイする場合:
# terraform/terraform.tfvars に 1 行追加:
#   allowed_google_emails = ["owner@example.com"]
# コンテナをビルド・プッシュ後に適用:
gcloud builds submit --tag asia-northeast1-docker.pkg.dev/sumifu/crawler-repo/web:latest src/web
cd terraform && terraform apply`,
};

type SnippetTab = keyof typeof SNIPPETS;

const VALID_COMPANIES = new Set<string>(Object.keys(COMPANY_LABELS));
const VALID_TYPES = new Set<string>(Object.keys(PROPERTY_TYPE_LABELS));

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeImportedRow(raw: Record<string, unknown>, idx: number): PropertyRecord {
  const rawCompany = String(raw.company || 'other').toLowerCase();
  const company: CompanyCode = (VALID_COMPANIES.has(rawCompany) ? rawCompany : 'other') as CompanyCode;
  const rawTypeNorm = String(raw.propertyType || raw.property_type || 'mansion')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  let propertyType: PropertyTypeCode = 'mansion';
  if (VALID_TYPES.has(String(raw.propertyType || raw.property_type || '').toLowerCase())) {
    propertyType = String(raw.propertyType || raw.property_type).toLowerCase() as PropertyTypeCode;
  } else if (rawTypeNorm.includes('building')) {
    propertyType = 'invest_building';
  } else if (rawTypeNorm.includes('apartment') || rawTypeNorm === 'investment') {
    propertyType = 'invest_apartment';
  } else if (rawTypeNorm.includes('invest') && rawTypeNorm.includes('kodate')) {
    propertyType = 'invest_kodate';
  } else if (rawTypeNorm.includes('kodate')) {
    propertyType = 'kodate';
  } else if (rawTypeNorm.includes('tochi')) {
    propertyType = 'tochi';
  }
  const rawPrice = toNum(raw.price) ?? 0;
  const price = rawPrice >= 100_000 ? Math.round(rawPrice / 10000) : rawPrice;
  const evObj = (raw.evaluation && typeof raw.evaluation === 'object'
    ? (raw.evaluation as Record<string, unknown>)
    : raw) as Record<string, unknown>;

  const station1 = String(raw.station1 || '');
  const railway1 = String(raw.railway1 || '');
  const walk1 = toNum(raw.railwayWalkMinute1);

  return {
    id: String(raw.id || `${company}-${propertyType}-${raw.property_id || idx + 1}`),
    propertyId: toNum(raw.propertyId ?? raw.property_id) ?? idx + 1,
    company,
    propertyType,
    propertyName: String(raw.propertyName || raw.property_name || `物件 #${idx + 1}`),
    pageUrl: String(raw.pageUrl || raw.page_url || raw.property_url || ''),
    price,
    priceStr: String(raw.priceStr || `${price.toLocaleString('ja-JP')}万円`),
    address: String(raw.address || ''),
    prefecture: String(raw.prefecture || raw.address1 || ''),
    city: String(raw.city || raw.address2 || ''),
    traffic: String(raw.traffic || ''),
    routes: Array.isArray(raw.routes)
      ? (raw.routes as PropertyRecord['routes'])
      : station1 || railway1
      ? [{ railway: railway1, station: station1, walkMinute: walk1 }]
      : [],
    senyuMenseki: toNum(raw.senyuMenseki ?? raw.senyu_menseki),
    tochiMenseki: toNum(raw.tochiMenseki ?? raw.tochi_menseki),
    tatemonoMenseki: toNum(raw.tatemonoMenseki ?? raw.tatemono_menseki),
    madori: String(raw.madori || ''),
    kouzou: String(raw.kouzou || ''),
    kaisu: String(raw.kaisu || ''),
    chikunengetsu: raw.chikunengetsu ? String(raw.chikunengetsu) : null,
    chikunengetsuStr: String(raw.chikunengetsuStr || raw.chikunengetsu || '—'),
    kanrihi: toNum(raw.kanrihi),
    syuzenTsumitate: toNum(raw.syuzenTsumitate),
    chidai: toNum(raw.chidai),
    grossYield: toNum(raw.grossYield ?? raw.gross_yield),
    annualRent: toNum(raw.annualRent ?? raw.annual_rent),
    currentStatus: String(raw.currentStatus || raw.genkyo || ''),
    inputDate: String(raw.inputDate || raw.input_date || new Date().toISOString().slice(0, 10)),
    updateDateTime: String(raw.updateDateTime || raw.updated_at || new Date().toISOString()),
    evaluation: {
      firstStagePredictedPrice: toNum(
        evObj.firstStagePredictedPrice ?? evObj.first_stage_predicted_price
      ),
      firstStageP10Price: toNum(evObj.firstStageP10Price ?? evObj.first_stage_p10_price),
      predictionUncertaintyRatio: toNum(
        evObj.predictionUncertaintyRatio ?? evObj.prediction_uncertainty_ratio
      ),
      isFirstStagePassed: Boolean(evObj.isFirstStagePassed ?? evObj.is_first_stage_passed ?? true),
      secondStagePredictedPrice: toNum(
        evObj.secondStagePredictedPrice ?? evObj.second_stage_predicted_price
      ),
      interiorScore: toNum(evObj.interiorScore ?? evObj.interior_score),
      layoutScore: toNum(evObj.layoutScore ?? evObj.layout_score),
      maintenanceScore: toNum(evObj.maintenanceScore ?? evObj.maintenance_score),
      maintenanceComment: String(evObj.maintenanceComment || evObj.maintenance_comment || ''),
      investmentScore: toNum(evObj.investmentScore ?? evObj.investment_score),
      cashflowScore: toNum(evObj.cashflowScore ?? evObj.cashflow_score),
      financeScore: toNum(evObj.financeScore ?? evObj.finance_score),
      totalInvestmentScore: toNum(evObj.totalInvestmentScore ?? evObj.total_investment_score),
      monthlyLandRent: toNum(evObj.monthlyLandRent ?? evObj.monthly_land_rent),
      landRentLiability: toNum(evObj.landRentLiability ?? evObj.land_rent_liability),
      estimatedSekisanPrice: toNum(evObj.estimatedSekisanPrice ?? evObj.estimated_sekisan_price),
      sekisanRatio: toNum(evObj.sekisanRatio ?? evObj.sekisan_ratio),
      netOperatingIncome: toNum(evObj.netOperatingIncome ?? evObj.net_operating_income),
      debtService: toNum(evObj.debtService ?? evObj.debt_service),
      cashFlow: toNum(evObj.cashFlow ?? evObj.cash_flow),
      dscr: toNum(evObj.dscr),
      cocReturn: toNum(evObj.cocReturn ?? evObj.coc_return),
      expectedGrossYield: toNum(evObj.expectedGrossYield ?? evObj.expected_gross_yield),
      expectedNetYield: toNum(evObj.expectedNetYield ?? evObj.expected_net_yield),
      estimatedAnnualRent: toNum(evObj.estimatedAnnualRent ?? evObj.estimated_annual_rent),
      dcfTheoreticalPrice: toNum(evObj.dcfTheoreticalPrice ?? evObj.dcf_theoretical_price),
      plotShapeType: 'unknown',
      plotShapeDescription: String(
        evObj.plotShapeDescription || evObj.plot_shape_description || ''
      ),
      shadowAreaRatio: toNum(evObj.shadowAreaRatio ?? evObj.shadow_area_ratio),
      frontageLengthEst: toNum(evObj.frontageLengthEst ?? evObj.frontage_length_est),
    },
  };
}

export default function RepoIntegrationView({
  meta,
  importedCount,
  onImportProperties,
  onClearImported,
}: RepoIntegrationViewProps) {
  const [activeSnippet, setActiveSnippet] = useState<SnippetTab>('terraform');
  const [copied, setCopied] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(SNIPPETS[activeSnippet]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored safely
    }
  }

  function handleFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportNotice(null);

    if (file.size > 5 * 1024 * 1024) {
      setImportError('ファイルサイズは 5MB 以下にしてください。');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '').trim();
        const parsed = JSON.parse(text);
        const rows: unknown[] = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.items)
          ? parsed.items
          : [];
        if (!rows.length) {
          setImportError('JSON 配列（または { "items": [...] }）形式の物件データが見つかりません。');
          return;
        }
        const normalized = rows
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
          .slice(0, 1000)
          .map((row, idx) => normalizeImportedRow(row, idx));
        onImportProperties(normalized);
        setImportNotice(`${normalized.length} 件の物件データを読み込みました。物件一覧タブで確認できます。`);
      } catch {
        setImportError('JSON の解析に失敗しました。Cloud SQL / realestate-api 出力の JSON ファイルを選択してください。');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Connection State & Manual JSON Import */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-md p-6 space-y-3">
          <div className="flex items-center gap-2 text-slate-900">
            <Database className="w-4 h-4 text-[#0F4C81]" />
            <h2 className="text-sm font-semibold">既存 Cloud SQL / realestate-api 接続構成</h2>
          </div>
          <dl className="space-y-2 text-xs text-slate-600 pt-1">
            <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100">
              <dt>対象リポジトリ</dt>
              <dd className="font-mono text-slate-900">AnaharaYasuo/realestate_crawler</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100">
              <dt>正本データベース</dt>
              <dd className="font-mono text-slate-900">Cloud SQL MySQL 8.4 (Private VPC)</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100">
              <dt>現在のデータソース</dt>
              <dd className="font-mono text-slate-900">
                {importedCount !== null
                  ? `手動インポート JSON (${importedCount}件)`
                  : meta?.dataSource === 'realestate_api'
                  ? 'realestate-api (本番接続)'
                  : 'スキーマ準拠プレビュー'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5">
              <dt>推奨配置先</dt>
              <dd className="font-mono text-slate-900">src/web/ (Next.js) + routes/viewer_api_routes.py</dd>
            </div>
          </dl>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Cloud SQL エクスポート JSON 即時取込
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              既存の MySQL（<span className="font-mono">PropertyBaseModel</span> /{' '}
              <span className="font-mono">PropertyEvaluation</span>）から出力した JSON
              ファイルを読み込むと、スネークケース／キャメルケースを自動マッピングして直ちにこの画面で検証できます。
            </p>
          </div>

          {importError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
              {importError}
            </p>
          )}
          {importNotice && (
            <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-3 py-2">
              {importNotice}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <label className="h-9 px-4 bg-[#0F4C81] hover:bg-[#0c3d68] text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>JSON ファイルを選択</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileImport}
                className="hidden"
              />
            </label>

            {importedCount !== null && (
              <button
                type="button"
                onClick={() => {
                  onClearImported();
                  setImportNotice(null);
                }}
                className="h-9 px-3 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>標準データに戻す</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Drop-in Code Snippets for Existing GitHub Repo */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto max-w-full">
            {(
              [
                ['terraform', '1. Terraform (IAP)'],
                ['flaskBlueprint', '2. Flask Blueprint'],
                ['mainPy', '3. main.py 登録'],
                ['dockerfile', '4. Dockerfile'],
                ['envVars', '5. 反映コマンド'],
              ] as Array<[SnippetTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveSnippet(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSnippet === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="h-8 px-3 border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'コピーしました' : 'コードをコピー'}</span>
          </button>
        </div>

        <pre className="p-5 bg-slate-950 text-slate-100 text-xs font-mono leading-relaxed overflow-x-auto">
          <code>{SNIPPETS[activeSnippet]}</code>
        </pre>
      </section>
    </div>
  );
}
