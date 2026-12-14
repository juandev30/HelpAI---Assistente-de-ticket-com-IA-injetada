"""Dados de demonstração do Restaurante Central.

- Base de conhecimento, cardápio e pedidos: dados reais consultados pela IA.
- Tickets #1001–#1004: criados "novos" e processados AO VIVO pelo pipeline de IA na
  inicialização (Gemini se configurado; caso contrário, modo demonstração).
- Histórico (#961–#1000): tickets antigos sintéticos, marcados como is_demo_seed,
  apenas para popular os gráficos do dashboard.
"""
import json
import random
from datetime import timedelta

from sqlalchemy import func, select

from .database import session_scope
from .models import AIEvent, KnowledgeItem, Message, MenuItem, Order, Ticket, utcnow
from .schemas import TicketCreate
from .services.ticket_service import create_ticket

KNOWLEDGE = [
    ("horario", "Horário de funcionamento",
     "Segunda a quinta: 11h às 23h. Sexta e sábado: 11h à 0h. Domingos e feriados: 11h às 22h. O delivery encerra 30 minutos antes do fechamento.",
     "horario abre fecha funcionamento aberto domingo feriado"),
    ("entrega", "Taxa de entrega",
     "Até 3 km: R$ 5,90. De 3 a 6 km: R$ 8,90. De 6 a 10 km: R$ 12,90. Acima de 10 km não realizamos entregas. Pedidos acima de R$ 120,00 têm entrega grátis até 6 km.",
     "taxa entrega frete bairro raio distancia km"),
    ("preparo", "Tempo estimado de preparo e entrega",
     "Tempo médio de preparo: 20 a 30 minutos. Tempo total estimado de entrega: 40 a 50 minutos, podendo chegar a 60 minutos em horários de pico (sexta e sábado, das 19h às 22h).",
     "tempo demora atraso preparo entrega estimado prazo"),
    ("preparo", "Pedido atrasado — como procedemos",
     "Informamos ao cliente o status real do pedido. Se o atraso ultrapassar 30 minutos além do tempo estimado, a equipe avalia uma compensação (cupom ou frete grátis no próximo pedido), sempre mediante autorização de um atendente.",
     "atraso atrasado demora compensacao cupom"),
    ("politica", "Política de cancelamento",
     "Pedidos podem ser cancelados sem custo até o início do preparo. Após o início do preparo, o cancelamento depende de autorização da gerência. Pedidos que já saíram para entrega não podem ser cancelados.",
     "cancelar cancelamento desistir"),
    ("politica", "Política de reembolso",
     "Reembolsos são analisados pela equipe em até 2 dias úteis. Em caso de pedido errado ou problema de qualidade, oferecemos reposição do item ou reembolso integral do item afetado, mediante análise. O valor é devolvido no mesmo meio de pagamento em até 7 dias úteis após a aprovação.",
     "reembolso estorno dinheiro devolucao ressarcimento"),
    ("politica", "Pedido errado ou incompleto",
     "Se o pedido chegou errado ou incompleto, registramos a ocorrência e um atendente autoriza a reposição do item (prioridade na cozinha) ou o reembolso do item afetado.",
     "errado incompleto faltou trocado diferente"),
    ("pagamento", "Formas de pagamento",
     "Aceitamos Pix, cartões de crédito e débito (Visa, Mastercard e Elo) e vale-refeição (Alelo, Sodexo e VR). Pagamento em dinheiro na entrega com troco para até R$ 200,00.",
     "pagamento pix cartao credito debito vale refeicao dinheiro troco"),
    ("cardapio", "Opções vegetarianas e veganas",
     "O cardápio possui pratos vegetarianos e veganos, identificados no sistema. Os hambúrgueres vegetarianos são preparados em chapa separada.",
     "vegetariano vegano sem carne"),
    ("faq", "Alergênicos e restrições alimentares",
     "Informamos os ingredientes de cada prato sob consulta. A cozinha é compartilhada, por isso não garantimos ausência de traços de glúten, lactose ou amendoim.",
     "gluten lactose amendoim alergenico restricao celiaco"),
    ("faq", "Endereço e retirada no balcão",
     "Rua das Flores, 250 — Centro. Pedidos para retirada no balcão têm 10% de desconto e ficam prontos em cerca de 25 minutos.",
     "endereco retirada balcao localizacao onde fica"),
]

