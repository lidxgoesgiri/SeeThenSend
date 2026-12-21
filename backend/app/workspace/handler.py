from fastapi import APIRouter, Request

from app.order import service as orders
from app.photo import service as photos
from app.platform import config, ratelimit, signing
from app.workspace import service
from app.workspace.model import Settings, WorkspaceCreated
from app.workspace.service import Owner

router = APIRouter()


@router.post("/workspaces", status_code=201)
def create_workspace(request: Request) -> WorkspaceCreated:
    ratelimit.hit("workspace", request.state.client_ip, config.WORKSPACES_PER_VISITOR_HOUR)
    photos.drop_expired(limit=20)  # the sweep does this too, but expired photos should not have to wait for a schedule
    workspace_id, expires_at, rows = service.create()
    return WorkspaceCreated(
        workspace_token=signing.token("workspace", workspace_id),
        expires_at=expires_at,
        orders=[orders.view(o) for o in rows],
    )


@router.get("/store/settings")
def read_settings(owner: Owner) -> Settings:
    return Settings(**service.settings(owner))


@router.put("/store/settings")
def replace_settings(owner: Owner, new: Settings) -> Settings:
    service.change_settings(owner, new)
    return new
