# ConsensusChain — Sistema de Apuestas Descentralizado

Un sistema de apuestas descentralizado basado en blockchain que implementa el algoritmo **CUCA (Constant Unanimous Consensus Algorithm)** para lograr consenso unánime entre participantes.

## Características Principales

- **Consenso Unánime**: El 100% de los participantes debe reportar el mismo resultado para liberar fondos
- **Blockchain**: Cadena de bloques inmutable que registra todas las transacciones
- **Sistema de Disputas**: Detección automática de discrepancias con reinicio de rondas de votación
- **Interfaz Web**: Frontend interactivo con seguimiento en tiempo real
- **API REST**: Backend Python con Flask para todas las operaciones

## Estructura del Proyecto

```
├── app.py              # Backend Flask — Implementación del algoritmo CUCA y blockchain
├── app.js              # Frontend JavaScript — Interfaz de usuario interactiva
├── index.html          # Página principal HTML
├── styles.css          # Estilos CSS
└── seeder.py           # Datos de demostración
```

## Requisitos

- **Python 3.8+**
- **Flask**
- **Flask-CORS**
- **Node.js** (para servir archivos estáticos, opcional)

## Instalación

### 1. Instalar dependencias Python

```bash
pip install flask flask-cors
```

### 2. Ejecutar el servidor backend

```bash
python app.py
```

El servidor iniciará en `http://localhost:5000`

### 3. Servir archivos estáticos

Abre `index.html` en tu navegador o usa un servidor HTTP simple:

```bash
python -m http.server 8000
```

Luego accede a `http://localhost:8000`

## Cómo Funciona

### Algoritmo CUCA

1. **Creación de Apuesta**: Se bloquean fondos y se asignan participantes
2. **Votación**: Todos los participantes reportan un resultado
3. **Verificación**:
   - Si todos coinciden → **CONSENSO** (fondos listos para liberar)
   - Si hay discrepancia → **DISPUTA** (reinicia la votación)

### Flujo de Usuario

```
Seleccionar Usuario → Crear Apuesta → Votar Resultado → Consenso/Disputa → Liberar Fondos
```

## Uso

### Crear una Apuesta

1. Selecciona un usuario en la barra superior
2. Haz clic en "Nueva Apuesta"
3. Ingresa los detalles del partido y participantes

### Emitir Voto

1. Selecciona una apuesta de la lista
2. Reporta el resultado (ej: 2-1)
3. Confirma tu voto

### Validar Blockchain

- Haz clic en "Validar Blockchain" para verificar la integridad de la cadena

## Endpoints API

| Método | Endpoint                   | Descripción         |
| ------ | -------------------------- | ------------------- |
| GET    | `/api/users`               | Lista de usuarios   |
| GET    | `/api/bets`                | Todas las apuestas  |
| POST   | `/api/bets`                | Crear nueva apuesta |
| GET    | `/api/bets/<id>`           | Detalle de apuesta  |
| POST   | `/api/bets/<id>/vote`      | Emitir voto         |
| POST   | `/api/bets/<id>/release`   | Liberar fondos      |
| GET    | `/api/blockchain`          | Cadena completa     |
| GET    | `/api/blockchain/validate` | Validar integridad  |

## Modelos de Datos

### Apuesta

```json
{
  "id": "uuid",
  "name": "Real Madrid vs Barcelona",
  "team_a": "Real Madrid",
  "team_b": "Barcelona",
  "pool": 1000,
  "participants": ["user1", "user2"],
  "votes": { "user1": "2-1" },
  "status": "PENDING|CONSENSUS|DISPUTE|RELEASED",
  "round_number": 1
}
```

### Bloque

```json
{
  "index": 0,
  "block_type": "GENESIS|BET_CREATED|VOTE|CONSENSUS|RELEASE|DISPUTE",
  "data": {},
  "hash": "0x...",
  "previous_hash": "0x...",
  "timestamp": "2026-03-27T..."
}
```

## Seguridad

- Hashes SHA-256 para integridad de bloques
- Validación de cadena completa
- Sistema de strikes para participantes incoherentes
- Bloqueo temporal de usuarios problemáticos

## Licencia

Proyecto educativo — Fundamentos de Blockchain

## Autor

David Hernandez H.
