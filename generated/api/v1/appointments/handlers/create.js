import {readFile, writeFile} from "node:fs/promises";
const dataUrl = new URL("../../../../data/appointments.json", import.meta.url);
export default async function create(c) {
  const row = await c.req.json();
  const rows = JSON.parse(await readFile(dataUrl, "utf8"));
  if (row["id"] == null) row["id"] = Date.now();
  rows.push(row);
  await writeFile(dataUrl, JSON.stringify(rows, null, 2) + "\n");
  return c.json(row, 201);
}
