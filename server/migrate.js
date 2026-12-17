import {readFile} from "node:fs/promises";
import {getMigrations} from "better-auth/db/migration";
import {getAuth} from "./auth.js";
import {db} from "./db.js";

try {
  const {runMigrations} = await getMigrations(getAuth().options);
  await runMigrations();
  const schema = await readFile(new URL("./workspaces.sql", import.meta.url), "utf8");
  await db().query(schema);
  console.log("Authentication and workspace schemas are ready.");
} finally {
  await db().end();
}
