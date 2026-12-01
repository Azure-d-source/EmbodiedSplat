"""Pydantic v2 DTOs for authentication, registration, and session context."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    """User self-registration payload."""

    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=8, max_length=256)
    display_name: str = Field(min_length=1, max_length=120)
    team_name: str | None = Field(default=None, max_length=120)


class LoginRequest(BaseModel):
    """Email/password login payload."""

    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=256)


class AuthUserData(BaseModel):
    """Authenticated user context shared across services and endpoints."""

    user_id: str
    email: str
    display_name: str
    team_id: str
    team_slug: str
    team_name: str
    role: str


class AuthSessionData(BaseModel):
    """Login/register/demo-login response payload."""

    user: AuthUserData
    expires_at: datetime


class AuthSessionStatusData(BaseModel):
    """Optional session check payload that avoids 401 noise on guest views."""

    authenticated: bool
    user: AuthUserData | None = None
