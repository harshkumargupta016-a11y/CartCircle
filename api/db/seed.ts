import { getDbAdapter } from "../db";

async function main() {
  const db = await getDbAdapter();
  console.log(`CartCircle Indore seed complete (${db.driver}).`);
}

void main();
