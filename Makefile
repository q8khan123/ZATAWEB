.PHONY: help up down logs build backend frontend test clean

help:
	@echo "Writer Hunt Pro — make targets"
	@echo "  make up         Build & start the full stack (docker compose)"
	@echo "  make down       Stop the stack"
	@echo "  make logs       Tail container logs"
	@echo "  make backend    Run backend locally (uvicorn, reload)"
	@echo "  make frontend   Run frontend locally (vite dev)"
	@echo "  make test       Run backend smoke + network integration tests"
	@echo "  make clean      Remove build artifacts & volumes"

up:
	docker compose up --build

down:
	docker compose down

logs:
	docker compose logs -f

build:
	docker compose build

backend:
	cd backend && . .venv/bin/activate && uvicorn app.main:app --reload --port 8000

frontend:
	cd frontend && npm run dev

test:
	cd backend && . .venv/bin/activate && python smoke_test.py && python net_test.py

clean:
	docker compose down -v --remove-orphans || true
	rm -rf frontend/dist backend/.venv frontend/node_modules
