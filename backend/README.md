# InvestMind — Backend Python (FastAPI + yfinance)

Backend API pentru date bursiere reale (`yfinance` ca sursă principală, cu fallback către Financial Modeling Prep, Alpha Vantage și Finnhub), cache pe două niveluri (memorie + SQLite), portofoliu CRUD în SQLite și stocare criptată a cheilor API.

## Cerințe preliminare

- Python 3.11+
- `pip` și `venv`

## Instalare și configurare

1. Intră în folderul `backend/` și creează un mediu virtual:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

2. Copiază fișierul `.env.example` în `.env` și completează valorile dorite:

```bash
cp .env.example .env
```

Opțional, generează o cheie master Fernet pentru criptarea cheilor API:

```bash
python3 -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Pune valoarea rezultată în `INVESTMIND_ENCRYPTION_KEY=...` în `.env`.

## Pornirea serverului FastAPI

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Documentația interactivă OpenAPI / Swagger este disponibilă la:
- `http://localhost:8000/docs`

## Endpoint-uri principale

- `GET /quote/{ticker}` — cotație curentă și informații de bază (cache 3 min)
- `GET /history/{ticker}?timeframe=1L|6L|1A|5A|MAX` — istoric de prețuri (cache 5 min)
- `GET /fundamentals/{ticker}` — indicatori fundamentali și situații financiare anuale (cache 24h)
- `GET /dividends/{ticker}` — informații și istoric dividende (cache 24h)
- `GET /search?q=...` — căutare simboluri bursiere
- `GET /portfolio`, `POST /portfolio`, `PUT /portfolio/{tx_id}`, `DELETE /portfolio/{tx_id}` — operații CRUD pentru tranzacții în SQLite
- `GET /ai-keys`, `PUT /ai-keys/{provider}`, `DELETE /ai-keys/{provider}` — gestionare criptată (Fernet AES) a cheilor API (textul clar nu este returnat niciodată)

## Rularea testelor (`pytest`)

```bash
pytest -v
```
