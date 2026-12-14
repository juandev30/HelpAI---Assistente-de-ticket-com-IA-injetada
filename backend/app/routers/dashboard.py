"""Métricas do painel principal."""
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..services.auth import current_user
from ..models import AIEvent, Message, Ticket, utcnow
from ..services.classifier import CATEGORY_LABELS

router = APIRouter(prefix="/api", tags=["dashboard"], dependencies=[Depends(current_user)])
OPEN = {"novo", "em_analise_ia", "aguardando_cliente", "aguardando_atendente"}

# Fuso local do restaurante. Os datetimes do banco são UTC "naive".
# Sem o pacote tzdata (comum no Windows) caímos para UTC-3 fixo — o Brasil não tem horário de verão desde 2019.
try:
    from zoneinfo import ZoneInfo

    LOCAL_TZ = ZoneInfo("America/Sao_Paulo")
except Exception:  # pragma: no cover - depende do ambiente
    LOCAL_TZ = timezone(timedelta(hours=-3), "America/Sao_Paulo")

WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]
HEAT_HOURS = list(range(8, 23))  # 8h às 22h (inclusive)
AI_NAME = "HelpIA (IA)"


def to_local(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc).astimezone(LOCAL_TZ)


def _avg(values):
    return round(sum(values) / len(values), 1) if values else 0


def _is_human(t: Ticket) -> bool:
    return bool(t.escalated or t.assignee_type in ("human", "fila") or t.resolved_by == "human")


def _kpis(group: list[Ticket]) -> dict:
    resolved = [t for t in group if t.resolved_at]
    ai_resolved = [t for t in resolved if t.resolved_by == "ai"]
    durations = [(t.resolved_at - t.created_at).total_seconds() / 60 for t in resolved if t.resolved_at >= t.created_at]
    first_resp = [(t.first_response_at - t.created_at).total_seconds() for t in group if t.first_response_at]
    return {
        "recebidos": len(group),
        "resolvidos": len(resolved),
        "resolvidos_ia": len(ai_resolved),
        "encaminhados_humano": sum(1 for t in group if t.escalated or t.assignee_type == "human"),
        "taxa_resolucao_automatica": round(100 * len(ai_resolved) / len(resolved)) if resolved else 0,
        "tempo_medio_primeira_resposta_s": _avg(first_resp),
        "tempo_medio_resolucao_min": _avg(durations),
    }


def _by_category(group: list[Ticket]):
    cats = Counter(t.category or "outro" for t in group)
    by_category = [{"category": c, "label": CATEGORY_LABELS.get(c, c), "count": n} for c, n in cats.most_common()]
    perf = []
    for c, n in cats.most_common():
        auto = sum(1 for t in group if (t.category or "outro") == c and t.resolved_by == "ai")
        perf.append({"category": c, "label": CATEGORY_LABELS.get(c, c), "taxa": round(100 * auto / n) if n else 0,
                     "resolvidos_ia": auto, "total": n})
    return by_category, perf


