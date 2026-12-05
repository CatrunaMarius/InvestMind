"""Scheme Pydantic v2 stricte pentru endpoint-urile de piață, dividende, portofoliu și chei AI."""
from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator

CurrencyCode = Literal["USD", "EUR", "RON"]
TimeframeKey = Literal["1L", "6L", "1A", "5A", "MAX"]
TransactionType = Literal["BUY", "SELL"]


class PricePoint(BaseModel):
    date: str
    close: float


class QuoteResponse(BaseModel):
    ticker: str
    name: str
    exchange: str | None = None
    sector: str | None = None
    country: str | None = None
    currency: CurrencyCode = "USD"
    currentPrice: float | None = None
    previousClose: float | None = None
    marketCapBillions: float | None = None
    week52Low: float | None = None
    week52High: float | None = None
    source: str
    lastUpdated: str
    fromCache: bool = False


class HistoryResponse(BaseModel):
    ticker: str
    timeframe: TimeframeKey
    currency: CurrencyCode = "USD"
    points: list[PricePoint]
    source: str
    lastUpdated: str
    fromCache: bool = False


class FundamentalMetricsModel(BaseModel):
    pe: float | None = None
    pb: float | None = None
    ps: float | None = None
    peg: float | None = None
    evToEbitda: float | None = None
    roe: float | None = None
    roic: float | None = None
    netMargin: float | None = None
    debtToEquity: float | None = None
    freeCashFlow: float | None = None


class AnnualFinancialRowModel(BaseModel):
    year: int
    revenue: float | None = None
    netIncome: float | None = None
    freeCashFlow: float | None = None


class FundamentalsResponse(BaseModel):
    ticker: str
    descriptionRo: str | None = None
    fundamentals: FundamentalMetricsModel
    financials: list[AnnualFinancialRowModel]
    source: str
    lastUpdated: str
    fromCache: bool = False


class DividendPaymentRecordModel(BaseModel):
    exDate: str
    payDate: str
    amountPerShare: float
    currency: CurrencyCode = "USD"


class DividendInfoModel(BaseModel):
    paysDividend: bool
    yieldPercent: float | None = None
    annualDividendPerShare: float | None = None
    payoutRatio: float | None = None
    fcfPayoutRatio: float | None = None
    cagr5Y: float | None = None
    consecutiveGrowthYears: int | None = None
    frequency: Literal["Trimestrial", "Anual", "Semestrial", "Lunar"] | None = None
    nextExDate: str | None = None
    nextPayDate: str | None = None
    paymentMonths: list[int] = Field(default_factory=list)
    history: list[DividendPaymentRecordModel] = Field(default_factory=list)


class DividendsResponse(BaseModel):
    ticker: str
    dividend: DividendInfoModel
    source: str
    lastUpdated: str
    fromCache: bool = False


class SearchMatch(BaseModel):
    ticker: str
    name: str
    exchange: str | None = None
    sector: str | None = None
    country: str | None = None
    quoteType: str | None = None


class SearchResponse(BaseModel):
    query: str
    results: list[SearchMatch]
    source: str
    lastUpdated: str
    fromCache: bool = False


class TransactionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str | None = Field(default=None, max_length=128)
    ticker: str = Field(min_length=1, max_length=16)
    type: TransactionType
    quantity: float = Field(gt=0, le=1_000_000_000)
    price: float = Field(gt=0, le=10_000_000)
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    commission: float = Field(default=0.0, ge=0, le=1_000_000)
    currency: CurrencyCode = "USD"
    notes: str = Field(default="", max_length=300)

    @field_validator("ticker")
    @classmethod
    def normalize_ticker(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not cleaned:
            raise ValueError("Simbolul (ticker) nu poate fi gol.")
        return cleaned


class TransactionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ticker: str = Field(min_length=1, max_length=16)
    type: TransactionType
    quantity: float = Field(gt=0, le=1_000_000_000)
    price: float = Field(gt=0, le=10_000_000)
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    commission: float = Field(default=0.0, ge=0, le=1_000_000)
    currency: CurrencyCode = "USD"
    notes: str = Field(default="", max_length=300)

    @field_validator("ticker")
    @classmethod
    def normalize_ticker(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not cleaned:
            raise ValueError("Simbolul (ticker) nu poate fi gol.")
        return cleaned


class TransactionRecord(BaseModel):
    id: str
    owner_id: str
    ticker: str
    type: TransactionType
    quantity: float
    price: float
    date: str
    commission: float
    currency: CurrencyCode
    notes: str
    created_at: str
    updated_at: str


class ApiKeyUpsertRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    api_key: str = Field(min_length=8, max_length=512)

    @field_validator("api_key")
    @classmethod
    def validate_no_control_chars(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 8:
            raise ValueError("Cheia API trebuie să conțină minim 8 caractere.")
        if any(ch in cleaned for ch in ("\r", "\n", "\0", "\t")):
            raise ValueError("Cheia API conține caractere de control nepermise.")
        return cleaned


class ApiKeyStatusResponse(BaseModel):
    provider: str
    has_key: bool
    masked_preview: str | None = None
    updated_at: str | None = None


AlertCondition = Literal[
    "BELOW",
    "ABOVE",
    "DAILY_CHANGE",
    "DIVIDEND_ANNOUNCED",
    "EARNINGS_UPCOMING",
    "ALLOCATION_DRIFT",
]


class PriceAlertCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str | None = Field(default=None, max_length=128)
    ticker: str = Field(min_length=1, max_length=16)
    condition: AlertCondition
    target_price: float = Field(gt=0, le=10_000_000)
    currency: CurrencyCode = "USD"
    active: bool = True
    note: str = Field(default="", max_length=300)
    created_at: str | None = Field(default=None, max_length=64)
    acknowledged_at: str | None = Field(default=None, max_length=64)

    @field_validator("ticker")
    @classmethod
    def normalize_alert_ticker(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not cleaned:
            raise ValueError("Simbolul (ticker) nu poate fi gol.")
        return cleaned


class PriceAlertUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ticker: str = Field(min_length=1, max_length=16)
    condition: AlertCondition
    target_price: float = Field(gt=0, le=10_000_000)
    currency: CurrencyCode = "USD"
    active: bool = True
    note: str = Field(default="", max_length=300)
    acknowledged_at: str | None = Field(default=None, max_length=64)

    @field_validator("ticker")
    @classmethod
    def normalize_alert_update_ticker(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not cleaned:
            raise ValueError("Simbolul (ticker) nu poate fi gol.")
        return cleaned


class PriceAlertRecord(BaseModel):
    id: str
    owner_id: str
    ticker: str
    condition: AlertCondition
    target_price: float
    currency: CurrencyCode
    active: bool
    note: str
    created_at: str
    acknowledged_at: str | None = None
