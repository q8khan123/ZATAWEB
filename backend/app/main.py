"""Writer Hunt Pro — FastAPI application entrypoint."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import ORJSONResponse

from app import __version__
from app.api import routes_analytics, routes_market, routes_ws
from app.config import settings
from app.logging_config import configure_logging, get_logger
from app.services.broadcaster import broadcaster
from app.services.db import database
from app.services.pipeline import pipeline
from app.services.redis_client import redis_mirror

configure_logging()
log = get_logger("main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    log.info("Starting Writer Hunt Pro v%s", __version__)
    await redis_mirror.connect()
    await database.connect()
    await pipeline.start()
    try:
        yield
    finally:
        await pipeline.stop()
        await database.close()
        await redis_mirror.close()
        log.info("Shutdown complete")


app = FastAPI(
    title="Writer Hunt Pro API",
    version=__version__,
    description="Real-time option-writer analytics for Nifty & BankNifty.",
    default_response_class=ORJSONResponse,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(routes_market.router)
app.include_router(routes_analytics.router)
app.include_router(routes_ws.router)


@app.get("/", tags=["meta"])
async def root() -> dict:
    return {
        "name": "Writer Hunt Pro",
        "version": __version__,
        "data_source": pipeline.source_name,
        "docs": "/docs",
    }


@app.get("/health", tags=["meta"])
async def health() -> dict:
    return {
        "status": "ok",
        "data_source": pipeline.source_name,
        "ws_clients": broadcaster.count,
        "symbols": settings.indices,
    }
