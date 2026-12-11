import {readFile, writeFile} from "node:fs/promises";
const dataUrl = new URL("../../../../data/appointments.json", import.meta.url);
export default async function update(c) {
  const rows = JSON.parse(await readFile(dataUrl, "utf8"));
  const index = rows.findIndex(item => String(item["id"]) === c.req.param("id"));
  if (index < 0) return c.json({
    error: "Not found"
  }, 404);
  rows[index] = {
    ...rows[index],
    ...await c.req.json(),
    ["id"]: rows[index]["id"]
  };
  await writeFile(dataUrl, JSON.stringify(rows, null, 2) + "\n");
  return c.json(rows[index]);
}
