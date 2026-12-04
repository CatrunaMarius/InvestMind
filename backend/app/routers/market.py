"""Rute API pentru cotații, istoric, date fundamentale, dividende și căutare."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request

from app.models.schemas import (
    DividendsResponse,
    FundamentalsResponse,
    HistoryResponse,
    QuoteResponse,
    SearchResponse,
    TimeframeKey,
)
from app.providers.router import MarketDataService

router = APIRouter(tags=["Date piață"])


def get_market_service(request: Request) -> MarketDataService:
    return request.app.state.market_service


@router.get("/quote/{ticker}", response_model=QuoteResponse)
def get_quote(
    ticker: str,
    service: MarketDataService = Depends(get_market_service),
) -> dict:
    return service.get_quote(ticker)


@router.get("/history/{ticker}", response_model=HistoryResponse)
def get_history(
    ticker: str,
    timeframe: TimeframeKey = Query(default="1A"),
    service: MarketDataService = Depends(get_market_service),
) -> dict:
    return service.get_history(ticker, timeframe)


@router.get("/fundamentals/{ticker}", response_model=FundamentalsResponse)
def get_fundamentals(
    ticker: str,
    service: MarketDataService = Depends(get_market_service),
) -> dict:
    return service.get_fundamentals(ticker)


@router.get("/dividends/{ticker}", response_model=DividendsResponse)
def get_dividends(
    ticker: str,
    service: MarketDataService = Depends(get_market_service),
) -> dict:
    return service.get_dividends(ticker)


@router.get("/search", response_model=SearchResponse)
def search_tickers(
    q: str = Query(default="", max_length=64),
    service: MarketDataService = Depends(get_market_service),
) -> dict:
    return service.search(q)
