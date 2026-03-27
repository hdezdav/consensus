from datetime import datetime, timezone

AVATAR_COLORS = [
    "#6366f1",
    "#22d3ee",
    "#10b981",
    "#f59e0b",
    "#ef4444",
    "#ec4899",
    "#8b5cf6",
    "#14b8a6",
]

def seed_data(users: dict, bets: dict, blockchain):
    """Carga datos de demostración para fines académicos."""

    # ── Usuarios ────────────────────────────────────────────────────────────
    seed_users = [
        {"name": "Alice Ramirez", "username": "alice", "balance": 1500},
        {"name": "Bob Martinez", "username": "bob", "balance": 2200},
        {"name": "Carlos Vega", "username": "carlos", "balance": 800},
        {"name": "Diana Torres", "username": "diana", "balance": 3000},
        {"name": "Enrique Lopez", "username": "enrique", "balance": 950},
        {"name": "Fernanda Cruz", "username": "fernanda", "balance": 1750},
    ]

    for i, u in enumerate(seed_users):
        uid = u["username"]
        users[uid] = {
            "id": uid,
            "name": u["name"],
            "username": u["username"],
            "balance": u["balance"],
            "color": AVATAR_COLORS[i % len(AVATAR_COLORS)],
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

    # ── Apuesta 1: Pendiente de votos ────────────────────────────────────────
    bet1_id = "bet_demo_001"
    bet1 = {
        "id": bet1_id,
        "name": "Final Liga MX 2026",
        "team_a": "America",
        "team_b": "Chivas",
        "pool": 3000,
        "participants": ["alice", "bob", "carlos"],
        "votes": {"alice": "2-1"},  # Solo alice voto
        "status": "PENDING",
        "consensus_result": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    bets[bet1_id] = bet1
    blockchain.add_block(
        "BET_CREATED",
        {
            "bet_id": bet1_id,
            "name": bet1["name"],
            "team_a": bet1["team_a"],
            "team_b": bet1["team_b"],
            "pool": bet1["pool"],
            "participants": bet1["participants"],
        },
    )
    blockchain.add_block(
        "VOTE", {"bet_id": bet1_id, "participant": "alice", "result": "2-1"}
    )

    # ── Apuesta 2: Disputa activa ────────────────────────────────────────────
    bet2_id = "bet_demo_002"
    bet2 = {
        "id": bet2_id,
        "name": "Copa America 2026 Semi — Argentina vs Colombia",
        "team_a": "Argentina",
        "team_b": "Colombia",
        "pool": 5000,
        "participants": ["alice", "diana", "enrique", "fernanda"],
        "votes": {}, # Votos vaciados para permitir reintento en UI
        "status": "DISPUTE",
        "consensus_result": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "round_number": 2,
        "last_dispute": {
            "at": datetime.now(timezone.utc).isoformat(),
            "votes": {
                "alice": "3-1",
                "diana": "3-1",
                "enrique": "2-1",  # Discrepancia intencional
                "fernanda": "3-1",
            },
            "outliers": ["enrique"],
            "reason": "enrique reportó un resultado diferente."
        }
    }
    bets[bet2_id] = bet2
    blockchain.add_block(
        "BET_CREATED",
        {
            "bet_id": bet2_id,
            "name": bet2["name"],
            "team_a": bet2["team_a"],
            "team_b": bet2["team_b"],
            "pool": bet2["pool"],
            "participants": bet2["participants"],
        },
    )
    for p, r in bet2["votes"].items():
        blockchain.add_block("VOTE", {"bet_id": bet2_id, "participant": p, "result": r})

    # ── Apuesta 3: Fondos liberados ──────────────────────────────────────────
    bet3_id = "bet_demo_003"
    bet3 = {
        "id": bet3_id,
        "name": "Champions League Final — Real Madrid vs PSG",
        "team_a": "Real Madrid",
        "team_b": "PSG",
        "pool": 8000,
        "participants": ["bob", "carlos", "diana"],
        "votes": {"bob": "2-0", "carlos": "2-0", "diana": "2-0"},
        "status": "RELEASED",
        "consensus_result": "2-0",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    bets[bet3_id] = bet3
    blockchain.add_block(
        "BET_CREATED",
        {
            "bet_id": bet3_id,
            "name": bet3["name"],
            "team_a": bet3["team_a"],
            "team_b": bet3["team_b"],
            "pool": bet3["pool"],
            "participants": bet3["participants"],
        },
    )
    for p, r in bet3["votes"].items():
        blockchain.add_block("VOTE", {"bet_id": bet3_id, "participant": p, "result": r})
    blockchain.add_block(
        "CONSENSUS",
        {
            "bet_id": bet3_id,
            "result": "2-0",
            "participants": len(bet3["participants"]),
            "pool": bet3["pool"],
        },
    )
    blockchain.add_block(
        "RELEASE",
        {
            "bet_id": bet3_id,
            "result": "2-0",
            "pool": bet3["pool"],
            "participants": bet3["participants"],
        },
    )
