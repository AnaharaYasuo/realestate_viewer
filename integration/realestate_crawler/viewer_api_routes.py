# -*- coding: utf-8 -*-
"""
閲覧コンソール（Next.js EstateScope）連携用 Flask Blueprint。
AnaharaYasuo/realestate_crawler の src/crawler/routes/viewer_api_routes.py として配置し、
src/crawler/main.py にて app.register_blueprint(viewer_api_bp) を追加して利用します。

VPC 内の既存 Cloud SQL (MySQL 8.4) を Django ORM 経由（パラメータ化クエリ）で読み取り、
既存の ESTIMATION_API_KEY と ALLOWED_GOOGLE_EMAILS（Terraform から自動注入）で二重保護します。
OAuth Client ID の手動作成は不要です。
"""

from __future__ import annotations

import hmac
import importlib
import logging
import os
from datetime import datetime, timezone
from functools import wraps
from typing import Any

from flask import Blueprint, jsonify, request

from package.models.evaluation import (
    MunicipalPotential,
    PropertyEvaluation,
    StationPotential,
)
from package.site_registry import SiteRegistry

logger = logging.getLogger(__name__)
viewer_api_bp = Blueprint("viewer_api", __name__, url_prefix="/api/viewer")


def _get_allowed_emails() -> set[str]:
    raw = os.environ.get("ALLOWED_GOOGLE_EMAILS", "")
    return {e.strip().lower() for e in raw.split(",") if "@" in e}


def _verify_request_access():
    """
    Next.js (Cloud Run IAP 保護済み) からのサーバー間呼び出しを検証:
    1. 既存 Secret Manager の ESTIMATION_API_KEY と X-API-KEY を定数時間比較
    2. X-Viewer-User-Email が ALLOWED_GOOGLE_EMAILS（未設定時は API Key のみ検証）に含まれるか照合
    """
    expected_api_key = os.environ.get("ESTIMATION_API_KEY", "").strip()
    provided_api_key = request.headers.get("X-API-KEY", "").strip()

    if not expected_api_key or not provided_api_key or not hmac.compare_digest(
        provided_api_key, expected_api_key
    ):
        return None, (jsonify({"error": "Unauthorized"}), 401)

    forwarded_email = request.headers.get("X-Viewer-User-Email", "").strip().lower()
    allowed_emails = _get_allowed_emails()
    if allowed_emails and forwarded_email not in allowed_emails:
        return None, (jsonify({"error": "Account not in allowlist"}), 403)

    return forwarded_email or "api-client", None


