from __future__ import annotations

import argparse
import getpass
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from app.config import get_settings
from app.database import reset_admin_password
from app.security import hash_password


def sqlite_backup(source_path: Path, destination_path: Path) -> None:
    destination_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(source_path) as source, sqlite3.connect(destination_path) as destination:
        source.backup(destination)


def create_verified_sqlite_backup(source_path: Path, backup_directory: Path) -> Path:
    if not source_path.is_file():
        raise FileNotFoundError(f"Database not found: {source_path}")
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f")
    destination = backup_directory / f"syswatch-{timestamp}.db"
    sqlite_backup(source_path, destination)
    with sqlite3.connect(destination) as connection:
        result = connection.execute("PRAGMA integrity_check").fetchone()
    if result is None or result[0] != "ok":
        destination.unlink(missing_ok=True)
        raise RuntimeError("SQLite integrity verification failed")
    return destination


def backup_command(output: Path | None) -> None:
    database_path = get_settings().database_path
    if isinstance(database_path, str):
        raise SystemExit(
            "The PowerShell backup command supports SQLite only. Use pg_dump or your "
            "PostgreSQL provider's export tooling for DATABASE_URL deployments."
        )
    if not database_path.is_file():
        raise SystemExit(f"Database not found: {database_path}")
    timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    destination = output or Path("./backups") / f"syswatch-{timestamp}.db"
    sqlite_backup(database_path, destination)
    print(destination.resolve())


def restore_command(backup_path: Path, force: bool) -> None:
    if not force:
        raise SystemExit("Restore requires --force. Stop SysWatch and retry explicitly.")
    if not backup_path.is_file():
        raise SystemExit(f"Backup not found: {backup_path}")

    database_path = get_settings().database_path
    if isinstance(database_path, str):
        raise SystemExit(
            "The PowerShell restore command supports SQLite only. Use pg_restore or your "
            "PostgreSQL provider's restore tooling for DATABASE_URL deployments."
        )
    if database_path.is_file():
        timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        safety_copy = Path("./backups") / f"pre-restore-{timestamp}.db"
        sqlite_backup(database_path, safety_copy)
        print(f"Safety backup: {safety_copy.resolve()}")

    sqlite_backup(backup_path, database_path)
    print(f"Restored: {database_path.resolve()}")


def reset_admin_password_command(username: str) -> None:
    password = getpass.getpass("New password: ")
    if len(password) < 10:
        raise SystemExit("Password must contain at least 10 characters.")
    confirmation = getpass.getpass("Confirm new password: ")
    if password != confirmation:
        raise SystemExit("Passwords do not match. No changes were made.")

    database_path = get_settings().database_path
    if not reset_admin_password(database_path, username.strip(), hash_password(password)):
        raise SystemExit(f"Active or inactive Administrator not found: {username}")
    print(f"Password reset for Administrator '{username}'. Existing sessions were signed out.")


def main() -> None:
    parser = argparse.ArgumentParser(description="SysWatch database maintenance")
    subparsers = parser.add_subparsers(dest="command", required=True)

    backup_parser = subparsers.add_parser("backup")
    backup_parser.add_argument("--output", type=Path)

    restore_parser = subparsers.add_parser("restore")
    restore_parser.add_argument("backup_path", type=Path)
    restore_parser.add_argument("--force", action="store_true")

    reset_parser = subparsers.add_parser("reset-admin-password")
    reset_parser.add_argument("--username", required=True)

    args = parser.parse_args()
    if args.command == "backup":
        backup_command(args.output)
    elif args.command == "restore":
        restore_command(args.backup_path, args.force)
    else:
        reset_admin_password_command(args.username)


if __name__ == "__main__":
    main()

