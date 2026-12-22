import hashlib
import json
from pathlib import Path
import random
import secrets
import smtplib
import time
from datetime import timezone
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import SESSION_COOKIE, get_current_user, hash_password, set_session_cookie, verify_password
from app.config import get_settings
from app.database import get_db
from app.models import AccountToken, ProblemRecord, QuizAttempt, Submission, User, UserProgress
from app.rate_limit import check_auth_rate_limit
from app.schemas import AssistantRequest, DraftUpsertRequest, EmailRequest, LeaderboardEntry, PasswordResetCompleteRequest, ProblemOut, QuizAnswerRequest, QuizResultRequest, RunRequest, SavedProblemsRequest, SignInRequest, SignUpRequest, SignUpResponse, TokenRequest, UserOut, UserProgressOut
from app.services import assistant, judge0
from app.services.email import send_account_email
from app.services.rag import retrieval_status

router = APIRouter()
PROBLEMS_PATH = Path(__file__).resolve().parents[1] / "data" / "problems.json"
LANGUAGES_PATH = Path(__file__).resolve().parents[1] / "data" / "languages.json"
QUIZ_PATH = Path(__file__).resolve().parents[1] / "data" / "quiz_questions.json"


def _seed_problems(db: Session) -> None:
    for item in json.loads(PROBLEMS_PATH.read_text(encoding="utf-8")):
        existing = db.get(ProblemRecord, item["slug"])
        if existing is None:
            db.add(ProblemRecord(**item))
        else:
            for field, value in item.items():
                setattr(existing, field, value)
    db.commit()


@router.get("/health")
def health():
    settings = get_settings()
    return {"status": "ok", "services": {"execution": bool(settings.judge0_base_url), "assistant": bool(settings.gemini_api_key), "email": settings.email_configured, "retrieval": retrieval_status()}}


def _normalized_email(email: str) -> str:
    return email.strip().lower()


def _issue_account_token(db: Session, user: User, purpose: str, duration: int) -> str:
    now = int(time.time())
    db.query(AccountToken).filter(
        AccountToken.user_id == user.id,
        AccountToken.purpose == purpose,
        AccountToken.used_at_epoch.is_(None),
    ).update({AccountToken.used_at_epoch: now})
    raw_token = secrets.token_urlsafe(36)
    db.add(AccountToken(user_id=user.id, token_hash=hashlib.sha256(raw_token.encode()).hexdigest(),
                        purpose=purpose, expires_at_epoch=now + duration))
    db.commit()
    return raw_token


def _send_action_email(user: User, purpose: str, raw_token: str) -> None:
    settings = get_settings()
    query_key = "verify" if purpose == "verify" else "reset"
    link = f"{settings.frontend_origin.rstrip('/')}/?{query_key}={quote(raw_token)}"
    if purpose == "verify":
        subject = "Verify your CodeMento email"
        body = f"Hi {user.full_name},\n\nVerify your email address to finish creating your CodeMento account:\n{link}\n\nThis link expires in 24 hours. If you did not create this account, you can ignore this email."
    else:
        subject = "Reset your CodeMento password"
        body = f"Hi {user.full_name},\n\nUse this one-time link to choose a new CodeMento password:\n{link}\n\nThis link expires in 30 minutes. If you did not request a reset, you can ignore this email."
    send_account_email(user.email, subject, body)


def _consume_account_token(db: Session, raw_token: str, purpose: str) -> User:
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    record = db.scalar(select(AccountToken).where(
        AccountToken.token_hash == token_hash,
        AccountToken.purpose == purpose,
        AccountToken.used_at_epoch.is_(None),
    ))
    if not record or record.expires_at_epoch <= int(time.time()):
        raise HTTPException(status_code=400, detail="This link is invalid or has expired. Request a fresh one.")
    user = db.get(User, record.user_id)
    if not user:
        raise HTTPException(status_code=400, detail="This link is invalid or has expired. Request a fresh one.")
    record.used_at_epoch = int(time.time())
    return user


