"""
ConsensusChain — Backend Python (Flask)
========================================
Algoritmo de Consenso Unánime Constante (CUCA) implementado en Python.

REGLA PRINCIPAL:
    Para que los fondos sean liberados, el 100% de los participantes
    de una apuesta deben reportar EXACTAMENTE el mismo resultado.
    Si hay una sola discrepancia, los fondos permanecen bloqueados.

Endpoints:
    GET  /api/users              → Lista de usuarios del sistema
    GET  /api/bets               → Todas las apuestas
    POST /api/bets               → Crear nueva apuesta
    GET  /api/bets/<id>          → Detalle de apuesta + traza CUCA
    POST /api/bets/<id>/vote     → Emitir voto
    POST /api/bets/<id>/release  → Liberar fondos (si hay consenso)
    GET  /api/blockchain         → Cadena de bloques completa
    GET  /api/blockchain/validate→ Validar integridad de la cadena
"""

import hashlib
import json
import uuid
import random
from datetime import datetime, timezone
from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS

app = Flask(__name__, static_folder=".", static_url_path="")
CORS(app)

# ─────────────────────────────────────────────────────────────────────────────
# BLOCKCHAIN CORE
# ─────────────────────────────────────────────────────────────────────────────


class Block:
    """Representa un bloque en la cadena de bloques."""

    def __init__(self, index: int, block_type: str, data: dict, previous_hash: str):
        self.index = index
        self.block_type = block_type
        self.data = data
        self.previous_hash = previous_hash
        self.timestamp = datetime.now(timezone.utc).isoformat()
        self.validator_id = f"validator-{random.randint(1, 999_999)}"
        self.hash = self._calculate_hash()

    def _calculate_hash(self) -> str:
        """SHA-256 del contenido del bloque."""
        raw = (
            f"{self.index}{self.block_type}{json.dumps(self.data, sort_keys=True)}"
            f"{self.previous_hash}{self.timestamp}{self.validator_id}"
        )
        return "0x" + hashlib.sha256(raw.encode()).hexdigest()

    def to_dict(self) -> dict:
        return {
            "index": self.index,
            "block_type": self.block_type,
            "data": self.data,
            "previous_hash": self.previous_hash,
            "timestamp": self.timestamp,
            "validator_id": self.validator_id,
            "hash": self.hash,
        }


class Blockchain:
    """Cadena de bloques en memoria."""

    def __init__(self):
        self.chain: list[Block] = [self._create_genesis_block()]

    def _create_genesis_block(self) -> Block:
        return Block(
            index=0,
            block_type="GENESIS",
            data={"message": "ConsensusChain Genesis Block — CUCA Protocol v1.0"},
            previous_hash="0x" + "0" * 64,
        )

    def latest_block(self) -> Block:
        return self.chain[-1]

    def add_block(self, block_type: str, data: dict) -> Block:
        block = Block(
            index=len(self.chain),
            block_type=block_type,
            data=data,
            previous_hash=self.latest_block().hash,
        )
        self.chain.append(block)
        return block

    def is_valid(self) -> tuple[bool, str]:
        """Verifica la integridad de la cadena completa."""
        for i in range(1, len(self.chain)):
            current = self.chain[i]
            previous = self.chain[i - 1]

            if current.previous_hash != previous.hash:
                return False, f"Bloque {i}: el hash previo no coincide."

            # Rehash con mismos campos (excepto timestamp/validator_id que son fijos en el bloque)
            raw = (
                f"{current.index}{current.block_type}"
                f"{json.dumps(current.data, sort_keys=True)}"
                f"{current.previous_hash}{current.timestamp}{current.validator_id}"
            )
            expected_hash = "0x" + hashlib.sha256(raw.encode()).hexdigest()
            if current.hash != expected_hash:
                return False, f"Bloque {i}: el hash del bloque fue alterado."

        return True, "Cadena valida. Todos los hashes son consistentes."

    def to_list(self) -> list[dict]:
        return [b.to_dict() for b in self.chain]


# ─────────────────────────────────────────────────────────────────────────────
# CONSTANT UNANIMOUS CONSENSUS ALGORITHM (CUCA)
# ─────────────────────────────────────────────────────────────────────────────


