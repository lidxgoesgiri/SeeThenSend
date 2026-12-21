from pydantic import BaseModel

from app.order.model import PhotoState
from app.tryon.model import TryOn


class PhotoAccepted(BaseModel):
    photo: PhotoState
    tryon: TryOn
