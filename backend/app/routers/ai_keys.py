"""Rute pentru gestionarea securizată (criptată) a cheilor API AI și ale surselor de date, izolate pe utilizator."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.models.schemas import ApiKeyStatusResponse, ApiKeyUpsertRequest
from app.security.auth import AuthenticatedUser, require_authenticated_user
from app.security.crypto_vault import SUPPORTED_API_KEY_PROVIDERS, CryptoApiKeyVault

router = APIRouter(prefix="/ai-keys", tags=["Chei API criptate"])


def get_vault(request: Request) -> CryptoApiKeyVault:
    return request.app.state.vault


def _validate_provider(provider: str) -> str:
    pid = provider.strip().lower()
    if pid not in SUPPORTED_API_KEY_PROVIDERS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Furnizor necunoscut: {provider}. Permiși: {', '.join(SUPPORTED_API_KEY_PROVIDERS)}.",
        )
    return pid


@router.get("", response_model=list[ApiKeyStatusResponse])
def list_api_keys(
    user: AuthenticatedUser = Depends(require_authenticated_user),
    vault: CryptoApiKeyVault = Depends(get_vault),
) -> list[dict]:
    """Returnează exclusiv statusul și o previzualizare mascată pentru utilizatorul curent."""
    return vault.list_statuses(owner_id=user.owner_id)


@router.put("/{provider}", response_model=ApiKeyStatusResponse)
def store_api_key(
    provider: str,
    payload: ApiKeyUpsertRequest,
    user: AuthenticatedUser = Depends(require_authenticated_user),
    vault: CryptoApiKeyVault = Depends(get_vault),
) -> dict:
    pid = _validate_provider(provider)
    try:
        return vault.save_key(pid, payload.api_key, owner_id=user.owner_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.delete("/{provider}", status_code=status.HTTP_204_NO_CONTENT)
def remove_api_key(
    provider: str,
    user: AuthenticatedUser = Depends(require_authenticated_user),
    vault: CryptoApiKeyVault = Depends(get_vault),
) -> None:
    pid = _validate_provider(provider)
    vault.delete_key(pid, owner_id=user.owner_id)
