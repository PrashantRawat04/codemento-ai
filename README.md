# CodeMento

CodeMento is a coding practice and learning workspace based on the attached synopsis. It separates the React frontend, Python API, learning content and container configuration. The initial experience includes a problem browser, Monaco editor, standard input, compiler output, and a Gemini tutor that can use the local learning notes as retrieval context.

## Project layout

```text
frontend/                 React + Vite + Monaco editor
backend/app/api/           FastAPI routes
backend/app/services/      Judge0 execution and Gemini/RAG integrations
backend/app/data/          Editable starter problems and tutor notes
infra/                     PostgreSQL + API + frontend Docker Compose
```

Problem content lives in `backend/app/data/problems.json`; tutor reference content lives in `backend/app/data/learning_notes.md` and `backend/app/data/learning_library.md`; and the language picker’s setup catalogue lives in `backend/app/data/languages.json`. These are data files loaded by the backend and can be edited without changing UI components. The challenge catalogue now has 20 compiler problems with language-specific starter scaffolds and multiple examples; the ten new challenges also have private server-side test cases. The challenge browser supports text search and difficulty filters, and the daily challenge rotates automatically. When Judge0 is connected, compiler languages and IDs come from that instance. Compiler output and run metadata are stored in PostgreSQL.

## Start with Docker

1. Copy `backend/.env.example` to `backend/.env`.
2. The example uses the public Judge0 CE endpoint for a quick demo. For reliable or production use, set `JUDGE0_BASE_URL` to your own Judge0 CE or provider endpoint. For a self-hosted instance that requires a token, set `JUDGE0_API_KEY` and `JUDGE0_AUTH_HEADER` (typically `X-Auth-Token`). For RapidAPI, set its key in `JUDGE0_API_KEY`, its host in `JUDGE0_RAPIDAPI_HOST`, and `JUDGE0_AUTH_HEADER=X-RapidAPI-Key`.
3. Add a Google AI Studio key to `GEMINI_API_KEY`. Keep this value in the backend environment only.
4. From the project root, run `docker compose -f infra/docker-compose.yml up --build`.
5. Open the app at `http://localhost:5173`; the API docs are at `http://localhost:8000/docs`.

Sign-up and sign-in use server-side accounts, salted password hashes, signed HTTP-only sessions, and persistent account rate limits. Local mode works without a mail server; it auto-verifies new local accounts and keeps recovery email disabled. Configure SMTP to enable email verification and password recovery. For a typical SMTP provider, set `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and `SMTP_USE_TLS=true`. For implicit TLS on port 465, use `SMTP_USE_SSL=true` and `SMTP_USE_TLS=false`. Password reset emails contain a one-time link that expires after 30 minutes. Keep all SMTP credentials in `backend/.env`, never in frontend settings. The local setup stores users and progress in SQLite by default; configure PostgreSQL for a shared deployment. Set a private `SESSION_SECRET` and turn `SESSION_COOKIE_SECURE=true` on HTTPS. Drafts, saved challenges, quiz scores, and submissions sync to the signed-in account. No service keys are exposed in the frontend bundle.

## Start without Docker

Use Python 3.10 or newer. Create `backend/.env` from the example and set `DATABASE_URL` to a PostgreSQL connection string, or leave the default SQLite URL for local exploration. In one terminal, install `backend/requirements-rag.txt` and run `uvicorn app.main:app --reload` from the `backend/` directory. The first tutor request downloads the configured embedding model if it is not cached. In another terminal, run `npm install` and `npm run dev` from `frontend/`. The Vite dev server proxies `/api` requests to `http://127.0.0.1:8000`; set `API_PROXY_TARGET` if you run the API elsewhere. The frontend defaults to the current site origin, so it works on whichever localhost port Vite selects.

## Services and retrieval

