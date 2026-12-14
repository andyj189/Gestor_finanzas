# FinanceFlow

Gestor personal de finanzas con frontend HTML/CSS/JavaScript, API FastAPI y MySQL.

## Preparar y ejecutar el backend

Requiere Python 3.12 y una base MySQL configurada en `backend/.env`. No publiques ese archivo.

```powershell
Set-Location .\backend
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload
```

La migración incorpora metadatos de categorías, método de pago/notas en movimientos y la tabla de presupuestos mensuales. Antes de aplicarla a una base existente, realiza un respaldo.

## Ejecutar el frontend

En otra terminal, desde la raíz del proyecto:

```powershell
python -m http.server 5500 --bind 127.0.0.1 --directory .\frontend
```

Abre `http://127.0.0.1:5500/HTML/login.html`. El backend acepta ese origen local mediante la configuración CORS predeterminada.

El dashboard muestra el avance de las metas de ahorro. En Reportes puedes filtrar por periodo y descargar el resumen en Excel o PDF.

## Comprobaciones

```powershell
Set-Location .\backend
python -m unittest discover -s tests -v
alembic current
```

La prueba unitaria usa SQLite en memoria para validar cálculos y aislamiento de presupuestos, y no modifica la base MySQL configurada.
