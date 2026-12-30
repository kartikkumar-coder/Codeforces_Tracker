"""Public support contact and private account-scoped conversations."""
from __future__ import annotations

import sys
from typing import Literal, TypeVar
from uuid import UUID

from fastapi import APIRouter, HTTPException, Path, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from backend.config import get_settings
from backend.middleware import require_admin, require_user
from backend.services.support_contact import public_support_email
from backend.services.auth import auth_service
from backend.services.support_conversations import SupportError, support_service
from backend.services.notifications import now_seconds
from backend.services.workflow_watchdog import read_heartbeat_status, read_workflow_incidents

router = APIRouter(prefix="/support", tags=["support"])
PRIVATE = {"Cache-Control": "no-store", "Vary": "Cookie"}
UUID_PATTERN = r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
_Model = TypeVar("_Model", bound=BaseModel)


class SupportPayload(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)

    @field_validator("*", mode="after")
    @classmethod
    def reject_controls(cls, value: object) -> object:
        if isinstance(value, str) and any(ord(char) < 32 and char not in "\n\t" or ord(char) == 127 for char in value):
            raise ValueError("Invalid control character.")
        return value


class RequestIdPayload(SupportPayload):
    requestId: str = Field(pattern=UUID_PATTERN)

    @field_validator("requestId")
    @classmethod
    def normalize_id(cls, value: str) -> str:
        return str(UUID(value))


class CreateConversation(RequestIdPayload):
    category: Literal["account", "practice", "payment", "other"]
    subject: str = Field(min_length=1, max_length=120)
    message: str = Field(min_length=1, max_length=4000)

    @field_validator("subject")
    @classmethod
    def single_line_subject(cls, value: str) -> str:
        if "\n" in value or "\t" in value:
            raise ValueError("Subject must be a single line.")
        return value


class MessagePayload(RequestIdPayload):
    message: str = Field(min_length=1, max_length=4000)
    revision: int = Field(ge=1, le=9_007_199_254_740_991)


class ClosePayload(SupportPayload):
    revision: int = Field(ge=1, le=9_007_199_254_740_991)


async def _actor(request: Request, admin: bool, mutation: bool = False) -> str:
    try:
        current = await (require_admin(request) if admin else require_user(request))
    except HTTPException as exc:
        raise HTTPException(exc.status_code, exc.detail, headers=PRIVATE) from None
    if request.headers.get("x-support-account") != current.account.id:
        raise HTTPException(412, "Account changed. Refresh and try again.", headers=PRIVATE)
    if mutation:
        origin = request.headers.get("origin")
        expected = f"{request.url.scheme}://{request.url.netloc}"
        settings = get_settings()
        local_origins = settings.cors_origins if sys.platform != "emscripten" and settings.environment.lower() == "development" else []
        if not origin or (origin != expected and origin not in local_origins):
            raise HTTPException(403, "Invalid request origin.", headers=PRIVATE)
    return current.account.id


async def _payload(request: Request, model: type[_Model]) -> _Model:
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(415, "JSON is required.", headers=PRIVATE)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > 32768:
            raise HTTPException(413, "Request is too large.", headers=PRIVATE)
        body.extend(chunk)
    try:
        return model.model_validate_json(bytes(body))
    except (ValidationError, ValueError, UnicodeError):
        raise HTTPException(422, "Invalid support request.", headers=PRIVATE) from None


def _error(exc: SupportError) -> HTTPException:
    return HTTPException(exc.status, exc.message, headers=PRIVATE)

@router.get("")
async def support(response: Response) -> dict[str, str | None]:
    """Expose no account, provider or other environment settings."""
    response.headers["Cache-Control"] = "no-store"
    return {"email": public_support_email()}


async def _list(
    request: Request, response: Response, admin: bool, offset: int, needs_reply: bool | None = None,
) -> dict:
    actor = await _actor(request, admin)
    try:
        conversations = await support_service.list(actor, admin, offset, needs_reply)
    except SupportError as exc:
        raise _error(exc) from exc
    response.headers.update(PRIVATE)
    return {"conversations": conversations}


