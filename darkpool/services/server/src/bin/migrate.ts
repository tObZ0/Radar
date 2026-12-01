import { connect, migrate } from "../db";
const db = connect(process.env.DATABASE_URL ?? "postgres://darkpool:darkpool@127.0.0.1:5432/darkpool");
await migrate(db);
console.log("migrated");
await db.end();
