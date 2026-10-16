# FormFit India — developer shortcuts
.PHONY: help backend-install backend-run backend-test frontend-install frontend-run frontend-build test db-setup db-migrate db-revision db-current

help:
	@echo "FormFit India"
	@echo "  make backend-install   - create venv and install backend deps"
	@echo "  make backend-run       - run the FastAPI dev server"
	@echo "  make backend-test      - run backend tests"
	@echo "  make frontend-install  - install frontend deps"
	@echo "  make frontend-run      - run the Vite dev server"
	@echo "  make frontend-build    - type-check and build the frontend"
	@echo "  make test              - run backend tests"
	@echo ""
	@echo "  make db-setup          - create PostgreSQL role+database and migrate"
	@echo "  make db-migrate        - apply migrations to the database (alembic upgrade head)"
	@echo "  make db-revision       - autogenerate a migration (m=\"message\")"
	@echo "  make db-current        - show the applied migration revision"

backend-install:
	cd backend && python3.12 -m venv venv && ./venv/bin/pip install --upgrade pip && ./venv/bin/pip install -r requirements.txt

backend-run:
	cd backend && ./venv/bin/uvicorn app.main:app --reload

backend-test:
	cd backend && ./venv/bin/python -m pytest

frontend-install:
	cd frontend && npm install

frontend-run:
	cd frontend && npm run dev

frontend-build:
	cd frontend && npm run build

test: backend-test

# --- Database (PostgreSQL metadata store) ---
db-setup:
	./scripts/db_setup.sh

db-migrate:
	cd backend && ./venv/bin/alembic upgrade head

db-revision:
	@if [ -z "$(m)" ]; then echo 'Usage: make db-revision m="describe change"'; exit 1; fi
	cd backend && ./venv/bin/alembic revision --autogenerate -m "$(m)"

db-current:
	cd backend && ./venv/bin/alembic current
