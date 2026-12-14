"""Base de conhecimento, cardápio e sistema de pedidos (fontes de verdade da IA)."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..services.auth import current_user
from ..models import KnowledgeItem, MenuItem, Order
from ..schemas import KnowledgeIn, KnowledgeOut, MenuItemIn, MenuItemOut, OrderOut, OrderStatusUpdate

router = APIRouter(prefix="/api", tags=["knowledge"], dependencies=[Depends(current_user)])


# Artigos ------------------------------------------------------------------------
@router.get("/knowledge", response_model=list[KnowledgeOut])
def list_knowledge(db: Session = Depends(get_db)):
    return db.scalars(select(KnowledgeItem).order_by(KnowledgeItem.category, KnowledgeItem.title)).all()


@router.post("/knowledge", response_model=KnowledgeOut, status_code=201)
def create_knowledge(body: KnowledgeIn, db: Session = Depends(get_db)):
    item = KnowledgeItem(**body.model_dump())
    db.add(item)
    db.commit()
    return item


@router.put("/knowledge/{item_id}", response_model=KnowledgeOut)
def update_knowledge(item_id: int, body: KnowledgeIn, db: Session = Depends(get_db)):
    item = db.get(KnowledgeItem, item_id)
    if not item:
        raise HTTPException(404, "Artigo não encontrado")
    for k, v in body.model_dump().items():
        setattr(item, k, v)
    db.commit()
    return item


@router.delete("/knowledge/{item_id}", status_code=204)
def delete_knowledge(item_id: int, db: Session = Depends(get_db)):
    item = db.get(KnowledgeItem, item_id)
    if not item:
        raise HTTPException(404, "Artigo não encontrado")
    db.delete(item)
    db.commit()


# Cardápio -----------------------------------------------------------------------
@router.get("/menu", response_model=list[MenuItemOut])
def list_menu(db: Session = Depends(get_db)):
    return db.scalars(select(MenuItem).order_by(MenuItem.category, MenuItem.name)).all()


@router.post("/menu", response_model=MenuItemOut, status_code=201)
def create_menu_item(body: MenuItemIn, db: Session = Depends(get_db)):
    item = MenuItem(**body.model_dump())
    db.add(item)
    db.commit()
    return item


@router.put("/menu/{item_id}", response_model=MenuItemOut)
def update_menu_item(item_id: int, body: MenuItemIn, db: Session = Depends(get_db)):
    item = db.get(MenuItem, item_id)
    if not item:
        raise HTTPException(404, "Item não encontrado")
    for k, v in body.model_dump().items():
        setattr(item, k, v)
    db.commit()
    return item


@router.delete("/menu/{item_id}", status_code=204)
def delete_menu_item(item_id: int, db: Session = Depends(get_db)):
    item = db.get(MenuItem, item_id)
    if not item:
        raise HTTPException(404, "Item não encontrado")
    db.delete(item)
    db.commit()


# Pedidos (sistema de pedidos simulado) -------------------------------------------
@router.get("/orders", response_model=list[OrderOut])
def list_orders(db: Session = Depends(get_db)):
    return db.scalars(select(Order).order_by(Order.created_at.desc())).all()


@router.patch("/orders/{code}", response_model=OrderOut)
def update_order(code: str, body: OrderStatusUpdate, db: Session = Depends(get_db)):
    order = db.scalar(select(Order).where(Order.code == code.upper()))
    if not order:
        raise HTTPException(404, "Pedido não encontrado")
    order.status = body.status
    db.commit()
    return order
