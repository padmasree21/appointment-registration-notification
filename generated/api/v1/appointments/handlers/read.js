import {readFile} from "node:fs/promises";
const dataUrl = new URL("../../../../data/appointments.json", import.meta.url);
export default async function read(c) {
  const rows = JSON.parse(await readFile(dataUrl, "utf8"));
  const row = rows.find(item => String(item["id"]) === c.req.param("id"));
  return row ? c.json(row) : c.json({
    error: "Not found"
  }, 404);
}