def _per_agent(db: Session, group: list[Ticket]) -> list[dict]:
    """Desempenho por atendente; a IA conta como uma linha. Tempos medidos a partir da criação do ticket."""
    ids = [t.id for t in group]
    first_ai: dict[int, datetime] = {}
    first_agent: dict[int, tuple[datetime, str]] = {}
    if ids:
        rows = db.execute(
            select(Message.ticket_id, Message.sender_type, Message.sender_name, Message.created_at)
            .where(Message.ticket_id.in_(ids), Message.sender_type.in_(("ai", "agent")), Message.internal.is_(False))
            .order_by(Message.created_at, Message.id)
        )
        for tid, kind, name, at in rows:
            if kind == "ai":
                first_ai.setdefault(tid, at)
            else:
                first_agent.setdefault(tid, (at, name))

    def secs(a, b):
        return max(0.0, (a - b).total_seconds())

    ai = {"atendidos": 0, "resolvidos": 0, "fr": [], "res": []}
    humans: dict[str, dict] = defaultdict(lambda: {"atendidos": 0, "resolvidos": 0, "fr": [], "res": []})
    for t in group:
        ai_at = first_ai.get(t.id)
        if ai_at is None and t.first_response_at and t.id not in first_agent:
            ai_at = t.first_response_at  # tickets antigos sem mensagem registrada
        if ai_at or t.resolved_by == "ai":
            ai["atendidos"] += 1
            if ai_at:
                ai["fr"].append(secs(ai_at, t.created_at))
            if t.resolved_by == "ai" and t.resolved_at:
                ai["resolvidos"] += 1
                ai["res"].append(secs(t.resolved_at, t.created_at) / 60)
        if _is_human(t) and t.resolved_by != "ai":
            name = t.assignee_name if t.assignee_type == "human" and t.assignee_name else (first_agent.get(t.id, (None, None))[1])
            h = humans[name or ""]
            h["atendidos"] += 1
            if t.id in first_agent:
                h["fr"].append(secs(first_agent[t.id][0], t.created_at))
            if t.resolved_by == "human" and t.resolved_at:
                h["resolvidos"] += 1
                h["res"].append(secs(t.resolved_at, t.created_at) / 60)

    def row(key, nome, tipo, d):
        return {
            "id": key, "nome": nome, "tipo": tipo,
            "atendidos": d["atendidos"], "resolvidos": d["resolvidos"],
            "taxa_resolucao": round(100 * d["resolvidos"] / d["atendidos"]) if d["atendidos"] else 0,
            "tempo_medio_primeira_resposta_s": _avg(d["fr"]) if d["fr"] else None,
            "tempo_medio_resolucao_min": _avg(d["res"]) if d["res"] else None,
        }

    out = [row("ia", AI_NAME, "ia", ai)]
    named = sorted(((n, d) for n, d in humans.items() if n), key=lambda x: (-x[1]["resolvidos"], -x[1]["atendidos"], x[0]))
    out += [row(f"humano:{n}", n, "humano", d) for n, d in named]
    if humans.get("", {}).get("atendidos"):
        out.append(row("fila", "Fila (sem atendente)", "fila", humans[""]))
    return out


def _heatmap(group: list[Ticket]) -> dict:
    grid = [[0] * len(HEAT_HOURS) for _ in WEEKDAYS]
    outside = 0
    for t in group:
        lt = to_local(t.created_at)
        if HEAT_HOURS[0] <= lt.hour <= HEAT_HOURS[-1]:
            grid[lt.weekday()][lt.hour - HEAT_HOURS[0]] += 1
        else:
            outside += 1
    return {
        "dias": WEEKDAYS,
        "horas": HEAT_HOURS,
        "valores": grid,
        "max": max((v for r in grid for v in r), default=0),
        "total": len(group) - outside,
        "fora_da_faixa": outside,
        "fuso": "America/Sao_Paulo",
    }


@router.get("/meta")
def meta():
    s = get_settings()
    return {
        "app": s.app_name,
        "restaurant": s.restaurant_name,
        "ai_mode": s.ai_mode,
        "ai_model": s.gemini_model if s.ai_mode == "gemini" else None,
    }


