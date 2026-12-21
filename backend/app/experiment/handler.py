from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response

from app.experiment import service
from app.experiment.model import StudyAnswer, StudyResults, StudySession, StudyStart
from app.platform import config, ratelimit, signing
from app.platform.apperr import ProblemError, not_found

router = APIRouter(prefix="/experiment")


def _participant(request: Request) -> UUID:
    session_id = signing.read("experiment", signing.bearer(request))
    if session_id is None:
        raise not_found()
    ratelimit.hit("token", str(session_id), config.REQUESTS_PER_TOKEN_MINUTE, window_s=60)
    return session_id


SessionId = Annotated[UUID, Depends(_participant)]


@router.post("/sessions", status_code=201)
def join(request: Request, start: StudyStart) -> StudySession:
    if not start.adult or start.consent_version != config.EXPERIMENT_CONSENT_VERSION:
        raise ProblemError("consent-required", "Please read and accept the text first.")
    ratelimit.hit("study", request.state.client_ip, config.STUDY_SESSIONS_PER_VISITOR_HOUR)
    return service.join()


@router.get("/session")
def resume(session_id: SessionId) -> StudySession:
    return service.resume(session_id)


@router.post("/answers", status_code=201)
def answer(session_id: SessionId, given: StudyAnswer, response: Response) -> StudyAnswer:
    counted, new = service.record(session_id, given)
    if not new:
        response.status_code = 200
    return counted


@router.get("/results")
def results() -> StudyResults:
    return service.results()