def require_allowed_viewer(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        email, error_response = _verify_request_access()
        if error_response is not None:
            return error_response
        return fn(viewer_email=email, *args, **kwargs)

    return wrapper


def _resolve_model_class(company: str, property_type: str):
    """SiteRegistry から対象 (company, property_type) の Django モデルを解決"""
    sites = SiteRegistry.get_all_sites()
    sdef = sites.get(company.lower())
    if not sdef:
        return None
    mod = importlib.import_module(sdef.model_module)
    normalized_type = property_type.lower().replace("_", "")
    for attr_name in dir(mod):
        cls = getattr(mod, attr_name)
        if hasattr(cls, "_meta") and not getattr(cls._meta, "abstract", True):
            if normalized_type in attr_name.lower():
                return cls
    return None


def _to_float(val: Any) -> float | None:
    if val is None:
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


@viewer_api_bp.route("/properties", methods=["GET"])
@require_allowed_viewer
def list_evaluated_properties(viewer_email: str):
    """PropertyEvaluation・各社物件テーブル・地域/駅ポテンシャルをバッチ結合して返却"""
    company = (request.args.get("company") or "").strip().lower()
    property_type = (request.args.get("property_type") or "").strip().lower()
    query_text = (request.args.get("q") or "").strip()[:120]
    try:
        limit = min(max(int(request.args.get("limit", "200")), 1), 500)
    except ValueError:
        limit = 200

    qs = PropertyEvaluation.objects.all().order_by("-total_investment_score")
    if company and company != "all":
        qs = qs.filter(company=company)
    if property_type and property_type != "all":
        qs = qs.filter(property_type=property_type)

    evaluations = list(qs[:limit])

    # 1) 同一 (company, property_type) ごとにバッチ取得して N+1 を回避
    grouped_ids: dict[tuple[str, str], list[int]] = {}
    for ev in evaluations:
        grouped_ids.setdefault((ev.company, ev.property_type), []).append(ev.property_id)

    prop_lookup: dict[tuple[str, str, int], Any] = {}
    cities_needed: set[str] = set()
    stations_needed: set[str] = set()

    for (comp, ptype), ids in grouped_ids.items():
        model_cls = _resolve_model_class(comp, ptype)
        if not model_cls:
            continue
        for row in model_cls.objects.filter(id__in=ids):
            prop_lookup[(comp, ptype, row.id)] = row
            city = (getattr(row, "address2", "") or "").strip()
            if city:
                cities_needed.add(city)
            st1 = (getattr(row, "station1", "") or "").strip()
            if st1:
                stations_needed.add(st1)

    # 2) MunicipalPotential / StationPotential をバッチ取得
    municipal_lookup: dict[tuple[str, str], MunicipalPotential] = {}
    if cities_needed:
        for mp in MunicipalPotential.objects.filter(city__in=list(cities_needed)):
            municipal_lookup[(mp.prefecture, mp.city)] = mp

    station_lookup: dict[str, StationPotential] = {}
    if stations_needed:
        for sp in StationPotential.objects.filter(station_name__in=list(stations_needed)):
            prev = station_lookup.get(sp.station_name)
            if prev is None or sp.passenger_volume > prev.passenger_volume:
                station_lookup[sp.station_name] = sp

    items = []
    for ev in evaluations:
        prop = prop_lookup.get((ev.company, ev.property_type, ev.property_id))
        if not prop:
            continue

        if query_text:
            haystack = f"{prop.propertyName} {prop.address} {prop.traffic}".lower()
            if query_text.lower() not in haystack:
                continue

        routes = []
        for idx in range(1, 6):
            st = getattr(prop, f"station{idx}", "")
            rw = getattr(prop, f"railway{idx}", "")
            wm = getattr(prop, f"railwayWalkMinute{idx}", None)
            if st or rw:
                routes.append({"railway": rw, "station": st, "walkMinute": wm})

        prefecture = (getattr(prop, "address1", "") or "").strip()
        city = (getattr(prop, "address2", "") or "").strip()
        mp = municipal_lookup.get((prefecture, city))
        st1_name = (getattr(prop, "station1", "") or "").strip()
        sp = station_lookup.get(st1_name) if st1_name else None

        record: dict[str, Any] = {
            "id": f"{ev.company}-{ev.property_type}-{ev.property_id}",
            "propertyId": ev.property_id,
            "company": ev.company,
            "propertyType": ev.property_type,
            "propertyName": prop.propertyName,
            "pageUrl": prop.pageUrl,
            "price": int(prop.price),
            "priceStr": prop.priceStr,
            "address": prop.address,
            "prefecture": prefecture,
            "city": city,
            "traffic": prop.traffic,
            "routes": routes,
            "senyuMenseki": _to_float(getattr(prop, "senyuMenseki", None)),
            "tochiMenseki": _to_float(getattr(prop, "tochiMenseki", None)),
            "tatemonoMenseki": _to_float(getattr(prop, "tatemonoMenseki", None)),
            "madori": getattr(prop, "madori", "") or "",
            "kouzou": getattr(prop, "kouzou", "") or "",
            "kaisu": getattr(prop, "kaisu", "") or "",
            "chikunengetsu": (
                prop.chikunengetsu.strftime("%Y-%m")
                if getattr(prop, "chikunengetsu", None)
                else None
            ),
            "chikunengetsuStr": getattr(prop, "chikunengetsuStr", "") or "",
            "kanrihi": getattr(prop, "kanrihi", None),
            "syuzenTsumitate": getattr(prop, "syuzenTsumitate", None),
            "chidai": getattr(prop, "chidai", None),
            "grossYield": _to_float(getattr(prop, "grossYield", None)),
            "annualRent": getattr(prop, "annualRent", None),
            "currentStatus": getattr(prop, "currentStatus", "") or getattr(prop, "genkyo", "") or "",
            "inputDate": prop.inputDate.isoformat() if prop.inputDate else "",
            "updateDateTime": prop.updateDateTime.isoformat() if prop.updateDateTime else "",
            "evaluation": {
                "firstStagePredictedPrice": _to_float(ev.first_stage_predicted_price),
                "firstStageP10Price": _to_float(ev.first_stage_p10_price),
                "predictionUncertaintyRatio": ev.prediction_uncertainty_ratio,
                "isFirstStagePassed": bool(ev.is_first_stage_passed),
                "secondStagePredictedPrice": _to_float(ev.second_stage_predicted_price),
                "interiorScore": ev.interior_score,
                "layoutScore": ev.layout_score,
                "maintenanceScore": ev.maintenance_score,
                "maintenanceComment": ev.maintenance_comment or "",
                "investmentScore": ev.investment_score,
                "cashflowScore": ev.cashflow_score,
                "financeScore": ev.finance_score,
                "totalInvestmentScore": ev.total_investment_score,
                "monthlyLandRent": ev.monthly_land_rent,
                "landRentLiability": _to_float(ev.land_rent_liability),
                "estimatedSekisanPrice": _to_float(ev.estimated_sekisan_price),
                "sekisanRatio": _to_float(ev.sekisan_ratio),
                "netOperatingIncome": _to_float(ev.net_operating_income),
                "debtService": _to_float(ev.debt_service),
                "cashFlow": _to_float(ev.cash_flow),
                "dscr": _to_float(ev.dscr),
                "cocReturn": _to_float(ev.coc_return),
                "expectedGrossYield": _to_float(ev.expected_gross_yield),
                "expectedNetYield": _to_float(ev.expected_net_yield),
                "estimatedAnnualRent": ev.estimated_annual_rent,
                "dcfTheoreticalPrice": ev.dcf_theoretical_price,
                "plotShapeType": ev.plot_shape_type or "unknown",
                "plotShapeDescription": ev.plot_shape_description or "",
                "shadowAreaRatio": ev.shadow_area_ratio,
                "frontageLengthEst": _to_float(ev.frontage_length_est),
            },
        }

        if mp is not None:
            record["municipalPotential"] = {
                "prefecture": mp.prefecture,
                "city": mp.city,
                "populationGrowthRate": _to_float(mp.population_growth_rate) or 0.0,
                "averageIncome": int(mp.average_income),
                "totalPopulation": mp.total_population,
                "incomeGrowthRate": _to_float(mp.income_growth_rate),
                "populationDensity": _to_float(mp.population_density),
            }

        if sp is not None:
            record["stationPotential"] = {
                "stationName": sp.station_name,
                "railwayLine": sp.railway_line,
                "passengerVolume": int(sp.passenger_volume),
            }

        items.append(record)

    return jsonify(
        {
            "items": items,
            "syncedAt": datetime.now(timezone.utc).isoformat(),
            "viewer": viewer_email,
        }
    )