async def _detail(request: Request, response: Response, conversation_id: str, admin: bool) -> dict:
    actor = await _actor(request, admin)
    try:
        result = await support_service.detail(str(UUID(conversation_id)), actor, admin)
    except SupportError as exc:
        raise _error(exc) from exc
    response.headers.update(PRIVATE)
    return result


async def _message(request: Request, response: Response, conversation_id: str, admin: bool) -> dict:
    actor = await _actor(request, admin, True)
    payload = await _payload(request, MessagePayload)
    try:
        result = await support_service.add_message(
            str(UUID(conversation_id)), actor, payload.requestId, payload.message, payload.revision, admin,
        )
    except SupportError as exc:
        raise _error(exc) from exc
    response.headers.update(PRIVATE)
    return result


async def _close(request: Request, response: Response, conversation_id: str, admin: bool) -> dict:
    actor = await _actor(request, admin, True)
    payload = await _payload(request, ClosePayload)
    try:
        result = await support_service.close(str(UUID(conversation_id)), actor, payload.revision, admin)
    except SupportError as exc:
        raise _error(exc) from exc
    response.headers.update(PRIVATE)
    return result


@router.get("/conversations")
async def list_conversations(request: Request, response: Response, offset: int = Query(0, ge=0, le=1_000_000)) -> dict:
    return await _list(request, response, False, offset)


@router.post("/conversations")
async def create_conversation(request: Request, response: Response) -> dict:
    actor = await _actor(request, False, True)
    payload = await _payload(request, CreateConversation)
    try:
        result = await support_service.create(actor, payload.requestId, payload.category, payload.subject, payload.message)
    except SupportError as exc:
        raise _error(exc) from exc
    response.headers.update(PRIVATE)
    return result


@router.get("/conversations/{conversation_id}")
async def get_conversation(request: Request, response: Response, conversation_id: str = Path(pattern=UUID_PATTERN)) -> dict:
    return await _detail(request, response, conversation_id, False)


@router.post("/conversations/{conversation_id}/messages")
async def add_message(request: Request, response: Response, conversation_id: str = Path(pattern=UUID_PATTERN)) -> dict:
    return await _message(request, response, conversation_id, False)


@router.post("/conversations/{conversation_id}/close")
async def close_conversation(request: Request, response: Response, conversation_id: str = Path(pattern=UUID_PATTERN)) -> dict:
    return await _close(request, response, conversation_id, False)


@router.get("/admin/workflow-status")
async def admin_workflow_status(request: Request, response: Response) -> dict:
    await _actor(request, True)
    response.headers.update(PRIVATE)
    try:
        workflows = await read_heartbeat_status(auth_service.database, now_seconds())
        incidents = await read_workflow_incidents(auth_service.database)
    except Exception:
        raise HTTPException(503, "Workflow status is unavailable. Try again later.", headers=PRIVATE) from None
    return {"workflows": workflows, "incidents": incidents}


@router.get("/admin/conversations")
async def admin_list_conversations(
    request: Request, response: Response, offset: int = Query(0, ge=0, le=1_000_000),
    needs_reply: bool | None = None,
) -> dict:
    return await _list(request, response, True, offset, needs_reply)


@router.get("/admin/conversations/{conversation_id}")
async def admin_get_conversation(request: Request, response: Response, conversation_id: str = Path(pattern=UUID_PATTERN)) -> dict:
    return await _detail(request, response, conversation_id, True)


@router.post("/admin/conversations/{conversation_id}/messages")
async def admin_add_message(request: Request, response: Response, conversation_id: str = Path(pattern=UUID_PATTERN)) -> dict:
    return await _message(request, response, conversation_id, True)


@router.post("/admin/conversations/{conversation_id}/close")
async def admin_close_conversation(request: Request, response: Response, conversation_id: str = Path(pattern=UUID_PATTERN)) -> dict:
    return await _close(request, response, conversation_id, True)