def run_cuca(bet: dict) -> dict:
    """
    Algoritmo de Consenso Unánime Constante (CUCA).

    REGLA: Para CONSENSUS, el 100% debe coincidir exactamente.
    Si hay una sola discrepancia → DISPUTE (reiniciar ronda).

    Complejidad temporal: O(n) — n = número de participantes
    Complejidad espacial: O(n) para tracking de votos

    Args:
        bet: Diccionario con la apuesta (participants, votes)

    Returns:
        dict con: status, result (o None), trace (lista de strings)
    """
    trace = []
    participants = bet["participants"]
    votes = bet["votes"]  # { "nombre": "scoreA-scoreB" }

    total = len(participants)
    voted = len(votes)

    trace.append(f"[CUCA] ── Verificación de Consenso Unánime Constante (CUCA) ──")
    trace.append(f"[CUCA] Apuesta: {bet['id']}")
    trace.append(f"[CUCA] Participantes activos: {total}")
    trace.append(f"[CUCA] Votos recibidos: {voted}/{total}")

    # Contexto de disputa previa (si aplica)
    round_number = bet.get("round_number", 1)
    last_dispute = bet.get("last_dispute")
    if round_number > 1 and last_dispute:
        trace.append(
            f"[CUCA] ── [REINTENTO] Ronda #{round_number} — Re-votación por disputa previa ──"
        )
        trace.append(
            f"[CUCA] Motivo: {last_dispute.get('reason', 'Discrepancia detectada')}"
        )
        prev_outliers = last_dispute.get("outliers", [])
        if prev_outliers:
            trace.append(
                f"[CUCA] Discrepante(s) anterior(es): {', '.join(prev_outliers)}"
            )
        prev_votes = last_dispute.get("votes", {})
        if prev_votes:
            trace.append(f"[CUCA] Votos de ronda anterior:")
            for p, v in prev_votes.items():
                trace.append(f"[CUCA]   {p} → {v}")
        trace.append(
            f"[CUCA] Los votos fueron reiniciados. Se requiere nueva votación de todos."
        )

    # ── Paso 1: ¿Todos votaron? ──────────────────────────────────────────────
    if voted < total:
        missing = [p for p in participants if p not in votes]
        current_status = bet.get("status", "PENDING")
        if current_status == "CONSENSUS":
            current_status = "PENDING"
        if current_status == "DISPUTE":
            trace.append(
                f"[CUCA] Estado: DISPUTA — esperando re-votación (falta(n): {', '.join(missing)})"
            )
        else:
            trace.append(
                f"[CUCA] Estado: {current_status} (falta(n): {', '.join(missing)})"
            )
        return {"status": current_status, "result": None, "trace": trace}

    trace.append(f"[CUCA] [OK] Todos votaron. Analizando votos...")

    # ── Paso 2: Contar votos únicos (O(n)) ────────────────────────────────────
    vote_groups: dict[str, list[str]] = {}
    for participant, result in votes.items():
        if result not in vote_groups:
            vote_groups[result] = []
        vote_groups[result].append(participant)

    unique_results = len(vote_groups)
    trace.append(f"[CUCA] Resultados únicos recibidos: {unique_results}")

    # Mostrar distribución
    for result, participants_list in sorted(vote_groups.items()):
        trace.append(
            f"[CUCA]   Resultado '{result}': {len(participants_list)} voto(s) → {', '.join(participants_list)}"
        )

    # ── Paso 3: Determinar estado ─────────────────────────────────────────────
    if unique_results == 1:
        # Unanimidad perfecta
        result = list(vote_groups.keys())[0]
        trace.append(f"[CUCA] [OK] CONSENSO UNÁNIME VERIFICADO")
        trace.append(f"[CUCA] Resultado: '{result}'")
        trace.append(f"[CUCA] {total}/{total} participantes coinciden (100%)")
        trace.append(f"[CUCA] Fondos APTOS PARA LIBERARSE: ${bet['pool']} USD")
        return {"status": "CONSENSUS", "result": result, "trace": trace}
    else:
        # Hay discrepancia
        trace.append(f"[CUCA] ── [ATENCION] DISPUTA DETECTADA ──")
        trace.append(f"[CUCA] Existen {unique_results} resultados diferentes.")
        trace.append(f"[CUCA] La ronda se reiniciará y todos deben VOLVER A VOTAR.")
        trace.append(f"[CUCA] Fondos permanecen bloqueados durante reinicio.")
        return {"status": "DISPUTE", "result": None, "trace": trace}


# ─────────────────────────────────────────────────────────────────────────────
# IN-MEMORY STATE
# ─────────────────────────────────────────────────────────────────────────────

