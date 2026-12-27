"""Authenticated, opt-in study challenges. Tokens are submitted only in bodies."""
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Response

from backend.middleware import CurrentSession, require_user
from backend.services.peer_study import (
    AcceptChallenge,
    CreateChallenge,
    InviteLookup,
    PeerStudyError,
    SharedGoal,
    peer_study_service,
)

router = APIRouter(prefix="/peer-study", tags=["Peer study"])


async def peer_account(
    response: Response,
    current: Annotated[CurrentSession, Depends(require_user)],
    account: Annotated[str, Header(alias="X-Peer-Account")],
) -> str:
    """Reject requests started under a different signed-in account."""
    response.headers["Cache-Control"] = "no-store"
    if current.account.id != account:
        raise HTTPException(status_code=412, detail="Your signed-in account has changed.")
    return current.account.id


PeerAccount = Annotated[str, Depends(peer_account)]


def unavailable(error: PeerStudyError) -> HTTPException:
    """Translate a guarded operation failure without exposing account details."""
    return HTTPException(status_code=404, detail=str(error))


@router.get("/challenges")
async def list_challenges(account: PeerAccount) -> dict[str, object]:
    return {"challenges": await peer_study_service.list(account)}


@router.post("/challenges")
async def create_challenge(payload: CreateChallenge, account: PeerAccount) -> dict[str, str]:
    try:
        return await peer_study_service.create(account, payload)
    except PeerStudyError as error:
        raise unavailable(error) from error


@router.post("/preview")
async def preview_invitation(payload: InviteLookup, account: PeerAccount) -> dict[str, object]:
    try:
        return await peer_study_service.preview(account, payload.token)
    except PeerStudyError as error:
        raise unavailable(error) from error


@router.post("/accept")
async def accept_invitation(payload: AcceptChallenge, account: PeerAccount) -> dict[str, bool]:
    try:
        await peer_study_service.accept(account, payload)
    except PeerStudyError as error:
        raise unavailable(error) from error
    return {"ok": True}


@router.put("/challenges/{challenge_id}/goal")
async def update_goal(challenge_id: str, payload: SharedGoal, account: PeerAccount) -> dict[str, bool]:
    try:
        await peer_study_service.update_goal(account, challenge_id, payload)
    except PeerStudyError as error:
        raise unavailable(error) from error
    return {"ok": True}


@router.delete("/challenges/{challenge_id}")
async def revoke_challenge(challenge_id: str, account: PeerAccount) -> dict[str, bool]:
    try:
        await peer_study_service.revoke(account, challenge_id)
    except PeerStudyError as error:
        raise unavailable(error) from error
    return {"ok": True}
