"""Repository for teams, users, team memberships, and session tokens."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import SessionModel, TeamMemberModel, TeamModel, UserModel


class AuthRepository:
    """Data-access operations for accounts, teams, and sessions."""

    def __init__(self, session: Session) -> None:
        self._db = session

    def get_user_by_email(self, email: str) -> UserModel | None:
        return self._db.scalar(select(UserModel).where(UserModel.email == email))

    def get_user_by_id(self, user_id: str) -> UserModel | None:
        return self._db.get(UserModel, user_id)

    def get_team_by_slug(self, slug: str) -> TeamModel | None:
        return self._db.scalar(select(TeamModel).where(TeamModel.slug == slug))

    def get_team_by_id(self, team_id: str) -> TeamModel | None:
        return self._db.get(TeamModel, team_id)

    def create_team(self, *, slug: str, name: str) -> TeamModel:
        team = TeamModel(slug=slug, name=name)
        self._db.add(team)
        self._db.flush()
        return team

    def create_user(
        self,
        *,
        email: str,
        display_name: str,
        password_hash: str,
    ) -> UserModel:
        user = UserModel(
            email=email,
            display_name=display_name,
            password_hash=password_hash,
            is_active=True,
        )
        self._db.add(user)
        self._db.flush()
        return user

    def add_membership(
        self,
        *,
        team_id: str,
        user_id: str,
        role: str,
    ) -> TeamMemberModel:
        membership = TeamMemberModel(team_id=team_id, user_id=user_id, role=role)
        self._db.add(membership)
        self._db.flush()
        return membership

    def get_primary_membership(
        self,
        user_id: str,
    ) -> tuple[TeamMemberModel, TeamModel] | None:
        stmt = (
            select(TeamMemberModel, TeamModel)
            .join(TeamModel, TeamMemberModel.team_id == TeamModel.team_id)
            .where(TeamMemberModel.user_id == user_id)
            .order_by(TeamMemberModel.joined_at.asc())
            .limit(1)
        )
        row = self._db.execute(stmt).first()
        if row is None:
            return None
        return row[0], row[1]

    def get_membership(self, team_id: str, user_id: str) -> TeamMemberModel | None:
        return self._db.scalar(
            select(TeamMemberModel).where(
                TeamMemberModel.team_id == team_id,
                TeamMemberModel.user_id == user_id,
            )
        )

    def create_session(
        self,
        *,
        user_id: str,
        team_id: str,
        token_hash: str,
        expires_at: datetime,
    ) -> SessionModel:
        record = SessionModel(
            user_id=user_id,
            team_id=team_id,
            token_hash=token_hash,
            expires_at=expires_at,
        )
        self._db.add(record)
        self._db.flush()
        return record

    def get_active_session_by_hash(
        self,
        token_hash: str,
        *,
        now: datetime,
    ) -> SessionModel | None:
        return self._db.scalar(
            select(SessionModel).where(
                SessionModel.token_hash == token_hash,
                SessionModel.revoked_at.is_(None),
                SessionModel.expires_at > now,
            )
        )

    def revoke_session_by_hash(self, token_hash: str, *, revoked_at: datetime) -> None:
        record = self._db.scalar(
            select(SessionModel).where(
                SessionModel.token_hash == token_hash,
                SessionModel.revoked_at.is_(None),
            )
        )
        if record is not None:
            record.revoked_at = revoked_at
            self._db.flush()