blockchain = Blockchain()

# Usuarios del sistema (persistentes en sesion)
users: dict[str, dict] = {}

# Apuestas activas
bets: dict[str, dict] = {}


# ─────────────────────────────────────────────────────────────────────────────
# SEEDER — Datos de demostración
# ─────────────────────────────────────────────────────────────────────────────

from seeder import seed_data

seed_data(users, bets, blockchain)


# ─────────────────────────────────────────────────────────────────────────────
# HELPERS
# ─────────────────────────────────────────────────────────────────────────────


def error(msg: str, code: int = 400):
    return jsonify({"error": msg}), code


def analyze_dispute_round(votes: dict[str, str]) -> dict:
    """Analiza una ronda completa para detectar voto mayoritario y discrepantes."""
    counts: dict[str, int] = {}
    for vote in votes.values():
        counts[vote] = counts.get(vote, 0) + 1

    ranking = sorted(counts.items(), key=lambda item: item[1], reverse=True)
    if not ranking:
        return {
            "has_clear_majority": False,
            "majority_vote": None,
            "outlier_participants": [],
        }

    top_vote, top_count = ranking[0]
    second_count = ranking[1][1] if len(ranking) > 1 else -1
    has_clear_majority = top_count > second_count

    outliers = []
    if has_clear_majority:
        outliers = [p for p, vote in votes.items() if vote != top_vote]

    return {
        "has_clear_majority": has_clear_majority,
        "majority_vote": top_vote if has_clear_majority else None,
        "outlier_participants": outliers,
    }


def bet_with_uca(bet_id: str) -> dict | None:
    """Retorna una apuesta con la traza del algoritmo CUCA aplicada."""
    bet = bets.get(bet_id)
    if not bet:
        return None
    cuca = run_cuca(bet)
    # Actualizar estado si todos votaron
    if cuca["status"] in ("CONSENSUS", "DISPUTE") and bet["status"] not in (
        "RELEASED",
    ):
        bets[bet_id]["status"] = cuca["status"]
        bets[bet_id]["consensus_result"] = cuca["result"]
    return {**bet, "cuca": cuca}


# ─────────────────────────────────────────────────────────────────────────────
# ROUTES — SPA y archivos estáticos
# ─────────────────────────────────────────────────────────────────────────────


@app.route("/")
def index():
    return send_from_directory(".", "index.html")


# ─────────────────────────────────────────────────────────────────────────────
# API — USUARIOS
# ─────────────────────────────────────────────────────────────────────────────


@app.route("/api/users", methods=["GET"])
def get_users():
    """Lista todos los usuarios del sistema."""
    return jsonify(list(users.values()))


@app.route("/api/users/<user_id>", methods=["GET"])
def get_user(user_id: str):
    """Obtiene un usuario por ID."""
    user = users.get(user_id)
    if not user:
        return error("Usuario no encontrado.", 404)
    return jsonify(user)


# ─────────────────────────────────────────────────────────────────────────────
# API — APUESTAS
# ─────────────────────────────────────────────────────────────────────────────


@app.route("/api/bets", methods=["GET"])
def get_bets():
    """Lista todas las apuestas con estado UCA actualizado."""
    return jsonify([bet_with_uca(bid) for bid in bets])


@app.route("/api/bets/<bet_id>", methods=["GET"])
def get_bet(bet_id: str):
    """Detalle de una apuesta con traza del algoritmo UCA."""
    b = bet_with_uca(bet_id)
    if not b:
        return error("Apuesta no encontrada.", 404)
    return jsonify(b)


