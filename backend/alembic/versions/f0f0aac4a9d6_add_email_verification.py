"""add email verification

Adds the ``users.email_verified`` flag and the ``email_verification_tokens``
table backing the optional email-confirmation step on sign-up.

Only a SHA-256 hash of each token is stored, single-use, with a short expiry, so
this table is as sensitive as ``password_reset_tokens`` and gets the same
treatment: ``ALTER DEFAULT PRIVILEGES`` was revoked from the public Supabase
roles by ``8f2c41d7b9a3``, so a table created here is born without anon/
authenticated grants. RLS is enabled on top of that as belt-and-braces (the
application connects as the owner, which bypasses RLS by design).

Revision ID: f0f0aac4a9d6
Revises: 8f2c41d7b9a3
Create Date: 2026-10-16 16:04:21.127906

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f0f0aac4a9d6'
down_revision: Union[str, None] = '8f2c41d7b9a3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# Static SQL so the migration also runs in offline mode (``upgrade --sql``).
_HARDEN_SQL = """
ALTER TABLE email_verification_tokens ENABLE ROW LEVEL SECURITY;

DO $formfit$
DECLARE
    public_role text;
BEGIN
    FOREACH public_role IN ARRAY ARRAY['anon', 'authenticated']
    LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = public_role) THEN
            EXECUTE 'REVOKE ALL ON TABLE email_verification_tokens FROM '
                    || quote_ident(public_role);
        END IF;
    END LOOP;
END
$formfit$;
"""


def upgrade() -> None:
    # Existing rows (and any account created before this shipped) are unverified.
    op.add_column(
        'users',
        sa.Column(
            'email_verified',
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.create_table(
        'email_verification_tokens',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('token_hash', sa.String(length=128), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('used', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        op.f('ix_email_verification_tokens_token_hash'),
        'email_verification_tokens',
        ['token_hash'],
        unique=True,
    )
    op.create_index(
        op.f('ix_email_verification_tokens_user_id'),
        'email_verification_tokens',
        ['user_id'],
        unique=False,
    )
    if op.get_bind().dialect.name == "postgresql":
        op.execute(_HARDEN_SQL)


def downgrade() -> None:
    op.drop_index(
        op.f('ix_email_verification_tokens_user_id'),
        table_name='email_verification_tokens',
    )
    op.drop_index(
        op.f('ix_email_verification_tokens_token_hash'),
        table_name='email_verification_tokens',
    )
    op.drop_table('email_verification_tokens')
    op.drop_column('users', 'email_verified')
