"""Provider principal bazat pe yfinance (Yahoo Finance). Nu inventează niciodată date lipsă."""
from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any

import yfinance as yf

from app.providers.base import (
    MarketDataProvider,
    ProviderUnavailableError,
    RateLimitExceededError,
    TickerNotFoundError,
    validate_ticker,
)

TIMEFRAME_TO_YF: dict[str, tuple[str, str]] = {
    "1L": ("1mo", "1d"),
    "6L": ("6mo", "1d"),
    "1A": ("1y", "1d"),
    "5A": ("5y", "1wk"),
    "MAX": ("max", "1mo"),
}


def _safe_float(val: Any) -> float | None:
    if val is None or isinstance(val, bool):
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    if math.isnan(num) or math.isinf(num):
        return None
    return num


def _normalize_currency(raw_curr: Any) -> str:
    val = str(raw_curr or "").upper().strip()
    if val in ("USD", "EUR", "RON"):
        return val
    return "USD"


def _classify_yf_exception(exc: Exception, ticker: str) -> None:
    msg = str(exc).lower()
    if "429" in msg or "too many requests" in msg or "rate limit" in msg:
        raise RateLimitExceededError("yfinance (Yahoo Finance)") from exc
    if "404" in msg or "not found" in msg or "no data found" in msg or "delisted" in msg:
        raise TickerNotFoundError(ticker, "yfinance") from exc
    raise ProviderUnavailableError("yfinance", str(exc)[:180]) from exc


def _infer_frequency(payment_count_last_year: int) -> str | None:
    if payment_count_last_year >= 10:
        return "Lunar"
    if payment_count_last_year >= 3:
        return "Trimestrial"
    if payment_count_last_year == 2:
        return "Semestrial"
    if payment_count_last_year == 1:
        return "Anual"
    return None