@app.route("/api/bets", methods=["POST"])
def create_bet():
    """
    Crea una nueva apuesta y bloquea los fondos.

    Body JSON:
        name          (str)   — Nombre del evento
        team_a        (str)   — Equipo A
        team_b        (str)   — Equipo B
        pool          (float) — Monto total a bloquear
        participants  (list)  — Lista de usernames participantes
        created_by    (str)   — Username del creador
    """
    data = request.get_json()
    if not data:
        return error("Se requiere un body JSON.")

    name = str(data.get("name", "")).strip()
    team_a = str(data.get("team_a", "")).strip()
    team_b = str(data.get("team_b", "")).strip()
    pool = data.get("pool")
    participants = data.get("participants", [])
    created_by = data.get("created_by", "")

    # Validaciones
    if not name:
        return error("El nombre del evento es obligatorio.")
    if not team_a or not team_b:
        return error("Los nombres de ambos equipos son obligatorios.")
    if team_a.lower() == team_b.lower():
        return error("Los equipos deben tener nombres diferentes.")
    if not isinstance(pool, (int, float)) or pool <= 0:
        return error("El pool debe ser un numero positivo.")
    if not isinstance(participants, list) or len(participants) < 2:
        return error("Se requieren minimo 2 participantes.")
    if len(set(participants)) != len(participants):
        return error("Existen participantes duplicados.")

    # Validar que todos los participantes existan como usuarios
    unknown = [p for p in participants if p not in users]
    if unknown:
        return error(f"Usuarios no encontrados: {', '.join(unknown)}")

    bet_id = "bet_" + uuid.uuid4().hex[:10]
    bet = {
        "id": bet_id,
        "name": name,
        "team_a": team_a,
        "team_b": team_b,
        "pool": float(pool),
        "participants": participants,
        "votes": {},
        "status": "PENDING",
        "consensus_result": None,
        "dispute_strikes": {},
        "blocked_participants": [],
        "redistributions": [],
        "round_number": 1,
        "created_by": created_by,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    bets[bet_id] = bet

    blockchain.add_block(
        "BET_CREATED",
        {
            "bet_id": bet_id,
            "name": name,
            "team_a": team_a,
            "team_b": team_b,
            "pool": pool,
            "participants": participants,
        },
    )

    return jsonify(bet_with_uca(bet_id)), 201


@app.route("/api/bets/<bet_id>/vote", methods=["POST"])
def cast_vote(bet_id: str):
    """
    Emite un voto por parte de un participante.

    Body JSON:
        participant  (str) — Username del participante
        score_a      (int) — Goles/puntos equipo A
        score_b      (int) — Goles/puntos equipo B

    Comportamiento:
    - Si TODOS los participantes activos coinciden → CONSENSO y LIBERACIÓN AUTOMÁTICA
    - Si hay discrepancia entre participantes activos → DISPUTA (reinicia ronda)
    """
    bet = bets.get(bet_id)
    if not bet:
        return error("Apuesta no encontrada.", 404)
    if bet["status"] == "RELEASED":
        return error(
            "Los fondos ya fueron liberados. No se pueden registrar mas votos."
        )

    data = request.get_json()
    if not data:
        return error("Se requiere un body JSON.")

    participant = str(data.get("participant", "")).strip()
    score_a = data.get("score_a")
    score_b = data.get("score_b")

    if not participant:
        return error("El campo 'participant' es obligatorio.")
    if participant not in bet["participants"]:
        return error(f"'{participant}' no es participante de esta apuesta.")
    if participant in bet["votes"]:
        return error(f"'{participant}' ya ha emitido su voto.")
    if not isinstance(score_a, int) or not isinstance(score_b, int):
        return error("Los marcadores deben ser numeros enteros.")
    if score_a < 0 or score_b < 0:
        return error("Los marcadores no pueden ser negativos.")

    result_str = f"{score_a}-{score_b}"
    bets[bet_id]["votes"][participant] = result_str

    # Registrar voto en blockchain
    blockchain.add_block(
        "VOTE",
        {
            "bet_id": bet_id,
            "participant": participant,
            "result": result_str,
        },
    )

    # Ejecutar CUCA
    cuca = run_cuca(bets[bet_id])
    bets[bet_id]["status"] = cuca["status"]
    bets[bet_id]["consensus_result"] = cuca["result"]

    revote_required = False
    revote_message = None
    user_blocked = False

    # Inicializar estructuras de control si no existen
    bets[bet_id].setdefault("dispute_strikes", {})
    bets[bet_id].setdefault("blocked_participants", [])
    bets[bet_id].setdefault("redistributions", [])
    bets[bet_id].setdefault("round_number", 1)

    # ─────────────────────────────────────────────────────────────────────────
    # MANEJO DE DISPUTA Y REINICIO DE RONDA
    # ─────────────────────────────────────────────────────────────────────────
    if uca["status"] == "DISPUTE":
        votes_snapshot = dict(bets[bet_id]["votes"])
        round_analysis = analyze_dispute_round(votes_snapshot)
        outliers = round_analysis["outlier_participants"]

        # Inferir mayoría: el voto más frecuente es la mayoría
        majority_vote = None
        max_count = 0
        for vote, users in {
            v: [u for u, vv in votes_snapshot.items() if vv == v]
            for v in set(votes_snapshot.values())
        }.items():
            if len(users) > max_count:
                max_count = len(users)
                majority_vote = vote

        trace_reason = (
            f"Existen {len(outliers)} usuario(s) discrepante(s). "
            f"Mayoría: '{majority_vote}' ({max_count} voto{'' if max_count == 1 else 's'}). "
        )

        action = "REVOTE_ALL"
        reason = trace_reason + "Se reinicia la votación para todos."

        # CASO 1: Un solo usuario discrepante (potencial para bloquear si es reincidente)
        if len(outliers) == 1:
            outlier = outliers[0]
            strikes = bets[bet_id]["dispute_strikes"].get(outlier, 0) + 1
            bets[bet_id]["dispute_strikes"][outlier] = strikes

            trace_reason += f"{outlier} lleva {strikes}/3 discrepancia(s)."

            # Si alcanza 3 strikes, bloquearlo
            if strikes >= 3:
                participants_before = list(bets[bet_id]["participants"])
                remaining = [p for p in participants_before if p != outlier]

                if len(remaining) >= 2:
                    # Redistribuir fondos del usuario bloqueado
                    share_amount = bets[bet_id]["pool"] / len(participants_before)
                    extra_per_remaining = share_amount / len(remaining)

                    bets[bet_id]["participants"] = remaining
                    bets[bet_id]["blocked_participants"].append(outlier)
                    bets[bet_id]["redistributions"].append(
                        {
                            "blocked_participant": outlier,
                            "blocked_share": share_amount,
                            "redistributed_to": remaining,
                            "extra_per_participant": extra_per_remaining,
                            "at": datetime.now(timezone.utc).isoformat(),
                        }
                    )

                    action = "BLOCK_AND_REDISTRIBUTE"
                    reason = (
                        trace_reason
                        + f"{outlier} bloqueado (3 strikes). Fondos redistribuidos."
                    )
                    revote_message = (
                        f"[BLOCKED] {outlier} fue bloqueado después de 3 discrepancias.\n"
                        f"Se redistribuyó ${share_amount:.2f} USD entre {len(remaining)} participante(s).\n"
                        f"Se reinicia la ronda con {len(remaining)} participante(s)."
                    )
                    user_blocked = True

                    blockchain.add_block(
                        "USER_BLOCKED",
                        {
                            "bet_id": bet_id,
                            "participant": outlier,
                            "strikes": strikes,
                            "blocked_share": share_amount,
                            "redistributed_to": remaining,
                            "extra_per_participant": extra_per_remaining,
                        },
                    )
                else:
                    # No hay suficientes participantes para bloquear
                    revote_message = (
                        f"{outlier} alcanzó 3 strikes pero NO se puede bloquear.\n"
                        "Se requieren al menos 2 participantes activos. Se reinicia la ronda."
                    )
            else:
                # Aún no alcanza 3 strikes
                revote_message = (
                    f"[ATENCION] Disputa detectada: {outlier} reportó resultado diferente.\n"
                    f"Lleva {strikes}/3 discrepancia(s).\n"
                    f"Se reinicia la ronda. Todos deben votar nuevamente."
                )
        else:
            # CASO 2: Múltiples usuarios discrepantes
            reason = (
                trace_reason + "Multi-discrepancia. Se reinicia la votación completa."
            )
            revote_message = (
                f"[ATENCION] Disputa entre múltiples usuarios ({len(outliers)} discrepantes).\n"
                f"Se reinicia completamente la ronda. Todos deben volver a votar."
            )

        # Limpiar votos y mantener estado en disputa
        bets[bet_id]["votes"] = {}
        bets[bet_id]["status"] = "DISPUTE"
        bets[bet_id]["consensus_result"] = None
        bets[bet_id]["round_number"] = bets[bet_id]["round_number"] + 1
        bets[bet_id]["last_dispute"] = {
            "at": datetime.now(timezone.utc).isoformat(),
            "votes": votes_snapshot,
            "outliers": outliers,
            "reason": reason,
        }

        blockchain.add_block(
            "DISPUTE",
            {
                "bet_id": bet_id,
                "round": bets[bet_id]["round_number"] - 1,
                "votes": votes_snapshot,
                "action": action,
                "outliers": outliers,
                "reason": reason,
            },
        )

        revote_required = True
        if not revote_message:
            revote_message = (
                "Se detectó disputa. Todos los participantes deben volver a votar."
            )

    # ─────────────────────────────────────────────────────────────────────────
    # CONSENSO ALCANZADO → LIBERAR FONDOS AUTOMÁTICAMENTE
    # ─────────────────────────────────────────────────────────────────────────
    elif uca["status"] == "CONSENSUS":
        # Consenso unánime: liberar fondos automáticamente
        bets[bet_id]["status"] = "RELEASED"
        consensus_result = uca["result"]

        blockchain.add_block(
            "CONSENSUS",
            {
                "bet_id": bet_id,
                "result": consensus_result,
                "round": bets[bet_id]["round_number"],
                "participants": len(bet["participants"]),
                "pool": bet["pool"],
            },
        )

        blockchain.add_block(
            "RELEASE",
            {
                "bet_id": bet_id,
                "result": consensus_result,
                "pool": bet["pool"],
                "participants": bet["participants"],
                "round": bets[bet_id]["round_number"],
                "released_at": datetime.now(timezone.utc).isoformat(),
            },
        )

        revote_required = False
        revote_message = (
            f"[OK] CONSENSO UNÁNIME ALCANZADO: {consensus_result}\n"
            f"Fondos de ${bet['pool']:.2f} USD liberados automáticamente."
        )

    response = bet_with_uca(bet_id)
    if revote_required:
        response["revote_required"] = True
        response["notice"] = revote_message
    if user_blocked:
        response["user_blocked"] = True
    if revote_message and not revote_required:
        response["notice"] = revote_message

    return jsonify(response)


@app.route("/api/bets/<bet_id>/release", methods=["POST"])
def release_funds(bet_id: str):
    """
    DEPRECATED: Los fondos se liberan ahora automáticamente cuando se alcanza consenso.
    Este endpoint solo verifica el estado.
    """
    bet = bets.get(bet_id)
    if not bet:
        return error("Apuesta no encontrada.", 404)

    if bet["status"] == "RELEASED":
        return jsonify(
            {
                "status": "success",
                "message": "Los fondos ya fueron liberados automáticamente.",
                "bet": bet_with_uca(bet_id),
            }
        )

    # Si no está RELEASED, verificar si hay consenso
    cuca = run_cuca(bet)
    if cuca["status"] == "CONSENSUS":
        # Rara situación: consenso alcanzado pero status no es RELEASED
        # Esto NO debería ocurrir, pero lo arreglamos
        bets[bet_id]["status"] = "RELEASED"
        return jsonify(
            {
                "status": "success",
                "message": "Consenso detectado. Fondos liberados.",
                "bet": bet_with_uca(bet_id),
            }
        )
    else:
        return error(
            f"No se puede liberar: estado actual es '{bet['status']}'. "
            f"Se requiere consenso unánime primero.",
            400,
        )


# ─────────────────────────────────────────────────────────────────────────────
# API — BLOCKCHAIN
# ─────────────────────────────────────────────────────────────────────────────


@app.route("/api/blockchain", methods=["GET"])
def get_blockchain():
    """Retorna la cadena de bloques completa."""
    return jsonify(
        {
            "length": len(blockchain.chain),
            "chain": blockchain.to_list(),
        }
    )


@app.route("/api/blockchain/validate", methods=["GET"])
def validate_blockchain():
    """Valida la integridad de toda la cadena."""
    valid, message = blockchain.is_valid()
    return jsonify(
        {
            "valid": valid,
            "message": message,
            "blocks": len(blockchain.chain),
        }
    )


# ─────────────────────────────────────────────────────────────────────────────
# API — STATS (para el navbar)
# ─────────────────────────────────────────────────────────────────────────────


@app.route("/api/stats", methods=["GET"])
def get_stats():
    """Estadisticas globales del sistema."""
    all_bets = list(bets.values())
    pending = sum(1 for b in all_bets if b["status"] in ("PENDING", "DISPUTE"))
    locked = sum(b["pool"] for b in all_bets if b["status"] != "RELEASED")
    return jsonify(
        {
            "blocks": len(blockchain.chain),
            "pending": pending,
            "locked": locked,
            "total_bets": len(all_bets),
        }
    )


if __name__ == "__main__":
    print("\n  ConsensusChain API — Corriendo en http://localhost:5000")
    print("  Algoritmo: UCA (Unanimous Consensus Algorithm)")
    print("  Seeder cargado: 6 usuarios, 3 apuestas de demo\n")
    app.run(debug=True, port=5000)
