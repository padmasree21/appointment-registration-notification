import {readFile, writeFile} from "node:fs/promises";
const dataUrl = new URL("../../../../data/appointments.json", import.meta.url);
export default async function remove(c) {
  const rows = JSON.parse(await readFile(dataUrl, "utf8"));
  const next = rows.filter(item => String(item["id"]) !== c.req.param("id"));
  if (next.length === rows.length) return c.json({
    error: "Not found"
  }, 404);
  await writeFile(dataUrl, JSON.stringify(next, null, 2) + "\n");
  return c.json({
    deleted: true
  });
}
