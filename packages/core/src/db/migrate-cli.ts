import { migrate } from "./migrate";
import { createPool } from "./pool";

const db = createPool();
migrate(db)
  .then((applied) => console.log(applied.length ? `applied: ${applied.join(", ")}` : "database is up to date"))
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => db.end());