class YFinanceProvider(MarketDataProvider):
    name = "yfinance"

    def _get_ticker_info(self, symbol: str) -> dict[str, Any]:
        try:
            tk = yf.Ticker(symbol)
            info = tk.info or {}
            return dict(info)
        except Exception as exc:
            _classify_yf_exception(exc, symbol)
            return {}

    def get_quote(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        try:
            tk = yf.Ticker(symbol)
            info = tk.info or {}
            fast = getattr(tk, "fast_info", None)
        except Exception as exc:
            _classify_yf_exception(exc, symbol)
            return {}

        current_price = _safe_float(
            info.get("currentPrice")
            or info.get("regularMarketPrice")
            or (getattr(fast, "last_price", None) if fast is not None else None)
        )
        previous_close = _safe_float(
            info.get("previousClose")
            or info.get("regularMarketPreviousClose")
            or (getattr(fast, "previous_close", None) if fast is not None else None)
        )

        if current_price is None and not info.get("shortName") and not info.get("longName"):
            raise TickerNotFoundError(symbol, self.name)

        market_cap = _safe_float(
            info.get("marketCap")
            or (getattr(fast, "market_cap", None) if fast is not None else None)
        )
        market_cap_billions = round(market_cap / 1e9, 3) if market_cap is not None else None

        return {
            "ticker": symbol,
            "name": str(info.get("longName") or info.get("shortName") or symbol),
            "exchange": str(info.get("exchange") or info.get("fullExchangeName") or "") or None,
            "sector": str(info.get("sector") or "") or None,
            "country": str(info.get("country") or "") or None,
            "currency": _normalize_currency(info.get("currency")),
            "currentPrice": current_price,
            "previousClose": previous_close,
            "marketCapBillions": market_cap_billions,
            "week52Low": _safe_float(info.get("fiftyTwoWeekLow")),
            "week52High": _safe_float(info.get("fiftyTwoWeekHigh")),
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def get_history(self, ticker: str, timeframe: str = "1A") -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        tf = timeframe.upper() if timeframe.upper() in TIMEFRAME_TO_YF else "1A"
        period, interval = TIMEFRAME_TO_YF[tf]

        try:
            tk = yf.Ticker(symbol)
            hist = tk.history(period=period, interval=interval, auto_adjust=False)
            currency = "USD"
            try:
                fast = tk.fast_info
                currency = _normalize_currency(getattr(fast, "currency", None))
            except Exception:
                pass
        except Exception as exc:
            _classify_yf_exception(exc, symbol)
            return {}

        if hist is None or hist.empty:
            raise TickerNotFoundError(symbol, self.name)

        points: list[dict[str, Any]] = []
        for idx, row in hist.iterrows():
            close_val = _safe_float(row.get("Close"))
            if close_val is None:
                continue
            date_str = idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10]
            points.append({"date": date_str, "close": round(close_val, 4)})

        if not points:
            raise TickerNotFoundError(symbol, self.name)

        return {
            "ticker": symbol,
            "timeframe": tf,
            "currency": currency,
            "points": points,
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def get_fundamentals(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        try:
            tk = yf.Ticker(symbol)
            info = tk.info or {}
            fin_df = tk.financials
            cf_df = tk.cashflow
        except Exception as exc:
            _classify_yf_exception(exc, symbol)
            return {}

        if not info and (fin_df is None or fin_df.empty):
            raise TickerNotFoundError(symbol, self.name)

        roe_raw = _safe_float(info.get("returnOnEquity"))
        net_margin_raw = _safe_float(info.get("profitMargins"))
        fcf_raw = _safe_float(info.get("freeCashflow"))
        dte_raw = _safe_float(info.get("debtToEquity"))

        # Yahoo Finance oferă debtToEquity uneori în % (ex. 145 -> 1.45)
        debt_to_equity = round(dte_raw / 100, 2) if dte_raw is not None and dte_raw > 10 else dte_raw

        fundamentals = {
            "pe": _safe_float(info.get("trailingPE") or info.get("forwardPE")),
            "pb": _safe_float(info.get("priceToBook")),
            "ps": _safe_float(info.get("priceToSalesTrailing12Months")),
            "peg": _safe_float(info.get("pegRatio")),
            "evToEbitda": _safe_float(info.get("enterpriseToEbitda")),
            "roe": round(roe_raw * 100, 2) if roe_raw is not None else None,
            "roic": None,  # yfinance nu expune ROIC direct; nu inventăm
            "netMargin": round(net_margin_raw * 100, 2) if net_margin_raw is not None else None,
            "debtToEquity": debt_to_equity,
            "freeCashFlow": round(fcf_raw / 1e9, 3) if fcf_raw is not None else None,
        }

        financial_rows: list[dict[str, Any]] = []
        if fin_df is not None and not fin_df.empty:
            for col in list(fin_df.columns)[:5]:
                year = col.year if hasattr(col, "year") else int(str(col)[:4])
                rev = None
                ni = None
                fcf = None
                for key in ("Total Revenue", "Operating Revenue"):
                    if key in fin_df.index:
                        rev = _safe_float(fin_df.loc[key, col])
                        if rev is not None:
                            rev = round(rev / 1e6, 2)
                            break
                for key in ("Net Income", "Net Income Common Stockholders"):
                    if key in fin_df.index:
                        ni = _safe_float(fin_df.loc[key, col])
                        if ni is not None:
                            ni = round(ni / 1e6, 2)
                            break
                if cf_df is not None and not cf_df.empty and col in cf_df.columns:
                    if "Free Cash Flow" in cf_df.index:
                        fcf_val = _safe_float(cf_df.loc["Free Cash Flow", col])
                        if fcf_val is not None:
                            fcf = round(fcf_val / 1e6, 2)
                financial_rows.append(
                    {
                        "year": year,
                        "revenue": rev,
                        "netIncome": ni,
                        "freeCashFlow": fcf,
                    }
                )
            financial_rows.sort(key=lambda r: r["year"])

        return {
            "ticker": symbol,
            "descriptionRo": str(info.get("longBusinessSummary") or "") or None,
            "fundamentals": fundamentals,
            "financials": financial_rows,
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def get_dividends(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        try:
            tk = yf.Ticker(symbol)
            info = tk.info or {}
            div_series = tk.dividends
        except Exception as exc:
            _classify_yf_exception(exc, symbol)
            return {}

        if not info and (div_series is None or div_series.empty):
            raise TickerNotFoundError(symbol, self.name)

        currency = _normalize_currency(info.get("currency"))
        yield_raw = _safe_float(info.get("dividendYield"))
        # yfinance 0.2.x returnează uneori dividendYield ca procent (2.45) sau fracție (0.0245)
        if yield_raw is not None and yield_raw < 0.25:
            yield_percent = round(yield_raw * 100, 2)
        elif yield_raw is not None:
            yield_percent = round(yield_raw, 2)
        else:
            yield_percent = None

        annual_div = _safe_float(info.get("dividendRate"))
        payout_raw = _safe_float(info.get("payoutRatio"))
        payout_ratio = round(payout_raw * 100, 2) if payout_raw is not None else None

        history_records: list[dict[str, Any]] = []
        payment_months: set[int] = set()
        recent_count = 0
        cagr_5y: float | None = None
        consecutive_years: int | None = None

        if div_series is not None and not div_series.empty:
            now_ts = datetime.now(timezone.utc).timestamp()
            one_year_ago = now_ts - 365 * 86400
            by_year: dict[int, float] = {}

            for idx, amount in div_series.tail(24).items():
                amt = _safe_float(amount)
                if amt is None or amt <= 0:
                    continue
                date_str = idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10]
                history_records.append(
                    {
                        "exDate": date_str,
                        "payDate": date_str,
                        "amountPerShare": round(amt, 4),
                        "currency": currency,
                    }
                )
                if hasattr(idx, "timestamp") and idx.timestamp() >= one_year_ago:
                    recent_count += 1
                    payment_months.add(idx.month)

            # Agregare anuală completă pentru CAGR 5 ani și ani consecutivi
            for idx, amount in div_series.items():
                amt = _safe_float(amount)
                if amt is None or amt <= 0 or not hasattr(idx, "year"):
                    continue
                by_year[idx.year] = by_year.get(idx.year, 0.0) + amt

            sorted_years = sorted(by_year.keys())
            if len(sorted_years) >= 6:
                end_y = sorted_years[-2]  # ultimul an fiscal complet
                start_y = end_y - 5
                if start_y in by_year and by_year[start_y] > 0 and by_year[end_y] > 0:
                    cagr_5y = round(((by_year[end_y] / by_year[start_y]) ** (1 / 5) - 1) * 100, 2)

            if len(sorted_years) >= 2:
                streak = 0
                prev_years = sorted_years[:-1]
                for i in range(len(prev_years) - 1, 0, -1):
                    if by_year[prev_years[i]] >= by_year[prev_years[i - 1]]:
                        streak += 1
                    else:
                        break
                consecutive_years = streak

        ex_epoch = _safe_float(info.get("exDividendDate"))
        next_ex_date = (
            datetime.fromtimestamp(ex_epoch, tz=timezone.utc).strftime("%Y-%m-%d")
            if ex_epoch is not None and ex_epoch > 0
            else None
        )

        pays_dividend = bool(
            (annual_div is not None and annual_div > 0) or len(history_records) > 0
        )

        return {
            "ticker": symbol,
            "dividend": {
                "paysDividend": pays_dividend,
                "yieldPercent": yield_percent,
                "annualDividendPerShare": annual_div,
                "payoutRatio": payout_ratio,
                "fcfPayoutRatio": None,
                "cagr5Y": cagr_5y,
                "consecutiveGrowthYears": consecutive_years,
                "frequency": _infer_frequency(recent_count),
                "nextExDate": next_ex_date,
                "nextPayDate": None,
                "paymentMonths": sorted(payment_months),
                "history": list(reversed(history_records)),
            },
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def search(self, query: str) -> list[dict[str, Any]]:
        cleaned = (query or "").strip()
        if not cleaned:
            return []
        try:
            search_obj = yf.Search(cleaned, max_results=10)
            quotes = getattr(search_obj, "quotes", []) or []
        except Exception as exc:
            _classify_yf_exception(exc, cleaned)
            return []

        results: list[dict[str, Any]] = []
        for item in quotes:
            sym = str(item.get("symbol") or "").strip().upper()
            if not sym:
                continue
            results.append(
                {
                    "ticker": sym,
                    "name": str(item.get("longname") or item.get("shortname") or sym),
                    "exchange": str(item.get("exchDisp") or item.get("exchange") or "") or None,
                    "sector": str(item.get("sector") or "") or None,
                    "country": None,
                    "quoteType": str(item.get("quoteType") or "") or None,
                }
            )
        return results