MENU = [
    ("Smash Burger Clássico", "Hambúrgueres", "Blend bovino 160g, queijo cheddar, cebola caramelizada e molho da casa.", 34.90, False, False),
    ("X-Bacon Duplo", "Hambúrgueres", "Dois blends bovinos, bacon crocante, cheddar e maionese defumada.", 42.90, False, False),
    ("Burger de Grão-de-Bico", "Hambúrgueres", "Hambúrguer de grão-de-bico, queijo prato, alface e tomate.", 36.90, True, False),
    ("Burger Vegano de Cogumelos", "Hambúrgueres", "Blend de cogumelos, maionese vegana e rúcula no pão de fermentação natural.", 38.90, True, True),
    ("Pizza Margherita", "Pizzas", "Molho de tomate, muçarela de búfala e manjericão.", 54.90, True, False),
    ("Pizza Calabresa", "Pizzas", "Calabresa artesanal, cebola roxa e azeitonas.", 56.90, False, False),
    ("Pizza Quatro Queijos", "Pizzas", "Muçarela, gorgonzola, parmesão e catupiry.", 59.90, True, False),
    ("Risoto de Cogumelos", "Pratos", "Arroz arbóreo, mix de cogumelos e parmesão.", 48.90, True, False),
    ("Filé à Parmegiana", "Pratos", "Filé mignon empanado, molho de tomate, muçarela, arroz e fritas.", 62.90, False, False),
    ("Salada Mediterrânea", "Pratos", "Folhas, grão-de-bico, tomate, pepino, azeitonas e molho de limão.", 32.90, True, True),
    ("Bowl de Quinoa e Legumes", "Pratos", "Quinoa, legumes assados, abacate e tahine.", 39.90, True, True),
    ("Batata Rústica", "Acompanhamentos", "Batatas assadas com alecrim e páprica.", 18.90, True, True),
    ("Refrigerante Lata", "Bebidas", "350 ml.", 7.90, True, True),
    ("Suco Natural", "Bebidas", "Laranja, limão ou maracujá — 500 ml.", 11.90, True, True),
    ("Brownie com Sorvete", "Sobremesas", "Brownie de chocolate meio amargo com sorvete de creme.", 22.90, True, False),
]


def _items(*pairs):
    prices = {m[0]: m[3] for m in MENU}
    items = [{"name": n, "qty": q, "price": prices[n]} for n, q in pairs]
    return json.dumps(items, ensure_ascii=False), round(sum(i["price"] * i["qty"] for i in items), 2)


ORDERS = [
    # code, name, contact, items, status, courier, est, minutes ago, notes
    ("RC-5501", "João Silva", "joao.silva@email.com", [("Smash Burger Clássico", 1), ("Batata Rústica", 1), ("Refrigerante Lata", 1)],
     "saiu_para_entrega", "Carlos (moto)", 45, 50, "Saiu da cozinha há 12 minutos; trânsito intenso na região central."),
    ("RC-5502", "Pedro Santos", "pedro.santos@email.com", [("X-Bacon Duplo", 1), ("Suco Natural", 1)],
     "entregue", "Marina (moto)", 45, 85, None),
    ("RC-5503", "Ana Costa", "ana.costa@email.com", [("Pizza Calabresa", 1), ("Refrigerante Lata", 2)],
     "entregue", "Carlos (moto)", 50, 180, None),
    ("RC-5504", "Lucas Ferreira", "(11) 98888-1234", [("Risoto de Cogumelos", 1)], "em_preparo", None, 40, 15, None),
    ("RC-5505", "Beatriz Lima", "bia.lima@email.com", [("Pizza Margherita", 1), ("Brownie com Sorvete", 1)], "recebido", None, 50, 3, None),
    ("RC-5490", "João Silva", "joao.silva@email.com", [("Pizza Quatro Queijos", 1)], "entregue", "Marina (moto)", 50, 60 * 26, None),
]

LIVE_TICKETS = [
    ("João Silva", "joao.silva@email.com", "Pedido atrasado", "Meu pedido está demorando muito. Já faz 50 minutos."),
    ("Maria Oliveira", "maria.oliveira@email.com", "Dúvida sobre cardápio", "Vocês têm opções vegetarianas?"),
    ("Pedro Santos", "pedro.santos@email.com", "Pedido errado ou incompleto", "Recebi um hambúrguer diferente do que pedi."),
    ("Ana Costa", "ana.costa@email.com", "Reembolso", "Quero meu dinheiro de volta."),
]

# Histórico sintético: (categoria, assunto, mensagem, resolvido pela IA?)
HISTORY_TEMPLATES = [
    ("cardapio", "Dúvida sobre cardápio", "Qual o preço da pizza margherita?", True),
    ("cardapio", "Dúvida sobre cardápio", "Tem opção vegana?", True),
    ("horario", "Horário de funcionamento", "Vocês abrem domingo?", True),
    ("horario", "Horário de funcionamento", "Até que horas fica aberto na sexta?", True),
    ("entrega", "Entrega e taxas", "Qual a taxa de entrega para 5 km?", True),
    ("pagamento", "Pagamento", "Aceitam vale-refeição?", True),
    ("atraso_pedido", "Pedido atrasado", "Meu pedido ainda não chegou.", True),
    ("atraso_pedido", "Pedido atrasado", "Pedido atrasado há mais de 1 hora!", False),
    ("pedido_errado", "Pedido errado ou incompleto", "Faltou a batata no meu pedido.", False),
    ("reembolso", "Reembolso", "Quero estorno do pedido, veio frio.", False),
    ("cancelamento", "Cancelamento", "Quero cancelar meu pedido.", False),
    ("elogio", "Elogio", "Parabéns, o burger estava delicioso!", True),
    ("outro", "Outro", "Vocês fazem eventos corporativos?", False),
]
NAMES = ["Carla Mendes", "Rafael Souza", "Juliana Rocha", "Bruno Alves", "Fernanda Dias", "Thiago Nunes", "Camila Prado",
         "Gustavo Reis", "Larissa Melo", "Diego Castro", "Patrícia Gomes", "André Pires", "Vanessa Lopes", "Rodrigo Teles"]
