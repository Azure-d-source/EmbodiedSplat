"""Application service for registration, login, demo-login, and session validation."""

from __future__ import annotations

import re
from datetime import timedelta
from uuid import uuid4

from sqlalchemy.orm import Session, sessionmaker

from ..core.config import Settings
from ..core.errors import DomainError, ErrorCode
from ..core.security import (
    SESSION_TTL_DAYS,
    generate_session_token,
    hash_password,
    hash_session_token,
    verify_password,
)
from ..infrastructure.db.base import utc_now
from ..infrastructure.db.models import SceneModel
from ..infrastructure.db.repositories.auth_repo import AuthRepository
from ..infrastructure.db.repositories.showcase_repo import ShowcaseRepository
from ..schemas.auth import AuthSessionData, AuthUserData, LoginRequest, RegisterRequest

DEMO_TEAM_SLUG = "embodiedsplat-demo"
DEMO_TEAM_NAME = "EmbodiedSplat 演示团队"
DEMO_ADMIN_EMAIL = "demo@embodiedsplat.local"


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    base = cleaned[:40] if cleaned else "team"
    return f"{base}-{uuid4().hex[:6]}"


class AuthService:
    """Handles user registration, authentication, and local-demo seed setup."""

    def __init__(
        self,
        settings: Settings,
        session_factory: sessionmaker[Session],
    ) -> None:
        self._settings = settings
        self._session_factory = session_factory

    def bootstrap_demo_environment(self) -> None:
        """Idempotently seed demo team, demo admin, sample scene, and public benchmarks."""
        with self._session_factory() as db:
            auth_repo = AuthRepository(db)
            showcase_repo = ShowcaseRepository(db)

            team = auth_repo.get_team_by_slug(DEMO_TEAM_SLUG)
            if team is None:
                team = auth_repo.create_team(slug=DEMO_TEAM_SLUG, name=DEMO_TEAM_NAME)

            demo_user = auth_repo.get_user_by_email(DEMO_ADMIN_EMAIL)
            if demo_user is None:
                demo_user = auth_repo.create_user(
                    email=DEMO_ADMIN_EMAIL,
                    display_name="具身演示管理员",
                    password_hash=hash_password("DemoPass!2026"),
                )
                auth_repo.add_membership(
                    team_id=team.team_id,
                    user_id=demo_user.user_id,
                    role="admin",
                )

            existing_pub, _ = showcase_repo.list_published_entries(offset=0, limit=1)
            if not existing_pub:
                scene = SceneModel(
                    team_id=team.team_id,
                    creator_id=demo_user.user_id,
                    title="DL3DV 玩具陈列区 · 32 视角 3DGS 展品",
                    description=(
                        "基于公开 DL3DV 32 张多视角原图完成全配准 (32/32) 与 Brush 8000 步重建，"
                        "压缩为 2.50 MiB SOG 轻量化资产供免登录在线漫游。"
                    ),
                    source_kind="public_dataset",
                    visibility="public",
                    status="active",
                )
                db.add(scene)
                db.flush()
                showcase_repo.upsert_showcase_entry(
                    scene=scene,
                    category="public_exhibit",
                    summary="公开 32 视角实景三维重建样例（141,300 高斯，2.50 MiB SOG）",
                    preview_glb_url="/showcase-media/dl3dv/points.glb",
                    preview_sog_url="/showcase-media/dl3dv/scene.sog",
                    metrics_summary={
                        "registered_views": "32/32",
                        "gaussians": 141300,
                        "sog_size_mib": 2.50,
                    },
                    sort_order=10,
                )

            showcase_repo.ensure_seed_benchmarks()
            db.commit()

    def register(self, payload: RegisterRequest) -> tuple[AuthSessionData, str]:
        normalized_email = payload.email.strip().lower()
        display_name = payload.display_name.strip()
        if "@" not in normalized_email or not display_name:
            raise DomainError(
                ErrorCode.INVALID_REQUEST,
                "请提供有效的邮箱地址和昵称。",
                http_status=422,
            )

        with self._session_factory() as db:
            repo = AuthRepository(db)
            if repo.get_user_by_email(normalized_email) is not None:
                raise DomainError(
                    ErrorCode.AUTH_EMAIL_EXISTS,
                    "该邮箱已注册，请直接登录。",
                    http_status=409,
                )

            team_name = (payload.team_name or "").strip()
            if team_name:
                team = repo.create_team(slug=_slugify(team_name), name=team_name)
                role = "admin"
            else:
                existing_team = repo.get_team_by_slug(DEMO_TEAM_SLUG)
                if existing_team is None:
                    team = repo.create_team(slug=DEMO_TEAM_SLUG, name=DEMO_TEAM_NAME)
                else:
                    team = existing_team
                role = "member"

            user = repo.create_user(
                email=normalized_email,
                display_name=display_name,
                password_hash=hash_password(payload.password),
            )
            repo.add_membership(team_id=team.team_id, user_id=user.user_id, role=role)

            raw_token = generate_session_token()
            expires_at = utc_now() + timedelta(days=SESSION_TTL_DAYS)
            repo.create_session(
                user_id=user.user_id,
                team_id=team.team_id,
                token_hash=hash_session_token(raw_token),
                expires_at=expires_at,
            )
            db.commit()

            auth_user = AuthUserData(
                user_id=user.user_id,
                email=user.email,
                display_name=user.display_name,
                team_id=team.team_id,
                team_slug=team.slug,
                team_name=team.name,
                role=role,
            )
            return AuthSessionData(user=auth_user, expires_at=expires_at), raw_token

    def login(self, payload: LoginRequest) -> tuple[AuthSessionData, str]:
        normalized_email = payload.email.strip().lower()
        with self._session_factory() as db:
            repo = AuthRepository(db)
            user = repo.get_user_by_email(normalized_email)
            if (
                user is None
                or not user.is_active
                or not verify_password(payload.password, user.password_hash)
            ):
                raise DomainError(
                    ErrorCode.AUTH_INVALID_CREDENTIALS,
                    "邮箱或密码错误。",
                    http_status=401,
                )

            membership_pair = repo.get_primary_membership(user.user_id)
            if membership_pair is None:
                raise DomainError(
                    ErrorCode.PERM_FORBIDDEN,
                    "账号尚未加入任何工作台团队。",
                    http_status=403,
                )
            membership, team = membership_pair

            raw_token = generate_session_token()
            expires_at = utc_now() + timedelta(days=SESSION_TTL_DAYS)
            repo.create_session(
                user_id=user.user_id,
                team_id=team.team_id,
                token_hash=hash_session_token(raw_token),
                expires_at=expires_at,
            )
            db.commit()

            auth_user = AuthUserData(
                user_id=user.user_id,
                email=user.email,
                display_name=user.display_name,
                team_id=team.team_id,
                team_slug=team.slug,
                team_name=team.name,
                role=membership.role,
            )
            return AuthSessionData(user=auth_user, expires_at=expires_at), raw_token

    def demo_login(self) -> tuple[AuthSessionData, str]:
        if not self._settings.demo_login_enabled:
            raise DomainError(
                ErrorCode.PERM_FORBIDDEN,
                "当前运行模式已关闭一键演示登录，请使用账号密码登录。",
                http_status=403,
            )

        self.bootstrap_demo_environment()
        with self._session_factory() as db:
            repo = AuthRepository(db)
            user = repo.get_user_by_email(DEMO_ADMIN_EMAIL)
            if user is None:
                raise DomainError(
                    ErrorCode.SYS_INTERNAL_ERROR,
                    "演示账号初始化失败。",
                    http_status=500,
                )
            membership_pair = repo.get_primary_membership(user.user_id)
            if membership_pair is None:
                raise DomainError(
                    ErrorCode.SYS_INTERNAL_ERROR,
                    "演示团队初始化失败。",
                    http_status=500,
                )
            membership, team = membership_pair

            raw_token = generate_session_token()
            expires_at = utc_now() + timedelta(days=SESSION_TTL_DAYS)
            repo.create_session(
                user_id=user.user_id,
                team_id=team.team_id,
                token_hash=hash_session_token(raw_token),
                expires_at=expires_at,
            )
            db.commit()

            auth_user = AuthUserData(
                user_id=user.user_id,
                email=user.email,
                display_name=user.display_name,
                team_id=team.team_id,
                team_slug=team.slug,
                team_name=team.name,
                role=membership.role,
            )
            return AuthSessionData(user=auth_user, expires_at=expires_at), raw_token

    def authenticate_token(self, raw_token: str | None) -> AuthUserData:
        if not raw_token:
            raise DomainError(
                ErrorCode.AUTH_UNAUTHORIZED,
                "请先登录后再执行此操作。",
                http_status=401,
            )

        token_digest = hash_session_token(raw_token)
        with self._session_factory() as db:
            repo = AuthRepository(db)
            session_record = repo.get_active_session_by_hash(token_digest, now=utc_now())
            if session_record is None:
                raise DomainError(
                    ErrorCode.AUTH_UNAUTHORIZED,
                    "登录状态已过期或失效，请重新登录。",
                    http_status=401,
                )

            user = repo.get_user_by_id(session_record.user_id)
            team = repo.get_team_by_id(session_record.team_id)
            membership = repo.get_membership(session_record.team_id, session_record.user_id)
            if user is None or not user.is_active or team is None or membership is None:
                raise DomainError(
                    ErrorCode.AUTH_UNAUTHORIZED,
                    "会话关联账号或团队无效。",
                    http_status=401,
                )

            return AuthUserData(
                user_id=user.user_id,
                email=user.email,
                display_name=user.display_name,
                team_id=team.team_id,
                team_slug=team.slug,
                team_name=team.name,
                role=membership.role,
            )

    def logout(self, raw_token: str | None) -> None:
        if not raw_token:
            return
        token_digest = hash_session_token(raw_token)
        with self._session_factory() as db:
            repo = AuthRepository(db)
            repo.revoke_session_by_hash(token_digest, revoked_at=utc_now())
            db.commit()
