import sqlite3

from app.demo_seed import DEMO_PASSWORD, DEMO_USERNAME, seed
from app.security import verify_password


def test_demo_seed_builds_a_complete_presentation_dataset(tmp_path):
    database = tmp_path / "demo.db"

    result = seed(database, reset=True)

    assert len(result["machines"]) == 3
    connection = sqlite3.connect(database)
    connection.row_factory = sqlite3.Row
    user = connection.execute("SELECT * FROM users").fetchone()
    assert user["username"] == DEMO_USERNAME
    assert user["role"] == "admin"
    assert verify_password(DEMO_PASSWORD, user["password_hash"])

    per_machine = connection.execute(
        "SELECT machine_id, COUNT(*) AS samples FROM metric_samples GROUP BY machine_id"
    ).fetchall()
    # 7 days of history with 30-second points for the most recent day.
    assert all(row["samples"] > 2800 for row in per_machine)

    statuses = sorted(row["status"] for row in connection.execute("SELECT status FROM alerts"))
    assert statuses == ["active", "resolved", "resolved"]
    assert connection.execute("SELECT COUNT(*) FROM reliability_events").fetchone()[0] == 4
    assert connection.execute("SELECT COUNT(*) FROM health_check_runs").fetchone()[0] == 9


def test_demo_seed_refuses_to_overwrite_without_reset(tmp_path):
    database = tmp_path / "demo.db"
    seed(database, reset=True)

    try:
        seed(database, reset=False)
    except SystemExit as error:
        assert "--reset" in str(error)
    else:
        raise AssertionError("seed() overwrote an existing demo database without --reset")