AGENTS = ["Marcos (Suporte)", "Letícia (Gerência)"]


def seed_reference_data(db) -> None:
    if db.scalar(select(func.count(KnowledgeItem.id))) == 0:
        db.add_all(KnowledgeItem(category=c, title=t, content=x, tags=g) for c, t, x, g in KNOWLEDGE)
    if db.scalar(select(func.count(MenuItem.id))) == 0:
        db.add_all(MenuItem(name=n, category=c, description=d, price=p, vegetarian=v, vegan=vg) for n, c, d, p, v, vg in MENU)
    if db.scalar(select(func.count(Order.id))) == 0:
        now = utcnow()
        for code, name, contact, pairs, status, courier, est, ago, notes in ORDERS:
            items, total = _items(*pairs)
            db.add(Order(code=code, customer_name=name, customer_contact=contact, items=items, total=total, status=status,
                         courier=courier, estimated_minutes=est, notes=notes, created_at=now - timedelta(minutes=ago)))


def _seed_history(db) -> None:
    rng = random.Random(42)
    now = utcnow()
    for i in range(40):
        cat, subject, text, ai_ok = rng.choice(HISTORY_TEMPLATES)
        name = rng.choice(NAMES)
        created = now - timedelta(days=rng.randint(1, 13), hours=rng.randint(0, 10), minutes=rng.randint(0, 59))
        t = Ticket(number=961 + i, customer_name=name, customer_contact=f"{name.split()[0].lower()}{i}@exemplo.com",
                   subject=subject, description=text, category=cat,
                   priority={"reembolso": "alta", "pedido_errado": "alta"}.get(cat, rng.choice(["baixa", "media"])),
                   ai_mode="demo", is_demo_seed=True, created_at=created, updated_at=created,
                   first_response_at=created + timedelta(seconds=rng.randint(4, 15)))
        db.add(t)
        db.flush()
        db.add(Message(ticket_id=t.id, sender_type="customer", sender_name=name, content=text, created_at=created))
        db.add(AIEvent(ticket_id=t.id, run_id=f"hist{i}", kind="received", title="Ticket recebido", ai_mode="demo", created_at=created))
        db.add(AIEvent(ticket_id=t.id, run_id=f"hist{i}", kind="classified", title=f"Categoria identificada: {cat}", ai_mode="demo", created_at=created))
        if ai_ok:
            done = created + timedelta(minutes=rng.randint(1, 4))
            t.status = rng.choice(["resolvido", "encerrado"])
            t.resolved_by, t.resolved_at, t.assignee_type, t.ai_state = "ai", done, "ai", "responded"
            t.ai_result = "Resposta baseada nos dados do restaurante (histórico de demonstração)."
            db.add(Message(ticket_id=t.id, sender_type="ai", sender_name="HelpIA", ai_mode="demo", created_at=created + timedelta(seconds=10),
                           content="[Histórico de demonstração] Resposta automática enviada com base na base de conhecimento."))
            db.add(AIEvent(ticket_id=t.id, run_id=f"hist{i}", kind="resolved", title="Ticket resolvido pela IA", ai_mode="demo", created_at=done))
        else:
            agent = rng.choice(AGENTS)
            done = created + timedelta(minutes=rng.randint(18, 160))
            t.escalated, t.escalation_reason = True, "Requer autorização humana (histórico de demonstração)."
            t.assignee_type, t.assignee_name, t.ai_state = "human", agent, "paused"
            t.status, t.resolved_by, t.resolved_at = rng.choice(["resolvido", "encerrado"]), "human", done
            db.add(Message(ticket_id=t.id, sender_type="ai", sender_name="HelpIA", ai_mode="demo", created_at=created + timedelta(seconds=10),
                           content="[Histórico de demonstração] Encaminhei seu ticket para um atendente."))
            db.add(Message(ticket_id=t.id, sender_type="agent", sender_name=agent, created_at=done - timedelta(minutes=5),
                           content="Olá! Já resolvemos sua solicitação. Qualquer coisa, estamos à disposição."))
            db.add(AIEvent(ticket_id=t.id, run_id=f"hist{i}", kind="escalated", title="Ticket encaminhado para atendente", ai_mode="demo", created_at=created))
        t.updated_at = t.resolved_at or created


def seed_if_empty() -> list[int]:
    """Popula o banco se estiver vazio. Retorna IDs dos tickets que a IA deve processar ao vivo."""
    with session_scope() as db:
        seed_reference_data(db)
        if db.scalar(select(func.count(Ticket.id))) > 0:
            return []
        _seed_history(db)
        db.flush()
        pending = []
        for name, contact, subject, text in LIVE_TICKETS:
            # Números 1001–1004 (o histórico usa 961–1000)
            t = create_ticket(db, TicketCreate(customer_name=name, customer_contact=contact, subject=subject, description=text))
            t.is_demo_seed = True
            pending.append(t.id)
        return pending
