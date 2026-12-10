from sqlalchemy import inspect, text

from app.database import Base, engine


def upgrade_schema() -> None:
    """Create tables and apply forward-only upgrades, safely across serverless cold starts."""
    with engine.begin() as connection:
        if connection.dialect.name == "postgresql":
            # Vercel may cold-start several function instances at once. Serialize schema
            # creation so concurrent CREATE TABLE IF NOT EXISTS checks cannot race.
            connection.execute(text("SELECT pg_advisory_xact_lock(410028731)"))
        Base.metadata.create_all(bind=connection)
        inspector = inspect(connection)
        tables = set(inspector.get_table_names())
        if "submissions" in tables:
            columns = {column["name"] for column in inspector.get_columns("submissions")}
            if "user_id" not in columns:
                connection.execute(text("ALTER TABLE submissions ADD COLUMN user_id INTEGER REFERENCES users(id)"))
                connection.execute(text("CREATE INDEX IF NOT EXISTS ix_submissions_user_id ON submissions (user_id)"))
        if "users" in tables:
            columns = {column["name"] for column in inspector.get_columns("users")}
            if "email_verified" not in columns:
                connection.execute(text("ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT TRUE"))
            if "session_version" not in columns:
                connection.execute(text("ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0"))
        connection.execute(text(
            "CREATE TABLE IF NOT EXISTS schema_migrations "
            "(version INTEGER PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)"
        ))
        connection.execute(text(
            "INSERT INTO schema_migrations (version) VALUES (1) "
            "ON CONFLICT (version) DO NOTHING"
        ))