- **Execution:** Judge0 supplies compiler language IDs, compiler diagnostics, program output, execution time and memory information. The app sends source code to Judge0 from the backend.
- **Tutor:** Gemini receives the question, current code, language, problem title and recent conversation. Its API key stays server-side. The model can explain compiler messages and give progressive hints.
- **Gemini resilience:** On a transient `503`, the backend retries with jittered backoff and then tries `GEMINI_FALLBACK_MODEL` (defaults to `gemini-3.5-flash-lite`). Set both model IDs to models enabled for your Google AI Studio project. A `503` can still occur if both models are temporarily unavailable; the fallback improves availability but cannot control Google's service capacity.
- **RAG:** LangChain splits both Markdown library files into passages, embeds them with `BAAI/bge-small-en-v1.5` through FastEmbed's ONNX runtime, and retrieves matching passages from FAISS. The library contains 73 focused lesson sections. RAG is enabled by default. The first tutor request downloads the model if needed and builds the local index; Vercel uses its writable `/tmp` directory and Docker/local deployments use the configured cache. The index is rebuilt when the notes or model change. Set `RAG_ENABLED=false` to use the lightweight keyword fallback. The health endpoint reports the retrieval mode and last fallback error.
- **Personalized learning:** `/learning/dashboard` derives topic progress, recommended next challenges, 14-day activity, stats, and badges from the current account's compiler and quiz history. The Learning Paths screen also reports library size and retrieval settings.
- **Persistence:** Challenge records come from the editable JSON catalogue. Submissions, account drafts, saved challenges, completed challenge slugs, and XP are stored by account in the configured database; local browser storage remains a draft cache.
- **Practice:** The workspace includes 20 coding problems with multi-case examples, private test cases for the ten new challenges, a daily pick, AI compiler-error explanations, hints, a 28-question coding quiz, saved problems, a leaderboard, and recent-run history. Run executes once; Submit evaluates the public examples and the private cases stored by the backend.
- **Evaluation:** `backend/app/data/rag_benchmark.json` and `backend/scripts/evaluate_rag.py` provide a retrieval coverage benchmark. `docs/phase-ii-evaluation.md` describes the learner journey and release evaluation steps. The benchmark measures retrieval coverage; review answer quality and learner feedback separately.
- **Accounts:** The API supports account creation, sign-in, session restore, sign-out, email verification, password reset, and persistent rate limiting. Passwords are stored as salted PBKDF2 hashes. Local mode auto-verifies accounts because it has no email transport configured.

## Public HTTPS deployment

The production Compose stack is in `infra/docker-compose.production.yml`. It runs the API and PostgreSQL privately, puts Caddy in front of the frontend for HTTPS, and keeps database, RAG, and certificate data in persistent Docker volumes.

1. Use a Docker-capable host with a public domain. Point the domain's DNS record to that host and allow inbound ports 80 and 443.
2. Copy `infra/.env.production.example` to `infra/.env.production`. Set `SITE_DOMAIN` and `FRONTEND_ORIGIN` to the same public hostname, and supply fresh Gemini and SMTP credentials, a long random `SESSION_SECRET`, and a random hexadecimal `POSTGRES_PASSWORD` (hex avoids database URL escaping problems). Set `SMTP_FROM_EMAIL` to a sender address authorized by your mail provider. Do not reuse credentials that have been shared in chat.
3. Protect the production environment file with `chmod 600 infra/.env.production` and keep it out of source control and project archives.
4. From the project root, start the stack with `docker compose --env-file infra/.env.production -f infra/docker-compose.production.yml up -d --build`.
5. Open `https://<SITE_DOMAIN>`. Caddy obtains and renews the HTTPS certificate once DNS and ports are set correctly. The frontend proxies API requests internally, so the API and database do not need public ports.

Before sharing the site, verify signup and email verification, sign-in, password reset, compiler execution, and Gemini help on the deployed domain. The local app password and API key are not deployment credentials; create fresh values and enter them directly in `infra/.env.production`.
