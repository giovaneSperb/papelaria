"""Fechamento de caixa: vendas do dia por forma de pagamento e da vendedora logada.

Estornos entram no dia em que foram feitos (é quando o dinheiro sai do caixa), não
no dia da venda — assim o fechamento de um dia já conferido não muda depois.
"""
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.credit import TZ
from backend.database import get_db
from backend.models import PaymentMethod, Sale, SaleCancellation, SaleItem, User
from backend.security import get_current_user

router = APIRouter(prefix="/api/reports", tags=["relatórios"])


class PaymentTotal(BaseModel):
    payment_method_id: int
    name: str
    is_store_credit: bool
    count: int
    gross: float            # vendido no dia
    refund_count: int
    refunded: float         # estornado no dia
    total: float            # líquido = vendido - estornado


class Totals(BaseModel):
    count: int            # nº de vendas
    items: int            # nº de unidades vendidas
    gross: float          # vendido, incluindo fiado
    refund_count: int     # nº de estornos feitos no dia
    refunded: float       # valor estornado no dia
    total: float          # líquido (vendido - estornado), incluindo fiado
    received: float       # líquido sem o fiado (o que ficou no caixa)
    store_credit: float   # fiado líquido (a descontar em folha)
    by_payment: list[PaymentTotal]


class SellerTotals(Totals):
    user_id: int
    name: str


class DailyClosing(BaseModel):
    date: date
    generated_at: datetime
    day: Totals
    seller: SellerTotals  # vendedora logada


def _day_bounds(day: date) -> tuple[datetime, datetime]:
    start = datetime.combine(day, time.min, tzinfo=TZ)
    return start, start + timedelta(days=1)


def _totals(db: Session, start: datetime, end: datetime, user_id: int | None = None) -> Totals:
    conds = [Sale.created_at >= start, Sale.created_at < end]
    if user_id is not None:
        conds.append(Sale.user_id == user_id)

    rows = db.execute(
        select(Sale.payment_method_id, func.count(Sale.id), func.coalesce(func.sum(Sale.total), 0))
        .where(*conds)
        .group_by(Sale.payment_method_id)
    ).all()
    per_method = {pm_id: (n, total) for pm_id, n, total in rows}

    # Estornos feitos no dia. Por vendedora: os estornos das vendas dela.
    rconds = [SaleCancellation.created_at >= start, SaleCancellation.created_at < end]
    rstmt = select(
        SaleCancellation.payment_method_id, func.count(SaleCancellation.id),
        func.coalesce(func.sum(SaleCancellation.total), 0),
    )
    if user_id is not None:
        rstmt = rstmt.join(Sale, Sale.id == SaleCancellation.sale_id)
        rconds.append(Sale.user_id == user_id)
    refunds = {
        pm_id: (n, total)
        for pm_id, n, total in db.execute(rstmt.where(*rconds).group_by(SaleCancellation.payment_method_id))
    }

    items = db.scalar(
        select(func.coalesce(func.sum(SaleItem.quantity), 0)).join(Sale, Sale.id == SaleItem.sale_id).where(*conds)
    )

    # Formas ativas aparecem mesmo zeradas; inativas só se tiveram venda no dia
    methods = db.scalars(select(PaymentMethod).order_by(PaymentMethod.id)).all()
    by_payment, gross, refunded, credit = [], Decimal("0"), Decimal("0"), Decimal("0")
    for pm in methods:
        n, value = per_method.get(pm.id, (0, Decimal("0")))
        rn, rvalue = refunds.get(pm.id, (0, Decimal("0")))
        if not pm.active and n == 0 and rn == 0:
            continue
        net = value - rvalue
        by_payment.append(PaymentTotal(
            payment_method_id=pm.id, name=pm.name, is_store_credit=pm.is_store_credit,
            count=n, gross=float(value), refund_count=rn, refunded=float(rvalue), total=float(net),
        ))
        gross += value
        refunded += rvalue
        if pm.is_store_credit:
            credit += net

    total = gross - refunded
    return Totals(
        count=sum(n for n, _ in per_method.values()),
        items=int(items or 0),
        gross=float(gross),
        refund_count=sum(n for n, _ in refunds.values()),
        refunded=float(refunded),
        total=float(total),
        received=float(total - credit),
        store_credit=float(credit),
        by_payment=by_payment,
    )


@router.get("/daily", response_model=DailyClosing)
def daily_closing(
    day: date | None = Query(None, alias="date", description="AAAA-MM-DD (padrão: hoje)"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(TZ)
    day = day or now.date()
    start, end = _day_bounds(day)
    mine = _totals(db, start, end, user_id=user.id)
    return DailyClosing(
        date=day,
        generated_at=now,
        day=_totals(db, start, end),
        seller=SellerTotals(user_id=user.id, name=user.name, **mine.model_dump()),
    )