@router.post("/auth/signup", response_model=SignUpResponse, status_code=status.HTTP_201_CREATED)
def sign_up(payload: SignUpRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    full_name = " ".join(payload.full_name.split())
    email = _normalized_email(payload.email)
    if len(full_name) < 2 or "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        raise HTTPException(status_code=422, detail="Enter your name and a valid email address.")
    check_auth_rate_limit(request, db, "signup", email, 5, 3600)
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists. Sign in instead.")
    email_configured = get_settings().email_configured
    user = User(full_name=full_name, email=email, password_hash=hash_password(payload.password), email_verified=not email_configured)
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this email already exists. Sign in instead.") from exc
    db.refresh(user)
    if email_configured:
        token = _issue_account_token(db, user, "verify", 86_400)
        try:
            _send_action_email(user, "verify", token)
        except (OSError, RuntimeError, smtplib.SMTPException) as exc:
            raise HTTPException(status_code=503, detail="We created your account, but could not send the verification email. Try resend verification later.") from exc
        return SignUpResponse(verification_required=True, message="Check your email for a verification link to finish setting up your account.")
    set_session_cookie(response, user)
    return SignUpResponse(account=user, message="Your account is ready.")


@router.post("/auth/signin", response_model=UserOut)
def sign_in(payload: SignInRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email = _normalized_email(payload.email)
    check_auth_rate_limit(request, db, "signin", email, 10, 900)
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    if not user.email_verified:
        raise HTTPException(status_code=403, detail="Verify your email first, or request a new verification link.")
    set_session_cookie(response, user)
    return user


@router.post("/auth/resend-verification")
def resend_verification(payload: EmailRequest, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    if not settings.email_configured:
        raise HTTPException(status_code=503, detail="Email delivery is not configured on this server.")
    email = _normalized_email(payload.email)
    check_auth_rate_limit(request, db, "verify-resend", email, 4, 3600)
    user = db.scalar(select(User).where(User.email == email, User.email_verified.is_(False)))
    if user:
        token = _issue_account_token(db, user, "verify", 86_400)
        try:
            _send_action_email(user, "verify", token)
        except (OSError, RuntimeError, smtplib.SMTPException) as exc:
            raise HTTPException(status_code=503, detail="Could not send the verification email. Please try again later.") from exc
    return {"message": "If an unverified account exists, a fresh verification link is on its way."}


@router.post("/auth/verify-email", response_model=UserOut)
def verify_email(payload: TokenRequest, response: Response, db: Session = Depends(get_db)):
    user = _consume_account_token(db, payload.token, "verify")
    user.email_verified = True
    db.commit()
    set_session_cookie(response, user)
    return user


@router.post("/auth/password-reset/request")
def request_password_reset(payload: EmailRequest, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    if not settings.email_configured:
        raise HTTPException(status_code=503, detail="Password reset email is not set up yet. Add SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, and SMTP_FROM_EMAIL to backend/.env, then restart the API.")
    email = _normalized_email(payload.email)
    check_auth_rate_limit(request, db, "password-reset", email, 3, 3600)
    user = db.scalar(select(User).where(User.email == email, User.email_verified.is_(True)))
    if user:
        token = _issue_account_token(db, user, "reset", 1800)
        try:
            _send_action_email(user, "reset", token)
        except (OSError, RuntimeError, smtplib.SMTPException) as exc:
            raise HTTPException(status_code=503, detail="Could not send the recovery email. Please try again later.") from exc
    return {"message": "If a verified account exists, a password recovery link is on its way."}


@router.post("/auth/password-reset/complete")
def complete_password_reset(payload: PasswordResetCompleteRequest, request: Request, db: Session = Depends(get_db)):
    check_auth_rate_limit(request, db, "password-reset-complete", "", 10, 900)
    user = _consume_account_token(db, payload.token, "reset")
    user.password_hash = hash_password(payload.new_password)
    user.session_version += 1
    db.commit()
    return {"message": "Your password has been changed. Sign in with the new password."}


@router.get("/auth/me", response_model=UserOut)
def current_session(user: User = Depends(get_current_user)):
    return user


@router.post("/auth/logout")
def sign_out(response: Response):
    settings = get_settings()
    response.delete_cookie(SESSION_COOKIE, path="/", httponly=True,
                          secure=settings.session_cookie_secure, samesite="lax")
    return {"message": "Signed out successfully."}


def _progress_for(db: Session, user: User) -> UserProgress:
    progress = db.scalar(select(UserProgress).where(UserProgress.user_id == user.id))
    if progress:
        return progress
    progress = UserProgress(user_id=user.id, drafts={}, saved_problem_slugs=[], completed_problem_slugs=[], total_xp=0,
                            best_quiz_score=0, quiz_runs=0)
    db.add(progress)
    db.commit()
    db.refresh(progress)
    return progress


@router.get("/learning/dashboard")
def learning_dashboard(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Build a personalized practice plan from the learner's real compiler history."""
    _seed_problems(db)
    problems = db.query(ProblemRecord).order_by(ProblemRecord.slug).all()
    runs = db.query(Submission).filter(Submission.user_id == user.id).order_by(Submission.created_at.desc()).limit(500).all()
    progress = _progress_for(db, user)
    completed = set(progress.completed_problem_slugs or [])
    per_problem = {}
    for run in runs:
        stats = per_problem.setdefault(run.problem_slug, {"attempts": 0, "failures": 0, "accepted": False})
        stats["attempts"] += 1
        accepted = "accepted" in run.status.lower() and "all tests" in run.status.lower()
        stats["accepted"] = stats["accepted"] or accepted
        stats["failures"] += 0 if accepted else 1

    topics = {}
    for problem in problems:
        topic = problem.topic.split("·")[0].strip()
        stats = topics.setdefault(topic, {"topic": topic, "problem_count": 0, "completed": 0, "attempts": 0, "failures": 0})
        stats["problem_count"] += 1
        stats["completed"] += int(problem.slug in completed or per_problem.get(problem.slug, {}).get("accepted", False))
        problem_stats = per_problem.get(problem.slug, {})
        stats["attempts"] += problem_stats.get("attempts", 0)
        stats["failures"] += problem_stats.get("failures", 0)

    paths = []
    for topic, stats in topics.items():
        completion = round(100 * stats["completed"] / stats["problem_count"])
        paths.append({**stats, "completion_percent": completion,
                      "recommendation": "Review a worked example" if stats["failures"] > stats["completed"] else "Continue with the next challenge"})
    paths.sort(key=lambda item: (item["completion_percent"], -item["failures"], item["topic"]))

    recommendations = []
    for problem in problems:
        if problem.slug in completed or per_problem.get(problem.slug, {}).get("accepted"):
            continue
        attempts = per_problem.get(problem.slug, {}).get("attempts", 0)
        recommendations.append({"slug": problem.slug, "title": problem.title, "topic": problem.topic,
                                "difficulty": problem.difficulty, "summary": problem.summary,
                                "attempts": attempts, "reason": "Pick up where you left off" if attempts else "A fresh challenge matched to your current path"})
    recommendations.sort(key=lambda item: (-item["attempts"], item["difficulty"] != "Easy", item["title"]))

    now = int(time.time())
    day_counts = {}
    for run in runs:
        stamp = run.created_at.timestamp() if run.created_at.tzinfo else run.created_at.replace(tzinfo=timezone.utc).timestamp()
        key = time.strftime("%Y-%m-%d", time.gmtime(stamp))
        day_counts[key] = day_counts.get(key, 0) + 1
    activity = []
    for offset in range(13, -1, -1):
        day = time.strftime("%Y-%m-%d", time.gmtime(now - offset * 86400))
        activity.append({"date": day, "runs": day_counts.get(day, 0)})
    active_days = sum(1 for count in day_counts.values() if count)
    solved = len(completed | {slug for slug, values in per_problem.items() if values["accepted"]})
    accepted_runs = sum(1 for run in runs if "accepted" in run.status.lower() and "all tests" in run.status.lower())
    badges = [
        {"id": "first-run", "name": "First Steps", "description": "Run your first program", "icon": "terminal", "earned": bool(runs)},
        {"id": "first-solve", "name": "Problem Solver", "description": "Get your first accepted solution", "icon": "check", "earned": solved >= 1},
        {"id": "five-solves", "name": "On a Roll", "description": "Solve five different challenges", "icon": "flame", "earned": solved >= 5},
        {"id": "ten-runs", "name": "Keep Iterating", "description": "Make ten compiler runs", "icon": "repeat", "earned": len(runs) >= 10},
        {"id": "quiz-three", "name": "Arcade Regular", "description": "Finish three quiz sprints", "icon": "gamepad", "earned": progress.quiz_runs >= 3},
        {"id": "week-practice", "name": "Steady Practice", "description": "Practice on seven different days", "icon": "calendar", "earned": active_days >= 7},
    ]
    total = len(runs)
    return {"stats": {"total_runs": total, "accepted_runs": accepted_runs, "solved_problems": solved,
                      "success_rate": round(100 * accepted_runs / total) if total else 0,
                      "quiz_runs": progress.quiz_runs, "total_xp": progress.total_xp,
                      "active_days": active_days, "saved_problems": len(progress.saved_problem_slugs or [])},
            "activity": activity, "paths": paths, "recommendations": recommendations[:6], "badges": badges}


@router.get("/learning/library")
def learning_library(_user: User = Depends(get_current_user)):
    paths = sorted((Path(__file__).resolve().parents[1] / "data").glob("*.md"))
    text = "\n\n".join(path.read_text(encoding="utf-8") for path in paths)
    sections = [part.strip() for part in text.split("\n## ") if part.strip()]
    titles = [section.splitlines()[0].lstrip("# ").strip() for section in sections]
    return {"title": "CodeMento Learning Library", "source": "curated-local-notes", "files": [path.name for path in paths],
            "lesson_count": len(titles), "word_count": len(text.split()),
            "retrieval": retrieval_status(), "topics": titles}


@router.get("/account/progress", response_model=UserProgressOut)
def account_progress(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return _progress_for(db, user)


@router.put("/account/drafts")
def save_draft(payload: DraftUpsertRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    progress = _progress_for(db, user)
    drafts = dict(progress.drafts or {})
    if payload.key not in drafts and len(drafts) >= 200:
        raise HTTPException(status_code=413, detail="This account has reached its saved draft limit.")
    drafts[payload.key] = payload.source_code
    if sum(len(value) for value in drafts.values()) > 1_000_000:
        raise HTTPException(status_code=413, detail="Saved drafts are over the 1 MB account limit.")
    progress.drafts = drafts
    db.commit()
    return {"saved": True}


@router.put("/account/saved-problems")
def save_problems(payload: SavedProblemsRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _seed_problems(db)
    available = {row[0] for row in db.query(ProblemRecord.slug).all()}
    slugs = list(dict.fromkeys(slug for slug in payload.slugs if slug in available))
    progress = _progress_for(db, user)
    progress.saved_problem_slugs = slugs
    db.commit()
    return {"saved_problem_slugs": slugs}


@router.get("/leaderboard", response_model=list[LeaderboardEntry])
def leaderboard(db: Session = Depends(get_db), _user: User = Depends(get_current_user)):
    rows = db.query(User, UserProgress).join(UserProgress, UserProgress.user_id == User.id).order_by(
        UserProgress.total_xp.desc(), UserProgress.best_quiz_score.desc(), User.full_name.asc()
    ).limit(50).all()
    return [{"rank": index, "user_id": user.id, "full_name": user.full_name,
             "total_xp": progress.total_xp, "best_quiz_score": progress.best_quiz_score,
             "quiz_runs": progress.quiz_runs} for index, (user, progress) in enumerate(rows, 1)]


@router.get("/languages")
async def languages(_user: User = Depends(get_current_user)):
    settings = get_settings()
    fallback = json.loads(LANGUAGES_PATH.read_text(encoding="utf-8"))
    if not settings.judge0_base_url:
        return {"items": fallback, "configured": False}
    try:
        items = await judge0.list_languages()
    except (httpx.HTTPError, ValueError) as exc:
        return {"items": fallback, "configured": False, "error": f"Judge0 could not load its compiler list: {exc}"}
    return {"items": items, "configured": True}


@router.get("/problems", response_model=list[ProblemOut])
def problems(db: Session = Depends(get_db), _user: User = Depends(get_current_user)):
    _seed_problems(db)
    return db.query(ProblemRecord).order_by(ProblemRecord.slug).all()


@router.get("/problems/{slug}", response_model=ProblemOut)
def problem(slug: str, db: Session = Depends(get_db), _user: User = Depends(get_current_user)):
    _seed_problems(db)
    item = db.get(ProblemRecord, slug)
    if not item:
        raise HTTPException(status_code=404, detail="Problem not found")
    return item


@router.get("/games/quiz")
def quiz_questions(_user: User = Depends(get_current_user)):
    questions = json.loads(QUIZ_PATH.read_text(encoding="utf-8"))
    return [{key: value for key, value in question.items() if key not in {"answer_index", "explanation"}}
            for question in questions]


@router.post("/games/quiz/start")
def start_quiz(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    questions = json.loads(QUIZ_PATH.read_text(encoding="utf-8"))
    selected = random.sample(questions, min(5, len(questions)))
    attempt = QuizAttempt(
        id=secrets.token_urlsafe(32), user_id=user.id,
        question_ids=[question["id"] for question in selected], answered={}, score=0,
        started_at_epoch=int(time.time()), expires_at_epoch=int(time.time()) + 45 * 60, completed=False,
    )
    db.add(attempt)
    db.commit()
    public_questions = [{key: value for key, value in question.items() if key not in {"answer_index", "explanation"}}
                        for question in selected]
    return {"attempt_id": attempt.id, "questions": public_questions}


@router.post("/games/quiz/answer")
def quiz_answer(payload: QuizAnswerRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    attempt = db.get(QuizAttempt, payload.attempt_id)
    if not attempt or attempt.user_id != user.id:
        raise HTTPException(status_code=404, detail="Quiz round not found. Start a new round.")
    if attempt.completed or attempt.expires_at_epoch <= int(time.time()):
        raise HTTPException(status_code=409, detail="This quiz round has ended. Start a new round.")
    question_id = payload.question_id
    selected_index = payload.selected_index
    next_index = len(attempt.answered or {})
    if next_index >= len(attempt.question_ids) or attempt.question_ids[next_index] != question_id:
        raise HTTPException(status_code=409, detail="Answer the current question to continue.")
    questions = json.loads(QUIZ_PATH.read_text(encoding="utf-8"))
    question = next((item for item in questions if item["id"] == question_id), None)
    if question is None:
        raise HTTPException(status_code=404, detail="Quiz question not found")
    if selected_index >= len(question["choices"]):
        raise HTTPException(status_code=422, detail="Select one of the listed choices.")
    correct = selected_index == question["answer_index"]
    earned = question["points"] if correct else 0
    answered = dict(attempt.answered or {})
    answered[question_id] = selected_index
    attempt.answered = answered
    attempt.score += earned
    completed = len(answered) >= len(attempt.question_ids)
    if completed:
        attempt.completed = True
        progress = _progress_for(db, user)
        progress.total_xp += attempt.score
        progress.best_quiz_score = max(progress.best_quiz_score, attempt.score)
        progress.quiz_runs += 1
    db.commit()
    return {"correct": correct, "answer_index": question["answer_index"],
            "explanation": question["explanation"], "points": earned,
            "round_score": attempt.score, "completed": completed}


@router.post("/submissions")
async def submit(request: RunRequest, db: Session = Depends(get_db), _user: User = Depends(get_current_user)):
    settings = get_settings()
    if not request.source_code.strip():
        raise HTTPException(status_code=422, detail="Write some code before running it.")
    if len(request.source_code) > settings.max_code_chars:
        raise HTTPException(status_code=413, detail=f"Code is too long. Limit: {settings.max_code_chars} characters.")
    payload = {"source_code": request.source_code, "language_id": request.language_id, "stdin": request.stdin}
    sample_results = []
    try:
        if request.submit_solution and request.problem_slug != "playground":
            challenge = db.get(ProblemRecord, request.problem_slug)
            examples = challenge.examples if challenge else []
            test_cases = challenge.test_cases if challenge else []
            cases = list(examples or []) + list(test_cases or [])
            if not cases:
                raise HTTPException(status_code=422, detail="This challenge has no sample cases to check.")
            for index, example in enumerate(cases, 1):
                case_payload = {**payload, "stdin": str(example.get("input", ""))}
                case_result = await judge0.run_code(case_payload)
                case_status = (case_result.get("status") or {}).get("description", "Queued")
                expected = " ".join(str(example.get("output", "")).strip().lower().split())
                actual = " ".join(str(case_result.get("stdout") or "").strip().lower().split())
                passed = case_status.lower() in {"accepted", "finished"} and actual == expected
                sample_results.append({"case": index, "passed": passed, "expected": example.get("output", ""),
                                       "actual": case_result.get("stdout") or "", "status": case_status,
                                       "error": case_result.get("compile_output") or case_result.get("stderr") or ""})
                if not passed and case_status.lower() not in {"accepted", "finished"}:
                    break
            passed_count = sum(item["passed"] for item in sample_results)
            if passed_count == len(cases):
                result = {"status": {"description": "Accepted · all tests"}, "stdout": f"All {passed_count} public and private test cases passed.", "stderr": "", "compile_output": "", "time": None, "memory": None}
            else:
                failed = next(item for item in sample_results if not item["passed"])
                hidden_failure = failed["case"] > len(examples)
                mismatch = "A private test case failed." if hidden_failure else f"Sample {failed['case']} failed. Expected: {failed['expected']}\nReceived: {failed['actual']}"
                failure_label = "private tests" if hidden_failure else f"sample {failed['case']}"
                result = {"status": {"description": failed["status"] if failed["status"].lower() not in {"accepted", "finished"} else f"Wrong Answer · {failure_label}"},
                          "stdout": f"{passed_count}/{len(cases)} test cases passed.\n{mismatch}",
                          "stderr": failed["error"], "compile_output": failed["error"], "time": None, "memory": None}
        else:
            result = await judge0.run_code(payload)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="The compiler took too long to respond. Please try again.") from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail=f"Judge0 returned HTTP {exc.response.status_code}. Check its configuration.") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Could not connect to the code execution service.") from exc
    status = (result.get("status") or {}).get("description", "Queued")
    record = Submission(
        user_id=_user.id,
        problem_slug=request.problem_slug,
        language_id=request.language_id,
        language_name=request.language_name,
        source_code=request.source_code,
        stdin=request.stdin,
        stdout=result.get("stdout") or "",
        stderr=result.get("stderr") or "",
        compile_output=result.get("compile_output") or "",
        status=status,
        time_seconds=result.get("time"),
        memory_kb=result.get("memory"),
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    xp_earned = 0
    if request.submit_solution and "accepted" in status.lower() and "all tests" in status.lower() and request.problem_slug != "playground":
        progress = _progress_for(db, _user)
        completed = list(progress.completed_problem_slugs or [])
        if request.problem_slug not in completed:
            completed.append(request.problem_slug)
            progress.completed_problem_slugs = completed
            progress.total_xp += 50
            xp_earned = 50
            db.commit()
    return {"id": record.id, "status": status, "stdout": record.stdout, "stderr": record.stderr,
            "compile_output": record.compile_output, "time": record.time_seconds, "xp_earned": xp_earned,
            "memory": record.memory_kb, "token": result.get("token"),
            "test_results": {"passed": sum(item["passed"] for item in sample_results), "total": len(sample_results)} if request.submit_solution else None}


@router.get("/submissions/mine")
def recent_submissions(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    records = db.query(Submission).filter(Submission.user_id == user.id).order_by(Submission.created_at.desc()).limit(30).all()
    return [{"id": item.id, "problem_slug": item.problem_slug, "language_name": item.language_name,
             "status": item.status, "time": item.time_seconds, "memory": item.memory_kb,
             "created_at": item.created_at} for item in records]


@router.post("/assistant")
async def assistant_message(request: AssistantRequest, _user: User = Depends(get_current_user)):
    settings = get_settings()
    if len(request.source_code) > settings.max_code_chars:
        raise HTTPException(status_code=413, detail="Code is too long to include in a help request.")
    try:
        answer = await assistant.ask_gemini(request.message, request.source_code, request.language, request.problem_slug, request.history, request.error_output)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Gemini took too long to respond. Please try again.") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Could not connect to Gemini. Please try again shortly.") from exc
    return {"answer": answer}
