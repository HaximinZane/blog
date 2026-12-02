from fastapi import APIRouter
from datetime import datetime,UTC

router = APIRouter(tags=["health-check"])

@router.get("/health",operation_id="healthCheck")
def health():
    return {"status" : "ok","time" : str(datetime.now(UTC))[0:-16] + " (UTC)"}