@router.get("/dashboard")
def dashboard(
    db: Session = Depends(get_db),
    days: int = Query(default=14, ge=7, le=60),
    dias: int | None = Query(default=None, ge=1, le=90, description="Período (dias locais) dos blocos 'periodo', 'por_atendente' e 'heatmap'"),
):
    tickets = list(db.scalars(select(Ticket)))
    now = utcnow()
    total = len(tickets)
    open_ = [t for t in tickets if t.status in OPEN]
    in_service = [t for t in open_ if t.assignee_type == "human" or t.status == "em_analise_ia"]
    resolved = [t for t in tickets if t.resolved_at]
    ai_resolved = [t for t in resolved if t.resolved_by == "ai"]
    escalated = [t for t in tickets if t.escalated or t.assignee_type == "human"]
    durations = [(t.resolved_at - t.created_at).total_seconds() / 60 for t in resolved if t.resolved_at >= t.created_at]
    first_resp = [(t.first_response_at - t.created_at).total_seconds() for t in tickets if t.first_response_at]

    def avg(values):
        return round(sum(values) / len(values), 1) if values else 0

    # Série diária
    start = (now - timedelta(days=days - 1)).date()
    series = {start + timedelta(days=i): {"criados": 0, "resolvidos_ia": 0, "resolvidos_humano": 0, "encaminhados": 0} for i in range(days)}
    for t in tickets:
        d = t.created_at.date()
        if d in series:
            series[d]["criados"] += 1
            if t.escalated:
                series[d]["encaminhados"] += 1
        if t.resolved_at and t.resolved_at.date() in series:
            series[t.resolved_at.date()]["resolvidos_ia" if t.resolved_by == "ai" else "resolvidos_humano"] += 1
    per_day = [{"date": d.isoformat(), **v} for d, v in series.items()]

    cats = Counter(t.category or "outro" for t in tickets)
    by_category = [{"category": c, "label": CATEGORY_LABELS.get(c, c), "count": n} for c, n in cats.most_common()]

    # Desempenho da IA por categoria: % resolvidas automaticamente
    perf = []
    for c, n in cats.most_common():
        group = [t for t in tickets if (t.category or "outro") == c]
        auto = sum(1 for t in group if t.resolved_by == "ai")
        perf.append({"label": CATEGORY_LABELS.get(c, c), "taxa": round(100 * auto / len(group)) if group else 0, "total": len(group)})

    # Período selecionado (dias locais, America/Sao_Paulo), incluindo hoje ------------------------
    n_days = dias or days
    today = to_local(now).date()
    p_start = today - timedelta(days=n_days - 1)
    prev_start = p_start - timedelta(days=n_days)
    local_day = {t.id: to_local(t.created_at).date() for t in tickets}
    current = [t for t in tickets if p_start <= local_day[t.id] <= today]
    previous = [t for t in tickets if prev_start <= local_day[t.id] < p_start]

    days_map: dict[date, dict] = {p_start + timedelta(days=i): {"criados": 0, "resolvidos_ia": 0, "com_humano": 0, "outros": 0} for i in range(n_days)}
    for t in current:
        d = days_map[local_day[t.id]]
        d["criados"] += 1
        if t.resolved_by == "ai":
            d["resolvidos_ia"] += 1
        elif _is_human(t):
            d["com_humano"] += 1
        else:
            d["outros"] += 1
    p_cat, p_perf = _by_category(current)
    p_kpis = _kpis(current)
    p_kpis["abertos_agora"] = len(open_)
    p_kpis["em_atendimento_agora"] = len(in_service)

    status_counts = Counter(t.status for t in tickets)
    recent_events = db.scalar(select(AIEvent.id).order_by(AIEvent.id.desc()).limit(1))

    return {
        "kpis": {
            "total": total,
            "abertos": len(open_),
            "em_atendimento": len(in_service),
            "resolvidos_ia": len(ai_resolved),
            "encaminhados_humano": len(escalated),
            "tempo_medio_resolucao_min": avg(durations),
            "tempo_medio_primeira_resposta_s": avg(first_resp),
            "taxa_resolucao_automatica": round(100 * len(ai_resolved) / len(resolved)) if resolved else 0,
        },
        "por_dia": per_day,
        "por_categoria": by_category,
        "desempenho_ia": perf,
        "humano_vs_ia": [
            {"name": "Resolvidos pela IA", "value": len(ai_resolved)},
            {"name": "Atendimento humano", "value": len(escalated)},
        ],
        "por_status": dict(status_counts),
        "inclui_dados_demo": any(t.is_demo_seed for t in tickets),
        "ultimo_evento_id": recent_events,
        # Blocos novos, todos restritos ao período `dias` em horário local --------------------
        "periodo": {
            "dias": n_days,
            "inicio": p_start.isoformat(),
            "fim": today.isoformat(),
            "fuso": "America/Sao_Paulo",
            "kpis": p_kpis,
            "anterior": _kpis(previous),
            "por_dia": [{"date": d.isoformat(), **v} for d, v in days_map.items()],
            "por_categoria": p_cat,
            "desempenho_ia": p_perf,
        },
        "por_atendente": _per_agent(db, current),
        "heatmap": _heatmap(current),
    }
