import json
import os
from pathlib import Path
import sqlite3
import tempfile


class Store:
    def __init__(self, root):
        self.db = sqlite3.connect(root / "data" / "poster.sqlite3", timeout=30)
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY, channel TEXT NOT NULL, revision TEXT NOT NULL,
                state TEXT NOT NULL
            );
            CREATE UNIQUE INDEX IF NOT EXISTS one_active_per_channel
                ON jobs(channel) WHERE state IN ('posting', 'review');
            CREATE TABLE IF NOT EXISTS results (
                sequence INTEGER PRIMARY KEY, dedup TEXT UNIQUE NOT NULL, result TEXT NOT NULL
            );
        """)

    def close(self):
        self.db.close()

    def claim(self, job, revision):
        with self.db:
            self.db.execute("BEGIN IMMEDIATE")
            row = self.db.execute("SELECT state, revision FROM jobs WHERE id = ?", (job["id"],)).fetchone()
            if row and (row[0] in ("posting", "posted", "review") or row[1] == revision):
                return False
            active = self.db.execute(
                "SELECT 1 FROM jobs WHERE channel = ? AND state IN ('posting', 'review')",
                (job["channelId"],)
            ).fetchone()
            if active:
                return False
            self.db.execute(
                "INSERT OR REPLACE INTO jobs(id, channel, revision, state) VALUES (?, ?, ?, 'posting')",
                (job["id"], job["channelId"], revision)
            )
            return True

    def already_posted(self, job_id):
        row = self.db.execute("SELECT state FROM jobs WHERE id = ?", (job_id,)).fetchone()
        return bool(row and row[0] == "posted")

    def record(self, revision, result, state=None):
        dedup = json.dumps([revision, result["id"], result["status"], result["error"]], ensure_ascii=False)
        with self.db:
            if state:
                self.db.execute("UPDATE jobs SET state = ? WHERE id = ? AND state = 'posting'", (state, result["id"]))
            self.db.execute(
                "INSERT OR IGNORE INTO results(dedup, result) VALUES (?, ?)",
                (dedup, json.dumps(result, ensure_ascii=False))
            )

    def write_outbox(self, outbox):
        temp_path = None
        with self.db:
            # Keep different processes from replacing the outbox with an older snapshot.
            self.db.execute("BEGIN IMMEDIATE")
            try:
                with tempfile.NamedTemporaryFile(
                    dir=outbox.parent, prefix=".results-", delete=False, mode="w", encoding="utf-8", newline="\n"
                ) as target:
                    temp_path = Path(target.name)
                    for (line,) in self.db.execute("SELECT result FROM results ORDER BY sequence"):
                        target.write(line + "\n")
                    target.flush()
                    os.fsync(target.fileno())
                os.replace(temp_path, outbox)
            finally:
                if temp_path:
                    temp_path.unlink(missing_ok=True)

    def counts(self):
        return dict(self.db.execute("SELECT state, COUNT(*) FROM jobs GROUP BY state"))
