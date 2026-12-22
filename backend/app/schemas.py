from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class LanguageOut(BaseModel):
    id: int
    name: str
    source_file: Optional[str] = None


class RunRequest(BaseModel):
    source_code: str = Field(min_length=1)
    language_id: int
    language_name: str = ""
    problem_slug: str = "playground"
    stdin: str = ""
    submit_solution: bool = False


class AssistantRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    source_code: str = Field(default="", max_length=20000)
    language: str = ""
    problem_slug: str = ""
    history: list[dict[str, str]] = Field(default_factory=list, max_length=12)
    error_output: str = Field(default="", max_length=12000)


class QuizAnswerRequest(BaseModel):
    attempt_id: str = Field(min_length=20, max_length=72)
    question_id: str = Field(min_length=1, max_length=80)
    selected_index: int = Field(ge=0)


class QuizResultRequest(BaseModel):
    score: int = Field(ge=0, le=150)


class DraftUpsertRequest(BaseModel):
    key: str = Field(min_length=1, max_length=240)
    source_code: str = Field(max_length=20000)


class SavedProblemsRequest(BaseModel):
    slugs: list[str] = Field(max_length=200)


class SignUpRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=256)


class SignInRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


class EmailRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)


class TokenRequest(BaseModel):
    token: str = Field(min_length=20, max_length=256)


class PasswordResetCompleteRequest(TokenRequest):
    new_password: str = Field(min_length=8, max_length=256)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    created_at: Optional[datetime] = None


class SignUpResponse(BaseModel):
    account: Optional[UserOut] = None
    verification_required: bool = False
    message: str


class UserProgressOut(BaseModel):
    drafts: dict[str, str] = Field(default_factory=dict)
    saved_problem_slugs: list[str] = Field(default_factory=list)
    total_xp: int = 0
    best_quiz_score: int = 0
    quiz_runs: int = 0
    completed_problem_slugs: list[str] = Field(default_factory=list)


class LeaderboardEntry(BaseModel):
    rank: int
    user_id: int
    full_name: str
    total_xp: int
    best_quiz_score: int
    quiz_runs: int


class ProblemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    slug: str
    title: str
    difficulty: str
    topic: str
    summary: str
    statement: str
    starter_code: dict[str, str] = Field(default_factory=dict)
    examples: list[dict] = Field(default_factory=list)
    constraints: list[str] = Field(default_factory=list)
