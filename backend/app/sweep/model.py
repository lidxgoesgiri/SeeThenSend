from pydantic import BaseModel


class SweepReport(BaseModel):
    images_deleted: int
    workspaces_deleted: int
    uploads_deleted: int
    rules_applied: int
    advanced: int
    duration_ms: int
